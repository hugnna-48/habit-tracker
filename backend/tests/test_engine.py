from datetime import date

import pytest

from schedule_engine import (
    DayStatus as S,
    Plan,
    Rule,
    completion_rate,
    get_day_info,
    get_day_status,
    week_range,
    week_required,
)

D = date


def plan_daily(created=D(2026, 11, 1), pauses=()):
    return Plan(created, (Rule("daily", created),), tuple(pauses))


def plan_gym(created=D(2026, 11, 1)):  # thứ 2-4-6
    return Plan(created, (Rule("weekdays", created, weekdays=frozenset({1, 3, 5})),))


def plan_run(created=D(2026, 11, 1), n=3):
    return Plan(created, (Rule("times_per_week", created, times_per_week=n),))


def test_week_range():
    assert week_range(D(2026, 11, 4)) == (D(2026, 11, 2), D(2026, 11, 8))
    assert week_range(D(2027, 1, 1)) == (D(2026, 12, 28), D(2027, 1, 3))
    assert week_range(D(2026, 11, 8)) == (D(2026, 11, 2), D(2026, 11, 8))  # Chủ nhật


@pytest.mark.parametrize("d,expected", [
    (D(2026, 10, 31), S.BEFORE_CREATED),
    (D(2026, 11, 1), S.DUE),
    (D(2026, 12, 25), S.DUE),
])
def test_daily(d, expected):
    assert get_day_status(plan_daily(), d) == expected


@pytest.mark.parametrize("d,expected", [
    (D(2026, 11, 2), S.DUE),            # thứ Hai
    (D(2026, 11, 3), S.NOT_SCHEDULED),  # thứ Ba
    (D(2026, 11, 4), S.DUE),            # thứ Tư
    (D(2026, 11, 6), S.DUE),            # thứ Sáu
    (D(2026, 11, 8), S.NOT_SCHEDULED),  # Chủ nhật
])
def test_weekdays(d, expected):
    assert get_day_status(plan_gym(), d) == expected


def test_pause_boundaries():
    p = plan_daily(pauses=[(D(2026, 11, 10), D(2026, 11, 12))])
    assert get_day_status(p, D(2026, 11, 9)) == S.DUE
    assert get_day_status(p, D(2026, 11, 10)) == S.PAUSED
    assert get_day_status(p, D(2026, 11, 12)) == S.PAUSED  # ngày cuối vẫn dừng
    assert get_day_status(p, D(2026, 11, 13)) == S.DUE


def test_open_pause():
    p = plan_daily(pauses=[(D(2026, 11, 10), None)])
    assert get_day_status(p, D(2027, 3, 1)) == S.PAUSED


def test_paused_beats_not_scheduled():
    p = Plan(
        D(2026, 11, 1),
        (Rule("weekdays", D(2026, 11, 1), weekdays=frozenset({1, 3, 5})),),
        ((D(2026, 11, 3), D(2026, 11, 3)),),
    )
    assert get_day_status(p, D(2026, 11, 3)) == S.PAUSED


def test_schedule_change_keeps_history():
    rules = (
        Rule("daily", D(2026, 11, 1), D(2026, 11, 14)),
        Rule("weekdays", D(2026, 11, 15), weekdays=frozenset({1, 3, 5})),
    )
    p = Plan(D(2026, 11, 1), rules)
    assert get_day_status(p, D(2026, 11, 10)) == S.DUE            # thứ Ba, lịch cũ
    assert get_day_status(p, D(2026, 11, 17)) == S.NOT_SCHEDULED  # thứ Ba, lịch mới


def test_run_required_full_week():
    assert week_required(plan_run(), D(2026, 11, 4)) == 3


def test_run_required_created_midweek():
    p = plan_run(created=D(2026, 11, 7))  # thứ Bảy: chỉ còn 2 ngày
    assert week_required(p, D(2026, 11, 8)) == 2


def test_run_required_with_pause():
    p = Plan(
        D(2026, 11, 1),
        (Rule("times_per_week", D(2026, 11, 1), times_per_week=3),),
        ((D(2026, 11, 3), D(2026, 11, 8)),),
    )
    assert week_required(p, D(2026, 11, 2)) == 1


def test_run_stops_being_needed_after_n():
    p = plan_run()
    prog = {D(2026, 11, 2): 1, D(2026, 11, 3): 1, D(2026, 11, 4): 1}
    assert get_day_info(p, D(2026, 11, 5), prog).needed is False
    assert get_day_info(p, D(2026, 11, 4), prog).needed is True  # đã làm hôm nay: vẫn hiện
    assert get_day_info(p, D(2026, 11, 4), prog).done is True


def test_run_needed_until_n():
    info = get_day_info(plan_run(), D(2026, 11, 5), {D(2026, 11, 2): 1})
    assert (info.needed, info.week_done, info.week_required) == (True, 1, 3)


def test_quantitative_partial_and_done():
    p = Plan(D(2026, 11, 1), (Rule("daily", D(2026, 11, 1), target=2000),))
    d = D(2026, 11, 5)
    assert get_day_info(p, d, {d: 1500}).done is False
    assert get_day_info(p, d, {d: 2000}).done is True
    assert get_day_info(p, d, {d: 2300}).done is True


def test_completion_rate():
    d = D(2026, 11, 2)
    infos = [
        get_day_info(plan_gym(), d, {d: 1}),   # xong
        get_day_info(plan_daily(), d, {}),     # chưa
        get_day_info(plan_run(), d, {}),       # chưa
    ]
    assert completion_rate(infos) == pytest.approx(1 / 3)
    assert completion_rate([]) == 0.0


def test_not_due_day_has_no_need():
    info = get_day_info(plan_gym(), D(2026, 11, 3), {})
    assert info.status == S.NOT_SCHEDULED and info.needed is False