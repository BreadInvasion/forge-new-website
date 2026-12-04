from decimal import Decimal
from sqlalchemy import DECIMAL, DateTime, ForeignKey, Index, func
from .base import Base

from datetime import datetime
from typing import TYPE_CHECKING, Optional
from uuid import uuid4, UUID

from sqlalchemy import UUID as DB_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

if TYPE_CHECKING:
    from .machine import Machine
    from .semester import Semester
    from .user import User
    from .resource_usage_quantity import ResourceUsageQuantity


class MachineUsage(Base):
    __tablename__ = "machine_usages"
    __table_args__ = (Index("ix_machine_usages_user_id_time_started", "user_id", "time_started"),)

    id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), primary_key=True, default=uuid4
    )

    machine_id: Mapped[UUID] = mapped_column(
        ForeignKey("machines.id", name="machine_usages_machine_id_fkey")
    )
    machine: Mapped["Machine"] = relationship(
        back_populates="active_usage", foreign_keys=[machine_id]
    )

    semester_id: Mapped[Optional[UUID]] = mapped_column(ForeignKey("semesters.id"))
    semester: Mapped[Optional["Semester"]] = relationship()

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", name="fk_used_by"))
    user: Mapped["User"] = relationship(foreign_keys=[user_id])

    time_started: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    duration_seconds: Mapped[int]

    # Did usage fail?
    failed: Mapped[bool] = mapped_column(default=False)
    # Timezone-aware, so it serialises with an offset and clients read it as
    # the instant it was, not as their own local time. time_started beside it
    # has always been timestamptz, so the two now agree.
    failed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))

    # The member ticked the reprint box. Set whether or not the reprint turned
    # out to be free, so it says what they claimed, not what they got.
    is_reprint: Mapped[bool] = mapped_column(default=False, server_default="false")

    # The failed print this reprint was granted free against. Set only when the
    # free reprint was actually given, and unique, so a failure can be made
    # good exactly once: one free reprint per failed print, enforced by the
    # database rather than by whoever gets there first.
    reprint_of_id: Mapped[Optional[UUID]] = mapped_column(
        ForeignKey("machine_usages.id", name="fk_reprint_of"),
        nullable=True,
        unique=True,
    )
    reprint_of: Mapped[Optional["MachineUsage"]] = relationship(
        remote_side="MachineUsage.id", foreign_keys=[reprint_of_id]
    )

    cost: Mapped[Decimal] = mapped_column(DECIMAL(precision=10, scale=5))

    resources_used: Mapped[list["ResourceUsageQuantity"]] = relationship(
        back_populates="machine_usage", cascade="all, delete"
    )
