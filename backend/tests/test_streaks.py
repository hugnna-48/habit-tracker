import random
from datetime import date, timedelta

import pytest

from schedule_engine import Plan, Rule, StreakStats, compute_streaks, streak_naive
from tests.conftest import GYM, RUN, WATER

D = date


def _daily(start: date, target: float | None = None, pauses=()) -> Plan:
    return Plan(start, (Rule("daily", start, target=target),), pauses=tuple(pauses))


def _weekdays(start: date, days: set[int], target: float | None = None, pauses=()) -> Plan:
    return Plan(
        start,
        (Rule("weekdays", start, weekdays=frozenset(days), target=target),),
        pauses=tuple(pauses),
    )


def _tpw(start: date, n: int, target: float | None = None, pauses=()) -> Plan:
    return Plan(
        start,
        (Rule("times_per_week", start, times_per_week=n, target=target),),
        pauses=tuple(pauses),
    )


# ---------- 1. 10 ca chuẩn tính tay ----------


HAND_CASES = [
    pytest.param(
        _daily(D(2026, 11, 1)),
        D(2026, 11, 5),
        {D(2026, 11, d): 1.0 for d in range(1, 6)},
        StreakStats("day", 5, 5, 5, 5, 1.0),
        id="01_daily_5_in_a_row",
    ),
    pytest.param(
        _daily(D(2026, 11, 1)),
        D(2026, 11, 5),
        {D(2026, 11, 1): 1.0, D(2026, 11, 2): 1.0, D(2026, 11, 3): 1.0, D(2026, 11, 5): 1.0},
        StreakStats("day", 1, 3, 4, 5, 0.8),
        id="02_daily_miss_day4_recover_day5",
    ),
    pytest.param(
        _daily(D(2026, 11, 1)),
        D(2026, 11, 4),
        {D(2026, 11, 1): 1.0, D(2026, 11, 2): 1.0, D(2026, 11, 3): 1.0},
        StreakStats("day", 3, 3, 3, 3, 1.0),
        id="03_daily_today_pending_keeps_streak",
    ),
    pytest.param(
        _daily(D(2026, 11, 5)),
        D(2026, 11, 5),
        {D(2026, 11, 5): 1.0},
        StreakStats("day", 1, 1, 1, 1, 1.0),
        id="04_daily_created_today_done_rate_not_over_1",
    ),
    pytest.param(
        _daily(D(2026, 11, 1), target=2000),
        D(2026, 11, 4),
        {D(2026, 11, 1): 2000, D(2026, 11, 2): 2000, D(2026, 11, 3): 1500},
        StreakStats("day", 0, 2, 2, 3, 2 / 3),
        id="05_quant_partial_yesterday_breaks_streak",
    ),
    pytest.param(
        _daily(D(2026, 11, 1), target=2000),
        D(2026, 11, 3),
        {D(2026, 11, 1): 2000, D(2026, 11, 2): 2000, D(2026, 11, 3): 1200},
        StreakStats("day", 2, 2, 2, 2, 1.0),
        id="06_quant_partial_today_does_not_break",
    ),
    pytest.param(
        _weekdays(D(2026, 11, 2), {1, 3, 5}),
        D(2026, 11, 8),
        {D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0, D(2026, 11, 6): 1.0},
        StreakStats("day", 3, 3, 3, 3, 1.0),
        id="07_weekdays_246_full_week_R9",
    ),
    pytest.param(
        # Ca tiêu biểu: gym 2-4-6 tạo 2/11, làm 2/11 & 4/11, quên 6/11, dừng 9-11/11, làm 13/11
        _weekdays(D(2026, 11, 2), {1, 3, 5}, pauses=[(D(2026, 11, 9), D(2026, 11, 11))]),
        D(2026, 11, 13),
        {D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0, D(2026, 11, 13): 1.0},
        StreakStats("day", 1, 2, 3, 4, 0.75),
        id="08_gym_246_miss_and_pause",
    ),
    pytest.param(
        _tpw(D(2026, 11, 2), 3),
        D(2026, 11, 15),
        {
            D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0, D(2026, 11, 6): 1.0,
            D(2026, 11, 9): 1.0, D(2026, 11, 11): 1.0, D(2026, 11, 14): 1.0,
        },
        StreakStats("week", 2, 2, 2, 2, 1.0),
        id="09_tpw_two_weeks_in_a_row",
    ),
    pytest.param(
        _tpw(D(2026, 11, 2), 3),
        D(2026, 11, 18),  # tuần 3 đang diễn ra (T4), mới làm 1/3
        {
            D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0, D(2026, 11, 6): 1.0,
            D(2026, 11, 9): 1.0, D(2026, 11, 10): 1.0,  # tuần 2 chỉ 2/3 -> trượt
            D(2026, 11, 16): 1.0,
        },
        StreakStats("week", 0, 1, 1, 2, 0.5),
        id="10_tpw_miss_week2_ongoing_week3",
    ),
]


