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
from models.machine_type import MachineType
from models.resource_slot import ResourceSlot
from models.state import State
from models.user import User
from schemas.enums import LogType, Permissions
from schemas.requests import HourlyUsageRequest
from schemas.responses import MachineUsageResult
from ..deps import DBSession, PermittedUserChecker
from ..resource_pricing import price_resources
from ..utils import resolve_role_permissions

router = APIRouter(prefix="/use/{machine_id}/hourly")
HourlyUser = Annotated[User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))]


async def lock_machine(session: DBSession, machine_id: UUID) -> Machine:
    machine = await session.scalar(
        select(Machine).where(Machine.id == machine_id)
        .options(
            selectinload(Machine.type).selectinload(MachineType.resource_slots).selectinload(ResourceSlot.valid_resources),
            selectinload(Machine.hourly_session),
        )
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
    if not (machine.type.manual_hourly or machine.type.manual_materials) or machine.disabled:
        raise HTTPException(409, "This machine does not accept open sessions.")
    if machine.type.manual_materials and len(machine.type.resource_slots) != 2:
        raise HTTPException(409, "This machine needs two configured material slots before it can be used.")
    if machine.maintenance_mode:
        raise HTTPException(409, "This machine is under maintenance.")
    if active or machine.active_usage_id:
        raise HTTPException(409, "This machine is already in use.")

    active = MachineHourlySession(
        machine_id=machine.id, user_id=user.id,
        semester_id=await billing_semester(session, user),
        rate=machine.type.cost_per_hour,
        material_billing=machine.type.manual_materials,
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
            machine.id, user.id, request.duration_seconds or 0,
        ):
            raise HTTPException(409, "This usage reference has already been used.")
        if existing.duration_seconds == 0 and not request.resource_usages:
            raise HTTPException(422, "Enter quantities for both materials.")
        if request.resource_usages is not None:
            await session.refresh(existing, ["resources_used"])
            requested = sorted((line.resource_id, line.amount, line.is_own_material) for line in request.resource_usages.values())
            recorded = sorted((line.resource_id, line.amount, line.is_own_material) for line in existing.resources_used)
            if requested != recorded:
                raise HTTPException(409, "This usage reference has already been used with different quantities.")
        return MachineUsageResult(cost=existing.cost)

    active = machine.hourly_session
    if finish:
        if active is None or active.id != request.usage_id:
            raise HTTPException(409, "This hourly session is no longer active. Refresh and check the machine.")
        if active.user_id != user.id:
            raise HTTPException(403, "Only the member who started this session can finish it.")
        rate, semester_id, started_at = active.rate, active.semester_id, active.started_at
        material_billing = active.material_billing
    else:
        if not (machine.type.manual_hourly or machine.type.manual_materials) or machine.disabled:
            raise HTTPException(409, "This machine does not accept completed-use logs.")
        if await session.scalar(select(MachineHourlySession.id).where(MachineHourlySession.id == request.usage_id)):
            raise HTTPException(409, "Use Finish session to close an active session.")
        rate = machine.type.cost_per_hour
        semester_id = await billing_semester(session, user)
        material_billing = machine.type.manual_materials
        started_at = datetime.now(UTC) - timedelta(seconds=request.duration_seconds or 0)

    resources = []
    if material_billing:
        if request.duration_seconds is not None or not request.resource_usages:
            raise HTTPException(422, "Enter quantities for both materials.")
        slot_ids = {slot.id for slot in machine.type.resource_slots}
        if len(slot_ids) != 2:
            raise HTTPException(409, "This machine needs exactly two configured material slots.")
        if request.resource_usages.keys() != slot_ids:
            raise HTTPException(422, "Enter quantities for both materials.")
        if any(line.is_own_material for line in request.resource_usages.values()):
            raise HTTPException(422, "Enter the Forge materials used.")
        if any(line.amount <= 0 for line in request.resource_usages.values()):
            raise HTTPException(422, "Enter a quantity greater than zero for each material.")
        if len({line.resource_id for line in request.resource_usages.values()}) != 2:
            raise HTTPException(422, "Choose two different materials.")
        resources, cost = price_resources(machine.type.resource_slots, request.resource_usages)
        cost = round(cost, 2)
    else:
        if request.duration_seconds is None or request.resource_usages is not None:
            raise HTTPException(422, "Enter the actual time used for this machine.")
        cost = round(rate * Decimal(request.duration_seconds) / Decimal(3600), 2)

    if cost >= 100_000:
        raise HTTPException(422, "This usage exceeds the maximum charge.")
    if finish:
        await session.delete(active)
    session.add(MachineUsage(
        id=request.usage_id, machine_id=machine.id, user_id=user.id, semester_id=semester_id,
        time_started=started_at, duration_seconds=request.duration_seconds or 0, cost=cost,
        resources_used=resources,
    ))
    session.add(AuditLog(type=LogType.MACHINE_USED, content={
        "machine_usage_id": str(request.usage_id),
        "user_rcsid": user.RCSID,
        "billing": "materials" if material_billing else "hourly",
        "usage": request.model_dump(mode="json", exclude_none=True),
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
