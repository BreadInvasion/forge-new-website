"""Tests for the machine auto-clear sweep.

The sweep's whole job is deciding when a machine has sat long enough to be
released, so these tests work by placing a usage at a known distance from now
and asking the sweep what it does. They call sweep_finished_machines directly
rather than running auto_clear_loop: the loop only adds "forever, and don't die
on an error", and a test that waited for SWEEP_INTERVAL would cost a minute to
prove something the sweep itself already settles.

The other thing being pinned down here is what the sweep must *not* touch. A
release is not a deletion -- the usage stays on the member's history and on the
charge sheet -- so several of these check the usage row is still intact
afterwards.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID

import pytest_asyncio
from sqlalchemy import Update, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from core.session import async_session

from api.auto_clear import (
    AUTO_CLEAR_AFTER,
    sweep_finished_machines,
    usage_finished_at,
)
from models import User
from models.audit_log import AuditLog
from models.machine import Machine
from models.machine_type import MachineType
from models.machine_usage import MachineUsage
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

        started_ago and duration together put the usage's end wherever the test
        needs it: started_ago=2h with duration=1h finished an hour ago.
        failed_ago, when given, marks it failed at that distance instead, which
        is what the sweep should time a failed print from.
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

        The sweep releases with a bare UPDATE, so the ORM's copy of the row is
        stale afterwards. Selecting the column rather than the entity sidesteps
        the identity map and gives what is actually stored.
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


# --- when a usage counts as finished ------------------------------------


def usage(**kwargs) -> MachineUsage:
    """An unsaved usage, for the pure-function tests below."""
    return MachineUsage(duration_seconds=3600, cost=COST, **kwargs)


def test_a_successful_usage_finishes_at_the_end_of_its_booked_time():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)

    assert usage_finished_at(
        usage(time_started=started, failed=False)
    ) == datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


def test_a_failed_usage_finishes_when_it_failed():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)
    died = datetime(2026, 12, 2, 9, 4, tzinfo=UTC)

    # Four minutes into a one-hour booking: the machine stopped being busy
    # then, not at ten o'clock.
    assert (
        usage_finished_at(usage(time_started=started, failed=True, failed_at=died))
        == died
    )


def test_a_failed_usage_with_no_failure_time_falls_back_to_its_booked_end():
    started = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)

    # failed_at is nullable. Treating a missing one as the epoch would clear
    # the machine the moment the sweep next ran, mid-print.
    assert usage_finished_at(
        usage(time_started=started, failed=True, failed_at=None)
    ) == datetime(2026, 12, 2, 10, 0, tzinfo=UTC)


# --- what the sweep releases --------------------------------------------


async def test_a_machine_left_long_enough_is_released(bay: Bay):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    cleared = await sweep_finished_machines(bay.session)

    assert cleared == [("Apollo", str(print_job.id))]
    assert await bay.active_usage_id(bay.first) is None


async def test_a_machine_still_printing_is_left_alone(bay: Bay):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(minutes=10), duration=timedelta(hours=6)
    )

    assert await sweep_finished_machines(bay.session) == []
    assert await bay.active_usage_id(bay.first) == print_job.id


async def test_a_machine_just_inside_the_window_is_left_alone(bay: Bay):
    # Finished, but not long enough ago: someone coming back for their print
    # should still find the machine showing as theirs.
    print_job = await bay.occupy(
        bay.first,
        started_ago=timedelta(hours=1) + AUTO_CLEAR_AFTER - timedelta(minutes=1),
        duration=timedelta(hours=1),
    )

    assert await sweep_finished_machines(bay.session) == []
    assert await bay.active_usage_id(bay.first) == print_job.id


async def test_an_idle_machine_is_not_swept(bay: Bay):
    assert await bay.active_usage_id(bay.first) is None

    assert await sweep_finished_machines(bay.session) == []

    assert await bay.clears() == []


async def test_a_failed_print_is_released_from_when_it_failed(bay: Bay):
    # A six-hour job that died twenty minutes in. Its booked end is hours
    # away, but the machine has been free since it failed.
    print_job = await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=AUTO_CLEAR_AFTER + timedelta(minutes=1),
    )

    cleared = await sweep_finished_machines(bay.session)

    assert cleared == [("Apollo", str(print_job.id))]
    assert await bay.active_usage_id(bay.first) is None


async def test_a_print_that_failed_moments_ago_keeps_its_machine(bay: Bay):
    # The volunteer who just failed it may still be standing there.
    print_job = await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=timedelta(minutes=1),
    )

    assert await sweep_finished_machines(bay.session) == []
    assert await bay.active_usage_id(bay.first) == print_job.id


async def test_every_overdue_machine_is_released_in_one_sweep(bay: Bay):
    first = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    second = await bay.occupy(
        bay.second, started_ago=timedelta(hours=9), duration=timedelta(hours=8)
    )

    cleared = await sweep_finished_machines(bay.session)

    assert sorted(cleared) == sorted(
        [("Apollo", str(first.id)), ("Artemis", str(second.id))]
    )
    assert await bay.active_usage_id(bay.first) is None
    assert await bay.active_usage_id(bay.second) is None


# --- what the sweep must not touch --------------------------------------


async def test_the_usage_survives_being_cleared(bay: Bay):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    await sweep_finished_machines(bay.session)

    kept = await bay.reload(print_job)
    assert kept is not None, "a release is not a deletion"
    # Still the member's print, still on the charge sheet, still against the
    # machine it ran on.
    assert kept.user_id == bay.user_id
    assert kept.cost == COST
    assert kept.machine_id == bay.first.id


async def test_a_failure_is_not_erased_by_being_cleared(bay: Bay):
    print_job = await bay.occupy(
        bay.first,
        started_ago=timedelta(minutes=20),
        duration=timedelta(hours=6),
        failed_ago=AUTO_CLEAR_AFTER + timedelta(minutes=1),
    )

    await sweep_finished_machines(bay.session)

    kept = await bay.reload(print_job)
    assert kept is not None
    # The member has already been emailed about this, and it is what earns
    # them their free reprint.
    assert kept.failed is True
    assert kept.failed_at is not None


# --- the audit trail ----------------------------------------------------


async def test_a_release_is_logged_as_nobody_s_doing(bay: Bay):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    await sweep_finished_machines(bay.session)

    entries = await bay.clears()
    assert len(entries) == 1
    content = entries[0].content
    assert content["machine_usage_id"] == str(print_job.id)
    assert content["machine_id"] == str(bay.first.id)
    # Reading the log should never need a guess about who acted.
    assert content["automatic"] is True
    assert content["user_rcsid"] is None
    assert content["failed"] is False


async def test_a_second_sweep_releases_nothing_and_logs_nothing(bay: Bay):
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    assert len(await sweep_finished_machines(bay.session)) == 1

    assert await sweep_finished_machines(bay.session) == []

    assert len(await bay.clears()) == 1


async def test_a_machine_a_volunteer_already_cleared_is_not_swept(bay: Bay):
    """An overdue usage on a machine nobody is advertising is simply not seen.

    The sweep only looks at machines that still point at a usage, so a
    volunteer who got there first takes the machine out of its reach
    altogether -- no second release, and no second entry in the log.
    """
    print_job = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )

    bay.first.active_usage_id = None
    await bay.session.commit()

    assert await sweep_finished_machines(bay.session) == []
    assert await bay.clears() == []
    # Still the member's print, just no longer tying up the machine.
    assert await bay.reload(print_job) is not None


async def test_a_usage_that_took_over_mid_sweep_is_not_released(bay: Bay, monkeypatch):
    """The conditional UPDATE, at the one moment it matters.

    Two uvicorn workers sweep independently, and a volunteer can clear and
    re-let a machine while a sweep is mid-flight. So the release is conditional
    on the machine still advertising the usage the sweep decided about. This
    drops a fresh usage onto the machine between the sweep's read and its
    write -- the only window where the condition does any work -- and the new
    print must survive it.

    Without the guard the sweep would release a print that started seconds ago
    and tell the next member the machine is free while it is running.
    """
    overdue = await bay.occupy(
        bay.first, started_ago=timedelta(hours=2), duration=timedelta(hours=1)
    )
    machine_id = bay.first.id
    user_id = bay.user_id
    raced: list[UUID] = []

    straight_through = bay.session.execute

    async def execute(statement, *args, **kwargs):
        # The sweep's only UPDATE is the release itself. Slip a new usage in
        # just before it lands, from its own session, as another worker or a
        # volunteer's request would.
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

    cleared = await sweep_finished_machines(bay.session)

    monkeypatch.undo()
    assert raced, "the race never happened, so this proves nothing"
    assert cleared == []
    # The machine is still running the print that took over, not released.
    assert await bay.active_usage_id(bay.first) == raced[0]
    # And nothing was logged, because nothing was released.
    assert await bay.clears() == []
    assert await bay.reload(overdue) is not None
