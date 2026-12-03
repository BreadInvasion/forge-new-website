"""Tests for the free reprint rule.

These exercise claim_free_reprint directly rather than through the usage
endpoint. The rule is where the decisions live, and calling it straight means
a test can set up a failed print and ask the one question that matters --
free, or charged, and why -- without first satisfying semesters, permissions
and machine availability.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID

import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.free_reprint import TOLERANCE, claim_free_reprint, forge_material
from models import User
from models.machine import Machine
from models.machine_type import MachineType
from models.machine_usage import MachineUsage
from models.resource import Resource
from models.resource_slot import ResourceSlot
from models.resource_usage_quantity import ResourceUsageQuantity
from schemas.enums import GenderStatsType, PronounType

# What the machine type in these tests offers. Round, and well clear of the
# sizes used below, so a test that means to fail on size does not also trip
# over the limit.
LIMIT = Decimal("100")


class Forge:
    """A machine type offering a free reprint, with two machines of it.

    Two machines because eligibility is scoped to the type: a print that
    failed on one has to be claimable on the other, and only a second machine
    can show that.
    """

    def __init__(
        self,
        session: AsyncSession,
        user_id: UUID,
        resource: Resource,
        type_id: UUID,
        first: UUID,
        second: UUID,
    ):
        self.session = session
        self.user_id = user_id
        self.resource = resource
        self.type_id = type_id
        self.first = first
        self.second = second

    def qty(self, amount, own: bool = False) -> ResourceUsageQuantity:
        """Material used by one print: Forge material unless `own` is set."""
        return ResourceUsageQuantity(
            resource=self.resource,
            is_own_material=own,
            amount=Decimal(str(amount)),
            cpu_at_usage=self.resource.cost,
        )

    async def machine(self, machine_id: UUID) -> Machine:
        """A machine with its type loaded, as the usage endpoint fetches it."""
        machine = await self.session.scalar(
            select(Machine)
            .where(Machine.id == machine_id)
            .options(selectinload(Machine.type))
        )
        assert machine is not None
        return machine

    async def fail(self, machine_id: UUID, amount, own: bool = False) -> MachineUsage:
        """A print of the member's that failed on this machine."""
        usage = MachineUsage(
            machine_id=machine_id,
            user_id=self.user_id,
            duration_seconds=60,
            cost=Decimal(0),
            failed=True,
            failed_at=datetime.now(UTC),
            resources_used=[self.qty(amount, own)],
        )
        self.session.add(usage)
        await self.session.commit()
        return usage

    async def claim(self, machine_id: UUID, amount, own: bool = False):
        """Ask the rule whether a reprint of this size is free."""
        return await claim_free_reprint(
            self.session,
            self.user_id,
            await self.machine(machine_id),
            [self.qty(amount, own)],
        )

    async def take(self, machine_id: UUID, failure: MachineUsage, amount) -> MachineUsage:
        """Log the free reprint, spending the failure it is granted against."""
        usage = MachineUsage(
            machine_id=machine_id,
            user_id=self.user_id,
            duration_seconds=60,
            cost=Decimal(0),
            is_reprint=True,
            reprint_of_id=failure.id,
            resources_used=[self.qty(amount)],
        )
        self.session.add(usage)
        await self.session.commit()
        return usage

    async def set_limit(self, limit) -> None:
        machine_type = await self.session.get(MachineType, self.type_id)
        assert machine_type is not None
        machine_type.free_reprint_limit = limit
        await self.session.commit()


