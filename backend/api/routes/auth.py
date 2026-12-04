""" User authentication endpoints. """

from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated
from anyio import CapacityLimiter, to_thread
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from models.audit_log import AuditLog
from models.machine_usage import MachineUsage
from models.state import State
from models.user import User
from schemas.enums import LogType, Permissions
from schemas.responses import AccessTokenResponse, UserNoHash

from ..deps import DBSession, PermittedUserChecker
from ..utils import highest_priority_display_role, resolve_role_permissions

from core.config import settings
from core.security import create_token_response, verify_password


router = APIRouter()
password_check_limiter = CapacityLimiter(settings.SECURITY_LOGIN_CONCURRENCY_PER_WORKER)

AUTH_FAILED_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Incorrect username or password",
    headers={"WWW-Authenticate": "Bearer"},
)

ACCOUNT_DISABLED_ERROR = HTTPException(
    status_code=status.HTTP_403_FORBIDDEN,
    detail="User access has been disabled by an administrator",
    headers={"WWW-Authenticate": "Bearer"},
)


@router.post("/login")
async def login_user(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()], 
    session: DBSession
) -> AccessTokenResponse:
    """Check if user credentials are valid. If they are, create and return an access token."""

    credentials = (
        await session.execute(
            select(User.id, User.hashed_password).where(
                func.lower(User.RCSID) == form_data.username.lower()
            )
        )
    ).first()
    if credentials is None:
        raise AUTH_FAILED_ERROR

    # Give the connection back before waiting for a CPU-intensive password check.
    await session.rollback()
    valid_password = await to_thread.run_sync(
        verify_password,
        form_data.password,
        credentials.hashed_password,
        limiter=password_check_limiter,
    )
    if not valid_password:
        raise AUTH_FAILED_ERROR

    result = await session.execute(
        select(User).where(
            User.id == credentials.id,
            User.hashed_password == credentials.hashed_password,
            func.lower(User.RCSID) == form_data.username.lower(),
        ).options(joinedload(User.roles))
    )
    user = result.unique().scalar_one_or_none()
    if user is None:
        raise AUTH_FAILED_ERROR

    user_permissions = resolve_role_permissions(user.roles)
    if (
        Permissions.IS_SUPERUSER not in user_permissions
        and Permissions.LOCKOUT in user_permissions
    ):
        # Provided user is locked out. Their credentials are right, but refuse login anyway.
        raise ACCOUNT_DISABLED_ERROR

    session.add(
        AuditLog(
            type=LogType.USER_LOGIN,
            content={"uer_rcsid": user.RCSID, "time": datetime.now(UTC).isoformat()},
        )
    )
    await session.commit()

    return create_token_response(user.RCSID, user.id)


@router.get("/refresh")
async def refresh_auth(
    current_user: Annotated[User, Depends(PermittedUserChecker(set()))]
):
    """If the user has a valid access token, create and return a fresh one."""

    # Auth and permissions check is handled by the dependency injection, so we can just return a fresh token.
    return create_token_response(current_user.RCSID, current_user.id)


@router.get("/me")
async def get_current_user(
    session: DBSession,
    current_user: Annotated[User, Depends(PermittedUserChecker(set()))],
):
    """If the user has a valid access token, return current user data"""

    active_semester_id = select(State.active_semester_id).limit(1).scalar_subquery()
    semester_balance = await session.scalar(
        select(func.sum(MachineUsage.cost)).where(
            MachineUsage.user_id == current_user.id,
            MachineUsage.semester_id == active_semester_id,
        )
    )

    return UserNoHash(
        id=current_user.id,
        is_rpi_staff=current_user.is_rpi_staff,
        RCSID=current_user.RCSID,
        RIN=current_user.RIN,
        first_name=current_user.first_name,
        last_name=current_user.last_name,
        major=current_user.major,
        gender_identity=current_user.gender_identity,
        pronouns=current_user.pronouns,
        permissions=resolve_role_permissions(current_user.roles),
        display_role=highest_priority_display_role(current_user.roles),
        is_graduating=current_user.is_graduating,
        is_email_verified=current_user.is_email_verified,
        checked_graduating=current_user.checked_graduating,
        semester_balance=Decimal(semester_balance or 0),
    )
