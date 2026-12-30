import calendar as _cal
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import schedule_engine as eng
import schemas
from models import (
    CheckIn,
    FrequencyType,
    Habit,
    HabitStatus,
    HabitType,
    Pause,
    ScheduleVersion,
    utcnow,
)

VN_TZ = timezone(timedelta(hours=7))


def get_today() -> date:
    """Ngày nghiệp vụ hôm nay theo giờ UTC+7 (test có thể thay hàm này)."""
    return datetime.now(VN_TZ).date()


def get_habit_or_404(db: Session, habit_id: int) -> Habit:
    habit = db.get(Habit, habit_id)
    if habit is None or habit.deleted_at is not None:
        raise HTTPException(404, "Không tìm thấy thói quen")
    return habit


def current_schedule(habit: Habit) -> ScheduleVersion | None:
    """Phiên bản lịch đang dùng = phiên bản chưa đóng (effective_to trống)."""
    return next((s for s in reversed(habit.schedules) if s.effective_to is None), None)


def current_pause_start(habit: Habit) -> date | None:
    """Ngày bắt đầu kỳ tạm dừng đang mở (nếu thói quen đang tạm dừng)."""
    if habit.status != HabitStatus.PAUSED:
        return None
    open_pause = next((p for p in reversed(habit.pauses) if p.end_date is None), None)
    return open_pause.start_date if open_pause else None


def weekdays_to_str(weekdays: list[int] | None) -> str | None:
    return ",".join(str(d) for d in sorted(weekdays)) if weekdays else None


def new_version(data: schemas.ScheduleIn, start: date) -> ScheduleVersion:
    return ScheduleVersion(
        frequency_type=data.frequency_type,
        weekdays=weekdays_to_str(data.weekdays),
        times_per_week=data.times_per_week,
        target_value=data.target_value,
        effective_from=start,
    )


def same_schedule(version: ScheduleVersion, data: schemas.ScheduleIn) -> bool:
    return (
        version.frequency_type == data.frequency_type
        and version.weekdays == weekdays_to_str(data.weekdays)
        and version.times_per_week == data.times_per_week
        and version.target_value == data.target_value
    )


def to_out(habit: Habit, stats: eng.StreakStats | None = None) -> schemas.HabitOut:
    out = schemas.HabitOut.model_validate(habit)
    cur = current_schedule(habit)
    out.schedule = schemas.ScheduleOut.model_validate(cur) if cur else None
    out.paused_since = current_pause_start(habit)
    if stats is not None:
        out.current_streak = stats.current_streak
        out.best_streak = stats.best_streak
        out.streak_unit = stats.unit
    elif cur is not None and cur.frequency_type == FrequencyType.TIMES_PER_WEEK:
        out.streak_unit = "week"
    return out


def to_detail(habit: Habit, stats: eng.StreakStats | None = None) -> schemas.HabitDetail:
    out = schemas.HabitDetail.model_validate(habit)
    cur = current_schedule(habit)
    out.schedule = schemas.ScheduleOut.model_validate(cur) if cur else None
    out.paused_since = current_pause_start(habit)
    if stats is not None:
        out.current_streak = stats.current_streak
        out.best_streak = stats.best_streak
        out.streak_unit = stats.unit
    elif cur is not None and cur.frequency_type == FrequencyType.TIMES_PER_WEEK:
        out.streak_unit = "week"
    return out


def create_habit(db: Session, data: schemas.HabitCreate, today: date) -> Habit:
    start_date = data.created_date or today
    if start_date > today:
        raise HTTPException(422, "Ngày bắt đầu theo dõi không được ở tương lai")
    habit = Habit(
        name=data.name,
        type=data.type,
        unit=data.unit,
        status=HabitStatus.ACTIVE,
        created_date=start_date,
    )
    habit.schedules.append(new_version(data.schedule, start_date))
    db.add(habit)
    db.commit()  # một commit duy nhất: Habit và lịch đầu tiên cùng được ghi hoặc cùng không
    db.refresh(habit)
    return habit


def list_habits(db: Session, status: HabitStatus | None) -> list[Habit]:
    stmt = select(Habit).where(Habit.deleted_at.is_(None)).order_by(Habit.id)
    if status is not None:
        stmt = stmt.where(Habit.status == status)
    return list(db.scalars(stmt))


