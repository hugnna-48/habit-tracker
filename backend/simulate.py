"""Kịch bản mô phỏng 30 ngày (01/11/2026 – 30/11/2026) phục vụ nghiệm thu đồ án.

Tạo 5 thói quen khác tần suất (nhị phân & định lượng), chạy tuần tự 30 ngày bằng
đồng hồ giả qua API thật (SQLite trong bộ nhớ) với đầy đủ tình huống:
- Nhiều check-in định lượng cộng dồn trong ngày
- Ngày làm dở (partial), ngày bỏ lỡ (missed)
- Tạm dừng giữa chừng (Tập gym: 16/11 – 20/11, tiếp tục 21/11)
- Đổi lịch & mục tiêu giữa tháng (16/11: Uống nước 2000->2500 ml; Đọc sách T2-T6 20->T2-4-6 30 trang)
- Tuần biên đầu tháng và cuối tháng cho N lần/tuần (Chạy bộ 3 lần/tuần)

Chạy trực tiếp:
    python simulate.py
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
import sys

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import get_db
from main import app
from models import Base
from services import get_today

START_DATE = date(2026, 11, 1)
END_DATE = date(2026, 11, 30)
WEEKDAY_VI = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]

# ---------- 5 thói quen mẫu (khớp Kế hoạch Tuần 4–8) ----------

HABITS_SPEC: list[tuple[str, dict]] = [
    (
        "gym",
        {
            "name": "Tập gym",
            "type": "binary",
            "schedule": {"frequency_type": "weekdays", "weekdays": [1, 3, 5]},
        },
    ),
    (
        "water",
        {
            "name": "Uống nước",
            "type": "quantitative",
            "unit": "ml",
            "schedule": {"frequency_type": "daily", "target_value": 2000},
        },
    ),
    (
        "run",
        {
            "name": "Chạy bộ",
            "type": "binary",
            "schedule": {"frequency_type": "times_per_week", "times_per_week": 3},
        },
    ),
    (
        "read",
        {
            "name": "Đọc sách",
            "type": "quantitative",
            "unit": "trang",
            "schedule": {
                "frequency_type": "weekdays",
                "weekdays": [1, 2, 3, 4, 5],
                "target_value": 20,
            },
        },
    ),
    (
        "meditate",
        {
            "name": "Thiền",
            "type": "binary",
            "schedule": {"frequency_type": "daily"},
        },
    ),
]

# ---------- Kịch bản check-in cố định theo ngày (1..30/11/2026) ----------

GYM_DONE_DAYS = {2, 4, 9, 11, 13, 23, 25, 27, 30}  # bỏ 06/11; tạm dừng 16..20/11
RUN_DONE_DAYS = {1, 2, 4, 7, 10, 12, 16, 18, 21, 24, 26, 28, 30}  # tuần 2 chỉ chạy 2/3
READ_DONE_P1 = {2, 3, 5, 6, 9, 10, 12, 13}  # bỏ 04/11; 11/11 đọc dở 10 trang
READ_DONE_P2 = {16, 18, 20, 23, 25, 27, 30}  # từ 16/11 đổi T2-4-6, 30 trang

# ---------- Đáp án tính tay tại cuối ngày 30/11/2026 ----------

EXPECTED_FINAL: dict[str, dict] = {
    "gym": {
        "name": "Tập gym",
        "streak_unit": "day",
        "current_streak": 7,
        "best_streak": 7,
        "completed_count": 9,
        "due_count": 10,
        "completion_rate": 0.9,
        "total_value": 9.0,
    },
    "water": {
        "name": "Uống nước",
        "streak_unit": "day",
        "current_streak": 10,
        "best_streak": 10,
        "completed_count": 27,
        "due_count": 30,
        "completion_rate": 0.9,
        "total_value": 64500.0,
    },
    "run": {
        "name": "Chạy bộ",
        "streak_unit": "week",
        "current_streak": 2,
        "best_streak": 2,
        "completed_count": 4,
        "due_count": 5,
        "completion_rate": 0.8,
        "total_value": 13.0,
    },
    "read": {
        "name": "Đọc sách",
        "streak_unit": "day",
        "current_streak": 9,
        "best_streak": 9,
        "completed_count": 15,
        "due_count": 17,
        "completion_rate": round(15 / 17, 4),
        "total_value": 380.0,
    },
    "meditate": {
        "name": "Thiền",
        "streak_unit": "day",
        "current_streak": 30,
        "best_streak": 30,
        "completed_count": 30,
        "due_count": 30,
        "completion_rate": 1.0,
        "total_value": 30.0,
    },
}

EXPECTED_MONTHLY_SUMMARY = {
    "done_count": 93,
    "due_count": 100,
    "missed_count": 7,
    "completion_rate": 0.93,
    "best_habit_name": "Thiền",
}


@dataclass
class DayRecord:
    day: date
    done_count: int
    total: int
    completion_rate: float
    events: list[str]


@dataclass
class SimulationResult:
    habit_ids: dict[str, int]
    daily: list[DayRecord]
    stats_by_key: dict[str, dict]
    calendars_by_key: dict[str, dict]
    pre_change_calendars: dict[str, list[dict]]  # snapshot 15 ngày đầu trước khi đổi lịch 16/11
    monthly_summary: dict


def _water_checkins_for_day(day_num: int) -> list[float]:
    """Chia nhỏ check-in định lượng thành 2-3 lần/ngày để kiểm chứng cộng dồn."""
    if day_num == 5:
        return [800.0, 700.0]  # 1500 < 2000 (partial)
    if day_num == 10:
        return []  # 0 (missed)
    if day_num == 20:
        return [1000.0, 1000.0]  # 2000 < 2500 (partial theo mục tiêu mới)
    if day_num <= 15:
        return [800.0, 700.0, 500.0]  # 2000 ml (đạt)
    return [1000.0, 1000.0, 500.0]  # 2500 ml (đạt mục tiêu mới)


def run_simulation() -> SimulationResult:
    """Chạy mô phỏng 30 ngày trên DB SQLite trong bộ nhớ (độc lập, không ghi file)."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False)()
    clock = {"today": START_DATE}

    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_today] = lambda: clock["today"]

    try:
        client = TestClient(app)

        # Ngày 01/11: khởi tạo 5 thói quen
        habit_ids: dict[str, int] = {}
        for key, payload in HABITS_SPEC:
            r = client.post("/habits", json=payload)
            assert r.status_code == 201, r.text
            habit_ids[key] = r.json()["id"]

        daily_records: list[DayRecord] = []
        pre_change_calendars: dict[str, list[dict]] = {}

        cur = START_DATE
        while cur <= END_DATE:
            clock["today"] = cur
            day_num = cur.day
            events: list[str] = []

            # Sự kiện chuyển pha ngày 16/11: chụp snapshot R11 TRƯỚC khi tạm dừng & đổi lịch
            if cur == date(2026, 11, 16):
                for key, hid in habit_ids.items():
                    cal = client.get(f"/habits/{hid}/calendar?month=2026-11").json()
                    pre_change_calendars[key] = cal["days"][:15]

                r = client.post(f"/habits/{habit_ids['gym']}/pause")
                assert r.status_code == 200
                events.append("Pause Tập gym")

                r = client.put(
                    f"/habits/{habit_ids['water']}/schedule",
                    json={"frequency_type": "daily", "target_value": 2500},
                )
                assert r.status_code == 200
                events.append("Đổi Uống nước -> 2500ml")

                r = client.put(
                    f"/habits/{habit_ids['read']}/schedule",
                    json={
                        "frequency_type": "weekdays",
                        "weekdays": [1, 3, 5],
                        "target_value": 30,
                    },
                )
                assert r.status_code == 200
                events.append("Đổi Đọc sách -> T2-4-6 30tr")

            # Sự kiện tiếp tục Tập gym ngày 21/11 (kỳ pause kết thúc 20/11)
            if cur == date(2026, 11, 21):
                r = client.post(f"/habits/{habit_ids['gym']}/resume")
                assert r.status_code == 200
                events.append("Resume Tập gym")

            # 1. Tập gym
            if day_num in GYM_DONE_DAYS:
                assert client.post(f"/habits/{habit_ids['gym']}/check-ins", json={}).status_code == 201

            # 2. Uống nước (nhiều check-in cộng dồn)
            for val in _water_checkins_for_day(day_num):
                assert (
                    client.post(
                        f"/habits/{habit_ids['water']}/check-ins",
                        json={"value": val},
                    ).status_code
                    == 201
                )

            # 3. Chạy bộ
            if day_num in RUN_DONE_DAYS:
                assert client.post(f"/habits/{habit_ids['run']}/check-ins", json={}).status_code == 201

            # 4. Đọc sách
            if day_num in READ_DONE_P1:
                assert (
                    client.post(f"/habits/{habit_ids['read']}/check-ins", json={"value": 20}).status_code
                    == 201
                )
            elif day_num == 11:
                assert (
                    client.post(f"/habits/{habit_ids['read']}/check-ins", json={"value": 10}).status_code
                    == 201
                )
            elif day_num in READ_DONE_P2:
                assert (
                    client.post(f"/habits/{habit_ids['read']}/check-ins", json={"value": 30}).status_code
                    == 201
                )

            # 5. Thiền (30/30)
            assert client.post(f"/habits/{habit_ids['meditate']}/check-ins", json={}).status_code == 201

            # Ghi nhận trạng thái cuối ngày từ /today
            today_resp = client.get("/today")
            assert today_resp.status_code == 200
            body = today_resp.json()
            daily_records.append(
                DayRecord(
                    day=cur,
                    done_count=body["done_count"],
                    total=body["total"],
                    completion_rate=body["completion_rate"],
                    events=events,
                )
            )

            cur += timedelta(days=1)

        # Thu thập kết quả cuối kỳ tại ngày 30/11/2026
        clock["today"] = END_DATE
        stats_by_key = {
            key: client.get(f"/habits/{hid}/stats?period=week&count=5").json()
            for key, hid in habit_ids.items()
        }
        calendars_by_key = {
            key: client.get(f"/habits/{hid}/calendar?month=2026-11").json()
            for key, hid in habit_ids.items()
        }
        monthly_summary = client.get("/stats/summary?period=month&date=2026-11-30").json()

        return SimulationResult(
            habit_ids=habit_ids,
            daily=daily_records,
            stats_by_key=stats_by_key,
            calendars_by_key=calendars_by_key,
            pre_change_calendars=pre_change_calendars,
            monthly_summary=monthly_summary,
        )
    finally:
        app.dependency_overrides.clear()
        session.close()


