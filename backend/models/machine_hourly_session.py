from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import DECIMAL, DateTime, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Base
from .user import User


class MachineHourlySession(Base):
    __tablename__ = "machine_hourly_sessions"

    machine_id: Mapped[UUID] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    id: Mapped[UUID] = mapped_column(default=uuid4, unique=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    user: Mapped[User] = relationship()
    semester_id: Mapped[UUID | None] = mapped_column(ForeignKey("semesters.id", ondelete="SET NULL"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    rate: Mapped[Decimal] = mapped_column(DECIMAL(precision=10, scale=5))
    material_billing: Mapped[bool] = mapped_column(default=False, server_default="false")
