"""The free reprint rule.

A kind of machine can be set up to offer a free reprint: whoever creates the
machine type ticks the box and gives the limit, in whatever unit that type's
material is measured in. A type with no limit set offers nothing, and every
machine of that type offers nothing.

The limit sits on the type rather than on each machine because that is where
eligibility is already decided -- see unclaimed_failures below. A member whose
print failed on one Prusa may claim it on another, so the two had better cover
the same amount.

A reprint is free when all of these hold:

  * the kind of machine offers a free reprint, and the reprint is within its
    limit;
  * the reprint is on Forge material -- bring your own and there is nothing to
    waive, because the Forge was not charging for the material anyway;
  * the member has a print of theirs that failed on that kind of machine, was
    on Forge material, and has not already earned a free reprint;
  * the reprint is within TOLERANCE of that failed print's size, either way.
    A free reprint replaces the print that failed, so running something else
    entirely on the strength of a small failure is not what it is for.

One free reprint per failed print. The reprint is linked to the failure it
makes good, and that link is unique, so the same failure cannot be claimed
twice.

The member is not asked which failure they are claiming. Ticking the box is
the whole of it, and the most recent unclaimed failure that this reprint
actually matches is used, because the ordinary case is a print failing and
being run again.

Entitlements accumulate: two paid prints that failed are two failures, and
each can be made good once. What does not accumulate is a free reprint that
itself failed -- it was never paid for, so there is nothing to make good, and
that is where a run of them stops.

Not qualifying is not an error. The usage is logged and charged like any other
print, and the reason comes back with it, because whether a print counts is a
judgement the member could not have made from the form.
"""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from models.machine import Machine
from models.machine_usage import MachineUsage
from models.resource_usage_quantity import ResourceUsageQuantity

# Prefixes the reason a reprint was charged, so the member reads the outcome
# before the explanation.
CHARGED = "Charged as a normal print: "

# Said by the unique constraint on reprint_of_id, and only by it. The failure
# is chosen from the unclaimed ones a moment earlier, so reaching this means
# another submission took it in between.
ALREADY_CLAIMED = (
    "The failed print this would have claimed was just claimed by another "
    "submission. Nothing was logged -- submit again and the next failure will "
    "be used."
)

# How far a reprint may differ in size from the print it replaces, as a flat
# amount in the units the type's material is measured in -- grams on a
# filament printer. Exact equality would be unworkable: a reslice of the same
# model lands a little either side of the original, and a member should not
# lose the reprint over a gram.
#
# A flat amount rather than a percentage, because it is the rule a volunteer
# can apply in their head and a member can check at the machine. The cost is
# at the small end, where the band is wide relative to the print: a 2g
# failure covers a 12g reprint. That is accepted for the plainer rule.
TOLERANCE = Decimal("10")


def forge_material(
    quantities: list[ResourceUsageQuantity],
) -> tuple[Decimal, str]:
    """How much Forge material a print used, and the unit it is measured in.

    Personal material is left out rather than counted as zero, so a print made
    entirely of the member's own filament totals nothing here and fails the
    rule on that alone.

    The unit comes from the resources themselves and is only for wording the
    reason. It is empty when the Forge quantities disagree about their unit,
    which a type offering a single free reprint limit is not expected to do.
    """
    total = Decimal(0)
    units: set[str] = set()
    for quantity in quantities:
        if quantity.is_own_material or quantity.resource is None:
            continue
        total += quantity.amount
        units.add(quantity.resource.units.strip())

    return total, units.pop() if len(units) == 1 else ""


def amount(value: Decimal, unit: str) -> str:
    """A material amount for a message, with its unit when there is one."""
    return f"{value:.1f}{unit}" if unit else f"{value:.1f}"


def matches(used: Decimal, failed_used: Decimal) -> bool:
    """Whether a reprint of this size stands in for a failure of that size.

    The band is the same width whatever the print: a failure of 50 covers 40
    to 60, and one of 200 covers 190 to 210.
    """
    return abs(used - failed_used) <= TOLERANCE


