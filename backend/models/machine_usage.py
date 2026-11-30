from decimal import Decimal
from sqlalchemy import DECIMAL, DateTime, ForeignKey, func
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

    id: Mapped[UUID] = mapped_column(
        DB_UUID(as_uuid=True), primary_key=True, default=uuid4
    )

    machine_id: Mapped[UUID] = mapped_column(ForeignKey("machines.id"))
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
    failed_at: Mapped[Optional[datetime]]

    is_reprint: Mapped[bool] = mapped_column(default=False, server_default="false")

    # The failed usage this reprint claims. Unique, so one failure can only ever
    # buy one free reprint. Set by the server after checking the caller owns an
    # unclaimed failure -- never taken from the request.
    reprint_of_id: Mapped[Optional[UUID]] = mapped_column(
        DB_UUID(as_uuid=True),
        ForeignKey("machine_usages.id", name="fk_reprint_of"),
        unique=True,
        default=None,
    )

    cost: Mapped[Decimal] = mapped_column(DECIMAL(precision=10, scale=5))

    resources_used: Mapped[list["ResourceUsageQuantity"]] = relationship(
        back_populates="machine_usage", cascade="all, delete"
    )