def update_habit(
    db: Session, habit: Habit, data: schemas.HabitUpdate, today: date | None = None
) -> Habit:
    changes = data.model_dump(exclude_unset=True)
    if "unit" in changes:
        if habit.type == HabitType.BINARY and changes["unit"] is not None:
            raise HTTPException(422, "Thói quen nhị phân không có unit")
        if habit.type == HabitType.QUANTITATIVE and not changes["unit"]:
            raise HTTPException(422, "Thói quen định lượng cần unit")
    if "created_date" in changes:
        new_start: date = changes["created_date"]
        cur_today = today or get_today()
        if new_start > cur_today:
            raise HTTPException(422, "Ngày bắt đầu theo dõi không được ở tương lai")
        earliest_checkin = db.scalar(
            select(func.min(CheckIn.local_date)).where(CheckIn.habit_id == habit.id)
        )
        if earliest_checkin is not None and new_start > earliest_checkin:
            raise HTTPException(
                422,
                f"Không thể dời ngày bắt đầu sau ngày đã có check-in ({earliest_checkin.strftime('%d/%m/%Y')})",
            )
        if habit.pauses:
            earliest_pause = min(p.start_date for p in habit.pauses)
            if new_start > earliest_pause:
                raise HTTPException(
                    422,
                    f"Không thể dời ngày bắt đầu sau kỳ tạm dừng ({earliest_pause.strftime('%d/%m/%Y')})",
                )
        if new_start != habit.created_date and habit.schedules:
            if new_start < habit.created_date:
                habit.schedules[0].effective_from = new_start
            else:
                obsolete = [
                    s for s in habit.schedules
                    if s.effective_to is not None and s.effective_to < new_start
                ]
                for s in obsolete:
                    habit.schedules.remove(s)
                    db.delete(s)
                if habit.schedules and habit.schedules[0].effective_from < new_start:
                    habit.schedules[0].effective_from = new_start
    for field, value in changes.items():
        setattr(habit, field, value)
    db.commit()
    db.refresh(habit)
    return habit


def change_schedule(
    db: Session, habit: Habit, data: schemas.ScheduleIn, today: date
) -> Habit:
    try:
        schemas.check_target(habit.type, data.target_value)
    except ValueError as e:
        raise HTTPException(422, str(e))

    cur = current_schedule(habit)
    if cur is not None and same_schedule(cur, data):
        return habit  # không đổi gì thì không tạo phiên bản thừa

    if cur is not None and cur.effective_from == today:
        # Phiên bản hiện tại mới bắt đầu hôm nay: sửa tại chỗ. Nếu đóng nó bằng
        # "hôm qua" thì effective_to < effective_from và vi phạm ràng buộc.
        cur.frequency_type = data.frequency_type
        cur.weekdays = weekdays_to_str(data.weekdays)
        cur.times_per_week = data.times_per_week
        cur.target_value = data.target_value
    else:
        if cur is not None:
            cur.effective_to = today - timedelta(days=1)  # đóng phiên bản cũ
        habit.schedules.append(new_version(data, today))  # mở phiên bản mới
    db.commit()
    db.refresh(habit)
    return habit


def pause_habit(
    db: Session, habit: Habit, today: date, start_date: date | None = None
) -> Habit:
    if habit.status == HabitStatus.PAUSED:
        raise HTTPException(409, "Thói quen đang tạm dừng")
    pause_start = start_date or today
    if pause_start > today:
        raise HTTPException(422, "Ngày bắt đầu tạm dừng không được ở tương lai")
    if pause_start < habit.created_date:
        raise HTTPException(422, "Ngày bắt đầu tạm dừng không được trước ngày bắt đầu theo dõi")
    closed_ends = [p.end_date for p in habit.pauses if p.end_date is not None]
    if closed_ends and pause_start <= max(closed_ends):
        raise HTTPException(
            422,
            f"Ngày bắt đầu tạm dừng phải sau kỳ tạm dừng trước đó (sau {max(closed_ends).strftime('%d/%m/%Y')})",
        )
    habit.status = HabitStatus.PAUSED
    habit.pauses.append(Pause(start_date=pause_start, end_date=None))
    db.commit()  # đổi status và thêm Pause trong cùng một transaction
    db.refresh(habit)
    return habit


