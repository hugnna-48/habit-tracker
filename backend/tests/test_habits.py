from datetime import date

import pytest
from sqlalchemy import select

from models import Habit, Pause, ScheduleVersion
from tests.conftest import GYM, RUN, WATER


def create(client, payload):
    r = client.post("/habits", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


# ---------- Tạo thói quen (5 loại) ----------


def test_create_daily_quantitative(client):
    h = create(client, WATER)
    assert h["status"] == "active"
    assert h["created_date"] == "2026-11-01"
    assert h["schedule"]["frequency_type"] == "daily"
    assert h["schedule"]["target_value"] == 2000
    assert h["schedule"]["effective_from"] == "2026-11-01"
    assert h["schedule"]["effective_to"] is None


def test_create_weekdays_binary(client):
    h = create(client, GYM)
    assert h["schedule"]["weekdays"] == [1, 3, 5]
    assert h["unit"] is None


def test_create_times_per_week(client):
    h = create(client, RUN)
    assert h["schedule"]["times_per_week"] == 3
    assert h["schedule"]["weekdays"] is None


def test_create_daily_binary(client):
    h = create(
        client,
        {"name": "Đọc sách", "type": "binary", "schedule": {"frequency_type": "daily"}},
    )
    assert h["type"] == "binary"


def test_create_weekdays_are_sorted(client):
    payload = {**GYM, "schedule": {"frequency_type": "weekdays", "weekdays": [5, 1, 3]}}
    assert create(client, payload)["schedule"]["weekdays"] == [1, 3, 5]


# ---------- Dữ liệu sai ----------


def bad(payload, **changes):
    return {**payload, **changes}


@pytest.mark.parametrize(
    "payload",
    [
        bad(WATER, unit=None),  # định lượng thiếu đơn vị
        bad(WATER, schedule={"frequency_type": "daily"}),  # định lượng thiếu mục tiêu
        bad(WATER, schedule={"frequency_type": "daily", "target_value": 0}),
        bad(GYM, unit="ml"),  # nhị phân có đơn vị
        bad(GYM, schedule={"frequency_type": "weekdays", "weekdays": [0, 8]}),
        bad(GYM, schedule={"frequency_type": "weekdays", "weekdays": [1, 1]}),
        bad(GYM, schedule={"frequency_type": "weekdays", "weekdays": []}),
        bad(RUN, schedule={"frequency_type": "times_per_week", "times_per_week": 0}),
        bad(RUN, schedule={"frequency_type": "times_per_week", "times_per_week": 8}),
        bad(GYM, schedule={"frequency_type": "daily", "weekdays": [1]}),
        bad(GYM, name=""),
        bad(GYM, name="   "),
        bad(GYM, name="x" * 121),
        bad(GYM, type="khac"),
    ],
)
def test_create_invalid(client, payload):
    assert client.post("/habits", json=payload).status_code == 422


def test_invalid_create_writes_nothing(client, db_session):
    client.post("/habits", json=bad(WATER, unit=None))
    assert db_session.scalars(select(Habit)).all() == []


# ---------- Đọc ----------


def test_list_and_filter_by_status(client):
    a = create(client, GYM)
    create(client, WATER)
    client.post(f"/habits/{a['id']}/pause")
    assert len(client.get("/habits").json()) == 2
    paused = client.get("/habits", params={"status": "paused"}).json()
    assert [h["name"] for h in paused] == ["Tập gym"]


def test_get_unknown_habit_is_404(client):
    assert client.get("/habits/999").status_code == 404


# ---------- Sửa thông tin ----------


def test_patch_name(client):
    h = create(client, GYM)
    r = client.patch(f"/habits/{h['id']}", json={"name": "Gym buổi sáng"})
    assert r.status_code == 200 and r.json()["name"] == "Gym buổi sáng"


def test_patch_cannot_change_type_or_schedule(client):
    h = create(client, GYM)
    assert client.patch(f"/habits/{h['id']}", json={"type": "quantitative"}).status_code == 422
    assert client.patch(f"/habits/{h['id']}", json={"schedule": {}}).status_code == 422


def test_patch_unit_rules(client):
    binary = create(client, GYM)
    water = create(client, WATER)
    assert client.patch(f"/habits/{binary['id']}", json={"unit": "ml"}).status_code == 422
    assert client.patch(f"/habits/{water['id']}", json={"unit": None}).status_code == 422
    assert client.patch(f"/habits/{water['id']}", json={"unit": "lít"}).json()["unit"] == "lít"


def test_patch_created_date_earlier_pulls_first_schedule(client, clock):
    clock["today"] = date(2026, 11, 10)
    h = create(client, WATER)  # tạo 10/11
    r = client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-05"})
    assert r.status_code == 200
    body = r.json()
    assert body["created_date"] == "2026-11-05"
    assert body["schedule"]["effective_from"] == "2026-11-05"
    # Có thể check-in bù ở ngày mới mở rộng
    ci = client.post(f"/habits/{h['id']}/check-ins", json={"value": 2000, "date": "2026-11-06"})
    assert ci.status_code == 201


def test_patch_created_date_later_trims_old_schedules(client, clock):
    h = create(client, WATER)  # tạo 01/11
    clock["today"] = date(2026, 11, 10)
    client.put(f"/habits/{h['id']}/schedule", json={"frequency_type": "daily", "target_value": 1500})
    clock["today"] = date(2026, 11, 15)
    # Dời ngày bắt đầu lên 12/11: phiên bản 01/11–09/11 bị loại bỏ, phiên bản còn lại bắt đầu từ 12/11
    r = client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-12"})
    assert r.status_code == 200
    detail = client.get(f"/habits/{h['id']}").json()
    assert detail["created_date"] == "2026-11-12"
    assert len(detail["schedules"]) == 1
    assert detail["schedules"][0]["effective_from"] == "2026-11-12"
    assert detail["schedules"][0]["target_value"] == 1500


def test_patch_created_date_rejects_future_checkin_and_pause(client, clock):
    clock["today"] = date(2026, 11, 10)
    h = create(client, WATER)  # tạo 10/11
    assert client.patch(f"/habits/{h['id']}", json={"created_date": None}).status_code == 422
    assert client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-11"}).status_code == 422

    # Lùi về 01/11 rồi check-in ngày 05/11 -> không được dời sau 05/11
    assert client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-01"}).status_code == 200
    assert client.post(f"/habits/{h['id']}/check-ins", json={"value": 1000, "date": "2026-11-05"}).status_code == 201
    assert client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-06"}).status_code == 422
    assert client.patch(f"/habits/{h['id']}", json={"created_date": "2026-11-05"}).status_code == 200

    # Tạo thói quen khác có kỳ tạm dừng từ 03/11 -> không được dời sau 03/11
    clock["today"] = date(2026, 11, 1)
    g = create(client, GYM)
    clock["today"] = date(2026, 11, 3)
    client.post(f"/habits/{g['id']}/pause")
    clock["today"] = date(2026, 11, 6)
    assert client.patch(f"/habits/{g['id']}", json={"created_date": "2026-11-04"}).status_code == 422
    assert client.patch(f"/habits/{g['id']}", json={"created_date": "2026-11-03"}).status_code == 200


# ---------- Đổi lịch ----------


def test_change_schedule_twice_gives_three_versions(client, clock):
    h = create(client, GYM)  # 01/11: thứ 2-4-6
    clock["today"] = date(2026, 11, 15)
    client.put(
        f"/habits/{h['id']}/schedule",
        json={"frequency_type": "weekdays", "weekdays": [2, 4]},
    )
    clock["today"] = date(2026, 11, 20)
    r = client.put(
        f"/habits/{h['id']}/schedule",
        json={"frequency_type": "times_per_week", "times_per_week": 3},
    )
    versions = r.json()["schedules"]
    assert len(versions) == 3
    spans = [(v["effective_from"], v["effective_to"]) for v in versions]
    assert spans == [
        ("2026-11-01", "2026-11-14"),
        ("2026-11-15", "2026-11-19"),
        ("2026-11-20", None),
    ]
    assert r.json()["schedule"]["times_per_week"] == 3
    # lịch cũ giữ nguyên
    assert versions[0]["weekdays"] == [1, 3, 5]


def test_change_target_keeps_old_target(client, clock):
    h = create(client, WATER)
    clock["today"] = date(2026, 11, 10)
    r = client.put(
        f"/habits/{h['id']}/schedule",
        json={"frequency_type": "daily", "target_value": 1500},
    )
    old, new = r.json()["schedules"]
    assert old["target_value"] == 2000 and old["effective_to"] == "2026-11-09"
    assert new["target_value"] == 1500 and new["effective_from"] == "2026-11-10"


def test_change_schedule_on_creation_day_edits_in_place(client):
    h = create(client, GYM)
    r = client.put(
        f"/habits/{h['id']}/schedule",
        json={"frequency_type": "weekdays", "weekdays": [2, 4]},
    )
    assert r.status_code == 200
    assert len(r.json()["schedules"]) == 1
    assert r.json()["schedule"]["weekdays"] == [2, 4]


def test_same_schedule_creates_no_new_version(client, clock):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 5)
    r = client.put(f"/habits/{h['id']}/schedule", json=GYM["schedule"])
    assert len(r.json()["schedules"]) == 1


