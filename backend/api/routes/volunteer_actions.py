import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import UUID4
from sqlalchemy import select, update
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
            "You may want to stop by the Forge soon."
        ),
    )

    await send_message(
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
    hourly_session_id: UUID4 | None = None,
):
    """Clears the active usage of the machine with the provided ID."""

    machine = await session.scalar(
        select(Machine)
        .where(Machine.id == machine_id)
        .options(selectinload(Machine.active_usage))
        .options(selectinload(Machine.hourly_session))
        .with_for_update(key_share=True)
    )
    if not machine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Could not find a machine with the provided ID",
        )

    if machine.hourly_session or hourly_session_id:
        if not machine.hourly_session or machine.hourly_session.id != hourly_session_id:
            raise HTTPException(409, "The hourly session changed. Refresh Status and try again.")
        session.add(AuditLog(type=LogType.MACHINE_USAGE_CLEARED, content={
            "hourly_session_id": str(machine.hourly_session.id),
            "machine_id": str(machine.id),
            "user_rcsid": current_user.RCSID,
        }))
        await session.delete(machine.hourly_session)
        await session.commit()
        return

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


def usage_finished_at(usage: MachineUsage) -> datetime:
    """When the machine stopped being busy.

    A failed usage ends when it failed, which is earlier -- usually much
    earlier -- than the duration it was booked for. failed_at is nullable, so
    a failed row without one falls back to the booked end rather than being
    treated as having ended at the epoch.

    For anything else this is the end of the booked time, which is the only
    thing the site knows: nothing reports back from the printer, so a print
    that died early still looks busy until its booking runs out.
    """
    if usage.failed and usage.failed_at is not None:
        return usage.failed_at
    return usage.time_started + timedelta(seconds=usage.duration_seconds)


@router.post("/clear-finished")
async def clear_finished_machines(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_CLEAR_MACHINES}))
    ],
) -> list[str]:
    """Release every machine whose print has finished. Returns their names.

    One action for the whole floor, so coming on shift to a room of finished
    prints is a click rather than a click per machine. A machine still working
    through its booked time is left alone.

    Nothing is released that a volunteer has not had the chance to look at
    first, and that is the point of doing it this way rather than on a timer:
    a print that failed overnight still holds its machine, and so is still on
    the fail form, until somebody decides to clear it.

    Safe for two volunteers clicking at once: the release is a conditional
    UPDATE, so of two requests that both see the same machine only one changes
    a row, and only that one writes an audit entry or reports the name.
    """
    machines = (
        await session.scalars(
            select(Machine)
            .where(Machine.active_usage_id.is_not(None))
            .options(selectinload(Machine.active_usage))
        )
    ).all()

    now = datetime.now(UTC)
    cleared: list[str] = []

    for machine in machines:
        usage = machine.active_usage
        if usage is None:
            continue
        if usage_finished_at(usage) > now:
            continue

        result = await session.execute(
            update(Machine)
            .where(Machine.id == machine.id)
            .where(Machine.active_usage_id == usage.id)
            .values(active_usage_id=None)
        )
        if result.rowcount != 1:
            continue

        session.add(
            AuditLog(
                type=LogType.MACHINE_USAGE_CLEARED,
                content={
                    "machine_usage_id": str(usage.id),
                    # Indexed by the machine detail endpoint, so this shows up
                    # in the machine's own history like any other clear.
                    "machine_id": str(machine.id),
                    "user_rcsid": current_user.RCSID,
                    # Tells the log whether the volunteer was looking at this
                    # machine or at the whole floor.
                    "bulk": True,
                },
            )
        )
        cleared.append(machine.name)

    if cleared:
        await session.commit()

    return cleared


@router.get("/failable-machines")
async def get_failable_machines(
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_FAIL_MACHINES}))
    ],
) -> list[UUID4]:
    """The machines POST /fail would accept right now.

    Only a machine actually running a print, whose usage has not already been
    failed. Once a volunteer clears the machine it drops off this list, so the
    form offers what is on the floor now rather than everything that ran
    recently.

    Nothing is lost by that, because nothing clears itself: a print that
    finished at 2am still holds its machine, and so is still on this list,
    when somebody arrives in the morning to find what it did. Clearing it is
    their decision, taken once they have looked.
    """
    machines = (
        await session.scalars(
            select(Machine)
            .where(Machine.disabled.is_(False))
            .where(Machine.active_usage_id.is_not(None))
            .options(selectinload(Machine.active_usage))
        )
    ).all()

    return [
        machine.id
        for machine in machines
        if machine.active_usage is not None and not machine.active_usage.failed
    ]


@router.post("/fail")
async def fail_machine(
    request: MachineFailRequest,
    session: DBSession,
    current_user: Annotated[
        User, Depends(PermittedUserChecker({Permissions.CAN_FAIL_MACHINES}))
    ],
):
    """Fails the active usage of the machine with the provided ID.

    A released machine has no active usage and so cannot be failed. See
    get_failable_machines for why.
    """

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

    usage = machine.active_usage

    if usage is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This machine does not have an active usage to fail",
        )

    if usage.failed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This machine's usage has already been failed",
        )

    audit_log = AuditLog(
        type=LogType.MACHINE_USAGE_FAILED,
        content={
            "machine_usage_id": str(usage.id),
            "user_rcsid": current_user.RCSID,
            "error_message": request.error_message,
            "noticeable_fault": request.noticeable_fault,
            # master made the percentage optional: a print found long past its
            # finish time has no reliable one, so the volunteer may leave it
            # blank and the failure email omits it.
            "percentage": (
                str(request.percentage) if request.percentage is not None else None
            ),
        },
    )
    session.add(audit_log)

    usage.failed = True
    usage.failed_at = datetime.now(UTC)
    session.add(usage)
    await session.commit()

    try:
        await send_failure_email(
            f"{usage.user.RCSID}@rpi.edu",
            machine.name,
            request.percentage,
            request.error_message,
            request.noticeable_fault,
            first_name=usage.user.first_name,
        )
    except Exception:
        logging.exception("Failed to send machine failure email")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The machine was marked as failed, but the email to the user could not be sent.",
        )

