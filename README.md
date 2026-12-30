# Habit & Goal Tracker

Ứng dụng web theo dõi thói quen và mục tiêu cá nhân hỗ trợ đa tần suất (`hằng ngày`, `theo thứ trong tuần`, `N lần/tuần`), hai loại thói quen (`nhị phân` và `định lượng`), quản lý phiên bản lịch theo thời gian, tạm dừng không phá chuỗi, lịch tháng trực quan và thống kê chi tiết.

## Tính năng chính (R1 – R11)

- **Quản lý thói quen & cấu hình lịch (R1, R2, R3):**
  - Tạo, chỉnh sửa (tên, đơn vị, mục tiêu, tần suất, ngày bắt đầu theo dõi, màu đại diện), tạm dừng (từ hôm nay hoặc chọn ngày trong quá khứ), tiếp tục (từ hôm nay hoặc chọn ngày tiếp tục; chọn đúng ngày bắt đầu tạm dừng sẽ hủy kỳ tạm dừng đó) và xóa mềm thói quen.
  - Hỗ trợ 2 loại: **Nhị phân** (xong/chưa xong) và **Định lượng** (có đơn vị & mục tiêu ngày, cộng dồn nhiều lần check-in).
  - Hỗ trợ 3 tần suất: **Hằng ngày (`daily`)**, **Theo thứ cố định (`weekdays`)**, và **Số lần/tuần (`times_per_week`)**.
  - Lưu lịch theo phiên bản (`ScheduleVersion` với `effective_from` / `effective_to`), bảo toàn tuyệt đối lịch sử cũ khi đổi lịch hoặc đổi mục tiêu (**R11**).
- **Trải nghiệm giao diện:**
  - Hiển thị ngày thống nhất theo chuẩn **`dd/mm/yyyy`** (và tháng **`mm/yyyy`**) trên toàn ứng dụng kèm bộ chọn ngày `DateInput`.
  - Hỗ trợ **Dark / Light theme**, tùy chỉnh bảng màu đại diện riêng cho từng thói quen và bật/tắt nhanh panel **Thống kê** ngay cạnh màn hình Hôm nay.
- **Danh sách Hôm nay & Check-in (R4, R5, R10):**
  - Tự động tính đúng danh sách việc cần làm theo ngày (`GET /today?date=YYYY-MM-DD`), hỗ trợ chọn ngày để xem/ghi bù quá khứ.
  - Đánh dấu xong/hoàn tác nhanh (nhị phân) hoặc cộng nhanh theo thang `1-2-5` / nhập tay và xóa từng lần check-in (định lượng).
- **Lịch tháng (R6):**
  - Hiển thị trực quan 8 trạng thái ngày (`done`, `partial`, `missed`, `pending`, `rest`, `not_scheduled`, `paused`, `before_created`).
  - Bấm vào ô ngày bất kỳ để chuyển thẳng sang màn hình ngày đó.
- **Chuỗi liên tiếp & Tỷ lệ hoàn thành (R7, R9):**
  - Tính `current_streak`, `best_streak` và `completion_rate` theo đúng lịch cấu hình; ngày không có lịch và kỳ tạm dừng không làm gãy chuỗi.
- **Thống kê tổng hợp & Theo thói quen (R8):**
  - Chế độ **Tuần (`T2–CN`)** và **Tháng**, so sánh chênh lệch tỷ lệ với kỳ liền trước, phân bố hoàn thành theo thứ, bảng xếp hạng thói quen và biểu đồ tiến độ qua nhiều kỳ.

## Công nghệ sử dụng

- **Backend:** Python 3.12+, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, SQLite (dev/test) / PostgreSQL (production), Pytest.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4.
- **Đóng gói:** Multi-stage `Dockerfile` (FastAPI phục vụ đồng thời REST API và bản build tĩnh `frontend/dist`).

## Cấu trúc thư mục

