from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from models.machine import Machine
from models.machine_hourly_session import MachineHourlySession
from models.machine_usage import MachineUsage
from schemas.responses import (
    AllMachinesStatusResponse,
    MachineInfo,
    MachineStatus,
    MachineStatusGroup,
)
from ..deps import DBSession

from itertools import groupby

router = APIRouter()


@router.get("/machinestatus")
async def get_machines_status(
    session: DBSession,
):
    "Fetch all machines."

    machines = (
        await session.scalars(
            select(Machine)
            .where(Machine.disabled.is_(False))
            .options(joinedload(Machine.active_usage).joinedload(MachineUsage.user))
            .options(joinedload(Machine.hourly_session).joinedload(MachineHourlySession.user))
            .options(joinedload(Machine.group))
        )
    ).all()

    group_dict = {}
    for machine in machines:
        key = machine.group_id if machine.group_id is not None else ""
        group_dict.setdefault(key, []).append(machine)

    group_list = []
    loner_list = []
    for _, group in group_dict.items():
        machines = list(group)
        machines.sort(key=lambda machine: machine.name)

        machine_statuses = []
        for machine in machines:
            usage = machine.active_usage
            hourly = machine.hourly_session
            member = hourly.user if hourly else usage.user if usage else None
            machine_statuses.append(MachineStatus.model_validate(
                {
                    "in_use": hourly is not None or (usage is not None and not usage.failed),
                    "hourly_session_id": hourly.id if hourly else None,
                    "group_id": machine.group_id,
                    "type_id": machine.type_id,
                    "failed": (
                        machine.active_usage.failed if machine.active_usage else False
                    ),
                    "failed_at": (
                        machine.active_usage.failed_at if machine.active_usage else None
                    ),
                    "usage_start": hourly.started_at if hourly else usage.time_started if usage else None,
                    "usage_duration": usage.duration_seconds if usage else None,
                    "user_name": (
                        f"{member.first_name} {member.last_name[:1]}."
                        if member
                        else None
                    ),
                    **machine.__dict__,
                }
            ))

        first_machine = machines[0]
        # We portray it like this just to make linter happy
        if first_machine.group is None:
            loner_list = machine_statuses
        else:
            group_list.append(
                MachineStatusGroup(
                    name=first_machine.group.name,
                    machines=machine_statuses,
                )
            )

    return AllMachinesStatusResponse(groups=group_list, loners=loner_list)