def resume_habit(
    db: Session, habit: Habit, today: date, resume_date: date | None = None
) -> Habit:
    if habit.status != HabitStatus.PAUSED:
        raise HTTPException(409, "Thói quen không ở trạng thái tạm dừng")
    target_date = resume_date or today
    if target_date > today:
        raise HTTPException(422, "Ngày tiếp tục không được ở tương lai")
    open_pause = next((p for p in habit.pauses if p.end_date is None), None)
    if open_pause is not None:
        if resume_date is not None and target_date < open_pause.start_date:
            raise HTTPException(
                422,
                f"Ngày tiếp tục không được trước ngày bắt đầu tạm dừng ({open_pause.start_date.strftime('%d/%m/%Y')})",
            )
        if open_pause.start_date >= target_date:
            # Tạm dừng và tiếp tục trong cùng một ngày: không có ngày nào bị
            # tạm dừng thật, xóa dòng Pause để không vi phạm end_date >= start_date.
            habit.pauses.remove(open_pause)
            db.delete(open_pause)
        else:
            # end_date = ngày tạm dừng CUỐI CÙNG (bao gồm ngày đó)
            open_pause.end_date = target_date - timedelta(days=1)
    habit.status = HabitStatus.ACTIVE
    db.commit()
    db.refresh(habit)
    return habit


def soft_delete_habit(db: Session, habit: Habit) -> None:
    habit.deleted_at = utcnow()  # không xóa dòng thật: check-in cũ vẫn có chỗ để trỏ tới
    db.commit()


def to_plan(habit: Habit) -> eng.Plan:
    """Đổi đối tượng SQLAlchemy sang dữ liệu thuần cho engine."""
    rules = tuple(
        eng.Rule(
            frequency_type=s.frequency_type.value,
            effective_from=s.effective_from,
            effective_to=s.effective_to,
            weekdays=frozenset(int(x) for x in s.weekdays.split(",")) if s.weekdays else frozenset(),
            times_per_week=s.times_per_week,
            target=s.target_value,
        )
        for s in habit.schedules
    )
    pauses = tuple((p.start_date, p.end_date) for p in habit.pauses)
    return eng.Plan(habit.created_date, rules, pauses)


def today_list(db: Session, today: date) -> dict:
    habits = db.scalars(
        select(Habit).where(Habit.deleted_at.is_(None)).order_by(Habit.id)
    ).all()
    mon, sun = eng.week_range(today)
    items = []
    for h in habits:
        plan = to_plan(h)
        prog = progress_map(db, h, min(h.created_date, mon), max(today, sun))
        info = eng.get_day_info(plan, today, prog)
        if info.status == eng.DayStatus.DUE and info.needed:
            st = eng.compute_streaks(plan, today, prog)
            items.append(
                {
                    "habit_id": h.id,
                    "name": h.name,
                    "type": h.type.value,
                    "unit": h.unit,
                    "target": info.target,
                    "progress": info.progress,
                    "done": info.done,
                    "partial": (not info.done) and info.progress > 0,
                    "week_done": info.week_done,
                    "week_required": info.week_required,
                    "current_streak": st.current_streak,
                    "best_streak": st.best_streak,
                    "streak_unit": st.unit,
                }
            )
    done = sum(1 for i in items if i["done"])
    return {
        "date": today,
        "items": items,
        "done_count": done,
        "total": len(items),
        "completion_rate": round(done / len(items), 4) if items else 0.0,
    }


def progress_map(db: Session, habit: Habit, start: date, end: date) -> dict[date, float]:
    """{ngày: tổng tiến độ}. Nhị phân bị chặn ở 1 để check-in lặp không làm vượt."""
    rows = db.execute(
        select(CheckIn.local_date, func.sum(CheckIn.value))
        .where(
            CheckIn.habit_id == habit.id,
            CheckIn.local_date >= start,
            CheckIn.local_date <= end,
        )
        .group_by(CheckIn.local_date)
    ).all()
    out = {d: float(total) for d, total in rows}
    if habit.type == HabitType.BINARY:
        out = {d: min(t, 1.0) for d, t in out.items()}
    return out