@pytest.mark.parametrize("plan,today,progress,expected", HAND_CASES)
def test_hand_calculated_cases(plan, today, progress, expected):
    actual = compute_streaks(plan, today, progress)
    naive = streak_naive(plan, today, progress)
    assert actual == naive
    assert actual.unit == expected.unit
    assert actual.current_streak == expected.current_streak
    assert actual.best_streak == expected.best_streak
    assert actual.completed_count == expected.completed_count
    assert actual.due_count == expected.due_count
    assert actual.completion_rate == pytest.approx(expected.completion_rate, abs=1e-9)


# ---------- 2. Hằng ngày và theo thứ (5 test) ----------


def test_not_scheduled_days_never_break_streak_R9():
    plan = _weekdays(D(2026, 11, 2), {1, 5})  # chỉ T2 và T6
    prog = {D(2026, 11, 2): 1.0, D(2026, 11, 6): 1.0, D(2026, 11, 9): 1.0}
    st = compute_streaks(plan, D(2026, 11, 12), prog)  # T5 không có lịch
    assert st == StreakStats("day", 3, 3, 3, 3, 1.0)


def test_quantitative_over_target_counts_once_and_caps_rate():
    plan = _daily(D(2026, 11, 1), target=2000)
    prog = {D(2026, 11, 1): 3500, D(2026, 11, 2): 5000}
    st = compute_streaks(plan, D(2026, 11, 2), prog)
    assert st == StreakStats("day", 2, 2, 2, 2, 1.0)


def test_best_streak_preserved_across_multiple_breaks():
    plan = _daily(D(2026, 11, 1))
    # 1-2 done (2), 3 miss, 4-7 done (4), 8 miss, 9-10 done (2)
    prog = {D(2026, 11, d): 1.0 for d in (1, 2, 4, 5, 6, 7, 9, 10)}
    st = compute_streaks(plan, D(2026, 11, 10), prog)
    assert (st.current_streak, st.best_streak, st.completed_count, st.due_count) == (2, 4, 8, 10)
    assert st == streak_naive(plan, D(2026, 11, 10), prog)


def test_today_before_created_returns_zeros():
    plan = _daily(D(2026, 11, 10))
    st = compute_streaks(plan, D(2026, 11, 5), {})
    assert st == StreakStats("day", 0, 0, 0, 0, 0.0)


def test_today_is_not_scheduled_keeps_streak_and_rate():
    plan = _weekdays(D(2026, 11, 2), {1, 3, 5})
    prog = {D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0}
    st = compute_streaks(plan, D(2026, 11, 5), prog)  # T5
    assert st == StreakStats("day", 2, 2, 2, 2, 1.0)


# ---------- 3. Chuỗi N lần/tuần (4 test) ----------


def test_tpw_created_mid_week_prorates_requirement():
    # Tạo T6 (6/11), còn 3 ngày T6-T7-CN, N=5 => req = min(5, 3) = 3
    plan = _tpw(D(2026, 11, 6), 5)
    prog = {D(2026, 11, 6): 1.0, D(2026, 11, 7): 1.0, D(2026, 11, 8): 1.0}
    st = compute_streaks(plan, D(2026, 11, 8), prog)
    assert st == StreakStats("week", 1, 1, 1, 1, 1.0)


