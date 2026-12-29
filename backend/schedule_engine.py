"""Engine lịch: hàm thuần, không đọc DB, không đọc đồng hồ."""

from __future__ import annotations

import calendar as _cal
from dataclasses import dataclass, field
from datetime import date, timedelta
from enum import Enum


class DayStatus(str, Enum):
    BEFORE_CREATED = "before_created"  # trước ngày bắt đầu theo dõi
    PAUSED = "paused"                  # đang tạm dừng
    NOT_SCHEDULED = "not_scheduled"    # không nằm trong lịch (không phải thất bại)
    DUE = "due"                        # có trong lịch


@dataclass(frozen=True)
class Rule:
    """Một phiên bản lịch (tương ứng một dòng ScheduleVersion)."""

    frequency_type: str                 # "daily" | "weekdays" | "times_per_week"
    effective_from: date
    effective_to: date | None = None    # None = đang dùng
    weekdays: frozenset[int] = frozenset()
    times_per_week: int | None = None
    target: float | None = None         # None = nhị phân (xong khi tiến độ >= 1)


@dataclass(frozen=True)
class Plan:
    """Mọi thứ engine cần biết về một thói quen."""

    created_date: date
    rules: tuple[Rule, ...]
    pauses: tuple[tuple[date, date | None], ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class DayInfo:
    day: date
    status: DayStatus
    target: float | None = None
    progress: float = 0.0
    done: bool = False
    week_done: int = 0        # chỉ có nghĩa với N lần/tuần
    week_required: int = 0    # chỉ có nghĩa với N lần/tuần
    needed: bool = False      # hôm nay còn phải làm không


def week_range(d: date) -> tuple[date, date]:
    """(thứ Hai, Chủ nhật) của tuần chứa d."""
    monday = d - timedelta(days=d.isoweekday() - 1)
    return monday, monday + timedelta(days=6)


def rule_on(plan: Plan, d: date) -> Rule | None:
    """Phiên bản lịch có hiệu lực vào ngày d."""
    for r in plan.rules:
        if r.effective_from <= d and (r.effective_to is None or d <= r.effective_to):
            return r
    return None


def is_paused(plan: Plan, d: date) -> bool:
    return any(s <= d and (e is None or d <= e) for s, e in plan.pauses)


def get_day_status(plan: Plan, d: date) -> DayStatus:
    """Thứ tự ưu tiên: BEFORE_CREATED > PAUSED > NOT_SCHEDULED > DUE."""
    if d < plan.created_date:
        return DayStatus.BEFORE_CREATED
    if is_paused(plan, d):
        return DayStatus.PAUSED
    rule = rule_on(plan, d)
    if rule is None:
        return DayStatus.NOT_SCHEDULED
    if rule.frequency_type == "weekdays" and d.isoweekday() not in rule.weekdays:
        return DayStatus.NOT_SCHEDULED
    return DayStatus.DUE  # daily, weekdays đúng thứ, hoặc times_per_week


def is_day_done(rule: Rule, progress: float) -> bool:
    need = rule.target if rule.target is not None else 1.0
    return progress >= need


def week_done_count(plan: Plan, d: date, progress: dict[date, float]) -> int:
    """Số ngày trong tuần của d đã đạt mục tiêu."""
    monday, sunday = week_range(d)
    count = 0
    for i in range(7):
        day = monday + timedelta(days=i)
        rule = rule_on(plan, day)
        if rule and is_day_done(rule, progress.get(day, 0.0)):
            count += 1
    return count


def week_required(plan: Plan, d: date) -> int:
    """Yêu cầu của tuần = min(N, số ngày còn hoạt động trong tuần)."""
    monday, sunday = week_range(d)
    rule = rule_on(plan, sunday)
    if rule is None or rule.frequency_type != "times_per_week":
        rule = rule_on(plan, d)
    if rule is None or rule.times_per_week is None:
        return 0
    active = sum(
        1
        for i in range(7)
        if get_day_status(plan, monday + timedelta(days=i)) == DayStatus.DUE
    )
    return min(rule.times_per_week, active)


def get_day_info(plan: Plan, d: date, progress: dict[date, float]) -> DayInfo:
    status = get_day_status(plan, d)
    if status != DayStatus.DUE:
        return DayInfo(day=d, status=status)
    rule = rule_on(plan, d)
    assert rule is not None
    prog = progress.get(d, 0.0)
    done = is_day_done(rule, prog)
    if rule.frequency_type == "times_per_week":
        wd = week_done_count(plan, d, progress)
        wr = week_required(plan, d)
        needed = done or wd < wr  # tuần đủ N rồi thì ngày chưa làm không còn cần
        return DayInfo(d, status, rule.target, prog, done, wd, wr, needed)
    return DayInfo(d, status, rule.target, prog, done, needed=True)


def completion_rate(infos: list[DayInfo]) -> float:
    """Tỷ lệ hoàn thành của danh sách việc cần làm (R10)."""
    needed = [i for i in infos if i.needed]
    if not needed:
        return 0.0
    return sum(1 for i in needed if i.done) / len(needed)


# ---------- Tuần 6: Streak, kỷ lục và tỷ lệ hoàn thành (R7, R9) ----------


@dataclass(frozen=True)
class StreakStats:
    unit: str               # "day" | "week"
    current_streak: int
    best_streak: int
    completed_count: int
    due_count: int
    completion_rate: float


def _streak_unit(plan: Plan, today: date) -> str:
    """Đơn vị chuỗi chọn theo phiên bản lịch đang có hiệu lực tại `today`."""
    rule = rule_on(plan, today)
    if rule is None and plan.rules:
        rule = plan.rules[-1]
    if rule is not None and rule.frequency_type == "times_per_week":
        return "week"
    return "day"


def _week_done_in_plan(
    plan: Plan, mon: date, today: date, progress: dict[date, float]
) -> int:
    """Số ngày DUE trong tuần bắt đầu từ `mon` (<= today) đã đạt mục tiêu."""
    count = 0
    for i in range(7):
        day = mon + timedelta(days=i)
        if day > today:
            break
        if get_day_status(plan, day) == DayStatus.DUE:
            rule = rule_on(plan, day)
            if rule is not None and is_day_done(rule, progress.get(day, 0.0)):
                count += 1
    return count


def streak_naive(
    plan: Plan, today: date, progress: dict[date, float]
) -> StreakStats:
    """Bản đối chiếu đơn giản: gom danh sách kết quả từng kỳ rồi mới tính streak."""
    unit = _streak_unit(plan, today)
    if today < plan.created_date:
        return StreakStats(unit, 0, 0, 0, 0, 0.0)

    outcomes: list[bool] = []
    if unit == "day":
        d = plan.created_date
        while d <= today:
            if get_day_status(plan, d) == DayStatus.DUE:
                rule = rule_on(plan, d)
                assert rule is not None
                if is_day_done(rule, progress.get(d, 0.0)):
                    outcomes.append(True)
                elif d < today:
                    outcomes.append(False)
            d += timedelta(days=1)
    else:
        mon, sun = week_range(plan.created_date)
        while mon <= today:
            req = week_required(plan, min(today, sun))
            if req > 0:
                if _week_done_in_plan(plan, mon, today, progress) >= req:
                    outcomes.append(True)
                elif sun < today:
                    outcomes.append(False)
            mon += timedelta(days=7)
            sun += timedelta(days=7)

    due_count = len(outcomes)
    completed_count = sum(1 for ok in outcomes if ok)
    rate = completed_count / due_count if due_count > 0 else 0.0

    current_streak = 0
    for ok in reversed(outcomes):
        if ok:
            current_streak += 1
        else:
            break

    best_streak = 0
    run = 0
    for ok in outcomes:
        if ok:
            run += 1
            if run > best_streak:
                best_streak = run
        else:
            run = 0

    return StreakStats(
        unit=unit,
        current_streak=current_streak,
        best_streak=best_streak,
        completed_count=completed_count,
        due_count=due_count,
        completion_rate=rate,
    )


def compute_streaks(
    plan: Plan, today: date, progress: dict[date, float]
) -> StreakStats:
    """Bản chính thức duyệt một lượt tính chuỗi hiện tại, kỷ lục và tỷ lệ hoàn thành (R7, R9)."""
    unit = _streak_unit(plan, today)
    if today < plan.created_date:
        return StreakStats(unit, 0, 0, 0, 0, 0.0)

    cur = 0
    best = 0
    completed = 0
    due = 0

    if unit == "day":
        d = plan.created_date
        while d <= today:
            if get_day_status(plan, d) == DayStatus.DUE:
                rule = rule_on(plan, d)
                assert rule is not None
                if is_day_done(rule, progress.get(d, 0.0)):
                    completed += 1
                    due += 1
                    cur += 1
                    if cur > best:
                        best = cur
                elif d < today:
                    due += 1
                    cur = 0
            d += timedelta(days=1)
    else:
        mon, sun = week_range(plan.created_date)
        while mon <= today:
            req = week_required(plan, min(today, sun))
            if req > 0:
                if _week_done_in_plan(plan, mon, today, progress) >= req:
                    completed += 1
                    due += 1
                    cur += 1
                    if cur > best:
                        best = cur
                elif sun < today:
                    due += 1
                    cur = 0
            mon += timedelta(days=7)
            sun += timedelta(days=7)

    rate = completed / due if due > 0 else 0.0
    return StreakStats(
        unit=unit,
        current_streak=cur,
        best_streak=best,
        completed_count=completed,
        due_count=due,
        completion_rate=rate,
    )


# ---------- Tuần 7: Thống kê tuần, tháng và từng thói quen (R8, R11) ----------


@dataclass(frozen=True)
class PeriodStats:
    start: date
    end: date
    done_count: int
    due_count: int
    missed_count: int
    completion_rate: float
    check_in_days: int
    total_value: float
    weekday_done: tuple[int, ...]  # 7 phần tử: T2 (0) .. CN (6)


def period_bounds(period: str, anchor: date) -> tuple[date, date]:
    """Khoảng [start, end] của tuần (T2-CN) hoặc tháng chứa ngày anchor."""
    if period == "week":
        return week_range(anchor)
    last_day = _cal.monthrange(anchor.year, anchor.month)[1]
    return date(anchor.year, anchor.month, 1), date(anchor.year, anchor.month, last_day)


def prev_period_bounds(period: str, start: date) -> tuple[date, date]:
    """Khoảng [start, end] của kỳ liền trước kỳ bắt đầu tại `start`."""
    return period_bounds(period, start - timedelta(days=1))


def summarize_range(
    plan: Plan,
    start: date,
    end: date,
    today: date,
    progress: dict[date, float],
) -> PeriodStats:
    """Tổng hợp thống kê trong [start, end] theo đúng phiên bản lịch từng ngày (R8, R11)."""
    done_count = due_count = missed_count = check_in_days = 0
    total_value = 0.0
    weekday_done = [0] * 7
    seen_tpw_weeks: set[date] = set()

    d = start
    while d <= end:
        status = get_day_status(plan, d)
        rule = rule_on(plan, d)

        if d <= today and status not in (DayStatus.BEFORE_CREATED, DayStatus.PAUSED):
            prog = progress.get(d, 0.0)
            total_value += prog
            if rule is not None and is_day_done(rule, prog):
                check_in_days += 1
                weekday_done[d.isoweekday() - 1] += 1

        if status == DayStatus.DUE and rule is not None:
            if rule.frequency_type in ("daily", "weekdays"):
                if d <= today and is_day_done(rule, progress.get(d, 0.0)):
                    done_count += 1
                    due_count += 1
                elif d < today:
                    due_count += 1
                    missed_count += 1
            else:  # times_per_week: chốt vào kỳ chứa Chủ nhật của tuần đó
                mon, sun = week_range(d)
                if mon not in seen_tpw_weeks:
                    seen_tpw_weeks.add(mon)
                    if start <= sun <= end:
                        tpw_days = [
                            mon + timedelta(days=i)
                            for i in range(7)
                            if get_day_status(plan, mon + timedelta(days=i)) == DayStatus.DUE
                            and (wr := rule_on(plan, mon + timedelta(days=i))) is not None
                            and wr.frequency_type == "times_per_week"
                        ]
                        eval_rule = rule_on(plan, min(sun, today)) if today >= mon else rule_on(plan, sun)
                        if eval_rule is not None and eval_rule.frequency_type == "times_per_week":
                            assert eval_rule.times_per_week is not None
                            cap = min(eval_rule.times_per_week, len(tpw_days))
                            raw_done = sum(
                                1
                                for td in tpw_days
                                if td <= today and is_day_done(rule_on(plan, td), progress.get(td, 0.0))  # type: ignore[arg-type]
                            )
                            done_u = min(raw_done, cap)
                            rem = sum(
                                1
                                for td in tpw_days
                                if td > today
                                or (td == today and not is_day_done(rule_on(plan, td), progress.get(td, 0.0)))  # type: ignore[arg-type]
                            )
                            missed_u = max(0, cap - done_u - rem)
                        else:
                            # Đổi sang lịch theo ngày giữa tuần: ghi nhận buổi đã làm, không phạt ngày nghỉ cũ
                            done_u = sum(
                                1
                                for td in tpw_days
                                if td <= today and is_day_done(rule_on(plan, td), progress.get(td, 0.0))  # type: ignore[arg-type]
                            )
                            missed_u = 0
                        done_count += done_u
                        missed_count += missed_u
                        due_count += done_u + missed_u
        d += timedelta(days=1)

    rate = done_count / due_count if due_count else 0.0
    return PeriodStats(
        start=start,
        end=end,
        done_count=done_count,
        due_count=due_count,
        missed_count=missed_count,
        completion_rate=rate,
        check_in_days=check_in_days,
        total_value=total_value,
        weekday_done=tuple(weekday_done),
    )


def habit_series(
    plan: Plan,
    period: str,
    count: int,
    today: date,
    progress: dict[date, float],
) -> list[PeriodStats]:
    """Chuỗi `count` kỳ liên tiếp tính đến kỳ chứa `today` (từ cũ đến mới)."""
    buckets: list[PeriodStats] = []
    cur_start, cur_end = period_bounds(period, today)
    for _ in range(count):
        buckets.append(summarize_range(plan, cur_start, cur_end, today, progress))
        cur_start, cur_end = prev_period_bounds(period, cur_start)
    buckets.reverse()
    return buckets