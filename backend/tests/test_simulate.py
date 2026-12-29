import pytest

from simulate import (
    EXPECTED_FINAL,
    EXPECTED_MONTHLY_SUMMARY,
    run_simulation,
)


@pytest.fixture(scope="module")
def sim():
    """Chạy kịch bản mô phỏng 30 ngày một lần cho toàn bộ module test."""
    return run_simulation()


def test_simulation_30_days_runs_all_30_days(sim):
    assert len(sim.daily) == 30
    assert sim.daily[0].day.isoformat() == "2026-11-01"
    assert sim.daily[-1].day.isoformat() == "2026-11-30"


def test_simulation_30_days_all_5_habits_match_hand_calculated_stats(sim):
    for key, exp in EXPECTED_FINAL.items():
        st = sim.stats_by_key[key]
        assert st["streak_unit"] == exp["streak_unit"], key
        assert st["current_streak"] == exp["current_streak"], key
        assert st["best_streak"] == exp["best_streak"], key
        assert st["completed_count"] == exp["completed_count"], key
        assert st["due_count"] == exp["due_count"], key
        assert st["completion_rate"] == pytest.approx(exp["completion_rate"]), key
        assert st["total_value"] == pytest.approx(exp["total_value"]), key


def test_simulation_30_days_calendar_states_match_expected(sim):
    def state_map(key: str) -> dict[int, str]:
        return {int(d["date"][-2:]): d["state"] for d in sim.calendars_by_key[key]["days"]}

    gym = state_map("gym")
    for paused_day in range(16, 21):
        assert gym[paused_day] == "paused"
    assert gym[6] == "missed"
    assert gym[23] == "done" and gym[30] == "done"

    water = state_map("water")
    assert water[5] == "partial" and water[10] == "missed" and water[20] == "partial"
    assert water[15] == "done" and water[16] == "done"

    read = state_map("read")
    assert read[4] == "missed" and read[11] == "partial"
    assert read[17] == "not_scheduled"  # T3 sau khi đổi sang T2-4-6
    assert read[18] == "done"

    med = state_map("meditate")
    assert all(med[day] == "done" for day in range(1, 31))


def test_simulation_30_days_monthly_summary_matches_hand_calculation(sim):
    ms = sim.monthly_summary
    assert ms["done_count"] == EXPECTED_MONTHLY_SUMMARY["done_count"]
    assert ms["due_count"] == EXPECTED_MONTHLY_SUMMARY["due_count"]
    assert ms["missed_count"] == EXPECTED_MONTHLY_SUMMARY["missed_count"]
    assert ms["completion_rate"] == pytest.approx(EXPECTED_MONTHLY_SUMMARY["completion_rate"])
    assert ms["best_habit"]["name"] == EXPECTED_MONTHLY_SUMMARY["best_habit_name"]


def test_simulation_30_days_r11_past_calendar_unchanged_after_day16_changes(sim):
    for key in sim.habit_ids:
        assert sim.calendars_by_key[key]["days"][:15] == sim.pre_change_calendars[key], key


def test_simulation_30_days_daily_key_milestones(sim):
    by_day = {rec.day.day: rec for rec in sim.daily}
    # Ngày 01/11 (CN): Nước, Chạy bộ, Thiền -> 3/3 (100%)
    assert (by_day[1].done_count, by_day[1].total) == (3, 3)
    # Ngày 06/11 (T6): Gym bỏ lỡ, Chạy bộ chưa đủ 3 buổi tuần 1 -> Nước, Đọc sách, Thiền xong (3/5)
    assert (by_day[6].done_count, by_day[6].total) == (3, 5)
    # Ngày 18/11 (T4): Gym đang tạm dừng (không hiện trong /today) -> Nước, Chạy bộ, Đọc sách, Thiền (4/4)
    assert (by_day[18].done_count, by_day[18].total) == (4, 4)
    # Ngày 20/11 (T6): Gym đang tạm dừng, Nước partial (2000/2500), Chạy bộ còn thiếu 1 buổi -> 2/4
    assert (by_day[20].done_count, by_day[20].total) == (2, 4)
    # Ngày 30/11 (T2): cả 5 thói quen đều hoàn thành -> 5/5 (100%)
    assert (by_day[30].done_count, by_day[30].total) == (5, 5)