def test_tpw_current_week_reached_early_increments_immediately():
    plan = _tpw(D(2026, 11, 2), 3)
    prog = {D(2026, 11, 2): 1.0, D(2026, 11, 3): 1.0, D(2026, 11, 4): 1.0}
    # Mới thứ Tư (4/11) nhưng đã đủ 3/3 buổi
    st = compute_streaks(plan, D(2026, 11, 4), prog)
    assert st == StreakStats("week", 1, 1, 1, 1, 1.0)


def test_tpw_full_week_paused_is_skipped_not_counted_as_zero_ge_zero():
    # Tuần 1 (2-8/11) đạt; tuần 2 (9-15/11) dừng trọn 7 ngày; tuần 3 (16-22/11) đạt
    plan = _tpw(D(2026, 11, 2), 2, pauses=[(D(2026, 11, 9), D(2026, 11, 15))])
    prog = {
        D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0,
        D(2026, 11, 16): 1.0, D(2026, 11, 18): 1.0,
    }
    st = compute_streaks(plan, D(2026, 11, 22), prog)
    assert st == StreakStats("week", 2, 2, 2, 2, 1.0)


def test_tpw_partial_week_pause_reduces_requirement():
    # Tuần 2-8/11 dừng 5 ngày (4-8/11), còn 2 ngày hoạt động (2, 3/11), N=3 => req = 2
    plan = _tpw(D(2026, 11, 2), 3, pauses=[(D(2026, 11, 4), D(2026, 11, 8))])
    prog = {D(2026, 11, 2): 1.0, D(2026, 11, 3): 1.0}
    st = compute_streaks(plan, D(2026, 11, 8), prog)
    assert st == StreakStats("week", 1, 1, 1, 1, 1.0)


# ---------- 4. Ca biên nghiệp vụ (5 test) ----------


def test_pause_in_middle_of_daily_streak_preserves_streak():
    plan = _daily(D(2026, 11, 1), pauses=[(D(2026, 11, 3), D(2026, 11, 5))])
    prog = {D(2026, 11, 1): 1.0, D(2026, 11, 2): 1.0, D(2026, 11, 6): 1.0}
    st = compute_streaks(plan, D(2026, 11, 6), prog)
    assert st == StreakStats("day", 3, 3, 3, 3, 1.0)


def test_schedule_change_uses_historical_rule_and_current_unit_R11():
    # 2-8/11: daily (target 2000); từ 9/11 đổi sang weekdays 2-4-6 (target 1500)
    plan = Plan(
        D(2026, 11, 2),
        rules=(
            Rule("daily", D(2026, 11, 2), D(2026, 11, 8), target=2000),
            Rule("weekdays", D(2026, 11, 9), None, weekdays=frozenset({1, 3, 5}), target=1500),
        ),
    )
    prog = {D(2026, 11, d): 2000.0 for d in range(2, 9)}  # 7 ngày daily đạt
    prog[D(2026, 11, 9)] = 1500.0                         # T2 lịch mới đạt
    prog[D(2026, 11, 11)] = 1500.0                        # T4 lịch mới đạt (T3 nghỉ)
    st = compute_streaks(plan, D(2026, 11, 11), prog)
    assert st == StreakStats("day", 9, 9, 9, 9, 1.0)

    # Đổi từ times_per_week sang weekdays -> đơn vị tại ngày mới là "day", tại ngày cũ là "week"
    plan2 = Plan(
        D(2026, 11, 2),
        rules=(
            Rule("times_per_week", D(2026, 11, 2), D(2026, 11, 8), times_per_week=3),
            Rule("weekdays", D(2026, 11, 9), None, weekdays=frozenset({1, 3, 5})),
        ),
    )
    assert compute_streaks(plan2, D(2026, 11, 8), {}).unit == "week"
    assert compute_streaks(plan2, D(2026, 11, 11), {}).unit == "day"


