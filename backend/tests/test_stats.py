from datetime import date, timedelta

import pytest

from schedule_engine import (
    Plan,
    Rule,
    compute_streaks,
    habit_series,
    period_bounds,
    prev_period_bounds,
    summarize_range,
)
from tests.conftest import GYM, RUN, WATER

D = date


def make(client, clock, habit, day=D(2026, 11, 2)):
    clock["today"] = day
    r = client.post("/habits", json=habit)
    assert r.status_code == 201
    return r.json()["id"]


def ci(client, hid, **body):
    r = client.post(f"/habits/{hid}/check-ins", json=body)
    assert r.status_code == 201
    return r.json()


# ---------- Nhóm 1: Hàm thuần thống kê (8 test) ----------


def test_period_and_prev_bounds():
    assert period_bounds("week", D(2026, 11, 5)) == (D(2026, 11, 2), D(2026, 11, 8))
    assert prev_period_bounds("week", D(2026, 11, 2)) == (D(2026, 10, 26), D(2026, 11, 1))
    assert period_bounds("month", D(2028, 2, 15)) == (D(2028, 2, 1), D(2028, 2, 29))
    assert prev_period_bounds("month", D(2027, 1, 1)) == (D(2026, 12, 1), D(2026, 12, 31))


def test_summarize_daily_and_quantitative_total():
    p = Plan(D(2026, 11, 2), (Rule("daily", D(2026, 11, 2), target=2000),))
    prog = {D(2026, 11, 2): 2000, D(2026, 11, 3): 1200, D(2026, 11, 4): 2500}
    st = summarize_range(p, D(2026, 11, 2), D(2026, 11, 8), D(2026, 11, 5), prog)
    assert (st.done_count, st.due_count, st.missed_count) == (2, 3, 1)
    assert st.total_value == 5700
    assert st.check_in_days == 2


def test_summarize_weekdays_ignores_unscheduled_and_paused():
    p = Plan(
        D(2026, 11, 2),
        (Rule("weekdays", D(2026, 11, 2), weekdays=frozenset({1, 3, 5})),),
        ((D(2026, 11, 6), D(2026, 11, 6)),),
    )
    st = summarize_range(
        p, D(2026, 11, 2), D(2026, 11, 8), D(2026, 11, 9), {D(2026, 11, 2): 1}
    )
    assert (st.done_count, st.due_count, st.missed_count) == (1, 2, 1)
    assert st.weekday_done == (1, 0, 0, 0, 0, 0, 0)


def test_summarize_times_per_week_partial_sessions():
    p = Plan(D(2026, 11, 2), (Rule("times_per_week", D(2026, 11, 2), times_per_week=3),))
    prog = {D(2026, 11, 2): 1, D(2026, 11, 5): 1}
    st = summarize_range(p, D(2026, 11, 2), D(2026, 11, 8), D(2026, 11, 10), prog)
    assert (st.done_count, st.due_count, st.missed_count) == (2, 3, 1)
    assert st.completion_rate == pytest.approx(2 / 3)


def test_summarize_ongoing_period_does_not_penalize_future():
    p = Plan(D(2026, 11, 2), (Rule("times_per_week", D(2026, 11, 2), times_per_week=3),))
    st = summarize_range(
        p, D(2026, 11, 2), D(2026, 11, 8), D(2026, 11, 4), {D(2026, 11, 2): 1}
    )
    assert (st.done_count, st.due_count, st.missed_count) == (1, 1, 0)
    assert st.completion_rate == 1.0


def test_summarize_month_boundary_times_per_week():
    p = Plan(D(2026, 11, 2), (Rule("times_per_week", D(2026, 11, 2), times_per_week=3),))
    prog = {}
    for w in (D(2026, 11, 2), D(2026, 11, 9), D(2026, 11, 16), D(2026, 11, 23)):
        for offset in (0, 2, 4):
            prog[w + timedelta(days=offset)] = 1.0
    st = summarize_range(p, D(2026, 11, 1), D(2026, 11, 30), D(2026, 12, 5), prog)
    assert (st.done_count, st.due_count, st.missed_count) == (12, 12, 0)
    assert st.completion_rate == 1.0


def test_summarize_full_paused_week_zero_due():
    p = Plan(
        D(2026, 11, 2),
        (Rule("times_per_week", D(2026, 11, 2), times_per_week=3),),
        ((D(2026, 11, 2), D(2026, 11, 8)),),
    )
    st = summarize_range(p, D(2026, 11, 2), D(2026, 11, 8), D(2026, 11, 10), {})
    assert (st.done_count, st.due_count, st.completion_rate) == (0, 0, 0.0)


