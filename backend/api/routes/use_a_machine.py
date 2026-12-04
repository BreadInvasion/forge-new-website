from dataclasses import dataclass
from decimal import Decimal
from typing import Annotated
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status

from models.audit_log import AuditLog
from models.machine_usage import MachineUsage
from schemas.responses import MachineUsageResult, MachineUsageSchema, ResourceInfo, ResourceSlotSchema

from ..utils import has_permissions_any
from models.machine import Machine
from models.machine_type import MachineType
from models.resource_slot import ResourceSlot
from models.resource_usage_quantity import ResourceUsageQuantity
from models.semester import Semester
from models.state import State
from schemas.requests import MachineUsageRequest

from ..deps import DBSession, PermittedUserChecker
from ..free_reprint import ALREADY_CLAIMED, TOLERANCE, claim_free_reprint
from models.user import User
from schemas.enums import LogType, Permissions

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

router = APIRouter()


@router.get("/use/{machine_id}/schema")
async def get_usage_schema(
    machine_id: UUID,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))
    ],
):
    """Retrieve the relevant information for using the machine with the provided ID."""

    machine = await session.scalar(
        select(Machine)
        .where(Machine.id == machine_id)
        .options(selectinload(Machine.group))
        .options(
            selectinload(Machine.type)
            .selectinload(MachineType.resource_slots)
            .selectinload(ResourceSlot.valid_resources)
        )
        .options(selectinload(Machine.active_usage))
        .options(selectinload(Machine.hourly_session))
    )

    can_edit_machines_permissions = await has_permissions_any(
        session,
        current_user.id,
        {Permissions.CAN_EDIT_MACHINES, Permissions.IS_SUPERUSER},
    )

    owns_hourly_session = bool(machine and machine.hourly_session and machine.hourly_session.user_id == current_user.id)
    if not machine or (machine.disabled and not can_edit_machines_permissions and not owns_hourly_session):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Machine with provided ID not found",
        )

    # One unit, or none. A type whose materials disagree about their unit gets
    # a bare number rather than a wrong unit beside it.
    units = {
        resource.units.strip()
        for slot in machine.type.resource_slots
        for resource in slot.valid_resources
    }

    return MachineUsageSchema(
        group_name=machine.group.name if machine.group else None,
        type_name=machine.type.name,
        manual_hourly=machine.type.manual_hourly or machine.hourly_session is not None,
        hourly_rate=(
            machine.hourly_session.rate
            if machine.hourly_session and owns_hourly_session
            else machine.type.cost_per_hour
        ),
        hourly_occupied=machine.hourly_session is not None or machine.active_usage_id is not None,
        hourly_session_id=(
            machine.hourly_session.id
            if machine.hourly_session and owns_hourly_session
            else None
        ),
        free_reprint_limit=machine.type.free_reprint_limit,
        free_reprint_units=units.pop() if len(units) == 1 else "",
        free_reprint_tolerance=TOLERANCE,
        resource_slots=[
            ResourceSlotSchema.model_validate(
                {
                    **slot.__dict__,
                    "resource_slot_id": slot.id,
                    "valid_resources": [
                        ResourceInfo.model_validate(resource.__dict__)
                        for resource in slot.valid_resources
                    ],
                }
            )
            for slot in machine.type.resource_slots
        ],
        **machine.__dict__,
    )


@dataclass
class PricedUsage:
    """What a submission would come to, worked out without writing anything."""

    machine: Machine
    semester: Semester | None
    quantities: list[ResourceUsageQuantity]
    total_cost: Decimal
    reprint_of: MachineUsage | None
    reprint_note: str | None