def add_check_in(
    db: Session, habit: Habit, data: schemas.CheckInCreate, today: date
) -> schemas.CheckInOut:
    d = data.date or today
    if d > today:
        raise HTTPException(422, "Không thể check-in cho ngày trong tương lai")
    if d < habit.created_date:
        raise HTTPException(422, "Không thể check-in trước ngày bắt đầu theo dõi")
    if eng.is_paused(to_plan(habit), d):
        raise HTTPException(409, "Thói quen đang tạm dừng vào ngày này")
    if habit.type == HabitType.BINARY:
        if data.value not in (None, 1, 1.0):
            raise HTTPException(422, "Thói quen nhị phân chỉ nhận value = 1")
        value = 1.0
    else:
        if data.value is None:
            raise HTTPException(422, "Thói quen định lượng cần value > 0")
        value = data.value
    check_in = CheckIn(habit_id=habit.id, local_date=d, value=value, note=data.note)
    db.add(check_in)
    db.commit()
    db.refresh(check_in)
    return _check_in_out(db, habit, check_in)


def _check_in_out(db: Session, habit: Habit, check_in: CheckIn) -> schemas.CheckInOut:
    d = check_in.local_date
    prog = progress_map(db, habit, d, d).get(d, 0.0)
    rule = eng.rule_on(to_plan(habit), d)
    out = schemas.CheckInOut.model_validate(check_in)
    out.day_progress = prog
    out.day_done = bool(rule and eng.is_day_done(rule, prog))
    return out


def list_check_ins(db: Session, habit: Habit, d: date) -> list[CheckIn]:
    return list(
        db.scalars(
            select(CheckIn)
            .where(CheckIn.habit_id == habit.id, CheckIn.local_date == d)
            .order_by(CheckIn.id)
        )
    )


def delete_check_in(db: Session, check_in_id: int) -> None:
    check_in = db.get(CheckIn, check_in_id)
    if check_in is None or check_in.habit.deleted_at is not None:
        raise HTTPException(404, "Không tìm thấy check-in")
    db.delete(check_in)
    db.commit()


def _day_state(info: eng.DayInfo, rule_type: str | None, today: date) -> str:
    if info.status != eng.DayStatus.DUE:
        return info.status.value  # before_created, paused, not_scheduled
    if info.done:
        return "done"
    if info.progress > 0:
        return "partial"
    if rule_type == "times_per_week":
        return "pending" if info.day >= today else "rest"
    return "pending" if info.day >= today else "missed"


def month_calendar(db: Session, habit: Habit, year: int, month: int, today: date) -> dict:
    first = date(year, month, 1)
    last = date(year, month, _cal.monthrange(year, month)[1])
    plan = to_plan(habit)
    mon, _ = eng.week_range(first)
    _, sun = eng.week_range(last)
    progress = progress_map(db, habit, mon, sun)  # lấy cả tuần giáp ranh cho N lần/tuần
    days = []
    d = first
    while d <= last:
        info = eng.get_day_info(plan, d, progress)
        rule = eng.rule_on(plan, d)
        days.append(
            {
                "date": d,
                "state": _day_state(info, rule.frequency_type if rule else None, today),
                "target": info.target,
                "progress": info.progress,
                "week_done": info.week_done,
                "week_required": info.week_required,
            }
        )
        d += timedelta(days=1)
    return {
        "habit_id": habit.id,
        "month": f"{year:04d}-{month:02d}",
        "days": days,
        "done_days": sum(1 for x in days if x["state"] == "done"),
        "missed_days": sum(1 for x in days if x["state"] == "missed"),
        "counted_days": sum(1 for x in days if x["state"] in ("done", "partial", "missed")),
    }


def _habit_streak(db: Session, habit: Habit, today: date) -> eng.StreakStats:
    plan = to_plan(habit)
    fetch_end = max(today, eng.week_range(today)[1])
    prog = progress_map(db, habit, habit.created_date, fetch_end)
    return eng.compute_streaks(plan, today, prog)


def _bucket_label(period: str, start: date) -> str:
    return f"{start.day:02d}/{start.month:02d}" if period == "week" else f"{start.year:04d}-{start.month:02d}"