def test_habit_series_chronological_order():
    p = Plan(D(2026, 11, 2), (Rule("daily", D(2026, 11, 2)),))
    prog = {D(2026, 11, i): 1.0 for i in range(2, 9)}
    series = habit_series(p, "week", 3, D(2026, 11, 16), prog)
    assert len(series) == 3
    assert [b.start for b in series] == [D(2026, 11, 2), D(2026, 11, 9), D(2026, 11, 16)]
    assert [b.done_count for b in series] == [7, 0, 0]


# ---------- Nhóm 2: API GET /stats/summary (7 test) ----------


def test_summary_empty_system(client):
    body = client.get("/stats/summary").json()
    assert body["active_habits"] == 0
    assert (body["done_count"], body["due_count"], body["completion_rate"]) == (0, 0, 0.0)
    assert body["best_habit"] is None and body["habits"] == []


def test_summary_weekly_combines_three_frequencies(client, clock):
    g = make(client, clock, GYM, D(2026, 11, 2))
    w = make(client, clock, WATER, D(2026, 11, 2))
    r = make(client, clock, RUN, D(2026, 11, 2))
    for d in ("2026-11-02", "2026-11-04", "2026-11-06"):
        clock["today"] = D.fromisoformat(d)
        ci(client, g)
    for day in range(2, 7):
        clock["today"] = D(2026, 11, day)
        ci(client, w, value=2000)
    for d in ("2026-11-03", "2026-11-05"):
        clock["today"] = D.fromisoformat(d)
        ci(client, r)

    clock["today"] = D(2026, 11, 9)
    body = client.get("/stats/summary?period=week&date=2026-11-05").json()
    assert (body["done_count"], body["due_count"], body["missed_count"]) == (10, 13, 3)
    assert body["completion_rate"] == pytest.approx(round(10 / 13, 4))


def test_summary_monthly_and_previous_delta(client, clock):
    hid = make(client, clock, GYM, D(2026, 11, 2))
    for d in ("2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11", "2026-11-13"):
        clock["today"] = D.fromisoformat(d)
        ci(client, hid)
    for d in ("2026-12-02", "2026-12-04"):
        clock["today"] = D.fromisoformat(d)
        ci(client, hid)

    clock["today"] = D(2026, 12, 5)
    dec = client.get("/stats/summary?period=month&date=2026-12-05").json()
    assert dec["completion_rate"] == 1.0
    assert dec["previous_rate"] == pytest.approx(round(6 / 13, 4))
    assert dec["rate_delta"] == pytest.approx(round(1.0 - round(6 / 13, 4), 4))


def test_summary_ranking_and_best_habit(client, clock):
    g = make(client, clock, GYM, D(2026, 11, 2))
    w = make(client, clock, WATER, D(2026, 11, 2))
    for d in ("2026-11-02", "2026-11-04", "2026-11-06"):
        clock["today"] = D.fromisoformat(d)
        ci(client, g)
    clock["today"] = D(2026, 11, 2)
    ci(client, w, value=2000)
    clock["today"] = D(2026, 11, 9)

    body = client.get("/stats/summary?period=week&date=2026-11-05").json()
    assert body["best_habit"]["name"] == "Tập gym"
    assert [h["name"] for h in body["habits"]] == ["Tập gym", "Uống nước"]


def test_summary_excludes_soft_deleted_habits(client, clock):
    g = make(client, clock, GYM, D(2026, 11, 2))
    w = make(client, clock, WATER, D(2026, 11, 2))
    ci(client, g)
    ci(client, w, value=2000)
    client.delete(f"/habits/{w}")

    body = client.get("/stats/summary?period=week&date=2026-11-02").json()
    assert body["active_habits"] == 1
    assert [h["habit_id"] for h in body["habits"]] == [g]


@pytest.mark.parametrize("query", ["period=year", "date=2026-99-99"])
def test_summary_invalid_params_422(client, query):
    assert client.get(f"/stats/summary?{query}").status_code == 422


# ---------- Nhóm 3: Mở rộng GET /habits/{id}/stats (5 test) ----------


def test_habit_stats_backward_compatible_default(client, clock):
    hid = make(client, clock, GYM, D(2026, 11, 2))
    ci(client, hid)
    clock["today"] = D(2026, 11, 4)
    ci(client, hid)
    body = client.get(f"/habits/{hid}/stats").json()
    assert (body["current_streak"], body["best_streak"], body["streak_unit"]) == (2, 2, "day")
    assert body["completion_rate"] == 1.0
    assert len(body["series"]) == 8