```text
project/
├── backend/
│   ├── alembic/               # Migration cơ sở dữ liệu
│   ├── tests/                 # 167 test tự động (unit, API, streak, R11, mô phỏng 30 ngày)
│   ├── database.py            # Kết nối DB (hỗ trợ DATABASE_URL: SQLite / PostgreSQL)
│   ├── main.py                # 16 REST API endpoints + phục vụ frontend/dist
│   ├── models.py              # 4 bảng: habits, schedule_versions, check_ins, pauses
│   ├── schedule_engine.py     # Engine lịch, streak & thống kê (hàm thuần 100%, không DB/đồng hồ)
│   ├── schemas.py             # Pydantic request/response schemas & validation
│   ├── services.py            # Nghiệp vụ ứng dụng
│   ├── simulate.py            # Kịch bản mô phỏng nghiệm thu 30 ngày (5 thói quen)
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── api.ts             # Client gọi API & TypeScript types
│       ├── App.tsx            # Điều hướng 3 tab (Hôm nay, Thói quen, Lịch) + nút bật/tắt Thống kê & Theme
│       ├── TodayView.tsx      # Màn hình Hôm nay & check-in
│       ├── DateOrbHero.tsx    # Thanh hiển thị & chuyển ngày dạng hero
│       ├── HabitForm.tsx      # Biểu mẫu tạo thói quen
│       ├── HabitList.tsx      # Danh sách quản lý, đổi màu & modal Chỉnh sửa / Tạm dừng / Tiếp tục
│       ├── CalendarView.tsx   # Lịch tháng & thẻ streak
│       ├── StatsView.tsx      # Panel Thống kê & biểu đồ cột Tailwind
│       ├── DateInput.tsx      # Ô chọn ngày hiển thị chuẩn dd/mm/yyyy
│       ├── dateUtils.ts       # Tiện ích định dạng ngày dd/mm/yyyy & tháng mm/yyyy
│       ├── habitColors.ts     # Quản lý bảng màu đại diện cho từng thói quen
│       ├── LiquidTabs.tsx     # Thanh chuyển tab có hiệu ứng quán tính
│       └── theme.ts           # Quản lý chuyển đổi Dark / Light theme
├── docs/                      # Tài liệu thiết kế
└── Dockerfile                 # Đóng gói 1 dịch vụ cho triển khai
```

## Chạy cục bộ (Development)

### 1. Khởi chạy Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn main:app --reload --port 8000
```

- API Swagger UI: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`

### 2. Khởi chạy Frontend

Mở terminal thứ 2:

```powershell
cd frontend
npm install
npm run dev
```

- Giao diện phát triển: `http://localhost:5173`

### 3. Chạy gộp 1 dịch vụ (như môi trường Production)

```powershell
cd frontend
npm run build
cd ..\backend
.\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000
```

Mở trực tiếp `http://127.0.0.1:8000` (cả Web App và API chạy chung 1 cổng, không cần Vite dev server).

## Kiểm thử & Nghiệm thu

```powershell
cd backend
# Chạy toàn bộ 167 test tự động (CRUD, engine lịch, check-in, streak, R8/R11, mô phỏng 30 ngày)
.\.venv\Scripts\pytest.exe -q

# Chạy kịch bản mô phỏng 30 ngày và in bảng đối chiếu Hệ thống vs. Đáp án tính tay
.\.venv\Scripts\python.exe simulate.py
```

Kiểm tra biên dịch TypeScript & build Frontend:

```powershell
cd frontend
npm run build
```

## Danh sách API chính (16 endpoints)

| Nhóm | Endpoint | Mô tả |
| --- | --- | --- |
| Hệ thống | `GET /health` | Kiểm tra trạng thái server & số lượng thói quen |
| Thói quen | `POST /habits`, `GET /habits`, `GET /habits/{id}` | Tạo, liệt kê (kèm streak), xem chi tiết lịch & tạm dừng |
| Cập nhật | `PATCH /habits/{id}`, `PUT /habits/{id}/schedule` | Sửa tên/đơn vị/ngày bắt đầu (`created_date`), đổi lịch (tạo phiên bản mới) |
| Trạng thái | `POST /habits/{id}/pause`, `POST /habits/{id}/resume`, `DELETE /habits/{id}` | Tạm dừng (tùy chọn `start_date`), tiếp tục (tùy chọn `resume_date`), xóa mềm |
| Hôm nay | `GET /today?date=YYYY-MM-DD` | Danh sách việc cần làm & tỷ lệ hoàn thành trong ngày |
| Check-in | `POST /habits/{id}/check-ins`, `GET /habits/{id}/check-ins`, `DELETE /check-ins/{id}` | Ghi nhận, xem danh sách, xóa check-in |
| Lịch & Thống kê | `GET /habits/{id}/calendar?month=YYYY-MM` | Lịch trạng thái theo tháng |
| Lịch & Thống kê | `GET /habits/{id}/stats?period=week\|month&count=8` | Streak, kỷ lục, tích lũy & chuỗi tiến độ nhiều kỳ |
| Lịch & Thống kê | `GET /stats/summary?period=week\|month&date=YYYY-MM-DD` | Thống kê tổng hợp toàn hệ thống & bảng xếp hạng |

## Triển khai (Deploy)

Ứng dụng sử dụng `Dockerfile` đa tầng ở thư mục gốc, tương thích trực tiếp với **Render**, **Railway** hoặc **Fly.io**.

### Biến môi trường

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./habits.db` | Chuỗi kết nối PostgreSQL (Neon/Supabase/Render) hoặc SQLite |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Danh sách origin cho phép CORS (phân tách bằng dấu phẩy) |
| `PORT` | `8000` | Cổng lắng nghe của container |

### Build & chạy bằng Docker

```bash
docker build -t habit-tracker .
docker run -p 8000:8000 -e DATABASE_URL="sqlite:///./habits.db" habit-tracker
```