def habit_stats(
    db: Session,
    habit: Habit,
    today: date,
    period: schemas.PeriodKind = "week",
    count: int = 8,
) -> schemas.HabitStatsOut:
    plan = to_plan(habit)
    first_start, _ = eng.period_bounds(period, today)
    for _ in range(count - 1):
        first_start, _ = eng.prev_period_bounds(period, first_start)
    fetch_start = min(habit.created_date, eng.week_range(first_start)[0])
    fetch_end = max(today, eng.week_range(today)[1])
    prog = progress_map(db, habit, fetch_start, fetch_end)

    st = eng.compute_streaks(plan, today, prog)
    full = eng.summarize_range(plan, habit.created_date, today, today, prog)
    raw_series = eng.habit_series(plan, period, count, today, prog)

    series = [
        schemas.PeriodBucketOut(
            label=_bucket_label(period, b.start),
            start=b.start,
            end=b.end,
            done_count=b.done_count,
            due_count=b.due_count,
            missed_count=b.missed_count,
            completion_rate=round(b.completion_rate, 4),
            total_value=round(b.total_value, 2),
        )
        for b in raw_series
    ]
    return schemas.HabitStatsOut(
        habit_id=habit.id,
        streak_unit=st.unit,
        current_streak=st.current_streak,
        best_streak=st.best_streak,
        completed_count=st.completed_count,
        due_count=st.due_count,
        completion_rate=round(st.completion_rate, 4),
        unit=habit.unit,
        check_in_days=full.check_in_days,
        total_value=round(full.total_value, 2),
        weekday_done=list(full.weekday_done),
        series=series,
    )


def stats_summary(
    db: Session,
    period: schemas.PeriodKind,
    anchor: date,
    today: date,
) -> schemas.StatsSummaryOut:
    start, end = eng.period_bounds(period, anchor)
    prev_start, prev_end = eng.prev_period_bounds(period, start)

    habits = list(
        db.scalars(select(Habit).where(Habit.deleted_at.is_(None)).order_by(Habit.id))
    )

    total_done = total_due = total_missed = 0
    prev_done = prev_due = 0
    weekday_totals = [0] * 7
    rank_items: list[schemas.HabitRankItemOut] = []

    for h in habits:
        plan = to_plan(h)
        fetch_start = min(h.created_date, eng.week_range(prev_start)[0])
        fetch_end = max(today, eng.week_range(end)[1])
        prog = progress_map(db, h, fetch_start, fetch_end)

        cur = eng.summarize_range(plan, start, end, today, prog)
        prv = eng.summarize_range(plan, prev_start, prev_end, today, prog)
        st = eng.compute_streaks(plan, today, prog)

        total_done += cur.done_count
        total_due += cur.due_count
        total_missed += cur.missed_count
        prev_done += prv.done_count
        prev_due += prv.due_count
        for i in range(7):
            weekday_totals[i] += cur.weekday_done[i]

        rank_items.append(
            schemas.HabitRankItemOut(
                habit_id=h.id,
                name=h.name,
                type=h.type,
                unit=h.unit,
                done_count=cur.done_count,
                due_count=cur.due_count,
                missed_count=cur.missed_count,
                completion_rate=round(cur.completion_rate, 4),
                total_value=round(cur.total_value, 2),
                current_streak=st.current_streak,
                streak_unit=st.unit,
            )
        )

    rank_items.sort(
        key=lambda x: (1 if x.due_count > 0 else 0, x.completion_rate, x.done_count, -x.habit_id),
        reverse=True,
    )
    eligible = [x for x in rank_items if x.due_count > 0]
    best_habit = eligible[0] if eligible else None

    cur_rate = round(total_done / total_due, 4) if total_due else 0.0
    prev_rate = round(prev_done / prev_due, 4) if prev_due else 0.0
    active_count = sum(1 for h in habits if h.status == HabitStatus.ACTIVE)

    return schemas.StatsSummaryOut(
        period=period,
        start=start,
        end=end,
        active_habits=active_count,
        done_count=total_done,
        due_count=total_due,
        missed_count=total_missed,
        completion_rate=cur_rate,
        previous_rate=prev_rate,
        rate_delta=round(cur_rate - prev_rate, 4),
        best_habit=best_habit,
        weekday_done=weekday_totals,
        habits=rank_items,
    )