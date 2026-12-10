""" Machine Usage endpoints. """

from typing import Annotated, Literal
from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy import exists, func, select
from sqlalchemy.orm import InstrumentedAttribute, contains_eager, joinedload

from models.machine import Machine
from models.machine_hourly_session import MachineHourlySession
from models.machine_type import MachineType
from models.machine_usage import MachineUsage
from models.semester import Semester
from models.state import State
from schemas.responses import ActiveHourlyResponse, UsageResponse

from ..deps import DBSession, Limit, Offset, PermittedUserChecker
from models.user import User

router = APIRouter()

@router.get("/usages/me")
async def get_my_usages(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker(set()))
    ],
    limit: Limit = 20,
    offset: Offset = 0,
    order_by: Literal[
        "time_started",
        "cost",
        "name",
    ] = "time_started",
    descending: bool = False,
    semester_id: UUID | None = None,
    unassigned: bool = False,
):
    """Fetch machine usage records for current user."""

    attr_key_map: dict[str, InstrumentedAttribute] = {
        "time_started": MachineUsage.time_started,
        "duration": MachineUsage.duration_seconds,
        "cost": MachineUsage.cost,
        "name": Machine.name,
    }
    order_determinant = attr_key_map[order_by]
    if descending:
        order_determinant = order_determinant.desc()

    query = (
        select(MachineUsage)
            .join(MachineUsage.machine)
            .options(contains_eager(MachineUsage.machine).joinedload(Machine.type))
            .options(joinedload(MachineUsage.semester))
            .where(MachineUsage.user_id == current_user.id)
            .order_by(order_determinant, MachineUsage.id)
            .offset(offset)
            .fetch(limit)
    )
    if semester_id is not None:
        query = query.where(MachineUsage.semester_id == semester_id)
    elif unassigned:
        query = query.where(MachineUsage.semester_id.is_(None))
    machine_usages = (await session.scalars(query)).all()

    return [
        UsageResponse(
            machine_name=usage.machine.name,
            machine_type_name=usage.machine.type.name if usage.machine.type else None,
            semester=f"{usage.semester.semester_type.name.title()} {usage.semester.calendar_year}" if usage.semester else None,
            time_started=usage.time_started,
            duration=usage.duration_seconds,
            cost=usage.cost,
            failed=usage.failed,
            failed_at=usage.failed_at,
            is_reprint=usage.is_reprint,
        )
        for usage in machine_usages
    ]


@router.get("/usages/me/summary")
async def get_my_usage_summary(
    session: DBSession,
    current_user: Annotated[User, Depends(PermittedUserChecker(set()))],
):
    active_semester = await session.scalar(
        select(Semester).join(State, State.active_semester_id == Semester.id)
    )
    semesters = (
        await session.scalars(
            select(Semester).join(MachineUsage, MachineUsage.semester_id == Semester.id)
            .where(MachineUsage.user_id == current_user.id)
            .distinct()
            .order_by(Semester.calendar_year.desc(), Semester.semester_type.desc())
        )
    ).all()
    options = {semester.id: semester for semester in semesters}
    if active_semester is not None:
        options.setdefault(active_semester.id, active_semester)

    has_unassigned = await session.scalar(
        select(exists().where(
            MachineUsage.user_id == current_user.id,
            MachineUsage.semester_id.is_(None),
        ))
    )
    spending = []
    if active_semester is not None:
        machine_name = func.coalesce(MachineType.name, Machine.name)
        spending = (await session.execute(
            select(machine_name, func.sum(MachineUsage.cost))
            .select_from(MachineUsage)
            .join(MachineUsage.machine)
            .outerjoin(Machine.type)
            .where(
                MachineUsage.user_id == current_user.id,
                MachineUsage.semester_id == active_semester.id,
            )
            .group_by(machine_name)
            .order_by(func.sum(MachineUsage.cost).desc(), machine_name)
        )).all()

    return {
        "active_semester_id": active_semester.id if active_semester else None,
        "semesters": [
            {"id": semester.id, "label": f"{semester.semester_type.name.title()} {semester.calendar_year}"}
            for semester in options.values()
        ],
        "has_unassigned": has_unassigned,
        "spending": [{"machine": machine, "cost": cost} for machine, cost in spending],
    }


@router.get("/usages/current/me")
async def get_my_current_usages(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker(set()))
    ],
):
    """Fetch current machine usages for current user."""

    machine_usages = (
        await session.scalars(
            select(MachineUsage)
            .join(MachineUsage.machine)
            .options(contains_eager(MachineUsage.machine).joinedload(Machine.type))
            .options(joinedload(MachineUsage.semester))
            .where(MachineUsage.user_id == current_user.id)
            .where(Machine.active_usage)
        )
    ).all()

    hourly_sessions = (await session.execute(
        select(MachineHourlySession, Machine.name)
        .join(Machine, Machine.id == MachineHourlySession.machine_id)
        .where(MachineHourlySession.user_id == current_user.id)
        .order_by(MachineHourlySession.started_at.desc())
    )).all()

    return [
        UsageResponse(
            machine_name=usage.machine.name,
            machine_type_name=usage.machine.type.name if usage.machine.type else None,
            semester=f"{usage.semester.semester_type.name.title()} {usage.semester.calendar_year}" if usage.semester else None,
            time_started=usage.time_started,
            duration=usage.duration_seconds,
            cost=usage.cost,
            failed=usage.failed,
            failed_at=usage.failed_at,
            is_reprint=usage.is_reprint,
        )
        for usage in machine_usages
    ] + [
        ActiveHourlyResponse(
            machine_id=hourly.machine_id, machine_name=name, time_started=hourly.started_at,
            semester=None, duration=0, cost=0,
        )
        for hourly, name in hourly_sessions
    ]