def test_schedule_must_match_habit_type(client):
    water = create(client, WATER)
    gym = create(client, GYM)
    no_target = {"frequency_type": "daily"}
    with_target = {"frequency_type": "daily", "target_value": 5}
    assert client.put(f"/habits/{water['id']}/schedule", json=no_target).status_code == 422
    assert client.put(f"/habits/{gym['id']}/schedule", json=with_target).status_code == 422


# ---------- Tạm dừng, tiếp tục ----------


def test_pause_then_resume_next_day(client, clock, db_session):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 10)
    r = client.post(f"/habits/{h['id']}/pause")
    assert r.json()["status"] == "paused"
    clock["today"] = date(2026, 11, 15)
    r = client.post(f"/habits/{h['id']}/resume")
    assert r.json()["status"] == "active"
    # ngày 10 đến 14 là tạm dừng; ngày 15 đã hoạt động lại
    assert r.json()["pauses"] == [
        {"id": 1, "start_date": "2026-11-10", "end_date": "2026-11-14"}
    ]


def test_pause_twice_is_409(client):
    h = create(client, GYM)
    assert client.post(f"/habits/{h['id']}/pause").status_code == 200
    assert client.post(f"/habits/{h['id']}/pause").status_code == 409


def test_resume_when_not_paused_is_409(client):
    h = create(client, GYM)
    assert client.post(f"/habits/{h['id']}/resume").status_code == 409


