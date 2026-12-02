import logging
from datetime import UTC, datetime
from typing import Annotated
from azure.communication.email import EmailClient
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import UUID4
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from core.config import settings
from models.audit_log import AuditLog
from models.machine import Machine
from models.machine_usage import MachineUsage
from models.user import User
from schemas.enums import LogType, Permissions
from schemas.requests import MachineFailRequest

from ..deps import DBSession, PermittedUserChecker

router = APIRouter()


async def send_failure_email(email, machine_name, percentage, error_message, noticeable_fault):
    client = EmailClient.from_connection_string(
        settings.AZURE_COMMUNICATION_CONNECTION_STRING
    )

    # A print found past its expected finish time gives no reliable signal of
    # where it actually failed, so the volunteer may not have supplied a
    # percentage. Claiming a number we cannot know would be worse than silence.
    if percentage is None:
        opening = f"Unfortunately, your machine usage on {machine_name} has failed."
    else:
        opening = (
            f"Unfortunately, your machine usage on {machine_name} "
            f"has failed at {percentage}%."
        )


    message = {
        "senderAddress": "DoNotReply@notifications.rpiforge.dev",
        "recipients": {
            "to": [{"address": email}]
        },
        "content": {
            "subject": "Your Machine Usage Failed",
            "plainText": (
                opening + "\n\n"
                f"Reason given: {error_message or 'No reason given'}\n"
                f"Noticeable faults: {noticeable_fault or 'None reported'}\n\n"
                "You may want to stop by the Forge soon. If you used Forge filament, one reprint is free."
            ),
        },
    }

    poller = client.begin_send(message)
    result = poller.result()

    if result["status"] != "Succeeded" or result["error"] is not None:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to send machine usage failure email.",
        )


@router.post("/clear/{machine_id}")
async def clear_machine(
    machine_id: UUID4,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_CLEAR_MACHINES}))
    ],
):
    """Clears the active usage of the machine with the provided ID."""

    machine = await session.scalar(
        select(Machine)
        .where(Machine.id == machine_id)
        .options(selectinload(Machine.active_usage))
    )
    if not machine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Could not find a machine with the provided ID",
        )

    if not machine.active_usage:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This machine does not have an active usage",
        )

    audit_log = AuditLog(
        type=LogType.MACHINE_USAGE_CLEARED,
        content={
            "machine_usage_id": str(machine.active_usage.id),
            "user_rcsid": current_user.RCSID,
        },
    )
    session.add(audit_log)

    machine.active_usage = None
    session.add(machine)
    await session.commit()


@router.post("/fail")
async def fail_machine(
    request: MachineFailRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_FAIL_MACHINES}))
    ],
):
    """Fails the active usage of the machine with the provided ID."""

    machine = await session.scalar(
        select(Machine)
        .where(Machine.id == request.machine_id)
        .options(
            selectinload(Machine.active_usage).selectinload(MachineUsage.user)
        )
    )

    if not machine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Could not find a machine with the provided ID",
        )

    if not machine.active_usage:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This machine does not have an active usage",
        )

    if machine.active_usage.failed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This machine's usage has already been failed",
        )

    audit_log = AuditLog(
        type=LogType.MACHINE_USAGE_FAILED,
        content={
            "machine_usage_id": str(machine.active_usage.id),
            "user_rcsid": current_user.RCSID,
            "error_message": request.error_message,
            "noticeable_fault": request.noticeable_fault,
            "percentage": (
                str(request.percentage) if request.percentage is not None else None
            ),
        },
    )
    session.add(audit_log)

    machine.active_usage.failed = True
    machine.active_usage.failed_at = datetime.now(UTC)
    session.add(machine)
    await session.commit()

    try:
        await send_failure_email(
            f"{machine.active_usage.user.RCSID}@rpi.edu",
            machine.name,
            request.percentage,
            request.error_message,
            request.noticeable_fault,
        )
    except Exception:
        logging.exception("Failed to send machine failure email")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The machine was marked as failed, but the email to the user could not be sent.",
        )

