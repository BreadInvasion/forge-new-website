from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import ScalarSelect, and_, func, or_, select
from sqlalchemy.orm import selectinload, InstrumentedAttribute

from models.state import State

from ..deps import DBSession, PermittedUserChecker
from ..utils import get_user_permissions

from models.audit_log import AuditLog
from models.machine_usage import MachineUsage
from models.auth_token import AuthToken
from models.role import Role
from models.user import User
from schemas.enums import LogType, Permissions, TokenType
from schemas.requests import UserCreateRequest, UserAddRoleRequest, UserUpdateGraduationRequest, VerificationTokenRequest, UserEditRequest, UserSelfEditRequest
from schemas.responses import BasicUserResponse, UserNoHash

from core.security import get_password_hash
from .verifications import create_email_token

router = APIRouter()

async def get_semester_balance(
    session: DBSession,
    user_id: UUID,
    semester_id: UUID | None,
) -> Decimal:
    """Calculate the semester balance for a user and semester."""

    if semester_id is None:
        return Decimal(0)
    
    semester_balance = (
        (
            await session.scalar(
                select(func.sum(MachineUsage.cost))
                .select_from(MachineUsage)
                .where(
                    and_(
                        MachineUsage.user_id == user_id,
                        MachineUsage.semester_id == semester_id,
                    )
                )
            )
        )
        or 0.0
        if semester_id
        else 0.0
    )

    return Decimal(semester_balance)

@router.post("/signup")
async def register_user(
    request: UserCreateRequest, session: DBSession
) -> BasicUserResponse:
    """Register a new Forge user and send verification email."""

    conflicting_users = await session.scalar(
        select(User).where(or_(func.lower(User.RCSID) == request.RCSID.lower(), User.RIN == request.RIN))
    )
    if conflicting_users is not None:
        raise HTTPException(
            status_code=409, detail="A user with that RCSID or RIN already exists"
        )

    # If they checked yes we'll put that in, if they said no they mightve just ignored the check box
    current_semester_id = await session.scalar(select(State.active_semester_id))
    if not request.is_graduating:
        current_semester_id = None

    new_user = User(
        RCSID=request.RCSID.lower(),
        RIN=request.RIN,
        first_name=request.first_name,
        last_name=request.last_name,
        major=request.major,
        gender_identity=request.gender_identity,
        pronouns=request.pronouns,
        is_rpi_staff=False,
        is_email_verified=False,
        is_graduating=request.is_graduating,
        checked_graduating=current_semester_id,
        hashed_password=get_password_hash(request.password),
    )
    session.add(new_user)

    audit_log = AuditLog(
        type=LogType.USER_CREATED,
        content={
            "user_id": str(new_user.id),
            "user_rcsid": new_user.RCSID,
            "props": request.model_dump(mode="json"),
        },
    )
    session.add(audit_log)

    await session.commit()
    await session.refresh(new_user)

    try:
        verification_request = VerificationTokenRequest(token_type=TokenType.EMAIL_VERIFICATION)
        await create_email_token(session, verification_request, current_user=new_user)
    except Exception as e:
        print("Failed email")

    return BasicUserResponse.model_validate(
        new_user, strict=False, from_attributes=True
    )


@router.get("/users/rcsid/{rcsid}", tags=["users"])
async def get_user_by_rcsid(
    rcsid: str,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_SEE_USERS}))
    ],
) -> UserNoHash:
    """Get a user's info by their RCSID."""

    user = await session.scalar(
        select(User).where(User.RCSID == rcsid).options(selectinload(User.roles))
    )
    if user is None:
        raise HTTPException(
            status_code=404, detail="User with provided RCSID not found"
        )

    current_semester_id = await session.scalar(select(State.active_semester_id))
    user_permissions = await get_user_permissions(session, user.id)
    semester_balance = await get_semester_balance(session, user.id, current_semester_id)
    return UserNoHash(
        id=user.id,
        is_rpi_staff=user.is_rpi_staff,
        RCSID=user.RCSID,
        RIN=user.RIN,
        first_name=user.first_name,
        last_name=user.last_name,
        major=user.major,
        gender_identity=user.gender_identity,
        pronouns=user.pronouns,
        permissions=user_permissions,
        display_role=next((
                role.name 
                for role in user.roles 
                if role.display_role
            ), 
            ""
        ),
        is_graduating=user.is_graduating,
        is_email_verified=user.is_email_verified,
        checked_graduating=user.checked_graduating,
        semester_balance=semester_balance,
    )