def print_report(res: SimulationResult) -> bool:
    """In bảng đối chiếu 30 ngày & kiểm tra khớp 100% đáp án tính tay."""
    print("=== MÔ PHỎNG 30 NGÀY (01/11/2026 – 30/11/2026) ===\n")
    print(f"{'Ngày':<12} {'Thứ':<4} {'Đạt/Cần':<9} {'Tỷ lệ':<8} Sự kiện")
    print("-" * 68)
    for rec in res.daily:
        wd = WEEKDAY_VI[rec.day.isoweekday() - 1]
        pct = f"{rec.completion_rate * 100:5.1f}%"
        ev = "; ".join(rec.events) if rec.events else ""
        print(f"{rec.day.isoformat():<12} {wd:<4} {rec.done_count}/{rec.total:<7} {pct:<8} {ev}")

    print("\n=== ĐỐI CHIẾU CUỐI KỲ: HỆ THỐNG VS. ĐÁP ÁN TÍNH TAY ===\n")
    print(
        f"{'Thói quen':<12} {'Đạt/Cần (HT | Tay)':<20} {'Streak (HT | Tay)':<19} "
        f"{'Kỷ lục':<9} {'Tổng lượng':<14} {'Khớp'}"
    )
    print("-" * 86)

    all_ok = True
    for key, exp in EXPECTED_FINAL.items():
        st = res.stats_by_key[key]
        ok = (
            st["streak_unit"] == exp["streak_unit"]
            and st["current_streak"] == exp["current_streak"]
            and st["best_streak"] == exp["best_streak"]
            and st["completed_count"] == exp["completed_count"]
            and st["due_count"] == exp["due_count"]
            and st["completion_rate"] == exp["completion_rate"]
            and st["total_value"] == exp["total_value"]
        )
        all_ok = all_ok and ok
        got_ratio = f"{st['completed_count']}/{st['due_count']}"
        exp_ratio = f"{exp['completed_count']}/{exp['due_count']}"
        got_streak = f"{st['current_streak']} {st['streak_unit']}"
        exp_streak = f"{exp['current_streak']} {exp['streak_unit']}"
        print(
            f"{exp['name']:<12} {f'{got_ratio} | {exp_ratio}':<20} "
            f"{f'{got_streak} | {exp_streak}':<19} "
            f"{st['best_streak']:<9} {st['total_value']:<14.0f} {'OK' if ok else 'SAI'}"
        )

    ms = res.monthly_summary
    ms_ok = (
        ms["done_count"] == EXPECTED_MONTHLY_SUMMARY["done_count"]
        and ms["due_count"] == EXPECTED_MONTHLY_SUMMARY["due_count"]
        and ms["missed_count"] == EXPECTED_MONTHLY_SUMMARY["missed_count"]
        and ms["completion_rate"] == EXPECTED_MONTHLY_SUMMARY["completion_rate"]
        and ms["best_habit"]["name"] == EXPECTED_MONTHLY_SUMMARY["best_habit_name"]
    )
    all_ok = all_ok and ms_ok

    r11_ok = all(
        res.calendars_by_key[k]["days"][:15] == res.pre_change_calendars[k]
        for k in res.habit_ids
    )
    all_ok = all_ok and r11_ok

    print("\n=== TỔNG HỢP THÁNG 11/2026 ===")
    print(
        f"Hệ thống : {ms['done_count']}/{ms['due_count']} "
        f"(bỏ lỡ {ms['missed_count']}, tỷ lệ {ms['completion_rate'] * 100:.2f}%, "
        f"tốt nhất: {ms['best_habit']['name']})"
    )
    print(
        f"Tính tay : {EXPECTED_MONTHLY_SUMMARY['done_count']}/{EXPECTED_MONTHLY_SUMMARY['due_count']} "
        f"(bỏ lỡ {EXPECTED_MONTHLY_SUMMARY['missed_count']}, "
        f"tỷ lệ {EXPECTED_MONTHLY_SUMMARY['completion_rate'] * 100:.2f}%, "
        f"tốt nhất: {EXPECTED_MONTHLY_SUMMARY['best_habit_name']}) -> {'OK' if ms_ok else 'SAI'}"
    )
    print(f"Bất biến lịch sử R11 (15 ngày đầu trước/sau đổi lịch 16/11): {'OK' if r11_ok else 'SAI'}")
    print(f"\nKẾT LUẬN: {'ĐẠT 100% NGHIỆM THU' if all_ok else 'CÓ SAI LỆCH'}")
    return all_ok


if __name__ == "__main__":
    ok = print_report(run_simulation())
    sys.exit(0 if ok else 1)