def unclaimed_failures(user_id: UUID, machine: Machine):
    """The member's failed prints that can still earn a free reprint.

    Scoped to the machine's own type rather than the one machine, which is the
    same scope the limit itself is set at. A member whose print failed on one
    Prusa may well run it again on another, because the first is busy or has
    been taken out of service, and that should not cost them the reprint.
    Going wider than the type would let a failure on one kind of machine be
    made good in another's material, which is a different thing entirely.

    Failures that were themselves granted free are excluded. They were never
    paid for, so making one good again would turn a single paid print into an
    endless run of free ones -- the member is allowed one free reprint, and a
    free reprint that fails is where it stops.
    """
    claimed = select(MachineUsage.reprint_of_id).where(
        MachineUsage.reprint_of_id.is_not(None)
    )
    return (
        select(MachineUsage)
        .join(Machine, Machine.id == MachineUsage.machine_id)
        .where(MachineUsage.user_id == user_id)
        .where(Machine.type_id == machine.type_id)
        .where(MachineUsage.failed.is_(True))
        .where(MachineUsage.reprint_of_id.is_(None))
        .where(MachineUsage.id.not_in(claimed))
        .options(
            selectinload(MachineUsage.resources_used).selectinload(
                ResourceUsageQuantity.resource
            )
        )
        .order_by(
            MachineUsage.failed_at.desc().nullslast(),
            MachineUsage.time_started.desc(),
        )
    )


async def claim_free_reprint(
    session,
    user_id: UUID,
    machine: Machine,
    quantities: list[ResourceUsageQuantity],
) -> tuple[MachineUsage | None, str | None]:
    """Decide whether this reprint is free, and against which failed print.

    Returns (the failure being claimed, None) when the reprint is free, or
    (None, reason) when it is charged. The reason names the actual numbers, so
    the form can explain the charge instead of applying it silently.
    """
    limit = machine.type.free_reprint_limit
    if limit is None:
        return None, CHARGED + "this kind of machine doesn't offer a free reprint."

    used, unit = forge_material(quantities)
    if used <= 0:
        return None, (
            CHARGED + "a free reprint covers Forge material, and this print is "
            "on your own."
        )

    if used > limit:
        return None, (
            CHARGED + f"a free reprint on this kind of machine covers up to "
            f"{amount(limit, unit)}, and this print is {amount(used, unit)}."
        )

    candidates = (await session.scalars(unclaimed_failures(user_id, machine))).all()
    if not candidates:
        return None, (
            CHARGED + "you have no failed print left to claim. Either nothing "
            "of yours has failed on this kind of machine, or the failure has "
            "already had its free reprint."
        )

    # Newest first, so the failure claimed is the one the member most likely
    # means. A failure is skipped rather than refused outright when it was on
    # their own material -- it cost the Forge nothing, so there is nothing to
    # make good -- or when this reprint is the wrong size to stand in for it.
    # Either way an older failure of theirs may still qualify.
    #
    # The nearest in size among those that were on Forge material is kept, so
    # that a refusal over size can name a number the member can check their
    # own against rather than just saying no.
    nearest: tuple[Decimal, str] | None = None
    for candidate in candidates:
        failed_used, failed_unit = forge_material(candidate.resources_used)
        if failed_used <= 0:
            continue
        if failed_unit == unit and matches(used, failed_used):
            return candidate, None
        if nearest is None or abs(used - failed_used) < abs(used - nearest[0]):
            nearest = (failed_used, failed_unit)

    if nearest is None:
        return None, (
            CHARGED + "the prints of yours that failed were on your own "
            "material, which a free reprint doesn't cover."
        )

    # "still unclaimed" rather than just "nearest", because a member reading
    # this knows what they have had fail. Naming a small print as their
    # nearest when a matching one failed last week reads as the rule being
    # broken, when what actually happened is that the matching failure has
    # already had its free reprint. Saying so is the difference between a
    # refusal they can check and one they will bring to a volunteer.
    return None, (
        CHARGED + f"a free reprint replaces the print that failed, so it has "
        f"to be within {amount(TOLERANCE, unit)} of that print's size. The "
        f"nearest failed print of yours still unclaimed is {amount(*nearest)}, "
        f"and this one is {amount(used, unit)}. Any closer failure of yours "
        f"has already had its free reprint."
    )
