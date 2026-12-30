import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import {
  getHabitStats,
  getStatsSummary,
  type HabitStats,
  type PeriodKind,
  type StatsSummary,
} from './api'
import { formatDate, formatMonth, isoToday } from './dateUtils'
import { hexToRgba, useHabitColors } from './habitColors'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function shiftAnchor(anchor: string, period: PeriodKind, delta: number): string {
  const [y, m, d] = anchor.split('-').map(Number)
  const next =
    period === 'week' ? new Date(y, m - 1, d + delta * 7) : new Date(y, m - 1 + delta, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

interface StatsViewProps {
  selectedId: number | null
  onSelectHabit: Dispatch<SetStateAction<number | null>>
  refreshKey?: number
  onClose?: () => void
}

export default function StatsView({
  selectedId,
  onSelectHabit,
  refreshKey = 0,
  onClose,
}: StatsViewProps) {
  const [period, setPeriod] = useState<PeriodKind>('week')
  const [anchor, setAnchor] = useState<string>(isoToday)
  const [summary, setSummary] = useState<StatsSummary | null>(null)
  const [detail, setDetail] = useState<HabitStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  const habitIds = summary?.habits.map((h) => h.habit_id) ?? []
  const { colorFor } = useHabitColors(habitIds)

  useEffect(() => {
    let cancelled = false
    getStatsSummary(period, anchor)
      .then((s) => {
        if (cancelled) return
        setSummary(s)
        setError(null)
        if (s.habits.length > 0) {
          onSelectHabit((cur) =>
            cur !== null && s.habits.some((h) => h.habit_id === cur)
              ? cur
              : s.habits[0].habit_id,
          )
        } else {
          onSelectHabit(null)
          setDetail(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [period, anchor, onSelectHabit, refreshKey])

  useEffect(() => {
    if (selectedId === null || !summary?.habits.some((h) => h.habit_id === selectedId)) return
    let cancelled = false
    getHabitStats(selectedId, period, period === 'week' ? 8 : 6)
      .then((d) => !cancelled && setDetail(d))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [selectedId, period, summary, refreshKey])

  const maxWeekday = summary ? Math.max(1, ...summary.weekday_done) : 1
  const deltaPct = summary ? Math.round(summary.rate_delta * 100) : 0
  const selectedColor = selectedId !== null ? colorFor(selectedId) : 'var(--accent)'

  return (
    <section className="surface-card space-y-4 rounded-3xl p-5">
      {/* Header khung Thống kê */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-sm font-bold tracking-wider text-[var(--text-primary)] uppercase">
            Thống kê tiến độ
          </h2>
          <p className="font-prose text-[11px] text-[var(--text-secondary)]">
            Cập nhật trực tiếp theo lượt check-in
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="surface-subtle flex rounded-xl p-0.5 text-xs">
            {(['week', 'month'] as PeriodKind[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition ${
                  period === p
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {p === 'week' ? 'Tuần' : 'Tháng'}
              </button>
            ))}
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Ẩn khung thống kê"
              title="Ẩn khung thống kê"
              className="surface-elevated flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-sm font-bold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Điều hướng kỳ xem */}
      <div className="surface-subtle flex items-center justify-between gap-2 rounded-2xl px-2.5 py-1.5 text-xs">
        <button
          type="button"
          aria-label="Kỳ trước"
          onClick={() => setAnchor((a) => shiftAnchor(a, period, -1))}
          className="surface-elevated flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg font-bold transition hover:border-[var(--accent)]"
        >
          ‹
        </button>
        <span
          className="text-center font-semibold text-[var(--text-primary)]"
          data-testid="period-range"
        >
          {summary ? `${formatDate(summary.start)} → ${formatDate(summary.end)}` : formatDate(anchor)}
        </span>
        <button
          type="button"
          aria-label="Kỳ sau"
          onClick={() => setAnchor((a) => shiftAnchor(a, period, 1))}
          className="surface-elevated flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg font-bold transition hover:border-[var(--accent)]"
        >
          ›
        </button>
      </div>

      {error && (
        <p className="font-prose rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400">
          {error}
        </p>
      )}

      {summary && (
        <>
          {/* 3 chỉ số tổng quan */}
          <div className="grid grid-cols-3 gap-2">
            <div className="surface-subtle rounded-2xl p-3">
              <p className="font-prose text-[11px] text-[var(--text-secondary)]">Hoàn thành</p>
              <p
                className="mt-1 text-lg font-extrabold text-[var(--text-primary)]"
                data-testid="summary-rate"
              >
                {Math.round(summary.completion_rate * 100)}%
              </p>
              <p
                className={`font-prose text-[10px] font-medium ${
                  deltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} kỳ trước
              </p>
            </div>

            <div className="surface-subtle rounded-2xl p-3">
              <p className="font-prose text-[11px] text-[var(--text-secondary)]">Đạt / Cần</p>
              <p className="mt-1 text-lg font-extrabold text-[var(--text-primary)]">
                {summary.done_count}/{summary.due_count}
              </p>
              <p className="font-prose text-[10px] text-[var(--text-muted)]">
                Lỡ {summary.missed_count} lượt
              </p>
            </div>

            <div className="surface-subtle rounded-2xl p-3">
              <p className="font-prose text-[11px] text-[var(--text-secondary)]">Tốt nhất</p>
              <p
                className="mt-1 truncate text-xs font-bold"
                style={{
                  color: summary.best_habit
                    ? colorFor(summary.best_habit.habit_id)
                    : 'var(--text-primary)',
                }}
                title={summary.best_habit?.name}
              >
                {summary.best_habit ? summary.best_habit.name : '—'}
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">
                {summary.best_habit
                  ? `${Math.round(summary.best_habit.completion_rate * 100)}% (${summary.best_habit.done_count}/${summary.best_habit.due_count})`
                  : `${summary.active_habits} hoạt động`}
              </p>
            </div>
          </div>

          {/* Biểu đồ phân bố hoàn thành theo thứ */}
          <div className="surface-subtle rounded-2xl p-3.5">
            <h3 className="font-prose mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
              Phân bố hoàn thành theo thứ
            </h3>
            <div className="grid h-24 grid-cols-7 items-end gap-1.5">
              {summary.weekday_done.map((count, idx) => (
                <div
                  key={WEEKDAYS[idx]}
                  className="flex h-full flex-col items-center justify-end gap-1"
                >
                  <span className="text-[10px] text-[var(--text-secondary)]">{count}</span>
                  <div className="flex w-full flex-1 items-end rounded-md bg-[var(--bg-elevated)] p-0.5">
                    <div
                      data-weekday={WEEKDAYS[idx]}
                      className="w-full rounded-sm transition-all duration-500"
                      style={{
                        height:
                          count > 0 ? `${Math.max(14, (count / maxWeekday) * 100)}%` : '3px',
                        backgroundColor: count > 0 ? 'var(--accent)' : 'var(--border-strong)',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                    {WEEKDAYS[idx]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {summary.habits.length === 0 ? (
            <p className="font-prose py-2 text-center text-xs text-[var(--text-secondary)]">
              Chưa có thói quen nào để thống kê.
            </p>
          ) : (
            <>
              {/* Bảng xếp hạng thói quen với màu riêng của từng thói quen */}
              <div className="surface-subtle space-y-2.5 rounded-2xl p-3.5">
                <h3 className="font-prose text-xs font-semibold text-[var(--text-secondary)]">
                  Xếp hạng thói quen trong kỳ
                </h3>
                <ul className="space-y-2.5">
                  {summary.habits.map((h) => {
                    const pct = Math.round(h.completion_rate * 100)
                    const c = colorFor(h.habit_id)
                    const isSelected = selectedId === h.habit_id
                    return (
                      <li
                        key={h.habit_id}
                        data-rank-habit={h.name}
                        onClick={() => onSelectHabit(h.habit_id)}
                        className={`cursor-pointer space-y-1 rounded-xl p-1.5 transition ${
                          isSelected ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-elevated)]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: c }}
                            />
                            <span className="truncate">{h.name}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                            {h.done_count}/{h.due_count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-input)]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: c,
                            }}
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>

              {/* Tiến độ qua các kỳ của thói quen đang chọn */}
              <div className="surface-subtle space-y-3 rounded-2xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-prose text-xs font-semibold text-[var(--text-secondary)]">
                    Tiến độ qua các kỳ
                  </h3>
                  <select
                    aria-label="Chọn thói quen xem biểu đồ"
                    value={selectedId ?? ''}
                    onChange={(e) => onSelectHabit(Number(e.target.value))}
                    className="surface-input max-w-[160px] truncate rounded-lg px-2 py-1 text-xs"
                  >
                    {summary.habits.map((h) => (
                      <option key={h.habit_id} value={h.habit_id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                {detail && (
                  <>
                    <div
                      className="grid h-28 items-end gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${detail.series.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {detail.series.map((b) => {
                        const pct = Math.round(b.completion_rate * 100)
                        return (
                          <div
                            key={b.start}
                            className="flex h-full flex-col items-center justify-end gap-1"
                          >
                            <span className="text-[10px] text-[var(--text-secondary)]">{pct}%</span>
                            <div className="flex w-full flex-1 items-end rounded-md bg-[var(--bg-elevated)] p-0.5">
                              <div
                                data-bucket={b.label}
                                title={`${formatDate(b.start)} → ${formatDate(b.end)}: ${b.done_count}/${b.due_count}`}
                                className="w-full rounded-sm transition-all duration-500"
                                style={{
                                  height:
                                    b.due_count > 0 && pct > 0
                                      ? `${Math.max(12, pct)}%`
                                      : '3px',
                                  backgroundColor:
                                    b.due_count === 0
                                      ? 'var(--border-strong)'
                                      : pct > 0
                                        ? selectedColor
                                        : hexToRgba(selectedColor, 0.35),
                                }}
                              />
                            </div>
                            <span className="max-w-full truncate text-[10px] text-[var(--text-secondary)]">
                              {period === 'month' ? formatMonth(b.label) : b.label}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <p className="font-prose text-[11px] text-[var(--text-secondary)]">
                      Tích lũy:{' '}
                      <span className="font-mono-brand font-semibold text-[var(--text-primary)]">
                        {detail.check_in_days}
                      </span>{' '}
                      ngày đạt mục tiêu
                      {detail.unit ? (
                        <>
                          {' '}
                          · tổng{' '}
                          <span className="font-mono-brand font-semibold text-[var(--text-primary)]">
                            {detail.total_value}
                          </span>{' '}
                          {detail.unit}
                        </>
                      ) : (
                        ''
                      )}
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
