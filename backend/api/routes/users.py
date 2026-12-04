from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import ScalarSelect, and_, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload, InstrumentedAttribute

from models.state import State

from ..deps import DBSession, Limit, Offset, PermittedUserChecker
from ..utils import get_base_role, get_user_permissions, highest_priority_display_role

from models.audit_log import AuditLog
from models.machine_usage import MachineUsage
from models.auth_token import AuthToken
from models.role import Role
from models.user import User
from schemas.enums import RESTRICTED_PERMISSIONS, LogType, Permissions, TokenType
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
        display_role=highest_priority_display_role(user.roles),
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
        display_role=highest_priority_display_role(user.roles),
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
    limit: Limit = 20,
    offset: Offset = 0,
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
            display_role=highest_priority_display_role(user.roles),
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
        display_role=highest_priority_display_role(current_user.roles),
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
    limit: Limit = 20,
    offset: Offset = 0,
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
            display_role=highest_priority_display_role(user.roles),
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

    # Damage-control permissions, enforced here for the first time. They have
    # been defined since the enum was written but nothing checked them, so
    # anyone who could change roles could hand out a lockout or strip one.
    actor_permissions = await get_user_permissions(session, current_user.id)

    if Permissions.IS_SUPERUSER not in actor_permissions:
        target_permissions = await get_user_permissions(session, user.id)

        if (
            Permissions.ROLE_CHANGE_IMMUNE in target_permissions
            and user.id != current_user.id
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"{user.first_name} {user.last_name}'s roles can only be "
                    "changed by themselves or a superuser"
                ),
            )

        role_permissions = {
            Permissions(permission)
            for permission in [*role.permissions, *role.inverse_permissions]
        }

        # Checked before lockout: the superuser role carries every
        # permission, lockout included, and "only a superuser can assign
        # Super Admin" is the reason it is refused -- not canControlLockout.
        superuser_only = (role_permissions & RESTRICTED_PERMISSIONS) - {
            Permissions.LOCKOUT
        }
        if superuser_only:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Only a superuser can assign or remove {role.name}, "
                    "because of the permissions it carries"
                ),
            )

        if Permissions.LOCKOUT in role_permissions:
            if Permissions.CAN_CONTROL_LOCKOUT not in actor_permissions:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=(
                        "Applying or removing a role that locks an account "
                        "requires canControlLockout"
                    ),
                )

    if request.should_have_role:
        if not user.is_email_verified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot grant roles to unverified users",
            )
        if role not in user.roles:
            user.roles.append(role)
            session.add(user)
            await session.commit()
        return

    if role not in user.roles:
        return

    user.roles.remove(role)

    # Removing some other role should not cost a member the baseline they
    # were given at verification, so they drop back to the base role rather
    # than to nothing.
    #
    # Removing the BASE role is the deliberate case: it is how an account is
    # shut out, so it is allowed to leave them with no roles and no
    # permissions. Falling back here would make that impossible.
    if not user.roles:
        base_role = await get_base_role(session)
        if base_role is not None and base_role.id != role.id:
            user.roles.append(base_role)

    session.add(user)
    await session.commit()

# GET ALL USERS

# EDIT USER PREFERENCES
@router.post("/users/edit")
async def edit_self(
    request: UserSelfEditRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker(set()))
    ]
) -> None:
    for field, value in request.model_dump(exclude_none=True).items():
        setattr(current_user, field, value)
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

    changing_rcsid = request.RCSID is not None and request.RCSID.lower() != user.RCSID
    changing_rin = request.RIN is not None and request.RIN != user.RIN
    if changing_rcsid or changing_rin:
        editor_permissions = await get_user_permissions(session, current_user.id)
        if Permissions.IS_SUPERUSER not in editor_permissions:
            if Permissions.CAN_EDIT_USER_CORE_INFO not in editor_permissions:
                raise HTTPException(status_code=403, detail="You cannot change RCS IDs or RINs.")
            target_permissions = await get_user_permissions(session, user.id)
            if Permissions.IS_SUPERUSER in target_permissions:
                raise HTTPException(status_code=403, detail="Only a superuser can change another superuser’s identifiers.")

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
        if changing_rcsid:
            needs_audit_log = True
            logContent["target_old_rcsid"] = user.RCSID
            logContent["target_new_rcsid"] = new_rcsid
            user.is_email_verified = False
            await session.execute(delete(AuthToken).where(AuthToken.user_id == user.id))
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

    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=409, detail="A user with that RCSID or RIN already exists")


# HARD DELETE USER