@pytest_asyncio.fixture
async def forge(session: AsyncSession, default_user: User) -> Forge:
    resource = Resource(name="PLA", units="g", cost=Decimal("0.05"))
    slot = ResourceSlot(
        db_name="filament",
        display_name="Filament",
        valid_resources=[resource],
        allow_own_material=True,
        allow_empty=False,
    )
    machine_type = MachineType(
        name="Prusa MK4",
        resource_slots=[slot],
        cost_per_hour=Decimal(0),
        free_reprint_limit=LIMIT,
    )
    first = Machine(name="Apollo", type=machine_type)
    second = Machine(name="Artemis", type=machine_type)
    session.add_all([resource, slot, machine_type, first, second])
    await session.commit()
    return Forge(
        session, default_user.id, resource, machine_type.id, first.id, second.id
    )


# --- what the machine type offers ---------------------------------------


async def test_a_type_with_no_limit_offers_nothing(forge: Forge):
    await forge.set_limit(None)
    await forge.fail(forge.first, 50)

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "this kind of machine doesn't offer a free reprint" in reason


async def test_a_reprint_over_the_type_limit_is_charged(forge: Forge):
    await forge.fail(forge.first, 150)

    claimed, reason = await forge.claim(forge.first, 150)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "covers up to 100.0g" in reason
    assert "150.0g" in reason


# --- forge material versus the member's own -----------------------------


async def test_a_reprint_on_personal_material_is_charged(forge: Forge):
    await forge.fail(forge.first, 50)

    claimed, reason = await forge.claim(forge.first, 50, own=True)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "this print is on your own" in reason


async def test_a_failure_on_personal_material_is_skipped(forge: Forge):
    await forge.fail(forge.first, 50, own=True)

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "were on your own material" in reason


def test_forge_material_leaves_personal_material_out(forge: Forge):
    total, unit = forge_material([forge.qty(30), forge.qty(70, own=True)])

    assert total == Decimal(30)
    assert unit == "g"


# --- there has to be a failure to claim ---------------------------------


async def test_nothing_failed_means_nothing_to_claim(forge: Forge):
    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "no failed print left to claim" in reason


async def test_a_matching_failure_is_free(forge: Forge):
    failure = await forge.fail(forge.first, 50)

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is not None
    assert claimed.id == failure.id
    assert reason is None


# --- the size has to match ----------------------------------------------


@pytest.mark.parametrize("size", [50, 54, 46, 60, 40])
async def test_a_reprint_within_tolerance_is_free(forge: Forge, size):
    """50g covers 40g to 60g inclusive, both edges included."""
    failure = await forge.fail(forge.first, 50)

    claimed, _ = await forge.claim(forge.first, size)

    assert claimed is not None
    assert claimed.id == failure.id


@pytest.mark.parametrize("size", [61, 39, 20, 95])
async def test_a_reprint_outside_tolerance_is_charged(forge: Forge, size):
    await forge.fail(forge.first, 50)

    claimed, reason = await forge.claim(forge.first, size)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "within 10.0g" in reason
    # The refusal names both numbers, so the member can see what went wrong
    # rather than only that something did.
    assert "50.0g" in reason
    assert f"{Decimal(size):.1f}g" in reason


@pytest.mark.parametrize("failed,reprint", [(10, 20), (50, 60), (90, 100)])
async def test_the_band_is_the_same_width_whatever_the_print(
    forge: Forge, failed, reprint
):
    """A flat tolerance, not a proportion: 10 either way at any size."""
    await forge.fail(forge.first, failed)

    claimed, _ = await forge.claim(forge.first, reprint)

    assert claimed is not None


@pytest.mark.parametrize("failed,reprint", [(10, 21), (50, 61), (90, 101)])
async def test_one_unit_past_the_band_is_charged(forge: Forge, failed, reprint):
    await forge.fail(forge.first, failed)

    claimed, reason = await forge.claim(forge.first, reprint)

    assert claimed is None
    assert reason is not None  # a charge is always explained


async def test_the_matching_failure_is_preferred_over_the_newest(forge: Forge):
    """Newest first is the tie-break, not the rule."""
    old_and_matching = await forge.fail(forge.first, 50)
    old_and_matching.failed_at = datetime.now(UTC) - timedelta(hours=1)
    await forge.session.commit()
    await forge.fail(forge.second, 10)

    claimed, _ = await forge.claim(forge.first, 50)

    assert claimed is not None
    assert claimed.id == old_and_matching.id


