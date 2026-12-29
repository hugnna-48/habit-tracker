from datetime import date, datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from models import FrequencyType, HabitStatus, HabitType


def check_target(habit_type: HabitType, target_value: float | None) -> None:
    """Định lượng cần target_value > 0, nhị phân thì để trống."""
    if habit_type == HabitType.QUANTITATIVE and target_value is None:
        raise ValueError("Thói quen định lượng cần target_value > 0")
    if habit_type == HabitType.BINARY and target_value is not None:
        raise ValueError("Thói quen nhị phân không có target_value")


# ---------- Dữ liệu vào ----------


class ScheduleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    frequency_type: FrequencyType
    weekdays: list[int] | None = None  # 1 = thứ Hai ... 7 = Chủ nhật
    times_per_week: int | None = None
    target_value: float | None = None

    @model_validator(mode="after")
    def check_frequency(self) -> Self:
        if self.frequency_type == FrequencyType.DAILY:
            if self.weekdays is not None or self.times_per_week is not None:
                raise ValueError("daily: weekdays và times_per_week phải để trống")
        elif self.frequency_type == FrequencyType.WEEKDAYS:
            if not self.weekdays:
                raise ValueError("weekdays: cần ít nhất 1 thứ")
            if any(d < 1 or d > 7 for d in self.weekdays):
                raise ValueError("weekdays: mỗi giá trị phải từ 1 đến 7")
            if len(set(self.weekdays)) != len(self.weekdays):
                raise ValueError("weekdays: không được trùng")
            if self.times_per_week is not None:
                raise ValueError("weekdays: times_per_week phải để trống")
        else:  # TIMES_PER_WEEK
            if self.times_per_week is None or not 1 <= self.times_per_week <= 7:
                raise ValueError("times_per_week: phải từ 1 đến 7")
            if self.weekdays is not None:
                raise ValueError("times_per_week: weekdays phải để trống")
        if self.target_value is not None and self.target_value <= 0:
            raise ValueError("target_value phải > 0")
        return self


class HabitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    type: HabitType
    unit: str | None = Field(default=None, max_length=30)
    created_date: date | None = None  # bỏ trống = hôm nay (UTC+7)
    schedule: ScheduleIn

    @model_validator(mode="after")
    def check_type_rules(self) -> Self:
        if self.type == HabitType.QUANTITATIVE and not self.unit:
            raise ValueError("Thói quen định lượng cần unit")
        if self.type == HabitType.BINARY and self.unit is not None:
            raise ValueError("Thói quen nhị phân không có unit")
        check_target(self.type, self.schedule.target_value)
        return self


class HabitUpdate(BaseModel):
    """Chỉ sửa thông tin. Không có type và không có lịch (đổi lịch dùng PUT /schedule)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=120)
    unit: str | None = Field(default=None, max_length=30)
    created_date: date | None = None

    @model_validator(mode="after")
    def non_null_fields(self) -> Self:
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name không được null")
        if "created_date" in self.model_fields_set and self.created_date is None:
            raise ValueError("created_date không được null")
        return self


class PauseCreate(BaseModel):
    """Tùy chọn ngày bắt đầu tạm dừng; bỏ trống = hôm nay (UTC+7)."""

    model_config = ConfigDict(extra="forbid")

    start_date: date | None = None


# ---------- Dữ liệu ra ----------


class ScheduleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    frequency_type: FrequencyType
    weekdays: list[int] | None
    times_per_week: int | None
    target_value: float | None
    effective_from: date
    effective_to: date | None

    @field_validator("weekdays", mode="before")
    @classmethod
    def split_weekdays(cls, v):
        # DB lưu "1,3,5"; API trả [1, 3, 5]
        if isinstance(v, str):
            return [int(x) for x in v.split(",")]
        return v


class PauseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    start_date: date
    end_date: date | None


class HabitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: HabitType
    unit: str | None
    status: HabitStatus
    created_date: date
    paused_since: date | None = None  # ngày bắt đầu kỳ tạm dừng đang mở (nếu có)
    schedule: ScheduleOut | None = None  # lịch hiện tại
    current_streak: int = 0
    best_streak: int = 0
    streak_unit: str = "day"


class HabitDetail(HabitOut):
    schedules: list[ScheduleOut] = []  # toàn bộ các phiên bản lịch
    pauses: list[PauseOut] = []


# ---------- Tuần 5: check-in ----------

Day = date  # tên `date` bị trường cùng tên che trong lớp bên dưới


class CheckInCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    value: float | None = Field(default=None, gt=0, le=1_000_000)
    date: Day | None = None  # bỏ trống = hôm nay
    note: str | None = Field(default=None, max_length=255)


class CheckInOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    habit_id: int
    local_date: date
    value: float
    note: str | None
    created_at: datetime
    day_progress: float = 0.0  # tiến độ cả ngày sau khi ghi
    day_done: bool = False


# ---------- Tuần 6 + Tuần 7: Streak & thống kê (R7, R8, R9, R11) ----------

PeriodKind = Literal["week", "month"]


class PeriodBucketOut(BaseModel):
    label: str
    start: date
    end: date
    done_count: int
    due_count: int
    missed_count: int
    completion_rate: float
    total_value: float


class HabitStatsOut(BaseModel):
    habit_id: int
    streak_unit: str
    current_streak: int
    best_streak: int
    completed_count: int
    due_count: int
    completion_rate: float
    unit: str | None = None
    check_in_days: int = 0
    total_value: float = 0.0
    weekday_done: list[int] = Field(default_factory=lambda: [0] * 7)
    series: list[PeriodBucketOut] = Field(default_factory=list)


class HabitRankItemOut(BaseModel):
    habit_id: int
    name: str
    type: HabitType
    unit: str | None
    done_count: int
    due_count: int
    missed_count: int
    completion_rate: float
    total_value: float
    current_streak: int
    streak_unit: str


class StatsSummaryOut(BaseModel):
    period: PeriodKind
    start: date
    end: date
    active_habits: int
    done_count: int
    due_count: int
    missed_count: int
    completion_rate: float
    previous_rate: float
    rate_delta: float
    best_habit: HabitRankItemOut | None
    weekday_done: list[int]
    habits: list[HabitRankItemOut]