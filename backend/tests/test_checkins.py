from datetime import date

import pytest

from tests.conftest import GYM, RUN, WATER

D = date


def make(client, clock, habit, day=D(2026, 11, 2)):
    clock["today"] = day
    r = client.post("/habits", json=habit)
    assert r.status_code == 201
    return r.json()["id"]


def ci(client, hid, **body):
    return client.post(f"/habits/{hid}/check-ins", json=body)


# ---------- Check-in: ghi nhận ----------


def test_binary_check_in_marks_done(client, clock):
    hid = make(client, clock, GYM)  # thứ Hai
    r = ci(client, hid)
    assert r.status_code == 201
    assert r.json()["day_done"] is True and r.json()["value"] == 1.0
    today = client.get("/today").json()
    assert today["done_count"] == 1 and today["completion_rate"] == 1.0


def test_binary_double_check_in_does_not_exceed_one(client, clock):
    hid = make(client, clock, GYM)
    ci(client, hid)
    r = ci(client, hid)
    assert r.json()["day_progress"] == 1.0
    assert client.get("/today").json()["items"][0]["progress"] == 1.0


def test_quantitative_accumulates_several_times_a_day(client, clock):
    hid = make(client, clock, WATER)
    assert ci(client, hid, value=500).json()["day_done"] is False
    r = ci(client, hid, value=700)
    assert r.json()["day_progress"] == 1200 and r.json()["day_done"] is False
    item = client.get("/today").json()["items"][0]
    assert item["partial"] is True and item["done"] is False
    r = ci(client, hid, value=800)
    assert r.json()["day_progress"] == 2000 and r.json()["day_done"] is True
    assert client.get("/today").json()["items"][0]["partial"] is False


def test_quantitative_exceeding_target_still_done(client, clock):
    hid = make(client, clock, WATER)
    assert ci(client, hid, value=2600).json()["day_done"] is True


@pytest.mark.parametrize(
    "habit,body",
    [
        (WATER, {}),                       # định lượng thiếu value
        (WATER, {"value": 0}),
        (WATER, {"value": -5}),
        (GYM, {"value": 2}),               # nhị phân chỉ nhận 1
        (GYM, {"value": 0}),
        (GYM, {"unknown": 1}),             # trường lạ
        (GYM, {"note": "x" * 256}),
    ],
)
def test_invalid_check_in_rejected_and_not_stored(client, clock, habit, body):
    hid = make(client, clock, habit)
    assert ci(client, hid, **body).status_code == 422
    assert client.get(f"/habits/{hid}/check-ins").json() == []


def test_future_date_rejected(client, clock):
    hid = make(client, clock, GYM)
    assert ci(client, hid, date="2026-11-03").status_code == 422


def test_before_created_rejected(client, clock):
    hid = make(client, clock, GYM)
    assert ci(client, hid, date="2026-11-01").status_code == 422


def test_back_fill_yesterday_allowed(client, clock):
    hid = make(client, clock, WATER)
    clock["today"] = D(2026, 11, 3)
    r = ci(client, hid, value=2000, date="2026-11-02")
    assert r.status_code == 201 and r.json()["day_done"] is True
    cal = client.get(f"/habits/{hid}/calendar?month=2026-11").json()
    assert cal["days"][1]["state"] == "done"


def test_unknown_or_deleted_habit_404(client, clock):
    assert ci(client, 999).status_code == 404
    hid = make(client, clock, GYM)
    client.delete(f"/habits/{hid}")
    assert ci(client, hid).status_code == 404


# ---------- Check-in và tạm dừng ----------


def test_check_in_while_paused_rejected(client, clock):
    hid = make(client, clock, WATER)
    client.post(f"/habits/{hid}/pause")
    assert ci(client, hid, value=100).status_code == 409


def test_back_fill_into_paused_period_rejected_but_before_ok(client, clock):
    hid = make(client, clock, WATER)  # tạo 2/11
    clock["today"] = D(2026, 11, 5)
    client.post(f"/habits/{hid}/pause")      # dừng từ 5/11
    clock["today"] = D(2026, 11, 8)
    client.post(f"/habits/{hid}/resume")     # end_date = 7/11
    assert ci(client, hid, value=100, date="2026-11-06").status_code == 409
    assert ci(client, hid, value=100, date="2026-11-07").status_code == 409
    assert ci(client, hid, value=100, date="2026-11-04").status_code == 201
    assert ci(client, hid, value=100).status_code == 201  # 8/11 đã hoạt động lại


# ---------- Xóa và liệt kê ----------


def test_delete_check_in_lowers_progress(client, clock):
    hid = make(client, clock, WATER)
    a = ci(client, hid, value=1000).json()["id"]
    ci(client, hid, value=500)
    assert client.delete(f"/check-ins/{a}").status_code == 204
    assert client.get("/today").json()["items"][0]["progress"] == 500


def test_delete_unknown_check_in_404(client):
    assert client.delete("/check-ins/12345").status_code == 404


def test_list_check_ins_by_day(client, clock):
    hid = make(client, clock, WATER)
    ci(client, hid, value=300)
    ci(client, hid, value=400, note="sau bữa trưa")
    rows = client.get(f"/habits/{hid}/check-ins").json()
    assert [r["value"] for r in rows] == [300, 400]
    assert client.get(f"/habits/{hid}/check-ins?date=2026-11-01").json() == []


# ---------- /today với tiến độ thật ----------


