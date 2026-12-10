""" Failure Log endpoints. """

from typing import Annotated, Literal
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload, InstrumentedAttribute

from models.machine_usage import MachineUsage
from models.audit_log import AuditLog
from models.machine import Machine

from ..deps import DBSession, Limit, Offset, PermittedUserChecker
from models.user import User

from schemas.enums import Permissions, LogType
from schemas.responses import UsageFailureResponse

router = APIRouter()

@router.get("/failures")
async def get_failures(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_VIEW_FAILURE_LOGS}))
    ],
    limit: Limit = 20,
    offset: Offset = 0,
    order_by: Literal[
        "time_started",
        "time_failed",
        "machine",
        "user_rcsid"
    ] = "time_failed",
    descending: bool = False,
) -> list[UsageFailureResponse]:

    attr_key_map: dict[str, InstrumentedAttribute] = {
        "time_started": MachineUsage.time_started,
        "time_failed": MachineUsage.failed_at,
        "machine": select(Machine.name)
        .select_from(Machine)
        .where(Machine.id == MachineUsage.machine_id)
        .as_scalar(),
        "user_rcsid": select(User.RCSID)
        .select_from(User)
        .where(User.id == MachineUsage.user_id)
        .as_scalar(),
    }

    order_determinant = attr_key_map[order_by]
    if descending:
        order_determinant = order_determinant.desc()

    failures = (
        await session.scalars(
            select(MachineUsage)
            .where(MachineUsage.failed)
            .options(selectinload(MachineUsage.user))
            .options(selectinload(MachineUsage.machine))
            .order_by(order_determinant)
            .offset(offset)
            .fetch(limit)
        )
    ).all()

    logs = dict()
    failure_logs = (
        await session.scalars(
            select(AuditLog)
            .where(AuditLog.type == LogType.MACHINE_USAGE_FAILED)
        )
    ).all()

    for log in failure_logs:
        logs[log.content["machine_usage_id"]] = log

    responses = []

    for failure in failures:
        current_response = UsageFailureResponse(
            user_rcsid=failure.user.RCSID,
            machine=failure.machine.name,
            usage_id=failure.id,
            failed_at=failure.failed_at,
            time_started=failure.time_started,
            failure_percentage=None,
            error_message=None,
            noticeable_faults=[]
        )

        if logs.get(str(failure.id)):
            log = logs.get(str(failure.id))
            current_response.failure_percentage = log.content["percentage"]
            current_response.error_message = log.content["error_message"]
            current_response.noticeable_faults = log.content["noticeable_fault"].split(",")
        responses.append(current_response)

    return responses
