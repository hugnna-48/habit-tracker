import { useEffect, useState } from 'react'
import {
  addCheckIn,
  deleteCheckIn,
  getToday,
  listCheckIns,
  type CheckIn,
  type Today,
  type TodayItem,
} from './api'

function isoToday(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

function shiftDate(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const next = new Date(y, m - 1, d + delta)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

/** Gợi ý 2 mức cộng nhanh gọn dựa trên mục tiêu (VD: 2000 -> [200, 500], 30 -> [5, 10]) */
function quickSteps(target: number | null): number[] {
  if (!target || target <= 1) return [1]
  const exp = Math.max(0, Math.floor(Math.log10(target)) - 1)
  const base = Math.pow(10, exp)
  const steps = [1, 2, 5].map((m) => m * base).filter((s) => s <= target)
  return steps.length > 0 ? steps : [1]
}

interface RowProps {
  item: TodayItem
  logs: CheckIn[]
  busy: boolean
  isFuture: boolean
  onAdd: (id: number, v?: number) => void
  onUndoBinary: (id: number) => void
  onDeleteLog: (habitId: number, checkInId: number) => void
}

function Row({ item, logs, busy, isFuture, onAdd, onUndoBinary, onDeleteLog }: RowProps) {
  const [amount, setAmount] = useState('')
  const quant = item.type === 'quantitative'
  const disabled = busy || isFuture
  const pct =
    quant && item.target
      ? Math.min(100, Math.round((item.progress / item.target) * 100))
      : item.done
        ? 100
        : 0

  const badge = item.done
    ? { label: 'Đã xong', cls: 'bg-emerald-100 text-emerald-700' }
    : item.partial
      ? { label: 'Một phần', cls: 'bg-amber-100 text-amber-800' }
      : { label: 'Chưa làm', cls: 'bg-slate-100 text-slate-600' }

  const barColor = item.done ? 'bg-emerald-500' : item.partial ? 'bg-amber-400' : 'bg-slate-200'
  const steps = quant ? quickSteps(item.target) : []
  const unitLabel = item.streak_unit === 'week' ? 'tuần' : 'ngày'

  return (
    <li className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className={`font-semibold ${item.done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
              {item.name}
            </p>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.cls}`}>
              {badge.label}
            </span>
          </div>

          <p className="text-xs text-slate-500">
            {quant ? (
              <>
                <span className="font-semibold text-slate-700">{item.progress}</span> / {item.target}{' '}
                {item.unit ?? ''} ({pct}%)
              </>
            ) : item.done ? (
              'Đã hoàn thành'
            ) : (
              'Chưa thực hiện'
            )}
            {item.week_required > 0 && (
              <span className="text-indigo-600">
                {' '}· tuần này {item.week_done}/{item.week_required}
              </span>
            )}
          </p>

          {/* Huy hiệu Chuỗi & Kỷ lục (Tuần 6) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
            <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium text-orange-700">
              Chuỗi: {item.current_streak} {unitLabel}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
              Kỷ lục: {item.best_streak}
            </span>
          </div>
        </div>

        {quant ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              const v = Number(amount)
              if (v > 0 && !disabled) {
                onAdd(item.habit_id, v)
                setAmount('')
              }
            }}
          >
            <div className="relative">
              <input
                aria-label={`Lượng ${item.name}`}
                type="number"
                min="0"
                step="any"
                disabled={disabled}
                placeholder={`Nhập ${item.unit ?? 'số'}...`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-32 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 pr-10 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-50"
              />
              {item.unit && (
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
                  {item.unit}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={disabled}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              +
            </button>
          </form>
        ) : item.done ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onUndoBinary(item.habit_id)}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
          >
            ✓ Hoàn tác
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAdd(item.habit_id)}
            className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Xong
          </button>
        )}
      </div>

      {/* Thanh tiến độ */}
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>

      {/* Nút cộng nhanh & lịch sử ghi trong ngày cho định lượng */}
      {quant && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400">Nhanh:</span>
            {steps.map((step) => (
              <button
                key={step}
                type="button"
                disabled={disabled}
                onClick={() => onAdd(item.habit_id, step)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
              >
                +{step} {item.unit ?? ''}
              </button>
            ))}
          </div>

          {logs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {logs.map((ci) => (
                <span
                  key={ci.id}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                >
                  +{ci.value} {item.unit ?? ''}
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Xóa lần ghi ${ci.value}`}
                    title="Xóa lần ghi này"
                    onClick={() => onDeleteLog(item.habit_id, ci.id)}
                    className="ml-0.5 font-bold text-slate-400 hover:text-rose-600"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

interface TodayViewProps {
  date: string
  onDateChange: (nextDate: string) => void
}

export default function TodayView({ date, onDateChange }: TodayViewProps) {
  const todayISO = isoToday()
  const isToday = date === todayISO
  const isFuture = date > todayISO

  const [data, setData] = useState<Today | null>(null)
  const [logsByHabit, setLogsByHabit] = useState<Record<number, CheckIn[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [key, setKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    getToday(date)
      .then(async (d) => {
        if (cancelled) return
        setData(d)
        setError(null)

        const withProgress = d.items.filter((i) => i.progress > 0 || i.done)
        const entries = await Promise.all(
          withProgress.map(async (i) => {
            const logs = await listCheckIns(i.habit_id, d.date)
            return [i.habit_id, logs] as const
          }),
        )
        if (!cancelled) {
          setLogsByHabit(Object.fromEntries(entries))
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [date, key])

  async function run(habitId: number, fn: () => Promise<unknown>) {
    setBusyId(habitId)
    setError(null)
    try {
      await fn()
      setKey((k) => k + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    } finally {
      setBusyId(null)
    }
  }

  function handleAdd(id: number, value?: number) {
    run(id, () => addCheckIn(id, value, date))
  }

  function handleUndoBinary(id: number) {
    run(id, async () => {
      const logs = logsByHabit[id] ?? (await listCheckIns(id, date))
      await Promise.all(logs.map((ci) => deleteCheckIn(ci.id)))
    })
  }

  function handleDeleteLog(habitId: number, checkInId: number) {
    run(habitId, () => deleteCheckIn(checkInId))
  }

  const totalPct = data ? Math.round(data.completion_rate * 100) : 0

  return (
    <section className="space-y-4">
      {/* Thanh chuyển ngày */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Ngày trước"
            onClick={() => onDateChange(shiftDate(date, -1))}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm hover:bg-slate-50"
          >
            ‹
          </button>
          <input
            aria-label="Chọn ngày xem"
            type="date"
            value={date}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            className="rounded-md border border-slate-300 px-2.5 py-1 text-sm font-medium text-slate-700"
          />
          <button
            type="button"
            aria-label="Ngày sau"
            onClick={() => onDateChange(shiftDate(date, 1))}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm hover:bg-slate-50"
          >
            ›
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => onDateChange(todayISO)}
              className="ml-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              Về hôm nay
            </button>
          )}
        </div>

        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isToday
              ? 'bg-indigo-50 text-indigo-700'
              : isFuture
                ? 'bg-slate-100 text-slate-600'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          {isToday
            ? 'Hôm nay'
            : isFuture
              ? 'Ngày sắp tới · chỉ xem lịch'
              : 'Ngày cũ · có thể check-in bù'}
        </span>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}

      {data && (
        <>
          {/* Thẻ tóm tắt tiến độ trong ngày */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">
                {data.date} · Hoàn thành {data.done_count}/{data.total} ({totalPct}%)
              </span>
              <span className="text-xs font-semibold text-indigo-600">{totalPct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${totalPct}%` }}
              />
            </div>
          </div>

          {data.items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Ngày {data.date} không có việc nào cần làm.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.items.map((i) => (
                <Row
                  key={`${data.date}-${i.habit_id}`}
                  item={i}
                  logs={logsByHabit[i.habit_id] ?? []}
                  busy={busyId === i.habit_id}
                  isFuture={isFuture}
                  onAdd={handleAdd}
                  onUndoBinary={handleUndoBinary}
                  onDeleteLog={handleDeleteLog}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}