def test_today_completion_rate_with_progress(client, clock):
    g = make(client, clock, GYM)
    make(client, clock, WATER)
    make(client, clock, RUN)
    ci(client, g)
    body = client.get("/today").json()
    assert (body["done_count"], body["total"]) == (1, 3)
    assert body["completion_rate"] == pytest.approx(0.3333, abs=1e-4)


def test_times_per_week_disappears_after_n_check_ins(client, clock):
    hid = make(client, clock, RUN)  # thứ Hai 2/11
    for day in (D(2026, 11, 2), D(2026, 11, 3), D(2026, 11, 4)):
        clock["today"] = day
        ci(client, hid)
    clock["today"] = D(2026, 11, 5)
    assert client.get("/today").json()["items"] == []     # đủ 3 lần, hết cần
    clock["today"] = D(2026, 11, 9)                       # tuần mới
    item = client.get("/today").json()["items"][0]
    assert (item["week_done"], item["week_required"]) == (0, 3)


# ---------- Lịch tháng ----------


@pytest.mark.parametrize("month", ["2026-13", "2026-00", "abc", "2026-1", ""])
def test_calendar_invalid_month(client, clock, month):
    hid = make(client, clock, GYM)
    assert client.get(f"/habits/{hid}/calendar?month={month}").status_code == 422


def test_calendar_unknown_habit_404(client):
    assert client.get("/habits/999/calendar?month=2026-11").status_code == 404


def test_calendar_states_daily(client, clock):
    hid = make(client, clock, WATER, day=D(2026, 11, 3))
    ci(client, hid, value=2000)                       # 3/11 xong
    clock["today"] = D(2026, 11, 4)
    ci(client, hid, value=900)                        # 4/11 một phần
    clock["today"] = D(2026, 11, 7)
    cal = client.get(f"/habits/{hid}/calendar?month=2026-11").json()
    st = {x["date"]: x["state"] for x in cal["days"]}
    assert len(cal["days"]) == 30
    assert st["2026-11-02"] == "before_created"
    assert st["2026-11-03"] == "done"
    assert st["2026-11-04"] == "partial"
    assert st["2026-11-05"] == "missed"
    assert st["2026-11-07"] == "pending"              # hôm nay chưa làm không phải thất bại
    assert st["2026-11-20"] == "pending"
    assert (cal["done_days"], cal["missed_days"]) == (1, 2)


def test_calendar_weekdays_not_scheduled(client, clock):
    hid = make(client, clock, GYM)                    # 2-4-6, tạo 2/11
    clock["today"] = D(2026, 11, 9)
    st = {x["date"]: x["state"] for x in client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"]}
    assert st["2026-11-02"] == "missed"
    assert st["2026-11-03"] == "not_scheduled"
    assert st["2026-11-08"] == "not_scheduled"
    assert st["2026-11-09"] == "pending"


def test_calendar_marks_paused_days(client, clock):
    hid = make(client, clock, WATER)
    clock["today"] = D(2026, 11, 5)
    client.post(f"/habits/{hid}/pause")
    clock["today"] = D(2026, 11, 8)
    client.post(f"/habits/{hid}/resume")
    st = {x["date"]: x["state"] for x in client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"]}
    assert [st[f"2026-11-0{d}"] for d in (4, 5, 6, 7, 8)] == ["missed", "paused", "paused", "paused", "pending"]


def test_calendar_times_per_week_rest_days(client, clock):
    hid = make(client, clock, RUN)
    clock["today"] = D(2026, 11, 8)
    ci(client, hid, date="2026-11-02")
    st = {x["date"]: x for x in client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"]}
    assert st["2026-11-02"]["state"] == "done"
    assert st["2026-11-04"]["state"] == "rest"        # ngày không làm không bị tính thất bại
    assert st["2026-11-04"]["week_required"] == 3


def test_calendar_history_unchanged_after_schedule_change(client, clock):
    hid = make(client, clock, WATER)                  # daily từ 2/11
    clock["today"] = D(2026, 11, 10)
    before = client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"][:9]
    client.put(
        f"/habits/{hid}/schedule",
        json={"frequency_type": "weekdays", "weekdays": [1, 3, 5], "target_value": 1500},
    )
    after = client.get(f"/habits/{hid}/calendar?month=2026-11").json()["days"]
    assert after[:9] == before                        # R11: quá khứ không đổi
    assert after[9]["state"] == "not_scheduled"       # 10/11 thứ Ba: lịch mới 2-4-6
    assert after[10]["state"] == "pending" and after[10]["target"] == 1500  # 11/11 thứ Tư
    assert before[3]["target"] == 2000                # mục tiêu cũ giữ nguyên

def test_create_habit_with_custom_past_created_date(client, clock):
    clock["today"] = D(2026, 11, 10)
    r = client.post("/habits", json={**WATER, "created_date": "2026-11-05"})
    assert r.status_code == 201
    assert r.json()["created_date"] == "2026-11-05"
    assert r.json()["schedule"]["effective_from"] == "2026-11-05"


def test_create_habit_with_future_created_date_rejected(client, clock):
    clock["today"] = D(2026, 11, 10)
    r = client.post("/habits", json={**WATER, "created_date": "2026-11-11"})
    assert r.status_code == 422


def test_today_endpoint_accepts_date_query(client, clock):
    hid = make(client, clock, WATER, day=D(2026, 11, 2))
    ci(client, hid, value=2000)
    clock["today"] = D(2026, 11, 5)
    past = client.get("/today?date=2026-11-02").json()
    assert past["date"] == "2026-11-02"
    assert past["done_count"] == 1 and past["items"][0]["done"] is True