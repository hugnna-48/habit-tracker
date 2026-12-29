import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import {
  getCalendar,
  getHabitStats,
  listHabits,
  type Calendar,
  type DayState,
  type Habit,
  type HabitStats,
} from './api'
import { formatDate, formatMonth } from './dateUtils'

const STYLE: Record<DayState, string> = {
  done: 'bg-emerald-500 text-white',
  partial: 'bg-amber-300',
  missed: 'bg-rose-300',
  pending: 'bg-white border border-slate-300',
  rest: 'bg-slate-100',
  not_scheduled: 'bg-slate-50 text-slate-300',
  paused: 'bg-sky-100',
  before_created: 'bg-transparent text-slate-200',
}

const LEGEND: [DayState, string][] = [
  ['done', 'Xong'], ['partial', 'Một phần'], ['missed', 'Bỏ lỡ'], ['pending', 'Sắp tới'],
  ['rest', 'Ngày nghỉ'], ['not_scheduled', 'Không có lịch'], ['paused', 'Tạm dừng'],
]

function shift(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

interface CalendarViewProps {
  habitId: number | null
  onHabitChange: Dispatch<SetStateAction<number | null>>
  onSelectDate: (date: string) => void
}

export default function CalendarView({
  habitId,
  onHabitChange,
  onSelectDate,
}: CalendarViewProps) {
  const [habits, setHabits] = useState<Habit[]>([])
  const [month, setMonth] = useState(() => {
    const n = new Date()
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
  })
  const [cal, setCal] = useState<Calendar | null>(null)
  const [stats, setStats] = useState<HabitStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listHabits()
      .then((h) => {
        if (cancelled) return
        setHabits(h)
        if (h.length > 0) {
          onHabitChange((cur) => (cur !== null && h.some((x) => x.id === cur) ? cur : h[0].id))
        } else {
          onHabitChange(null)
          setCal(null)
          setStats(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [onHabitChange])

  useEffect(() => {
    if (habitId === null || !habits.some((h) => h.id === habitId)) return
    let cancelled = false
    Promise.all([getCalendar(habitId, month), getHabitStats(habitId)])
      .then(([c, st]) => {
        if (!cancelled) {
          setCal(c)
          setStats(st)
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [habitId, month, habits])

  // Thứ Hai = cột đầu: số ô trống đầu tháng = (thứ của ngày 1) - 1
  const lead = cal ? (new Date(`${cal.days[0].date}T00:00:00`).getDay() + 6) % 7 : 0
  const unitLabel = stats?.streak_unit === 'week' ? 'tuần' : 'ngày'

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <select
          aria-label="Thói quen" value={habitId ?? ''}
          onChange={(e) => onHabitChange(Number(e.target.value))}
          className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {habits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <button onClick={() => setMonth(shift(month, -1))} className="rounded border px-2 py-1" aria-label="Tháng trước">‹</button>
        <span className="w-20 text-center text-sm font-medium">{formatMonth(month)}</span>
        <button onClick={() => setMonth(shift(month, 1))} className="rounded border px-2 py-1" aria-label="Tháng sau">›</button>
      </div>

      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {habits.length === 0 && <p className="text-sm text-slate-500">Chưa có thói quen nào.</p>}

      {stats && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <p className="text-xs text-slate-500">Chuỗi hiện tại</p>
            <p className="mt-0.5 text-lg font-bold text-orange-600">
              {stats.current_streak} <span className="text-xs font-medium text-slate-500">{unitLabel}</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <p className="text-xs text-slate-500">Kỷ lục</p>
            <p className="mt-0.5 text-lg font-bold text-indigo-600">
              {stats.best_streak} <span className="text-xs font-medium text-slate-500">{unitLabel}</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <p className="text-xs text-slate-500">Tỷ lệ hoàn thành</p>
            <p className="mt-0.5 text-lg font-bold text-emerald-600">
              {Math.round(stats.completion_rate * 100)}%
            </p>
            <p className="text-[11px] text-slate-400">
              {stats.completed_count}/{stats.due_count} {unitLabel}
            </p>
          </div>
        </div>
      )}

      {cal && (
        <>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: lead }).map((_, i) => <span key={`b${i}`} />)}
            {cal.days.map((d) => (
              <button
                key={d.date}
                type="button"
                data-state={d.state}
                onClick={() => onSelectDate(d.date)}
                title={`${formatDate(d.date)}: ${d.state}${d.target ? ` (${d.progress}/${d.target})` : ''} — bấm để mở ngày này`}
                className={`flex aspect-square cursor-pointer items-center justify-center rounded text-sm transition hover:ring-2 hover:ring-indigo-400 ${STYLE[d.state]}`}
              >
                {Number(d.date.slice(8))}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Bấm vào một ô ngày bất kỳ để chuyển sang màn hình ngày đó và cập nhật tiến độ.
          </p>
          <p className="text-sm text-slate-600">
            Xong {cal.done_days} ngày · bỏ lỡ {cal.missed_days} ngày
          </p>
          <ul className="flex flex-wrap gap-2 text-xs text-slate-600">
            {LEGEND.map(([s, t]) => (
              <li key={s} className="flex items-center gap-1">
                <span className={`inline-block h-3 w-3 rounded ${STYLE[s]}`} />{t}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}