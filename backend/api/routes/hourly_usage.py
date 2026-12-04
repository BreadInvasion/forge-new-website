from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from models.audit_log import AuditLog
from models.machine import Machine
from models.machine_hourly_session import MachineHourlySession
from models.machine_usage import MachineUsage
from models.state import State
from models.user import User
from schemas.enums import LogType, Permissions
from schemas.requests import HourlyUsageRequest
from schemas.responses import MachineUsageResult
from ..deps import DBSession, PermittedUserChecker
from ..utils import resolve_role_permissions

router = APIRouter(prefix="/use/{machine_id}/hourly")
HourlyUser = Annotated[User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))]


async def lock_machine(session: DBSession, machine_id: UUID) -> Machine:
    machine = await session.scalar(
        select(Machine).where(Machine.id == machine_id)
        .options(selectinload(Machine.type), selectinload(Machine.hourly_session))
        .with_for_update(key_share=True)
    )
    if machine is None:
        raise HTTPException(404, "Machine not found.")
    return machine


async def billing_semester(session: DBSession, user: User) -> UUID | None:
    semester_id = await session.scalar(select(State.active_semester_id))
    if semester_id is None and not {
        Permissions.CAN_USE_MACHINES_BETWEEN_SEMESTERS, Permissions.IS_SUPERUSER,
    } & resolve_role_permissions(user.roles):
        raise HTTPException(403, "You don't have permission to log machine usage between semesters.")
    return semester_id


@router.post("/start")
async def start_hourly_session(machine_id: UUID, session: DBSession, user: HourlyUser):
    machine = await lock_machine(session, machine_id)
    active = machine.hourly_session
    if active and active.user_id == user.id:
        return {"session_id": active.id, "rate": active.rate}
    if not machine.type.manual_hourly or machine.disabled:
        raise HTTPException(409, "This machine does not accept hourly sessions.")
    if machine.maintenance_mode:
        raise HTTPException(409, "This machine is under maintenance.")
    if active or machine.active_usage_id:
        raise HTTPException(409, "This machine is already in use.")

    active = MachineHourlySession(
        machine_id=machine.id, user_id=user.id,
        semester_id=await billing_semester(session, user),
        rate=machine.type.cost_per_hour,
    )
    session.add(active)
    await session.commit()
    return {"session_id": active.id, "rate": active.rate}


async def record_hourly_usage(
    session: DBSession, machine: Machine, user: User, request: HourlyUsageRequest, *, finish: bool,
) -> MachineUsageResult:
    existing = await session.get(MachineUsage, request.usage_id)
    if existing is not None:
        if (existing.machine_id, existing.user_id, existing.duration_seconds) != (
            machine.id, user.id, request.duration_seconds,
        ):
            raise HTTPException(409, "This usage reference has already been used.")
        return MachineUsageResult(cost=existing.cost)

    active = machine.hourly_session
    if finish:
        if active is None or active.id != request.usage_id:
            raise HTTPException(409, "This hourly session is no longer active. Refresh and check the machine.")
        if active.user_id != user.id:
            raise HTTPException(403, "Only the member who started this session can finish it.")
        rate, semester_id, started_at = active.rate, active.semester_id, active.started_at
        await session.delete(active)
    else:
        if not machine.type.manual_hourly or machine.disabled:
            raise HTTPException(409, "This machine does not accept hourly usage logs.")
        if await session.scalar(select(MachineHourlySession.id).where(MachineHourlySession.id == request.usage_id)):
            raise HTTPException(409, "Use Finish session to close an active session.")
        rate = machine.type.cost_per_hour
        semester_id = await billing_semester(session, user)
        started_at = datetime.now(UTC) - timedelta(seconds=request.duration_seconds)

    cost = round(rate * Decimal(request.duration_seconds) / Decimal(3600), 2)
    if cost >= 100_000:
        raise HTTPException(422, "This duration and rate exceed the maximum charge.")
    session.add(MachineUsage(
        id=request.usage_id, machine_id=machine.id, user_id=user.id, semester_id=semester_id,
        time_started=started_at, duration_seconds=request.duration_seconds, cost=cost,
    ))
    session.add(AuditLog(type=LogType.MACHINE_USED, content={
        "machine_usage_id": str(request.usage_id),
        "user_rcsid": user.RCSID,
        "hourly": True,
        "duration_seconds": request.duration_seconds,
    }))
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(409, "Could not save this usage. Refresh and try again.")
    return MachineUsageResult(cost=cost)


@router.post("/finish")
async def finish_hourly_session(machine_id: UUID, request: HourlyUsageRequest, session: DBSession, user: HourlyUser):
    return await record_hourly_usage(session, await lock_machine(session, machine_id), user, request, finish=True)


@router.post("/completed")
async def log_completed_hourly_use(machine_id: UUID, request: HourlyUsageRequest, session: DBSession, user: HourlyUser):
    return await record_hourly_usage(session, await lock_machine(session, machine_id), user, request, finish=False)
