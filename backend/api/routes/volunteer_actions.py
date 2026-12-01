import logging
from datetime import datetime
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import UUID4
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from core.emails import render_email, send_message
from models.audit_log import AuditLog
from models.machine import Machine
from models.machine_usage import MachineUsage
from models.user import User
from schemas.enums import LogType, Permissions
from schemas.requests import MachineFailRequest

from ..deps import DBSession, PermittedUserChecker

router = APIRouter()


async def send_failure_email(
    email,
    machine_name,
    percentage,
    error_message,
    noticeable_fault,
    first_name=None,
):
    # A print found past its expected finish time gives no reliable signal of
    # where it actually failed, so the volunteer may not have supplied a
    # percentage. Claiming a number we cannot know would be worse than silence.
    if percentage is None:
        lede = f"unfortunately, your machine usage on {machine_name} has failed."
    else:
        lede = (
            f"unfortunately, your machine usage on {machine_name} "
            f"has failed at {percentage}%."
        )

    plain_text, html = render_email(
        heading="Your machine usage failed",
        lede=lede,
        first_name=first_name,
        # The reason and the faults are what the reader will want to quote at
        # whoever they ask about it, so they get their own rows rather than
        # being buried in a sentence. Both are typed by a volunteer, which is
        # why the renderer escapes every value it is given.
        details=(
            ("Reason given", error_message or "No reason given"),
            ("Noticeable faults", noticeable_fault or "None reported"),
        ),
        closing=(
            "You may want to stop by the Forge soon. If you used Forge "
            "filament, one reprint is free."
        ),
    )

    send_message(
        email,
        "Your Machine Usage Failed",
        plain_text,
        html,
        "Failed to send machine usage failure email.",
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
    machine.active_usage.failed_at = datetime.now()
    session.add(machine)
    await session.commit()

    try:
        await send_failure_email(
            f"{machine.active_usage.user.RCSID}@rpi.edu",
            machine.name,
            request.percentage,
            request.error_message,
            request.noticeable_fault,
            first_name=machine.active_usage.user.first_name,
        )
    except Exception:
        logging.exception("Failed to send machine failure email")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The machine was marked as failed, but the email to the user could not be sent.",
        )

