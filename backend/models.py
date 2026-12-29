from __future__ import annotations

import enum
from datetime import date, datetime, timezone

from sqlalchemy import (CheckConstraint, Date, DateTime, Enum, Float, ForeignKey, Index, String, create_engine, )
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

def utcnow() -> datetime:
    return datetime.now(timezone.utc)

class Base(DeclarativeBase):
    pass

class HabitType(str, enum.Enum):
    BINARY = "binary"
    QUANTITATIVE = "quantitative"

class HabitStatus(str, enum.Enum):
    ACTIVE = "active"
    PAUSED = "paused"

class FrequencyType(str, enum.Enum):
    DAILY = "daily"
    WEEKDAYS = "weekdays"
    TIMES_PER_WEEK = "times_per_week"

class Habit(Base):

    __tablename__ = "habit"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[HabitType] = mapped_column(Enum(HabitType))
    unit: Mapped[str | None] = mapped_column(String(30))
    status: Mapped[HabitStatus] = mapped_column(Enum(HabitStatus), default=HabitStatus.ACTIVE)
    created_date: Mapped[date] = mapped_column(Date)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    schedules: Mapped[list[ScheduleVersion]] = relationship(
        back_populates="habit", order_by="ScheduleVersion.effective_from"
    )

    check_ins: Mapped[list[CheckIn]] = relationship(back_populates="habit")

    pauses: Mapped[list[Pause]] = relationship(
        back_populates="habit", order_by="Pause.start_date"
    )

class ScheduleVersion(Base):
    __tablename__ ="schedule_version"
    __table_args__ = (
        CheckConstraint(
            "effective_to IS NULL OR effective_to >= effective_from",
            name = "ck_schedule_dates",
        ),
        CheckConstraint(
            "times_per_week IS NULL OR times_per_week BETWEEN 1 AND 7",
            name= "ck_schedule_times_per_week",
        ),
        Index("ix_schedule_habit_from", "habit_id", "effective_from"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    habit_id: Mapped[int] = mapped_column(ForeignKey("habit.id"))
    frequency_type: Mapped[FrequencyType] = mapped_column(Enum(FrequencyType))
    weekdays: Mapped[str | None] = mapped_column(String(20))
    times_per_week: Mapped[int | None]
    target_value: Mapped[float | None] = mapped_column(Float)
    effective_from: Mapped[date] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date)

    habit: Mapped[Habit] = relationship(back_populates="schedules")


class CheckIn(Base):
    __tablename__ = "check_in"
    __table_args__ = (Index("ix_checkin_habit_date", "habit_id", "local_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    habit_id: Mapped[int] = mapped_column(ForeignKey("habit.id"))
    local_date: Mapped[date] = mapped_column(Date)  # ngày nghiệp vụ (UTC+7)
    value: Mapped[float] = mapped_column(Float, default=1.0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    note: Mapped[str | None] = mapped_column(String(255))

    habit: Mapped[Habit] = relationship(back_populates="check_ins")

class Pause(Base):
    __tablename__ = "pause"
    __table_args__ = (
        CheckConstraint(
            "end_date IS NULL OR end_date >= start_date", name="ck_pause_dates"
        ),
        Index("ix_pause_habit_start", "habit_id", "start_date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    habit_id: Mapped[int] = mapped_column(ForeignKey("habit.id"))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)

    habit: Mapped[Habit] = relationship(back_populates="pauses")


if __name__ == "__main__":
    engine = create_engine("sqlite:///habits.db", echo=True)
    Base.metadata.create_all(engine)
    print("Create habits.db tables:", list(Base.metadata.tables))