def test_brand_new_habit_zero_due_no_zero_division():
    plan = _daily(D(2026, 11, 10))
    st = compute_streaks(plan, D(2026, 11, 10), {})
    assert st == StreakStats("day", 0, 0, 0, 0, 0.0)


def test_backfill_past_day_reconnects_streak():
    # Gym 2-4-6 tạo 2/11, dừng 9-11/11, làm 2/11, 4/11, 13/11 => thiếu 6/11
    plan = _weekdays(D(2026, 11, 2), {1, 3, 5}, pauses=[(D(2026, 11, 9), D(2026, 11, 11))])
    prog = {D(2026, 11, 2): 1.0, D(2026, 11, 4): 1.0, D(2026, 11, 13): 1.0}
    before = compute_streaks(plan, D(2026, 11, 13), prog)
    assert (before.current_streak, before.best_streak) == (1, 2)

    # Check-in bù ngày 6/11 -> chuỗi nối lại hoàn toàn (2/11, 4/11, 6/11, 13/11 = 4 ngày)
    prog[D(2026, 11, 6)] = 1.0
    after = compute_streaks(plan, D(2026, 11, 13), prog)
    assert after == StreakStats("day", 4, 4, 4, 4, 1.0)


def test_removing_progress_drops_streak_immediately():
    plan = _daily(D(2026, 11, 1))
    prog = {D(2026, 11, d): 1.0 for d in range(1, 5)}
    assert compute_streaks(plan, D(2026, 11, 4), prog).current_streak == 4
    del prog[D(2026, 11, 3)]
    st = compute_streaks(plan, D(2026, 11, 4), prog)
    assert (st.current_streak, st.best_streak, st.completed_count, st.due_count) == (1, 2, 3, 4)


# ---------- 5. Đối chiếu ngẫu nhiên (1 fuzz test: 300 kịch bản x 60 ngày) ----------


def test_random_300_scenarios_match_naive():
    rng = random.Random(20261218)
    base = D(2026, 10, 1)

    for _ in range(300):
        created = base + timedelta(days=rng.randint(0, 10))
        today = created + timedelta(days=rng.randint(0, 60))
        is_quant = rng.choice([False, True])

        def make_rule(eff_from: date, eff_to: date | None) -> Rule:
            ftype = rng.choice(["daily", "weekdays", "times_per_week"])
            target = float(rng.choice([10, 100, 2000])) if is_quant else None
            if ftype == "weekdays":
                k = rng.randint(1, 6)
                wds = frozenset(rng.sample(range(1, 8), k))
                return Rule("weekdays", eff_from, eff_to, weekdays=wds, target=target)
            if ftype == "times_per_week":
                return Rule("times_per_week", eff_from, eff_to, times_per_week=rng.randint(1, 7), target=target)
            return Rule("daily", eff_from, eff_to, target=target)

        # 50% có đổi lịch giữa chừng
        if (today - created).days >= 10 and rng.random() < 0.5:
            split = created + timedelta(days=rng.randint(3, (today - created).days - 2))
            rules = (make_rule(created, split - timedelta(days=1)), make_rule(split, None))
        else:
            rules = (make_rule(created, None),)

        # 0-2 kỳ tạm dừng ngẫu nhiên
        pauses = []
        for _ in range(rng.randint(0, 2)):
            ps = created + timedelta(days=rng.randint(0, max(0, (today - created).days)))
            pe = ps + timedelta(days=rng.randint(0, 9))
            pauses.append((ps, pe))

        plan = Plan(created, rules, tuple(pauses))

        progress: dict[date, float] = {}
        d = created
        while d <= today:
            r = rng.random()
            if r < 0.55:
                progress[d] = float(rng.choice([5, 10, 50, 100, 1500, 2000, 2500])) if is_quant else 1.0
            d += timedelta(days=1)

        fast = compute_streaks(plan, today, progress)
        ref = streak_naive(plan, today, progress)
        assert fast == ref
        assert 0 <= fast.current_streak <= fast.best_streak <= fast.completed_count <= fast.due_count
        assert 0.0 <= fast.completion_rate <= 1.0