def test_habit_stats_monthly_series_and_total_value(client, clock):
    hid = make(client, clock, WATER, D(2026, 11, 2))
    ci(client, hid, value=2000)
    clock["today"] = D(2026, 11, 3)
    ci(client, hid, value=1500)
    clock["today"] = D(2026, 12, 1)
    ci(client, hid, value=2200)

    body = client.get(f"/habits/{hid}/stats?period=month&count=2").json()
    assert body["total_value"] == 5700
    assert [b["label"] for b in body["series"]] == ["2026-11", "2026-12"]
    assert [b["total_value"] for b in body["series"]] == [3500, 2200]


def test_habit_stats_weekday_distribution(client, clock):
    hid = make(client, clock, GYM, D(2026, 11, 2))
    for d in (D(2026, 11, 2), D(2026, 11, 4), D(2026, 11, 9)):
        clock["today"] = d
        ci(client, hid)
    body = client.get(f"/habits/{hid}/stats").json()
    assert body["weekday_done"] == [2, 0, 1, 0, 0, 0, 0]


def test_habit_stats_invalid_count_422(client, clock):
    hid = make(client, clock, GYM, D(2026, 11, 2))
    assert client.get(f"/habits/{hid}/stats?count=0").status_code == 422
    assert client.get(f"/habits/{hid}/stats?count=27").status_code == 422


def test_habit_stats_deleted_or_missing_404(client, clock):
    assert client.get("/habits/999/stats").status_code == 404
    hid = make(client, clock, GYM, D(2026, 11, 2))
    client.delete(f"/habits/{hid}")
    assert client.get(f"/habits/{hid}/stats").status_code == 404


# ---------- Nhóm 4: Kiểm chứng toàn diện R11 – đổi lịch nhiều lần (8 test) ----------


def _setup_three_phase_habit(client, clock):
    """Kịch bản chuẩn R11: 1 thói quen đổi lịch 3 lần + đổi mục tiêu + tạm dừng."""
    # Pha 1 (02/11 - 08/11): hằng ngày 2000 ml (đạt 5 ngày đầu, 07/11 uống 1600 partial, 08/11 nghỉ)
    hid = make(client, clock, WATER, D(2026, 11, 2))
    for day in range(2, 7):
        clock["today"] = D(2026, 11, day)
        ci(client, hid, value=2000)
    clock["today"] = D(2026, 11, 7)
    ci(client, hid, value=1600)

    clock["today"] = D(2026, 11, 9)
    snap_cal_p1 = client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"][:8]
    snap_week1 = client.get("/stats/summary?period=week&date=2026-11-05").json()

    # Pha 2 (09/11 - 22/11): đổi sang thứ 2-4-6 mục tiêu 1500 ml + tạm dừng 18-19/11
    r = client.put(
        f"/habits/{hid}/schedule",
        json={"frequency_type": "weekdays", "weekdays": [1, 3, 5], "target_value": 1500},
    )
    assert r.status_code == 200
    for d in (D(2026, 11, 9), D(2026, 11, 11), D(2026, 11, 13), D(2026, 11, 16)):
        clock["today"] = d
        ci(client, hid, value=1500)
    clock["today"] = D(2026, 11, 18)
    client.post(f"/habits/{hid}/pause")
    clock["today"] = D(2026, 11, 20)
    client.post(f"/habits/{hid}/resume")
    ci(client, hid, value=1500)

    clock["today"] = D(2026, 11, 23)
    snap_cal_p2 = client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"][:22]
    snap_week2 = client.get("/stats/summary?period=week&date=2026-11-12").json()
    snap_week3 = client.get("/stats/summary?period=week&date=2026-11-19").json()

    # Pha 3 (23/11 trở đi): đổi sang 3 lần/tuần mục tiêu 1200 ml
    r = client.put(
        f"/habits/{hid}/schedule",
        json={"frequency_type": "times_per_week", "times_per_week": 3, "target_value": 1200},
    )
    assert r.status_code == 200
    for d in (D(2026, 11, 23), D(2026, 11, 25), D(2026, 11, 28)):
        clock["today"] = d
        ci(client, hid, value=1200)
    clock["today"] = D(2026, 11, 30)
    return hid, snap_cal_p1, snap_cal_p2, snap_week1, snap_week2, snap_week3


def test_r11_three_schedule_changes_preserve_past_calendar(client, clock):
    hid, snap_p1, snap_p2, *_ = _setup_three_phase_habit(client, clock)
    days_after = client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"]
    assert days_after[:8] == snap_p1
    assert days_after[:22] == snap_p2