def test_pause_and_resume_same_day_leaves_no_pause_row(client, db_session):
    h = create(client, GYM)
    client.post(f"/habits/{h['id']}/pause")
    r = client.post(f"/habits/{h['id']}/resume")
    assert r.status_code == 200
    assert r.json()["pauses"] == []
    assert db_session.scalars(select(Pause)).all() == []


def test_pause_resume_pause_again(client, clock):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 3)
    client.post(f"/habits/{h['id']}/pause")
    clock["today"] = date(2026, 11, 5)
    client.post(f"/habits/{h['id']}/resume")
    clock["today"] = date(2026, 11, 8)
    r = client.post(f"/habits/{h['id']}/pause")
    assert [(p["start_date"], p["end_date"]) for p in r.json()["pauses"]] == [
        ("2026-11-03", "2026-11-04"),
        ("2026-11-08", None),
    ]


def test_pause_with_custom_past_date_keeps_existing_checkins(client, clock):
    h = create(client, WATER)  # tạo 01/11
    clock["today"] = date(2026, 11, 5)
    assert client.post(f"/habits/{h['id']}/check-ins", json={"value": 2000, "date": "2026-11-04"}).status_code == 201
    r = client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-03"})
    assert r.status_code == 200
    assert r.json()["status"] == "paused"
    assert r.json()["pauses"] == [{"id": 1, "start_date": "2026-11-03", "end_date": None}]
    # Check-in ngày 04/11 vẫn còn trong DB nhưng lịch coi là paused
    assert len(client.get(f"/habits/{h['id']}/check-ins?date=2026-11-04").json()) == 1
    cal = {d["date"]: d["state"] for d in client.get(f"/habits/{h['id']}/calendar?month=2026-11").json()["days"]}
    assert cal["2026-11-03"] == "paused" and cal["2026-11-04"] == "paused"