@router.get("/users/rin/{rin}", tags=["users"])
async def get_user_by_rin(
    rin: str,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_SEE_USERS}))
    ],
) -> UserNoHash:
    """Get a user's info by their RIN."""

    user = await session.scalar(
        select(User).where(User.RIN == rin).options(selectinload(User.roles))
    )
    if user is None:
        raise HTTPException(status_code=404, detail="User with provided RIN not found")

    current_semester_id = await session.scalar(select(State.active_semester_id))
    user_permissions = await get_user_permissions(session, user.id)
    semester_balance = await get_semester_balance(session, user.id, current_semester_id)
    return UserNoHash(
        id=user.id,
        is_rpi_staff=user.is_rpi_staff,
        RCSID=user.RCSID,
        RIN=user.RIN,
        first_name=user.first_name,
        last_name=user.last_name,
        major=user.major,
        gender_identity=user.gender_identity,
        pronouns=user.pronouns,
        permissions=user_permissions,
        display_role=next((
                role.name 
                for role in user.roles 
                if role.display_role
            ), 
            ""
        ),
        is_graduating=user.is_graduating,
        is_email_verified=user.is_email_verified,
        checked_graduating=user.checked_graduating,
        semester_balance=semester_balance,
    )


@router.get("/users", tags=["users"])
async def get_all_users(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_SEE_USERS}))
    ],
    limit: int = 20,
    offset: int = 0,
    order_by: Literal[
        "RCSID",
        "RIN",
        "first_name",
        "last_name",
        "is_rpi_staff",
        "is_email_verified",
        "semester_balance",
        "is_graduating",
        "gender_identity",
        "pronouns",
        "major",
    ] = "RCSID",
    descending: bool = False,
):
    """Returns a list of all users. Provide query parameters to cap and re-order the output."""

    current_semester_id = await session.scalar(select(State.active_semester_id))

    attr_key_map: dict[str, InstrumentedAttribute | ScalarSelect] = {
        "RCSID": User.RCSID,
        "RIN": User.RIN,
        "first_name": User.first_name,
        "last_name": User.last_name,
        "is_rpi_staff": User.is_rpi_staff,
        "semester_balance": select(func.sum(MachineUsage.cost))
        .where(
            and_(
                MachineUsage.user_id == User.id,
                MachineUsage.semester_id == current_semester_id,
            )
        )
        .as_scalar(),
        "is_graduating": User.is_graduating,
        "is_email_verified": User.is_email_verified,
        "checked_graduating": User.checked_graduating,
        "gender_identity": User.gender_identity,
        "pronouns": User.pronouns,
        "major": User.major,
    }
    order_determinant = attr_key_map[order_by]
    if descending:
        order_determinant = order_determinant.desc()

    users = (
        await session.scalars(
            select(User)
            .options(selectinload(User.roles))
            .order_by(order_determinant)
            .limit(limit)
            .offset(offset)
        )
    ).all()

    semester_balances = (
        (
            await session.execute(
                select(User.id, func.sum(MachineUsage.cost))
                .join(MachineUsage.user)
                .where(MachineUsage.semester_id == current_semester_id)
                .group_by(User.id)
            )
        ).all()
        if current_semester_id
        else None
    )

    user_permissions = {
        user.id: await get_user_permissions(session, user.id) 
        for user in users
    }

    return [
        UserNoHash(
            id=user.id,
            is_rpi_staff=user.is_rpi_staff,
            RCSID=user.RCSID,
            RIN=user.RIN,
            first_name=user.first_name,
            last_name=user.last_name,
            major=user.major,
            gender_identity=user.gender_identity,
            pronouns=user.pronouns,
            permissions=user_permissions[user.id],
            display_role=next((
                    role.name 
                    for role in user.roles 
                    if role.display_role
                ), 
                ""
            ),
            is_graduating=user.is_graduating,
            is_email_verified=user.is_email_verified,
            checked_graduating=user.checked_graduating,
            semester_balance=Decimal(
                next(
                    (balance.tuple()[1]
                     for balance in semester_balances
                     if balance.tuple()[0] == user.id),
                    0.0
                )
                if semester_balances and len(semester_balances) > 0
                else 0.0
            ),
        )
        for user in users
    ]