# ---------- 6. API GET /habits/{id}/stats & tích hợp /habits, /today (3 test) ----------


def test_api_habit_stats_and_dynamic_recompute(client, clock):
    clock["today"] = D(2026, 11, 2)  # T2
    hid = client.post("/habits", json=GYM).json()["id"]
    client.post(f"/habits/{hid}/check-ins", json={})  # 2/11

    clock["today"] = D(2026, 11, 4)  # T4
    client.post(f"/habits/{hid}/check-ins", json={})  # 4/11

    # Quên 6/11; tạm dừng 9-11/11 (resume vào 12/11 => end_date = 11/11)
    clock["today"] = D(2026, 11, 9)
    client.post(f"/habits/{hid}/pause")
    clock["today"] = D(2026, 11, 12)
    client.post(f"/habits/{hid}/resume")

    clock["today"] = D(2026, 11, 13)  # T6
    client.post(f"/habits/{hid}/check-ins", json={})

    st = client.get(f"/habits/{hid}/stats").json()
    expected = {
        "habit_id": hid,
        "streak_unit": "day",
        "current_streak": 1,
        "best_streak": 2,
        "completed_count": 3,
        "due_count": 4,
        "completion_rate": 0.75,
    }
    assert expected.items() <= st.items()

    # Bù check-in 6/11 -> nối chuỗi lên 4 và tỷ lệ 1.0
    backfill_id = client.post(
        f"/habits/{hid}/check-ins", json={"date": "2026-11-06"}
    ).json()["id"]
    st2 = client.get(f"/habits/{hid}/stats").json()
    assert (st2["current_streak"], st2["best_streak"], st2["completion_rate"]) == (4, 4, 1.0)

    # Xóa check-in bù -> chuỗi quay lại 1, kỷ lục 2 tức thì
    assert client.delete(f"/check-ins/{backfill_id}").status_code == 204
    st3 = client.get(f"/habits/{hid}/stats").json()
    assert (st3["current_streak"], st3["best_streak"], st3["completion_rate"]) == (1, 2, 0.75)


def test_api_habit_stats_404_for_missing_or_deleted(client, clock):
    assert client.get("/habits/999/stats").status_code == 404
    clock["today"] = D(2026, 11, 2)
    hid = client.post("/habits", json=WATER).json()["id"]
    assert client.delete(f"/habits/{hid}").status_code == 204
    assert client.get(f"/habits/{hid}/stats").status_code == 404


def test_api_habits_and_today_embed_streak_fields(client, clock):
    clock["today"] = D(2026, 11, 2)  # T2
    w_id = client.post("/habits", json=WATER).json()["id"]
    r_id = client.post("/habits", json=RUN).json()["id"]

    # Uống nước đủ 2 ngày (2/11, 3/11); Chạy bộ đủ 3 buổi trong tuần (2, 3, 4/11)
    client.post(f"/habits/{w_id}/check-ins", json={"value": 2000})
    client.post(f"/habits/{r_id}/check-ins", json={})
    clock["today"] = D(2026, 11, 3)
    client.post(f"/habits/{w_id}/check-ins", json={"value": 2000})
    client.post(f"/habits/{r_id}/check-ins", json={})
    clock["today"] = D(2026, 11, 4)
    client.post(f"/habits/{r_id}/check-ins", json={})

    habits = {h["id"]: h for h in client.get("/habits").json()}
    assert (habits[w_id]["current_streak"], habits[w_id]["best_streak"], habits[w_id]["streak_unit"]) == (2, 2, "day")
    assert (habits[r_id]["current_streak"], habits[r_id]["best_streak"], habits[r_id]["streak_unit"]) == (1, 1, "week")

    today_items = {i["habit_id"]: i for i in client.get("/today").json()["items"]}
    assert (today_items[w_id]["current_streak"], today_items[w_id]["best_streak"], today_items[w_id]["streak_unit"]) == (2, 2, "day")
    assert (today_items[r_id]["current_streak"], today_items[r_id]["best_streak"], today_items[r_id]["streak_unit"]) == (1, 1, "week")