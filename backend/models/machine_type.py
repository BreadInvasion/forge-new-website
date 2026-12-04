from decimal import Decimal
from typing import TYPE_CHECKING, Optional
from .base import Base

from uuid import uuid4, UUID

from sqlalchemy import CheckConstraint, DECIMAL, UUID as DB_UUID, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

if TYPE_CHECKING:
    from .resource_slot import ResourceSlot


class MachineTypeSlotAssociation(Base):
    __tablename__ = "machine_type_slot_associations"

    machine_type_id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), ForeignKey("machine_types.id"), primary_key=True
    )
    resource_slot_id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), ForeignKey("resource_slots.id"), primary_key=True
    )


class MachineType(Base):
    __tablename__ = "machine_types"
    __table_args__ = (CheckConstraint("NOT (manual_hourly AND manual_materials)", name="check_manual_billing_mode"),)

    id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), primary_key=True, default=uuid4
    )

    name: Mapped[str] = mapped_column(unique=True)

    resource_slots: Mapped[list["ResourceSlot"]] = relationship(
        secondary="machine_type_slot_associations"
    )

    # How much to charge (in dollars per hour) when using this machine,
    # regardless of inputs.
    cost_per_hour: Mapped[Decimal] = mapped_column(DECIMAL(precision=10, scale=5), server_default="0")
    manual_hourly: Mapped[bool] = mapped_column(default=False, server_default="false")
    manual_materials: Mapped[bool] = mapped_column(default=False, server_default="false")

    # How much material a free reprint may use on machines of this type, in
    # the units of the type's own resources -- grams on a filament printer,
    # the same unit the member enters on the usage form.
    #
    # It belongs to the type rather than to each machine because eligibility
    # is already decided per type: a print that failed on one Prusa can be
    # claimed on another. A limit per machine would have let two machines a
    # member may freely choose between cover different amounts.
    #
    # NULL means this kind of machine grants no free reprints, which is the
    # default: a new type offers nothing until somebody says what it offers.
    free_reprint_limit: Mapped[Optional[Decimal]] = mapped_column(
        DECIMAL(precision=15, scale=5), nullable=True, default=None
    )