@router.post("/users/graduation")
async def edit_user_graduation(
    request: UserUpdateGraduationRequest,
    session: DBSession,
    current_user: Annotated[User, Depends(PermittedUserChecker(set()))],
) -> UserNoHash:
    """Update a user's graduation details."""

    current_user.is_graduating = request.is_graduating

    current_semester_id = await session.scalar(select(State.active_semester_id))
    current_user.checked_graduating = current_semester_id

    session.add(current_user)
    await session.commit()
    await session.refresh(current_user)

    user_permissions = await get_user_permissions(session, current_user.id)
    semester_balance = await get_semester_balance(
        session, current_user.id, current_semester_id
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
        permissions=user_permissions,
        display_role=next((
                role.name 
                for role in current_user.roles 
                if role.display_role
            ), 
            ""
        ),
        is_graduating=current_user.is_graduating,
        checked_graduating=current_user.checked_graduating,
        is_email_verified=current_user.is_email_verified,
        semester_balance=semester_balance,
    )


@router.get("/users/role/{role_id}", tags=["users"])
async def get_users_by_role(
    role_id: UUID,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_SEE_USERS}))
    ],
    limit: int = 20,
    offset: int = 0,
) -> list[UserNoHash]:
    """Get all users that have a given role."""

    current_semester_id = await session.scalar(select(State.active_semester_id))

    users = (
        await session.scalars(
            select(User)
            .join(User.roles)
            .where(Role.id == role_id)
            .options(selectinload(User.roles))
            .order_by(User.RCSID)
            .limit(limit)
            .offset(offset)
        )
    ).all()

    semester_balances = (
        (
            await session.execute(
                select(User.id, func.sum(MachineUsage.cost))
                .join(MachineUsage.user)
                .where(
                    and_(
                        MachineUsage.semester_id == current_semester_id,
                        User.id.in_([u.id for u in users])
                    )
                )
                .group_by(User.id)
            )
        ).all()
        if current_semester_id
        else None
    )

    user_permissions = {
        user.id: await get_user_permissions(session, user.id)
        for user in users
    }

    return [
        UserNoHash(
            id=user.id,
            is_rpi_staff=user.is_rpi_staff,
            RCSID=user.RCSID,
            RIN=user.RIN,
            first_name=user.first_name,
            last_name=user.last_name,
            major=user.major,
            gender_identity=user.gender_identity,
            pronouns=user.pronouns,
            permissions=user_permissions[user.id],
            display_role=next((
                    role.name 
                    for role in user.roles 
                    if role.display_role
                ), 
                ""
            ),
            is_graduating=user.is_graduating,
            is_email_verified=user.is_email_verified,
            checked_graduating=user.checked_graduating,
            semester_balance=Decimal(
                next(
                    (balance.tuple()[1]
                     for balance in semester_balances
                     if balance.tuple()[0] == user.id),
                    0.0
                )
                if semester_balances and len(semester_balances) > 0
                else 0.0
            ),
        )
        for user in users
    ]


