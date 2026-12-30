import {
  useEffect,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from 'react'
import {
  getCalendar,
  getHabitStats,
  listHabits,
  type Calendar,
  type CalendarDay,
  type DayState,
  type Habit,
  type HabitStats,
} from './api'
import { currentYearMonth, formatDate, formatMonth, isoToday } from './dateUtils'
import { hexToRgba, useHabitColors } from './habitColors'

export type CalendarMode = 'all' | 'single'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

const STATE_LABEL: Record<DayState, string> = {
  done: 'Đã xong',
  partial: 'Một phần',
  missed: 'Bỏ lỡ',
  pending: 'Sắp tới / Chưa làm',
  rest: 'Ngày nghỉ',
  not_scheduled: 'Không có lịch',
  paused: 'Tạm dừng',
  before_created: 'Trước ngày tạo',
}

function shift(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function daysInMonth(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number)
  const count = new Date(y, m, 0).getDate()
  return Array.from({ length: count }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0')
    return `${ym}-${day}`
  })
}

function singleDayStyle(state: DayState, color: string): CSSProperties {
  switch (state) {
    case 'done':
      return {
        backgroundColor: color,
        borderColor: color,
        color: '#ffffff',
        boxShadow: `0 6px 18px ${hexToRgba(color, 0.35)}`,
      }
    case 'partial':
      return {
        background: `linear-gradient(135deg, ${hexToRgba(color, 0.38)} 0%, ${hexToRgba(color, 0.12)} 100%)`,
        borderColor: hexToRgba(color, 0.65),
        color: 'var(--text-primary)',
      }
    case 'missed':
      return {
        backgroundColor: 'rgba(244, 63, 94, 0.14)',
        borderColor: 'rgba(244, 63, 94, 0.38)',
        color: '#fb7185',
      }
    case 'pending':
      return {
        backgroundColor: 'var(--bg-subtle)',
        borderColor: 'var(--border-strong)',
        color: 'var(--text-primary)',
      }
    case 'paused':
      return {
        backgroundColor: 'rgba(56, 189, 248, 0.13)',
        borderColor: 'rgba(56, 189, 248, 0.32)',
        color: '#38bdf8',
      }
    case 'rest':
      return {
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-secondary)',
      }
    case 'not_scheduled':
      return {
        backgroundColor: 'transparent',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-muted)',
        opacity: 0.6,
      }
    case 'before_created':
      return {
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        color: 'var(--text-muted)',
        opacity: 0.3,
      }
  }
}

interface CalendarViewProps {
  mode: CalendarMode
  onModeChange: Dispatch<SetStateAction<CalendarMode>>
  month: string
  onMonthChange: Dispatch<SetStateAction<string>>
  habitId: number | null
  onHabitChange: Dispatch<SetStateAction<number | null>>
  onSelectDate: (date: string) => void
}

