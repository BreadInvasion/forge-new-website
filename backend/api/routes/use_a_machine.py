from decimal import Decimal
from typing import Annotated
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status

from models.audit_log import AuditLog
from models.machine_usage import MachineUsage
from schemas.responses import MachineUsageSchema, ResourceInfo, ResourceSlotSchema

from ..utils import has_permissions_any
from models.machine import Machine
from models.machine_type import MachineType
from models.resource_slot import ResourceSlot
from models.resource_usage_quantity import ResourceUsageQuantity
from models.state import State
from schemas.requests import MachineUsageRequest

from ..deps import DBSession, PermittedUserChecker
from models.user import User
from schemas.enums import LogType, Permissions

from sqlalchemy import select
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
    )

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

    return MachineUsageSchema(
        group_name=machine.group.name if machine.group else None,
        type_name=machine.type.name,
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


@router.post("/use/{machine_id}")
async def use_a_machine(
    machine_id: UUID,
    request: MachineUsageRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_USE_MACHINES}))
    ],
):
    """Log a machine usage for the provided machine ID."""

    machine = await session.scalar(
        select(Machine)
        .where(Machine.id == machine_id)
        .options(
            selectinload(Machine.type)
            .selectinload(MachineType.resource_slots)
            .selectinload(ResourceSlot.valid_resources)
        )
        .options(selectinload(Machine.active_usage))
    )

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

    # A free reprint has to be earned. `request.is_reprint` is a plain client
    # boolean, so honouring it on its own would let any member zero out every
    # charge -- machine time and shop material alike -- while the
    # ResourceUsageQuantity rows still record what was consumed. Instead, find a
    # failed usage of the caller's own from this semester that no other usage has
    # claimed yet, and link to it. The unique constraint on reprint_of_id is what
    # actually stops a failure being claimed twice.
    reprint_of_id = None
    if request.is_reprint:
        already_claimed = select(MachineUsage.reprint_of_id).where(
            MachineUsage.reprint_of_id.is_not(None)
        )
        claimable = await session.scalar(
            select(MachineUsage)
            .where(
                MachineUsage.user_id == current_user.id,
                MachineUsage.failed.is_(True),
                # current_semester is None between semesters (allowed for
                # CAN_USE_MACHINES_BETWEEN_SEMESTERS / IS_SUPERUSER), and the
                # usage being written lands in that same null bucket, so match
                # it rather than dereferencing None.
                MachineUsage.semester_id
                == (current_semester.id if current_semester else None),
                MachineUsage.id.not_in(already_claimed),
            )
            .order_by(MachineUsage.failed_at)
            .limit(1)
        )
        if claimable is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "You have no failed usage left to reprint for free this "
                    "semester. Ask a volunteer to mark the failed print first."
                ),
            )
        reprint_of_id = claimable.id
        total_cost = 0

    machine_usage = MachineUsage(
        machine=machine,
        semester=current_semester,
        user=current_user,
        duration_seconds=request.duration_seconds,
        cost=total_cost,
        is_reprint=reprint_of_id is not None,
        reprint_of_id=reprint_of_id,
        resources_used=resource_usage_quantities,
    )
    machine.active_usage = machine_usage

    session.add(machine_usage)
    session.add(machine)
    await session.commit()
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