@router.post("/users/role")
async def change_user_role(
    request: UserAddRoleRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_CHANGE_USER_ROLES}))
    ],
):
    """Assign or unassign a role for a user."""

    user = await session.scalar(
        select(User).where(User.id == request.user_id).options(selectinload(User.roles))
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User with provided ID not found",
        )

    role = await session.scalar(select(Role).where(Role.id == request.role_id))
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role with provided ID not found",
        )

    if request.should_have_role:
        if role not in user.roles:
            user.roles.append(role)
            session.add(user)
            await session.commit()
        return

    if role in user.roles:
        user.roles.remove(role)
        session.add(user)
        await session.commit()

# GET ALL USERS

# EDIT USER PREFERENCES
@router.post("/users/edit")
async def edit_self(
    request: UserSelfEditRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_EDIT_SELF}))
    ]
) -> None:
    user = await session.scalar(
        select(User).where(User.id == current_user.id)
    )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User with provided ID not found",
        )

    if request.first_name is not None:
        user.first_name = request.first_name
    if request.last_name is not None:
        user.last_name = request.last_name
    if request.major is not None:
        user.major = request.major
    if request.gender_identity is not None:
        user.gender_identity = request.gender_identity
    if request.pronouns is not None:
        user.pronouns = request.pronouns

    await session.commit()


# EDIT USER SECURE DETAILS
@router.post("/users/edit/{user_id}")
async def edit_user(
    user_id: UUID,
    request: UserEditRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_EDIT_USERS}))
    ],
) -> None:
    """Edit another user's details"""

    user = await session.scalar(
        select(User).where(User.id == user_id)
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User with provided ID not found",
        )

    # RCSIDs are stored and matched lowercase everywhere else (registration,
    # login, password reset), so compare case-insensitively here too — otherwise
    # "Smithj" slips past the check while "smithj" exists, and every later
    # lower()-based lookup then matches two rows.
    conflict_clauses = []
    if request.RCSID is not None:
        conflict_clauses.append(func.lower(User.RCSID) == request.RCSID.lower())
    if request.RIN is not None:
        conflict_clauses.append(User.RIN == request.RIN)

    if conflict_clauses:
        conflicting_users = await session.scalar(
            select(User).where(and_(or_(*conflict_clauses), User.id != user.id))
        )
        if conflicting_users is not None:
            raise HTTPException(
                status_code=409,
                detail="A user with that RCSID or RIN already exists",
            )

    needs_audit_log = False

    logContent = dict()

    if request.is_rpi_staff is not None:
        user.is_rpi_staff = request.is_rpi_staff
    if request.RCSID is not None:
        new_rcsid = request.RCSID.lower()
        if user.RCSID != new_rcsid:
            needs_audit_log = True
            logContent["target_old_rcsid"] = user.RCSID
            logContent["target_new_rcsid"] = new_rcsid
        user.RCSID = new_rcsid
    if request.RIN is not None:
        if user.RIN != request.RIN:
            needs_audit_log = True
            logContent["target_old_rin"] = user.RIN
            logContent["target_new_rin"] = request.RIN
        user.RIN = request.RIN
    if request.first_name is not None:
        user.first_name = request.first_name
    if request.last_name is not None:
        user.last_name = request.last_name
    if request.major is not None:
        user.major = request.major
    if request.gender_identity is not None:
        user.gender_identity = request.gender_identity
    if request.pronouns is not None:
        user.pronouns = request.pronouns
    if request.is_graduating is not None:
        user.is_graduating = request.is_graduating

    if needs_audit_log:
        logContent["user_rcsid"] = current_user.RCSID
        audit_log = AuditLog(
            type=LogType.USER_EDITED,
            content=logContent,
        )

        session.add(audit_log)

    await session.commit()


# HARD DELETE USER