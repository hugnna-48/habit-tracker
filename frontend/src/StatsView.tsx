import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import {
  getHabitStats,
  getStatsSummary,
  type HabitStats,
  type PeriodKind,
  type StatsSummary,
} from './api'
import { formatDate, formatMonth, isoToday } from './dateUtils'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function shiftAnchor(anchor: string, period: PeriodKind, delta: number): string {
  const [y, m, d] = anchor.split('-').map(Number)
  const next = period === 'week' ? new Date(y, m - 1, d + delta * 7) : new Date(y, m - 1 + delta, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

interface StatsViewProps {
  selectedId: number | null
  onSelectHabit: Dispatch<SetStateAction<number | null>>
}

export default function StatsView({ selectedId, onSelectHabit }: StatsViewProps) {
  const [period, setPeriod] = useState<PeriodKind>('week')
  const [anchor, setAnchor] = useState<string>(isoToday)
  const [summary, setSummary] = useState<StatsSummary | null>(null)
  const [detail, setDetail] = useState<HabitStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getStatsSummary(period, anchor)
      .then((s) => {
        if (cancelled) return
        setSummary(s)
        setError(null)
        if (s.habits.length > 0) {
          onSelectHabit((cur) => (cur !== null && s.habits.some((h) => h.habit_id === cur) ? cur : s.habits[0].habit_id))
        } else {
          onSelectHabit(null)
          setDetail(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [period, anchor, onSelectHabit])

  useEffect(() => {
    if (selectedId === null || !summary?.habits.some((h) => h.habit_id === selectedId)) return
    let cancelled = false
    getHabitStats(selectedId, period, period === 'week' ? 8 : 6)
      .then((d) => !cancelled && setDetail(d))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [selectedId, period, summary])

  const maxWeekday = summary ? Math.max(1, ...summary.weekday_done) : 1
  const deltaPct = summary ? Math.round(summary.rate_delta * 100) : 0

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
          {(['week', 'month'] as PeriodKind[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`rounded-md px-3 py-1 ${period === p ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}
            >
              {p === 'week' ? 'Tuần' : 'Tháng'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <button
            aria-label="Kỳ trước"
            onClick={() => setAnchor((a) => shiftAnchor(a, period, -1))}
            className="rounded border border-slate-300 bg-white px-2 py-1"
          >
            ‹
          </button>
          <span className="min-w-44 text-center font-medium" data-testid="period-range">
            {summary ? `${formatDate(summary.start)} → ${formatDate(summary.end)}` : formatDate(anchor)}
          </span>
          <button
            aria-label="Kỳ sau"
            onClick={() => setAnchor((a) => shiftAnchor(a, period, 1))}
            className="rounded border border-slate-300 bg-white px-2 py-1"
          >
            ›
          </button>
        </div>
      </div>

      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {summary && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Tỷ lệ hoàn thành</p>
              <p className="mt-1 text-xl font-bold" data-testid="summary-rate">
                {Math.round(summary.completion_rate * 100)}%
              </p>
              <p className={`text-xs ${deltaPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} so với kỳ trước
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Lượt đạt / cần làm</p>
              <p className="mt-1 text-xl font-bold">
                {summary.done_count}/{summary.due_count}
              </p>
              <p className="text-xs text-slate-500">Bỏ lỡ {summary.missed_count} lượt</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Duy trì tốt nhất</p>
              <p className="mt-1 truncate text-sm font-semibold">
                {summary.best_habit ? summary.best_habit.name : '—'}
              </p>
              <p className="text-xs text-slate-500">
                {summary.best_habit
                  ? `${Math.round(summary.best_habit.completion_rate * 100)}% (${summary.best_habit.done_count}/${summary.best_habit.due_count})`
                  : `${summary.active_habits} đang hoạt động`}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-700">Phân bố hoàn thành theo thứ</h2>
            <div className="grid h-28 grid-cols-7 items-end gap-2">
              {summary.weekday_done.map((count, idx) => (
                <div key={WEEKDAYS[idx]} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="text-xs text-slate-500">{count}</span>
                  <div className="flex w-full flex-1 items-end rounded bg-slate-100">
                    <div
                      data-weekday={WEEKDAYS[idx]}
                      className="w-full rounded bg-indigo-500 transition-all"
                      style={{ height: count > 0 ? `${Math.max(12, (count / maxWeekday) * 100)}%` : '3px' }}
                    />
                  </div>
                  <span className="text-xs text-slate-600">{WEEKDAYS[idx]}</span>
                </div>
              ))}
            </div>
          </div>

          {summary.habits.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có thói quen nào để thống kê.</p>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <h2 className="text-sm font-semibold text-slate-700">Bảng xếp hạng thói quen trong kỳ</h2>
                <ul className="space-y-2">
                  {summary.habits.map((h) => {
                    const pct = Math.round(h.completion_rate * 100)
                    return (
                      <li key={h.habit_id} className="space-y-1" data-rank-habit={h.name}>
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{h.name}</span>
                          <span className="text-xs text-slate-600">
                            {h.done_count}/{h.due_count} ({pct}%)
                            {h.type === 'quantitative' && h.total_value > 0 && ` · ${h.total_value} ${h.unit ?? ''}`}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-slate-100">
                          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-700">Tiến độ qua các kỳ</h2>
                  <select
                    aria-label="Chọn thói quen xem biểu đồ"
                    value={selectedId ?? ''}
                    onChange={(e) => onSelectHabit(Number(e.target.value))}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
                  >
                    {summary.habits.map((h) => (
                      <option key={h.habit_id} value={h.habit_id}>{h.name}</option>
                    ))}
                  </select>
                </div>

                {detail && (
                  <>
                    <div
                      className="grid h-32 items-end gap-2"
                      style={{ gridTemplateColumns: `repeat(${detail.series.length}, minmax(0, 1fr))` }}
                    >
                      {detail.series.map((b) => {
                        const pct = Math.round(b.completion_rate * 100)
                        return (
                          <div key={b.start} className="flex h-full flex-col items-center justify-end gap-1">
                            <span className="text-[11px] text-slate-500">{pct}%</span>
                            <div className="flex w-full flex-1 items-end rounded bg-slate-100">
                              <div
                                data-bucket={b.label}
                                title={`${formatDate(b.start)} → ${formatDate(b.end)}: ${b.done_count}/${b.due_count}`}
                                className={`w-full rounded transition-all ${b.due_count === 0 ? 'bg-slate-300' : 'bg-emerald-500'}`}
                                style={{ height: b.due_count > 0 && pct > 0 ? `${Math.max(10, pct)}%` : '3px' }}
                              />
                            </div>
                            <span className="truncate text-[11px] text-slate-600">
                              {period === 'month' ? formatMonth(b.label) : b.label}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <p className="text-xs text-slate-500">
                      Tích lũy từ đầu: {detail.check_in_days} ngày đạt mục tiêu
                      {detail.unit ? ` · tổng lượng ${detail.total_value} ${detail.unit}` : ''}
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}