def test_r11_three_schedule_changes_preserve_past_streaks():
    r1 = Rule("daily", D(2026, 11, 2), D(2026, 11, 8), target=2000)
    p_before = Plan(D(2026, 11, 2), (r1,))
    prog = {D(2026, 11, d): 2000.0 for d in range(2, 7)}

    st_before = compute_streaks(p_before, D(2026, 11, 6), prog)

    r2 = Rule("weekdays", D(2026, 11, 9), D(2026, 11, 22), weekdays=frozenset({1, 3, 5}), target=1500)
    r3 = Rule("times_per_week", D(2026, 11, 23), times_per_week=3, target=1200)
    p_after = Plan(D(2026, 11, 2), (r1, r2, r3), ((D(2026, 11, 18), D(2026, 11, 19)),))

    st_after = compute_streaks(p_after, D(2026, 11, 6), prog)
    assert st_after == st_before
    assert (st_after.current_streak, st_after.best_streak) == (5, 5)


def test_r11_three_schedule_changes_preserve_past_weekly_stats(client, clock):
    _, _, _, snap_w1, snap_w2, snap_w3 = _setup_three_phase_habit(client, clock)
    w1_now = client.get("/stats/summary?period=week&date=2026-11-05").json()
    w2_now = client.get("/stats/summary?period=week&date=2026-11-12").json()
    w3_now = client.get("/stats/summary?period=week&date=2026-11-19").json()

    for old, now in ((snap_w1, w1_now), (snap_w2, w2_now), (snap_w3, w3_now)):
        assert (now["done_count"], now["due_count"], now["completion_rate"]) == (
            old["done_count"],
            old["due_count"],
            old["completion_rate"],
        )


def test_r11_previous_month_summary_unchanged_after_new_month_change(client, clock):
    hid, *_ = _setup_three_phase_habit(client, clock)
    clock["today"] = D(2026, 12, 1)
    nov_before = client.get("/stats/summary?period=month&date=2026-11-15").json()

    client.put(f"/habits/{hid}/schedule", json={"frequency_type": "daily", "target_value": 3000})
    clock["today"] = D(2026, 12, 3)
    client.post(f"/habits/{hid}/pause")

    nov_after = client.get("/stats/summary?period=month&date=2026-11-15").json()
    assert (nov_after["done_count"], nov_after["due_count"], nov_after["completion_rate"]) == (
        nov_before["done_count"],
        nov_before["due_count"],
        nov_before["completion_rate"],
    )


def test_r11_target_decrease_does_not_turn_past_partial_into_done(client, clock):
    hid, *_ = _setup_three_phase_habit(client, clock)
    cal = client.get(f"/habits/{hid}/calendar?month=2026-11").json()
    day_07 = next(x for x in cal["days"] if x["date"] == "2026-11-07")
    assert day_07["state"] == "partial" and day_07["target"] == 2000


def test_r11_midweek_switch_weekdays_to_times_per_week(client, clock):
    hid = make(client, clock, GYM, D(2026, 11, 2))
    ci(client, hid)
    clock["today"] = D(2026, 11, 4)
    client.put(f"/habits/{hid}/schedule", json={"frequency_type": "times_per_week", "times_per_week": 3})
    for d in (D(2026, 11, 4), D(2026, 11, 6), D(2026, 11, 8)):
        clock["today"] = d
        ci(client, hid)
    clock["today"] = D(2026, 11, 9)
    w = client.get("/stats/summary?period=week&date=2026-11-05").json()
    assert (w["done_count"], w["due_count"], w["completion_rate"]) == (4, 4, 1.0)


def test_r11_backfill_past_date_evaluated_against_old_rule(client, clock):
    hid, *_ = _setup_three_phase_habit(client, clock)
    r1 = ci(client, hid, value=1500, date="2026-11-08")
    assert r1["day_done"] is False
    r2 = ci(client, hid, value=500, date="2026-11-08")
    assert r2["day_done"] is True


def test_r11_schedule_versions_contiguous_non_overlapping(client, clock):
    hid, *_ = _setup_three_phase_habit(client, clock)
    versions = client.get(f"/habits/{hid}").json()["schedules"]
    assert len(versions) == 3
    for prev_v, next_v in zip(versions, versions[1:]):
        prev_to = D.fromisoformat(prev_v["effective_to"])
        next_from = D.fromisoformat(next_v["effective_from"])
        assert prev_to + timedelta(days=1) == next_from
    assert versions[-1]["effective_to"] is None