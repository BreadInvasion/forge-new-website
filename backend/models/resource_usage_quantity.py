from decimal import Decimal
from .base import Base

from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import DECIMAL, ForeignKey, UUID as DB_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

if TYPE_CHECKING:
    from .machine_usage import MachineUsage
    from .resource import Resource
    from .resource_slot import ResourceSlot


class ResourceUsageQuantity(Base):
    """How much of a resource was used, and its cost at the time, during a specific machine usage."""

    __tablename__ = "resource_usage_quantities"

    machine_usage_id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), ForeignKey("machine_usages.id"), primary_key=True
    )
    line_id: Mapped[UUID] = mapped_column(default=uuid4, primary_key=True)
    machine_usage: Mapped["MachineUsage"] = relationship(
        back_populates="resources_used", foreign_keys=[machine_usage_id], uselist=False
    )

    # Declared to match the database, which has cascaded here since
    # 2026102705_remove_brand_and_color; see ResourceSlotAssociation for why
    # the models have to say so.
    #
    # Worth knowing what it means on this table, though, because this is
    # billing history rather than a join: deleting a resource deletes the
    # record of every usage that consumed it. The stored MachineUsage.cost
    # survives, so nobody's balance moves, but what the print was made of and
    # what it cost per unit at the time do not -- and free_reprint sizes a
    # past failure from exactly these rows, so a member can quietly lose a
    # reprint they had earned. The delete endpoint guards against a resource
    # still attached to a slot; it does not guard against one with history.
    resource_id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True),
        ForeignKey("resources.id", onupdate="CASCADE", ondelete="CASCADE"),
    )
    resource: Mapped["Resource"] = relationship()

    is_own_material: Mapped[bool]

    amount: Mapped[Decimal] = mapped_column(DECIMAL(precision=15, scale=5))
    # Cost per unit at time of usage
    cpu_at_usage: Mapped[Decimal] = mapped_column(DECIMAL(precision=10, scale=5))
