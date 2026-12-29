from datetime import date
import os
from pathlib import Path

from fastapi import Body, Depends, FastAPI, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import schemas
import services
from database import get_db
from models import Habit, HabitStatus

app = FastAPI(title="Habit Tracker")

_cors_env = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
CORS_ORIGINS = [o.strip() for o in _cors_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health(db: Session = Depends(get_db)):
    return {"status": "ok", "habits": db.scalar(select(func.count(Habit.id)))}


# ---------- Ngày 2: tạo ----------


@app.post("/habits", response_model=schemas.HabitOut, status_code=201)
def create_habit(
    data: schemas.HabitCreate,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    return services.to_out(services.create_habit(db, data, today))


@app.get("/habits", response_model=list[schemas.HabitOut])
def list_habits(
    status: HabitStatus | None = None,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    return [
        services.to_out(h, services._habit_streak(db, h, today))
        for h in services.list_habits(db, status)
    ]


@app.get("/habits/{habit_id}", response_model=schemas.HabitDetail)
def get_habit(
    habit_id: int,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.to_detail(habit, services._habit_streak(db, habit, today))


# ---------- Ngày 4: sửa và đổi lịch ----------


@app.patch("/habits/{habit_id}", response_model=schemas.HabitOut)
def update_habit(
    habit_id: int,
    data: schemas.HabitUpdate,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.to_out(services.update_habit(db, habit, data, today))


@app.put("/habits/{habit_id}/schedule", response_model=schemas.HabitDetail)
def change_schedule(
    habit_id: int,
    data: schemas.ScheduleIn,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.to_detail(services.change_schedule(db, habit, data, today))


# ---------- Ngày 5: tạm dừng, tiếp tục, xóa ----------


@app.post("/habits/{habit_id}/pause", response_model=schemas.HabitDetail)
def pause_habit(
    habit_id: int,
    data: schemas.PauseCreate | None = Body(default=None),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    start_date = data.start_date if data is not None else None
    return services.to_detail(services.pause_habit(db, habit, today, start_date))


@app.post("/habits/{habit_id}/resume", response_model=schemas.HabitDetail)
def resume_habit(
    habit_id: int,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.to_detail(services.resume_habit(db, habit, today))


@app.delete("/habits/{habit_id}", status_code=204)
def delete_habit(habit_id: int, db: Session = Depends(get_db)):
    services.soft_delete_habit(db, services.get_habit_or_404(db, habit_id))
    return Response(status_code=204)


# ---------- Tuần 4 + Tuần 5: /today, check-in, lịch tháng ----------


@app.get("/today")
def today_view(
    day: date | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    return services.today_list(db, day or today)


@app.post(
    "/habits/{habit_id}/check-ins",
    response_model=schemas.CheckInOut,
    status_code=201,
)
def add_check_in(
    habit_id: int,
    data: schemas.CheckInCreate,
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.add_check_in(db, habit, data, today)


@app.get("/habits/{habit_id}/check-ins", response_model=list[schemas.CheckInOut])
def list_check_ins(
    habit_id: int,
    day: date | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return [
        services._check_in_out(db, habit, c)
        for c in services.list_check_ins(db, habit, day or today)
    ]


@app.delete("/check-ins/{check_in_id}", status_code=204)
def delete_check_in(check_in_id: int, db: Session = Depends(get_db)):
    services.delete_check_in(db, check_in_id)
    return Response(status_code=204)


@app.get("/habits/{habit_id}/calendar")
def month_calendar(
    habit_id: int,
    month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    year, mon = int(month[:4]), int(month[5:])
    return services.month_calendar(db, habit, year, mon, today)


# ---------- Tuần 6 + Tuần 7: Streak & thống kê (R7, R8, R9, R11) ----------


@app.get("/habits/{habit_id}/stats", response_model=schemas.HabitStatsOut)
def habit_stats(
    habit_id: int,
    period: schemas.PeriodKind = "week",
    count: int = Query(default=8, ge=1, le=26),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    habit = services.get_habit_or_404(db, habit_id)
    return services.habit_stats(db, habit, today, period, count)


@app.get("/stats/summary", response_model=schemas.StatsSummaryOut)
def stats_summary(
    period: schemas.PeriodKind = "week",
    day: date | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    today: date = Depends(services.get_today),
):
    return services.stats_summary(db, period, day or today, today)


# ---------- Tuần 8: Phục vụ giao diện build tĩnh (frontend/dist) ----------

DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST_DIR.is_dir():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/", include_in_schema=False)
    def serve_spa():
        return FileResponse(DIST_DIR / "index.html")