async def price_usage(
    machine_id: UUID,
    request: MachineUsageRequest,
    session: AsyncSession,
    current_user: User,
    *,
    lock_machine: bool = False,
) -> PricedUsage:
    """Check a submission and work out what it costs. Writes nothing.

    Logging a usage and previewing one have to agree about every part of this
    -- which machines may be used, which slots are required, what the material
    comes to, and whether a free reprint is owed -- so they ask the same
    function rather than keeping two copies of the rules. A preview that
    priced a print its own way would drift from the charge eventually, and a
    preview that disagrees with the bill is worse than none.

    Raises the same 404s, 409s and 400s a submission would, so a caller that
    cannot log a usage cannot preview one either.
    """

    machine_query = (
        select(Machine)
        .where(Machine.id == machine_id)
        .options(
            selectinload(Machine.type)
            .selectinload(MachineType.resource_slots)
            .selectinload(ResourceSlot.valid_resources)
        )
        .options(selectinload(Machine.active_usage))
        .options(selectinload(Machine.hourly_session))
    )
    if lock_machine:
        # Serialize bookings for this machine before checking its active usage.
        # FOR NO KEY UPDATE also permits foreign-key checks on the machine.
        machine_query = machine_query.with_for_update(key_share=True)
    machine = await session.scalar(machine_query)

    can_edit_machines_permissions = await has_permissions_any(
        session,
        current_user.id,
        {Permissions.CAN_EDIT_MACHINES, Permissions.IS_SUPERUSER},
    )

    # Disabled machines are hidden from regular users, but machine editors / superusers can still use them
    if not machine or (machine.disabled and not can_edit_machines_permissions):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Machine with provided ID not found",
        )

    if machine.type.manual_hourly or machine.hourly_session:
        raise HTTPException(status_code=409, detail="Use the hourly session controls for this machine.")

    if machine.active_usage:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Machine is in use",
        )

    if machine.maintenance_mode and not can_edit_machines_permissions:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Machine is under maintenance",
        )

    # Editors / superusers can see disabled machines (they get past the 404 above),
    # but nobody can log a usage on one
    if machine.disabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Machine is disabled",
        )

    state = await session.scalar(
        select(State).options(selectinload(State.active_semester))
    )
    current_semester = state.active_semester

    between_semesters_permission = await has_permissions_any(
        session=session,
        user_id=current_user.id,
        permissions={
            Permissions.CAN_USE_MACHINES_BETWEEN_SEMESTERS,
            Permissions.IS_SUPERUSER,
        },
    )
    
    if not current_semester and not between_semesters_permission:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to log machine usages between semesters",
        )
        
    required_resource_slot_ids = {
        resource_slot.id
        for resource_slot in machine.type.resource_slots
        if not resource_slot.allow_empty
    }
    all_resource_slot_ids = {
        resource_slot.id for resource_slot in machine.type.resource_slots
    }

    # Check that required resource slot ids is subset of the provided resource slots
    if not required_resource_slot_ids <= request.resource_usages.keys():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more required resource slots not populated",
        )

    # Check that no non-existent slots were provided
    if not request.resource_usages.keys() <= all_resource_slot_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more provided resource slots not found",
        )
        
    resource_usage_quantities: list[ResourceUsageQuantity] = []
    total_cost = 0

    total_cost += round(
        Decimal(request.duration_seconds / 3600) * (machine.type.cost_per_hour), 2
    )
    
    for resource_slot_id, usage_info in request.resource_usages.items():
        resource_slot = next(
            resource_slot
            for resource_slot in machine.type.resource_slots
            if resource_slot.id == resource_slot_id
        )
        valid_resources = resource_slot.valid_resources

        resource_used = next(
            (
                resource
                for resource in valid_resources
                if resource.id == usage_info.resource_id
            ),
            None,
        )
        if not resource_used:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Resource ID {usage_info.resource_id} not found",
            )

        if usage_info.is_own_material and not resource_slot.allow_own_material:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Resource Slot {resource_slot_id} is marked as own material but cannot be",
            )

        resource_usage_quantities.append(
            ResourceUsageQuantity(
                resource=resource_used,
                is_own_material=usage_info.is_own_material,
                amount=usage_info.amount,
                cpu_at_usage=resource_used.cost,
            )
        )

        if not usage_info.is_own_material:
            total_cost += usage_info.amount * resource_used.cost

    reprint_of = None
    reprint_note = None
    if request.is_reprint:
        reprint_of, reprint_note = await claim_free_reprint(
            session, current_user.id, machine, resource_usage_quantities
        )
        if reprint_of is not None:
            total_cost = 0

    return PricedUsage(
        machine=machine,
        semester=current_semester,
        quantities=resource_usage_quantities,
        total_cost=total_cost,
        reprint_of=reprint_of,
        reprint_note=reprint_note,
    )


@router.post("/use/{machine_id}/preview")
async def preview_a_machine_usage(
    machine_id: UUID,
    request: MachineUsageRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))
    ],
) -> MachineUsageResult:
    """What this submission would come to, with nothing logged and nothing charged.

    Ticking the reprint box is a claim about a print that failed, and whether
    it holds depends on the size of what is being run now -- which the form
    cannot work out on its own. Without this the member found out by being
    charged: the usage was already logged and the machine already taken by
    the time the reason reached the screen. Asking first turns that into a
    question they can answer.
    """

    priced = await price_usage(machine_id, request, session, current_user)
    # price_usage writes nothing today. The rollback is here so that a preview
    # still cannot leave a usage behind if that ever stops being true.
    await session.rollback()

    return MachineUsageResult(
        cost=priced.total_cost,
        free_reprint=priced.reprint_of is not None,
        reprint_note=priced.reprint_note,
    )


@router.post("/use/{machine_id}")
async def use_a_machine(
    machine_id: UUID,
    request: MachineUsageRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))
    ],
) -> MachineUsageResult:
    """Log a machine usage for the provided machine ID."""

    priced = await price_usage(machine_id, request, session, current_user, lock_machine=True)
    machine = priced.machine
    current_semester = priced.semester
    resource_usage_quantities = priced.quantities
    total_cost = priced.total_cost
    reprint_of = priced.reprint_of
    reprint_note = priced.reprint_note

    machine_usage = MachineUsage(
        machine=machine,
        semester=current_semester,
        user=current_user,
        duration_seconds=request.duration_seconds,
        cost=total_cost,
        is_reprint=request.is_reprint,
        reprint_of=reprint_of,
        resources_used=resource_usage_quantities,
    )
    machine.active_usage = machine_usage

    session.add(machine_usage)
    session.add(machine)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        if reprint_of is None:
            raise
        # The unique constraint on reprint_of_id caught a free reprint granted
        # against a failure another submission claimed between the pick and
        # this commit. Nothing was written, and submitting again takes the
        # next failure.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ALREADY_CLAIMED,
        )
    await session.refresh(machine_usage)
    
    audit_log = AuditLog(
        type=LogType.MACHINE_USED,
        content={
            "machine_usage_id": str(machine_usage.id),
            "user_rcsid": current_user.RCSID,
            "props": request.model_dump(mode="json"),
        },
    )
    session.add(audit_log)
    await session.commit()

    return MachineUsageResult(
        cost=total_cost,
        free_reprint=reprint_of is not None,
        reprint_note=reprint_note,
    )