# --- scope: the type, not the one machine -------------------------------


async def test_a_failure_is_claimable_on_a_sibling_machine(forge: Forge):
    """The first machine may be busy or out of service by the time they retry."""
    failure = await forge.fail(forge.first, 50)

    claimed, _ = await forge.claim(forge.second, 50)

    assert claimed is not None
    assert claimed.id == failure.id


async def test_a_failure_on_another_type_is_not_claimable(
    forge: Forge, session: AsyncSession
):
    other_type = MachineType(name="Form 3", resource_slots=[], cost_per_hour=Decimal(0))
    other_machine = Machine(name="Poseidon", type=other_type)
    session.add_all([other_type, other_machine])
    await session.commit()
    await forge.fail(other_machine.id, 50)

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "no failed print left to claim" in reason


# --- one claim per failure, and what stacks -----------------------------


async def test_a_failure_cannot_be_claimed_twice(forge: Forge):
    failure = await forge.fail(forge.first, 50)
    await forge.take(forge.first, failure, 50)

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "no failed print left to claim" in reason


async def test_paid_failures_do_not_share_one_reprint(forge: Forge):
    """Two paid prints that failed are two failures, each claimable once."""
    first_failure = await forge.fail(forge.first, 50)
    second_failure = await forge.fail(forge.second, 50)

    await forge.take(forge.first, first_failure, 50)
    claimed, _ = await forge.claim(forge.first, 50)

    assert claimed is not None
    assert claimed.id == second_failure.id


async def test_a_free_reprint_that_failed_earns_nothing(forge: Forge):
    """Where a run of free reprints stops: it was never paid for."""
    failure = await forge.fail(forge.first, 50)
    reprint = await forge.take(forge.first, failure, 50)
    reprint.failed = True
    reprint.failed_at = datetime.now(UTC)
    await forge.session.commit()

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "no failed print left to claim" in reason


async def test_a_paid_reprint_that_failed_can_be_claimed(forge: Forge):
    """It was charged for, so it is a failure like any other."""
    paid_reprint = MachineUsage(
        machine_id=forge.first,
        user_id=forge.user_id,
        duration_seconds=60,
        cost=Decimal("2.50"),
        is_reprint=True,
        resources_used=[forge.qty(50)],
        failed=True,
        failed_at=datetime.now(UTC),
    )
    forge.session.add(paid_reprint)
    await forge.session.commit()

    claimed, _ = await forge.claim(forge.first, 50)

    assert claimed is not None
    assert claimed.id == paid_reprint.id


async def test_another_members_failure_is_not_claimable(
    forge: Forge, session: AsyncSession
):
    stranger = User(
        is_rpi_staff=False,
        RCSID="nobody",
        RIN="111111111",
        first_name="Someone",
        last_name="Else",
        major=None,
        gender_identity=GenderStatsType.NOTDISCLOSED,
        pronouns=PronounType.NOT_SHOWN,
        hashed_password="x",
        is_email_verified=True,
        is_graduating=False,
    )
    session.add(stranger)
    await session.commit()
    session.add(
        MachineUsage(
            machine_id=forge.first,
            user_id=stranger.id,
            duration_seconds=60,
            cost=Decimal(0),
            failed=True,
            failed_at=datetime.now(UTC),
            resources_used=[forge.qty(50)],
        )
    )
    await session.commit()

    claimed, reason = await forge.claim(forge.first, 50)

    assert claimed is None
    assert reason is not None  # a charge is always explained
    assert "no failed print left to claim" in reason


# --- the figure the form is told is the figure applied ------------------


def test_the_tolerance_is_ten_units():
    """The usage form shows this number, so a change here is member-visible."""
    assert TOLERANCE == Decimal("10")
