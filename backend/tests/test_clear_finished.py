"""Tests for clearing finished machines, and for what stays failable.

Nothing releases a machine on its own any more: a volunteer clears the floor
when they come on shift, with one action instead of one per machine. These
tests cover which machines that action takes, which it leaves, and -- just as
importantly -- that a print nobody has cleared yet is still on the fail form,
because that is the whole reason for doing it by hand.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID

import pytest_asyncio
from sqlalchemy import Update, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from core.session import async_session
from models import User
from models.audit_log import AuditLog
from models.machine import Machine
from models.machine_type import MachineType
from models.machine_usage import MachineUsage
from api.routes.volunteer_actions import (
    clear_finished_machines,
    get_failable_machines,
    usage_finished_at,
)
from schemas.enums import LogType

# What a print costs in these tests. Non-zero, because a cleared usage still
# being on the charge sheet is part of what is being checked.
COST = Decimal("1.25")


class Bay:
    """Machines of one type, and usages placed at a chosen distance from now."""

    def __init__(self, session: AsyncSession, user_id: UUID, machines: list[Machine]):
        self.session = session
        self.user_id = user_id
        self.machines = machines

    @property
    def first(self) -> Machine:
        return self.machines[0]

    @property
    def second(self) -> Machine:
        return self.machines[1]

    async def occupy(
        self,
        machine: Machine,
        *,
        started_ago: timedelta,
        duration: timedelta,
        failed_ago: timedelta | None = None,
    ) -> MachineUsage:
        """Run a usage on `machine` and make it the machine's active one.

        started_ago and duration together put the usage's end wherever the
        test needs it: started_ago=2h with duration=1h finished an hour ago.
        failed_ago, when given, marks it failed at that distance instead,
        which is what "finished" should mean for a failed print.
        """
        now = datetime.now(UTC)
        usage = MachineUsage(
            machine_id=machine.id,
            user_id=self.user_id,
            time_started=now - started_ago,
            duration_seconds=int(duration.total_seconds()),
            cost=COST,
            failed=failed_ago is not None,
            failed_at=None if failed_ago is None else now - failed_ago,
        )
        self.session.add(usage)
        await self.session.flush()
        machine.active_usage_id = usage.id
        await self.session.commit()
        return usage

    async def active_usage_id(self, machine: Machine) -> UUID | None:
        """What the machine currently advertises, read back from the database.

        The release is a bare UPDATE, so the ORM's copy of the row is stale
        afterwards. Selecting the column rather than the entity sidesteps the
        identity map and gives what is actually stored.
        """
        return await self.session.scalar(
            select(Machine.active_usage_id).where(Machine.id == machine.id)
        )

    async def clears(self) -> list[AuditLog]:
        """Every clear logged in this test, oldest first."""
        return list(
            (
                await self.session.scalars(
                    select(AuditLog)
                    .where(AuditLog.type == LogType.MACHINE_USAGE_CLEARED)
                    .order_by(AuditLog.time_created)
                )
            ).all()
        )

    async def reload(self, usage: MachineUsage) -> MachineUsage | None:
        """The usage as stored now, or None if it is gone.

        populate_existing, because the session already holds this row and
        would otherwise hand back its own copy without looking.
        """
        return await self.session.scalar(
            select(MachineUsage)
            .where(MachineUsage.id == usage.id)
            .execution_options(populate_existing=True)
        )


@pytest_asyncio.fixture
async def bay(session: AsyncSession, default_user: User) -> Bay:
    machine_type = MachineType(
        name="Prusa MK4", resource_slots=[], cost_per_hour=Decimal(0)
    )
    machines = [
        Machine(name="Apollo", type=machine_type),
        Machine(name="Artemis", type=machine_type),
    ]
    session.add_all([machine_type, *machines])
    await session.commit()
    return Bay(session, default_user.id, machines)


# --- when a print counts as finished ------------------------------------


def a_usage(**kwargs) -> MachineUsage:
    """An unsaved usage, for the pure-function tests below."""
    return MachineUsage(duration_seconds=3600, cost=COST, **kwargs)


def test_a_successful_print_finishes_at_the_end_of_its_booked_time():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)

    assert usage_finished_at(
        a_usage(time_started=started, failed=False)
    ) == datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


def test_a_failed_print_finishes_when_it_failed():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)
    died = datetime(2026, 12, 2, 9, 4, tzinfo=UTC)

    # Four minutes into a one-hour booking: the machine stopped being busy
    # then, not at ten o'clock.
    assert (
        usage_finished_at(a_usage(time_started=started, failed=True, failed_at=died))
        == died
    )


def test_a_failed_print_with_no_failure_time_falls_back_to_its_booked_end():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)

    # failed_at is nullable. Treating a missing one as the epoch would make
    # the print look finished the moment it was logged.
    assert usage_finished_at(
        a_usage(time_started=started, failed=True, failed_at=None)
    ) == datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


# --- what the action clears ---------------------------------------------


async def test_a_finished_print_is_cleared(bay: Bay, default_user: User):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    cleared = await clear_finished_machines(bay.session, default_user)

    assert cleared == ["Apollo"]
    assert await bay.active_usage_id(bay.first) is None
    assert print_job is not None


async def test_a_print_still_running_is_left_alone(bay: Bay, default_user: User):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(minutes=10), duration=timedelta(hours=6)
    )

    assert await clear_finished_machines(bay.session, default_user) == []
    assert await bay.active_usage_id(bay.first) == print_job.id


async def test_a_print_that_just_finished_is_cleared(bay: Bay, default_user: User):
    """No grace period: the volunteer chooses when to click, so the delay is theirs.

    A timer needed a cushion so a member walking back to collect their print
    still found the machine showing as theirs. A person deciding does not.
    """
    await bay.occupy(
        bay.first, started_ago=timedelta(hours=1), duration=timedelta(minutes=59)
    )

    assert await clear_finished_machines(bay.session, default_user) == ["Apollo"]


async def test_a_failed_print_is_cleared_from_when_it_failed(
    bay: Bay, default_user: User
):
    # A six-hour job that died twenty minutes in. Its booked end is hours
    # away, but the machine has been free since it failed.
    await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=timedelta(minutes=15),
    )

    assert await clear_finished_machines(bay.session, default_user) == ["Apollo"]
    assert await bay.active_usage_id(bay.first) is None


async def test_every_finished_machine_goes_in_one_action(
    bay: Bay, default_user: User
):
    """The point of the whole thing: a room of finished prints, one click."""
    await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    await bay.occupy(
        bay.second, started_ago=timedelta(hours=9), duration=timedelta(hours=8)
    )

    cleared = await clear_finished_machines(bay.session, default_user)

    assert sorted(cleared) == ["Apollo", "Artemis"]
    assert await bay.active_usage_id(bay.first) is None
    assert await bay.active_usage_id(bay.second) is None


async def test_a_running_machine_survives_its_neighbour_being_cleared(
    bay: Bay, default_user: User
):
    await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    running = await bay.occupy(
        bay.second, started_ago=timedelta(minutes=5), duration=timedelta(hours=4)
    )

    assert await clear_finished_machines(bay.session, default_user) == ["Apollo"]
    assert await bay.active_usage_id(bay.second) == running.id


async def test_an_idle_machine_is_not_touched(bay: Bay, default_user: User):
    assert await bay.active_usage_id(bay.first) is None

    assert await clear_finished_machines(bay.session, default_user) == []
    assert await bay.clears() == []


# --- what clearing must not touch ---------------------------------------


async def test_the_usage_survives_being_cleared(bay: Bay, default_user: User):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    await clear_finished_machines(bay.session, default_user)

    kept = await bay.reload(print_job)
    assert kept is not None, "a release is not a deletion"
    # Still the member's print, still on the charge sheet, still against the
    # machine it ran on.
    assert kept.user_id == bay.user_id
    assert kept.cost == COST
    assert kept.machine_id == bay.first.id


async def test_a_failure_is_not_erased_by_being_cleared(
    bay: Bay, default_user: User
):
    print_job = await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=timedelta(minutes=15),
    )

    await clear_finished_machines(bay.session, default_user)

    kept = await bay.reload(print_job)
    assert kept is not None
    # The member has already been emailed about this, and it is what earns
    # them their free reprint.
    assert kept.failed is True
    assert kept.failed_at is not None


# --- the audit trail ----------------------------------------------------


async def test_a_clear_is_logged_against_the_volunteer_who_did_it(
    bay: Bay, default_user: User
):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    await clear_finished_machines(bay.session, default_user)

    entries = await bay.clears()
    assert len(entries) == 1
    content = entries[0].content
    assert content["machine_usage_id"] == str(print_job.id)
    assert content["machine_id"] == str(bay.first.id)
    # A person did this, and the log says which one -- unlike the timer it
    # replaced, which had nobody to name.
    assert content["user_rcsid"] == default_user.RCSID
    # And says they were clearing the floor, not this machine.
    assert content["bulk"] is True


async def test_a_second_action_clears_nothing_and_logs_nothing(
    bay: Bay, default_user: User
):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    assert await clear_finished_machines(bay.session, default_user) == ["Apollo"]

    assert await clear_finished_machines(bay.session, default_user) == []

    assert len(await bay.clears()) == 1
    assert print_job is not None


async def test_a_usage_that_took_over_mid_action_is_not_released(
    bay: Bay, default_user: User, monkeypatch
):
    """The conditional UPDATE, at the one moment it matters.

    Two volunteers can click at the same time, and one machine's print can
    start between the read and the write. So the release is conditional on the
    machine still advertising the print the action decided about. This drops a
    fresh usage onto the machine in exactly that window, and the new print
    must survive it.

    Without the guard, clearing the floor would release a print that started
    seconds ago and tell the next member the machine is free while it runs.
    """
    await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    machine_id = bay.first.id
    user_id = bay.user_id
    raced: list[UUID] = []

    straight_through = bay.session.execute

    async def execute(statement, *args, **kwargs):
        # The only UPDATE here is the release itself. Slip a new usage in just
        # before it lands, from its own session, as another request would.
        if isinstance(statement, Update) and not raced:
            async with async_session() as other:
                newer = MachineUsage(
                    machine_id=machine_id,
                    user_id=user_id,
                    time_started=datetime.now(UTC),
                    duration_seconds=int(timedelta(hours=4).total_seconds()),
                    cost=COST,
                )
                other.add(newer)
                await other.flush()
                raced.append(newer.id)
                await other.execute(
                    update(Machine)
                    .where(Machine.id == machine_id)
                    .values(active_usage_id=newer.id)
                )
                await other.commit()
        return await straight_through(statement, *args, **kwargs)

    monkeypatch.setattr(bay.session, "execute", execute)

    cleared = await clear_finished_machines(bay.session, default_user)

    monkeypatch.undo()
    assert raced, "the race never happened, so this proves nothing"
    assert cleared == []
    # The machine is still running the print that took over.
    assert await bay.active_usage_id(bay.first) == raced[0]
    assert await bay.clears() == []


# --- what stays failable ------------------------------------------------


async def test_an_overnight_print_is_still_failable_in_the_morning(
    bay: Bay, default_user: User
):
    """The reason this is a volunteer's action and not a timer.

    A print that ended in the small hours still holds its machine, however
    long ago it finished, because nothing releases it until somebody decides
    to. So it is still on the fail form when a volunteer walks in and finds
    what it did -- and it stays there until they act, not until a clock says
    so.
    """
    overnight = await bay.occupy(
        bay.first, started_ago=timedelta(hours=11), duration=timedelta(hours=4)
    )

    assert bay.first.id in await get_failable_machines(bay.session, default_user)
    assert await bay.active_usage_id(bay.first) == overnight.id


async def test_clearing_the_floor_takes_machines_off_the_fail_form(
    bay: Bay, default_user: User
):
    """The other side of it: once cleared, there is nothing left to fail."""
    await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    assert bay.first.id in await get_failable_machines(bay.session, default_user)

    await clear_finished_machines(bay.session, default_user)

    assert await get_failable_machines(bay.session, default_user) == []


async def test_a_failed_print_is_never_on_the_fail_form(
    bay: Bay, default_user: User
):
    """Failing a print takes its machine off the form, cleared or not.

    A usage can only be failed once, so the machine goes whether or not
    anybody has got round to clearing it.
    """
    await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=timedelta(minutes=15),
    )

    assert await get_failable_machines(bay.session, default_user) == []

    await clear_finished_machines(bay.session, default_user)

    assert await get_failable_machines(bay.session, default_user) == []


async def test_a_disabled_machine_is_never_offered_for_failure(
    bay: Bay, default_user: User
):
    await bay.occupy(
        bay.first, started_ago=timedelta(minutes=10), duration=timedelta(hours=6)
    )
    bay.first.disabled = True
    await bay.session.commit()

    assert await get_failable_machines(bay.session, default_user) == []