export default function CalendarView({
  mode,
  onModeChange,
  month,
  onMonthChange,
  habitId,
  onHabitChange,
  onSelectDate,
}: CalendarViewProps) {
  const todayISO = isoToday()
  const thisMonth = currentYearMonth()

  const [habits, setHabits] = useState<Habit[]>([])
  const [stepDir, setStepDir] = useState<'next' | 'prev'>('next')
  const [singleCal, setSingleCal] = useState<Calendar | null>(null)
  const [singleStats, setSingleStats] = useState<HabitStats | null>(null)
  const [allCals, setAllCals] = useState<Record<number, Calendar>>({})
  const [error, setError] = useState<string | null>(null)

  const habitIds = habits.map((h) => h.id)
  const { colorFor } = useHabitColors(habitIds)

  function handleStepMonth(nextMonth: string) {
    if (!nextMonth || nextMonth === month) return
    setStepDir(nextMonth > month ? 'next' : 'prev')
    onMonthChange(nextMonth)
  }

  useEffect(() => {
    let cancelled = false
    listHabits()
      .then((h) => {
        if (cancelled) return
        setHabits(h)
        if (h.length > 0) {
          onHabitChange((cur) =>
            cur !== null && h.some((x) => x.id === cur) ? cur : h[0].id,
          )
        } else {
          onHabitChange(null)
          setSingleCal(null)
          setSingleStats(null)
          setAllCals({})
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [onHabitChange])

  // Tải dữ liệu cho chế độ "Từng thói quen"
  useEffect(() => {
    if (mode !== 'single') return
    if (habitId === null || !habits.some((h) => h.id === habitId)) return
    let cancelled = false
    Promise.all([getCalendar(habitId, month), getHabitStats(habitId)])
      .then(([c, st]) => {
        if (!cancelled) {
          setSingleCal(c)
          setSingleStats(st)
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [mode, habitId, month, habits])

  // Tải dữ liệu tất cả thói quen cho chế độ "Tất cả"
  useEffect(() => {
    if (mode !== 'all' || habits.length === 0) return
    let cancelled = false
    Promise.all(habits.map(async (h) => [h.id, await getCalendar(h.id, month)] as const))
      .then((entries) => {
        if (!cancelled) {
          setAllCals(Object.fromEntries(entries))
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [mode, month, habits])

  const monthDates = daysInMonth(month)
  const lead = (new Date(`${monthDates[0]}T00:00:00`).getDay() + 6) % 7
  const activeColor = habitId !== null ? colorFor(habitId) : 'var(--accent)'
  const activeHabit = habits.find((h) => h.id === habitId) ?? null
  const unitLabel = singleStats?.streak_unit === 'week' ? 'tuần' : 'ngày'

  const allMonthSummary = (() => {
    let doneTotal = 0
    let countedTotal = 0
    let perfectDays = 0

    for (const date of monthDates) {
      let dueOnDay = 0
      let doneOnDay = 0
      for (const h of habits) {
        const dayEntry = allCals[h.id]?.days.find((x) => x.date === date)
        if (!dayEntry) continue
        if (
          dayEntry.state === 'done' ||
          dayEntry.state === 'partial' ||
          dayEntry.state === 'missed'
        ) {
          dueOnDay += 1
          if (dayEntry.state === 'done') doneOnDay += 1
        }
      }
      if (dueOnDay > 0 && doneOnDay === dueOnDay) {
        perfectDays += 1
      }
    }

    for (const h of habits) {
      const c = allCals[h.id]
      if (c) {
        doneTotal += c.done_days
        countedTotal += c.counted_days
      }
    }

    const rate = countedTotal > 0 ? Math.round((doneTotal / countedTotal) * 100) : 0
    return { doneTotal, countedTotal, perfectDays, rate }
  })()

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      {/* Thanh đầu trang Lịch: chọn Tháng & dải thẻ lọc màu trực quan (giữ nguyên khi đổi Tab) */}
      <div className="surface-card space-y-4 rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Lịch theo dõi tháng
            </h2>
            <p className="font-prose text-sm text-[var(--text-secondary)]">
              Bấm vào một ngày bất kỳ để mở màn hình ngày đó và cập nhật tiến độ
            </p>
          </div>

          <div className="flex items-center gap-2">
            {month !== thisMonth && (
              <button
                type="button"
                onClick={() => handleStepMonth(thisMonth)}
                className="surface-elevated cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                Tháng này
              </button>
            )}
            <div className="surface-subtle flex items-center gap-1.5 rounded-2xl p-1">
              <button
                type="button"
                onClick={() => handleStepMonth(shift(month, -1))}
                aria-label="Tháng trước"
                className="surface-elevated flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-base font-bold transition hover:scale-105 hover:border-[var(--accent)] active:scale-95"
              >
                ‹
              </button>
              <span className="min-w-32 px-2 text-center text-sm font-bold text-[var(--text-primary)]">
                Tháng {formatMonth(month)}
              </span>
              <button
                type="button"
                onClick={() => handleStepMonth(shift(month, 1))}
                aria-label="Tháng sau"
                className="surface-elevated flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-base font-bold transition hover:scale-105 hover:border-[var(--accent)] active:scale-95"
              >
                ›
              </button>
            </div>
          </div>
        </div>

        {/* Dải thẻ chọn "Tất cả thói quen" hoặc lọc từng thói quen theo màu riêng */}
        {habits.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
            <button
              type="button"
              onClick={() => onModeChange('all')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-bold transition ${
                mode === 'all'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'surface-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>✦</span>
              <span>Tất cả thói quen</span>
              <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px]">
                {habits.length}
              </span>
            </button>

            {habits.map((h) => {
              const c = colorFor(h.id)
              const selected = mode === 'single' && habitId === h.id
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    onHabitChange(h.id)
                    onModeChange('single')
                  }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-semibold transition hover:brightness-110"
                  style={
                    selected
                      ? {
                          backgroundColor: hexToRgba(c, 0.22),
                          borderColor: c,
                          color: 'var(--text-primary)',
                          boxShadow: `0 4px 16px ${hexToRgba(c, 0.28)}`,
                        }
                      : {
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: c,
                      boxShadow: `0 0 8px ${hexToRgba(c, 0.8)}`,
                    }}
                  />
                  <span className="max-w-[180px] truncate">{h.name}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {error && (
        <p className="font-prose rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-400">
          {error}
        </p>
      )}

      {habits.length === 0 && (
        <div className="surface-card rounded-3xl border-dashed p-10 text-center">
          <p className="text-base font-bold text-[var(--text-primary)]">
            Chưa có thói quen nào để hiển thị lịch
          </p>
          <p className="font-prose mt-1 text-sm text-[var(--text-secondary)]">
            Hãy chuyển sang tab “Thói quen” để thêm mục tiêu đầu tiên của bạn.
          </p>
        </div>
      )}

      {/* Thẻ chỉ số tổng quan phía trên bảng lịch */}
      {habits.length > 0 && mode === 'all' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="surface-card rounded-2xl p-4">
            <p className="font-prose text-xs text-[var(--text-secondary)]">
              Tổng lượt hoàn thành trong tháng
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
              {allMonthSummary.doneTotal}
              <span className="text-sm font-medium text-[var(--text-muted)]">
                {' '}
                / {allMonthSummary.countedTotal} lượt
              </span>
            </p>
          </div>
          <div className="surface-card rounded-2xl p-4">
            <p className="font-prose text-xs text-[var(--text-secondary)]">
              Số ngày hoàn thành trọn vẹn 100%
            </p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-400">
              {allMonthSummary.perfectDays}{' '}
              <span className="font-prose text-xs font-medium text-[var(--text-secondary)]">
                ngày
              </span>
            </p>
          </div>
          <div className="surface-card rounded-2xl p-4">
            <p className="font-prose text-xs text-[var(--text-secondary)]">
              Tỷ lệ duy trì chung của tháng
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--accent)]">
              {allMonthSummary.rate}%
            </p>
          </div>
        </div>
      )}

      {habits.length > 0 && mode === 'single' && singleStats && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div
            className="surface-card rounded-2xl p-4"
            style={{ borderTop: `3px solid ${activeColor}` }}
          >
            <p className="font-prose text-xs text-[var(--text-secondary)]">
              Chuỗi hiện tại · {activeHabit?.name}
            </p>
            <p className="mt-1 text-2xl font-extrabold" style={{ color: activeColor }}>
              🔥 {singleStats.current_streak}{' '}
              <span className="font-prose text-xs font-medium text-[var(--text-secondary)]">
                {unitLabel}
              </span>
            </p>
          </div>
          <div
            className="surface-card rounded-2xl p-4"
            style={{ borderTop: `3px solid ${activeColor}` }}
          >
            <p className="font-prose text-xs text-[var(--text-secondary)]">Kỷ lục dài nhất</p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
              {singleStats.best_streak}{' '}
              <span className="font-prose text-xs font-medium text-[var(--text-secondary)]">
                {unitLabel}
              </span>
            </p>
          </div>
          <div
            className="surface-card rounded-2xl p-4"
            style={{ borderTop: `3px solid ${activeColor}` }}
          >
            <p className="font-prose text-xs text-[var(--text-secondary)]">
              Tỷ lệ hoàn thành tích lũy
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <p className="text-2xl font-extrabold text-emerald-400">
                {Math.round(singleStats.completion_rate * 100)}%
              </p>
              <span className="text-xs text-[var(--text-secondary)]">
                ({singleStats.completed_count}/{singleStats.due_count} {unitLabel})
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Bảng lưới lịch 7 cột với hiệu ứng trượt đàn hồi khi đổi tháng hoặc đổi thói quen */}
      {habits.length > 0 && (
        <div className="surface-card space-y-4 overflow-hidden rounded-3xl p-5">
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold tracking-wider text-[var(--text-secondary)]">
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>

          <div
            key={`${month}-${mode}-${habitId ?? 'all'}`}
            className={`space-y-4 ${
              stepDir === 'next' ? 'anim-list-in-right' : 'anim-list-in-left'
            }`}
          >
            {mode === 'all' ? (
              <>
                <div className="grid grid-cols-7 gap-2">
                  {Array.from({ length: lead }).map((_, i) => (
                    <span key={`blank-${i}`} />
                  ))}

                  {monthDates.map((date) => {
                    const dayNum = Number(date.slice(8))
                    const isToday = date === todayISO

                    const entries: { habit: Habit; day: CalendarDay; color: string }[] = []
                    for (const h of habits) {
                      const found = allCals[h.id]?.days.find((x) => x.date === date)
                      if (
                        found &&
                        found.state !== 'before_created' &&
                        found.state !== 'not_scheduled' &&
                        found.state !== 'rest'
                      ) {
                        entries.push({ habit: h, day: found, color: colorFor(h.id) })
                      }
                    }

                    const doneEntries = entries.filter((e) => e.day.state === 'done')
                    const dueEntries = entries.filter(
                      (e) =>
                        e.day.state === 'done' ||
                        e.day.state === 'partial' ||
                        e.day.state === 'missed' ||
                        e.day.state === 'pending',
                    )
                    const allDone =
                      dueEntries.length > 0 &&
                      dueEntries.every((e) => e.day.state === 'done')

                    const tooltip =
                      entries.length === 0
                        ? `${formatDate(date)}: Không có lịch cần làm`
                        : `${formatDate(date)}:\n` +
                          entries
                            .map(
                              (e) =>
                                `• ${e.habit.name}: ${STATE_LABEL[e.day.state]}${
                                  e.day.target ? ` (${e.day.progress}/${e.day.target})` : ''
                                }`,
                            )
                            .join('\n')

                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => onSelectDate(date)}
                        title={tooltip}
                        className={`group flex min-h-[80px] cursor-pointer flex-col justify-between rounded-2xl border p-2.5 text-left transition hover:scale-[1.02] hover:border-[var(--accent)] sm:min-h-[96px] sm:p-3 ${
                          isToday ? 'ring-2 ring-[var(--accent)]' : ''
                        }`}
                        style={{
                          backgroundColor: allDone
                            ? 'rgba(16, 185, 129, 0.1)'
                            : 'var(--bg-subtle)',
                          borderColor: allDone
                            ? 'rgba(16, 185, 129, 0.35)'
                            : 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className={`text-sm font-bold ${
                              isToday ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {dayNum}
                          </span>
                          {dueEntries.length > 0 && (
                            <span
                              className={`text-[11px] font-semibold ${
                                allDone ? 'text-emerald-400' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {doneEntries.length}/{dueEntries.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {entries.slice(0, 8).map(({ habit, day, color }) => {
                            if (day.state === 'done') {
                              return (
                                <span
                                  key={habit.id}
                                  className="h-3 w-3 rounded-full"
                                  style={{
                                    backgroundColor: color,
                                    boxShadow: `0 0 8px ${hexToRgba(color, 0.75)}`,
                                  }}
                                />
                              )
                            }
                            if (day.state === 'partial') {
                              return (
                                <span
                                  key={habit.id}
                                  className="h-3 w-3 rounded-full border"
                                  style={{
                                    borderColor: color,
                                    backgroundColor: hexToRgba(color, 0.45),
                                  }}
                                />
                              )
                            }
                            if (day.state === 'missed') {
                              return (
                                <span
                                  key={habit.id}
                                  className="h-3 w-3 rounded-full border border-dashed border-rose-400/80 bg-rose-500/15"
                                />
                              )
                            }
                            if (day.state === 'paused') {
                              return (
                                <span
                                  key={habit.id}
                                  className="h-3 w-3 rounded-full bg-sky-400/35"
                                />
                              )
                            }
                            return (
                              <span
                                key={habit.id}
                                className="h-3 w-3 rounded-full border"
                                style={{
                                  borderColor: hexToRgba(color, 0.55),
                                  backgroundColor: hexToRgba(color, 0.1),
                                }}
                              />
                            )
                          })}
                          {entries.length > 8 && (
                            <span className="text-[10px] text-[var(--text-muted)]">
                              +{entries.length - 8}
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>

                <div className="font-prose flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
                      Đã hoàn thành (màu thói quen)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full border border-amber-400 bg-amber-400/45" />
                      Làm một phần
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full border border-indigo-400/60 bg-indigo-400/10" />
                      Chưa làm / Sắp tới
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full border border-dashed border-rose-400 bg-rose-500/15" />
                      Bỏ lỡ
                    </span>
                  </div>
                </div>
              </>
            ) : (
              singleCal && (
                <>
                  <div className="grid grid-cols-7 gap-2">
                    {Array.from({ length: lead }).map((_, i) => (
                      <span key={`b${i}`} />
                    ))}
                    {singleCal.days.map((d) => {
                      const isToday = d.date === todayISO
                      const pct =
                        d.target && d.target > 0
                          ? Math.min(100, Math.round((d.progress / d.target) * 100))
                          : null

                      return (
                        <button
                          key={d.date}
                          type="button"
                          data-state={d.state}
                          onClick={() => onSelectDate(d.date)}
                          title={`${formatDate(d.date)}: ${STATE_LABEL[d.state]}${
                            d.target ? ` (${d.progress}/${d.target})` : ''
                          } — bấm để mở ngày này`}
                          style={singleDayStyle(d.state, activeColor)}
                          className={`flex min-h-[72px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-base font-bold transition hover:scale-[1.03] sm:min-h-[86px] ${
                            isToday
                              ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-card-solid)]'
                              : ''
                          }`}
                        >
                          <span>{Number(d.date.slice(8))}</span>
                          {d.state === 'done' && (
                            <span className="text-xs font-semibold opacity-90">
                              {pct !== null ? `${pct}%` : '✓'}
                            </span>
                          )}
                          {d.state === 'partial' && pct !== null && (
                            <span
                              className="text-xs font-bold"
                              style={{ color: activeColor }}
                            >
                              {pct}%
                            </span>
                          )}
                          {d.state === 'missed' && (
                            <span className="text-xs opacity-80">×</span>
                          )}
                          {d.state === 'paused' && (
                            <span className="text-xs opacity-85">⏸</span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <p className="font-prose text-[var(--text-secondary)]">
                      Tháng này:{' '}
                      <span className="font-mono-brand font-bold text-[var(--text-primary)]">
                        {singleCal.done_days}
                      </span>{' '}
                      ngày xong ·{' '}
                      <span className="font-mono-brand font-bold text-rose-400">
                        {singleCal.missed_days}
                      </span>{' '}
                      ngày bỏ lỡ
                    </p>

                    <ul className="font-prose flex flex-wrap gap-3 text-[var(--text-secondary)]">
                      {(
                        [
                          ['done', 'Đã xong'],
                          ['partial', 'Một phần'],
                          ['missed', 'Bỏ lỡ'],
                          ['pending', 'Sắp tới'],
                          ['rest', 'Ngày nghỉ'],
                          ['paused', 'Tạm dừng'],
                        ] as [DayState, string][]
                      ).map(([s, label]) => (
                        <li key={s} className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-3 w-3 rounded border"
                            style={singleDayStyle(s, activeColor)}
                          />
                          {label}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </section>
  )
}