def test_pause_custom_date_future_rejected(client, clock):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 5)
    assert client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-06"}).status_code == 422


def test_pause_custom_date_before_created_rejected(client, clock):
    clock["today"] = date(2026, 11, 5)
    h = create(client, GYM)
    assert client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-04"}).status_code == 422


def test_pause_custom_date_overlapping_previous_pause_rejected(client, clock):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 3)
    client.post(f"/habits/{h['id']}/pause")
    clock["today"] = date(2026, 11, 6)
    client.post(f"/habits/{h['id']}/resume")  # kỳ cũ: 03/11 – 05/11
    clock["today"] = date(2026, 11, 10)
    assert client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-05"}).status_code == 422
    assert client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-04"}).status_code == 422
    assert client.post(f"/habits/{h['id']}/pause", json={"start_date": "2026-11-06"}).status_code == 200


def test_resume_with_custom_past_date_closes_pause_earlier(client, clock):
    h = create(client, WATER)  # tạo 01/11
    clock["today"] = date(2026, 11, 5)
    client.post(f"/habits/{h['id']}/pause")
    clock["today"] = date(2026, 11, 15)
    r = client.post(f"/habits/{h['id']}/resume", json={"resume_date": "2026-11-10"})
    assert r.status_code == 200
    assert r.json()["status"] == "active"
    assert r.json()["pauses"] == [
        {"id": 1, "start_date": "2026-11-05", "end_date": "2026-11-09"}
    ]
    # Ngày 10/11 đã hoạt động trở lại nên có thể check-in bù
    assert client.post(f"/habits/{h['id']}/check-ins", json={"value": 2000, "date": "2026-11-10"}).status_code == 201


def test_resume_on_pause_start_date_cancels_pause(client, clock, db_session):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 5)
    client.post(f"/habits/{h['id']}/pause")
    clock["today"] = date(2026, 11, 15)
    r = client.post(f"/habits/{h['id']}/resume", json={"resume_date": "2026-11-05"})
    assert r.status_code == 200
    assert r.json()["status"] == "active"
    assert r.json()["pauses"] == []
    assert db_session.scalars(select(Pause)).all() == []


def test_resume_custom_date_invalid_rejected(client, clock):
    h = create(client, GYM)
    clock["today"] = date(2026, 11, 5)
    client.post(f"/habits/{h['id']}/pause")
    clock["today"] = date(2026, 11, 10)
    # Tương lai bị chặn
    assert client.post(f"/habits/{h['id']}/resume", json={"resume_date": "2026-11-11"}).status_code == 422
    # Trước ngày bắt đầu tạm dừng (05/11) bị chặn
    assert client.post(f"/habits/{h['id']}/resume", json={"resume_date": "2026-11-04"}).status_code == 422


# ---------- Xóa mềm ----------


def test_soft_delete(client, db_session):
    h = create(client, GYM)
    assert client.delete(f"/habits/{h['id']}").status_code == 204
    assert client.get("/habits").json() == []
    assert client.get(f"/habits/{h['id']}").status_code == 404
    assert client.delete(f"/habits/{h['id']}").status_code == 404
    # dòng vẫn còn trong DB, kèm lịch của nó
    row = db_session.get(Habit, h["id"])
    assert row is not None and row.deleted_at is not None
    assert len(db_session.scalars(select(ScheduleVersion)).all()) == 1


def test_cannot_pause_or_change_deleted_habit(client):
    h = create(client, GYM)
    client.delete(f"/habits/{h['id']}")
    assert client.post(f"/habits/{h['id']}/pause").status_code == 404
    assert client.put(f"/habits/{h['id']}/schedule", json=GYM["schedule"]).status_code == 404


# /today


def test_today_lists_only_due_habits(client, clock):
    clock["today"] = date(2026, 11, 2)  # thứ Hai
    for h in (GYM, WATER, RUN):
        assert client.post("/habits", json=h).status_code == 201
    body = client.get("/today").json()
    assert body["total"] == 3 and body["done_count"] == 0

    clock["today"] = date(2026, 11, 3)  # thứ Ba: gym không có lịch
    names = [i["name"] for i in client.get("/today").json()["items"]]
    assert "Tập gym" not in names and len(names) == 2