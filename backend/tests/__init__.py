from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import get_db
from main import app
from models import Base
from services import get_today


@pytest.fixture
def db_session():
    """Mỗi test một DB SQLite trong bộ nhớ, sạch hoàn toàn."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,  # giữ một kết nối duy nhất để DB trong bộ nhớ không biến mất
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False)()
    yield session
    session.close()


@pytest.fixture
def clock():
    """Đồng hồ giả: test đổi clock['today'] để 'sang ngày mới'."""
    return {"today": date(2026, 11, 1)}


@pytest.fixture
def client(db_session, clock):
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_today] = lambda: clock["today"]
    yield TestClient(app)
    app.dependency_overrides.clear()


# ---------- Dữ liệu mẫu ----------

GYM = {
    "name": "Tập gym",
    "type": "binary",
    "schedule": {"frequency_type": "weekdays", "weekdays": [1, 3, 5]},
}
WATER = {
    "name": "Uống nước",
    "type": "quantitative",
    "unit": "ml",
    "schedule": {"frequency_type": "daily", "target_value": 2000},
}
RUN = {
    "name": "Chạy bộ",
    "type": "binary",
    "schedule": {"frequency_type": "times_per_week", "times_per_week": 3},
}