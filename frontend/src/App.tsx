import { useEffect, useState } from 'react'
import {
  deleteHabit,
  listHabits,
  pauseHabit,
  resumeHabit,
  type Habit,
  type HabitStatus,
} from './api'
import CalendarView, { type CalendarMode } from './CalendarView'
import { currentYearMonth, isoToday } from './dateUtils'
import { useHabitColors } from './habitColors'
import HabitForm from './HabitForm'
import HabitList from './HabitList'
import LiquidTabs from './LiquidTabs'
import StatsView from './StatsView'
import { useTheme } from './theme'
import TodayView from './TodayView'

type Filter = 'all' | HabitStatus
type Tab = 'today' | 'habits' | 'calendar'

const FILTERS: [Filter, string][] = [
  ['all', 'Tất cả'],
  ['active', 'Đang hoạt động'],
  ['paused', 'Tạm dừng'],
]

const TABS: readonly [Tab, string][] = [
  ['today', 'Hôm nay'],
  ['habits', 'Thói quen'],
  ['calendar', 'Lịch'],
]

const TAB_INDEX: Record<Tab, number> = {
  today: 0,
  habits: 1,
  calendar: 2,
}

const STATS_VISIBILITY_KEY = 'habit_tracker_show_stats_v1'

function readInitialShowStats(): boolean {
  try {
    const raw = localStorage.getItem(STATS_VISIBILITY_KEY)
    if (raw === 'false') return false
    if (raw === 'true') return true
  } catch {
    // Ignore storage errors
  }
  return true
}

export default function App() {
  const { isDark, toggleTheme } = useTheme()

  // Trạng thái chuyển Tab song song (cũ trượt ra + mới trượt vào đúng thứ tự trái-phải có quán tính)
  const [tabState, setTabState] = useState<{
    current: Tab
    outgoing: Tab | null
    dir: 1 | -1
    seq: number
  }>({ current: 'today', outgoing: null, dir: 1, seq: 0 })

  const tab = tabState.current

  const [showStats, setShowStats] = useState<boolean>(readInitialShowStats)

  // Trạng thái chuyển Ngày độc lập để chỉ slide riêng Thứ / Ngày / Tháng·Năm
  const [dateState, setDateState] = useState<{
    current: string
    prev: string | null
    dir: 1 | -1
    seq: number
  }>(() => ({ current: isoToday(), prev: null, dir: 1, seq: 0 }))

  // Giữ cố định trạng thái đang xem của Tab Lịch khi chuyển qua lại các tab
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('single')
  const [calendarMonth, setCalendarMonth] = useState<string>(currentYearMonth)
  const [calendarHabitId, setCalendarHabitId] = useState<number | null>(null)
  const [statsHabitId, setStatsHabitId] = useState<number | null>(null)

  const [habits, setHabits] = useState<Habit[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [statsRefreshKey, setStatsRefreshKey] = useState(0)

  const habitIds = habits.map((h) => h.id)
  const { colorFor } = useHabitColors(habitIds)
  const usedColors = habits.map((h) => colorFor(h.id))

  const reload = () => {
    setReloadKey((k) => k + 1)
    setStatsRefreshKey((k) => k + 1)
  }

  function handleDateChange(nextDate: string) {
    if (!nextDate) return
    setDateState((s) => {
      if (nextDate === s.current) return s
      return {
        current: nextDate,
        prev: s.current,
        dir: nextDate > s.current ? 1 : -1,
        seq: s.seq + 1,
      }
    })
  }

  function clearDatePrev() {
    setDateState((s) => (s.prev === null ? s : { ...s, prev: null }))
  }

  function switchTab(next: Tab) {
    clearDatePrev()
    setTabState((s) => {
      if (next === s.current) return s
      return {
        current: next,
        outgoing: s.current,
        dir: TAB_INDEX[next] > TAB_INDEX[s.current] ? 1 : -1,
        seq: s.seq + 1,
      }
    })
  }

  useEffect(() => {
    try {
      localStorage.setItem(STATS_VISIBILITY_KEY, String(showStats))
    } catch {
      // Ignore storage errors
    }
  }, [showStats])

  useEffect(() => {
    let cancelled = false
    listHabits(tab === 'habits' && filter !== 'all' ? filter : undefined)
      .then((data) => {
        if (!cancelled) {
          setHabits(data)
          setError(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [tab, filter, reloadKey])

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn()
      reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    }
  }

  function handleSelectDateFromCalendar(date: string) {
    setDateState({ current: date, prev: null, dir: 1, seq: 0 })
    switchTab('today')
  }

  function handleToggleStats() {
    if (tab !== 'today') {
      switchTab('today')
      setShowStats(true)
    } else {
      setShowStats((s) => !s)
    }
  }

  function renderTabView(target: Tab, interactive: boolean) {
    if (target === 'today') {
      return (
        <TodayView
          date={dateState.current}
          prevDate={interactive ? dateState.prev : null}
          dateDir={dateState.dir}
          dateSeq={dateState.seq}
          onDateSettled={clearDatePrev}
          onDateChange={handleDateChange}
          showStats={showStats}
          onProgressUpdated={() => setStatsRefreshKey((k) => k + 1)}
          statsPanel={
            <StatsView
              selectedId={statsHabitId}
              onSelectHabit={setStatsHabitId}
              refreshKey={statsRefreshKey}
              onClose={() => setShowStats(false)}
            />
          }
        />
      )
    }

    if (target === 'calendar') {
      return (
        <div className="mx-auto max-w-[1440px] px-5 py-6 sm:px-8 lg:px-10">
          <CalendarView
            mode={calendarMode}
            onModeChange={setCalendarMode}
            month={calendarMonth}
            onMonthChange={setCalendarMonth}
            habitId={calendarHabitId}
            onHabitChange={setCalendarHabitId}
            onSelectDate={handleSelectDateFromCalendar}
          />
        </div>
      )
    }

    return (
      <div className="mx-auto max-w-[1440px] px-5 py-6 sm:px-8 lg:px-10">
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[390px_minmax(0,1fr)]">
          <HabitForm onCreated={reload} usedColors={usedColors} />

          <section className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  Danh sách thói quen
                </h2>
                <p className="font-prose text-sm text-[var(--text-secondary)]">
                  Mỗi thói quen mang một màu tươi sáng riêng — bấm vào chấm màu để đổi nhanh
                </p>
              </div>

              <div className="surface-subtle flex flex-wrap gap-1 rounded-xl p-1">
                {FILTERS.map(([value, text]) => {
                  const active = filter === value
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setFilter(value)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {text}
                    </button>
                  )
                })}
              </div>
            </div>

            {error && (
              <p className="font-prose rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-400">
                {error}
              </p>
            )}

            <HabitList
              habits={habits}
              onUpdated={reload}
              onPause={(id, startDate) => act(() => pauseHabit(id, startDate))}
              onResume={(id, resumeDate) => act(() => resumeHabit(id, resumeDate))}
              onDelete={(id) => act(() => deleteHabit(id))}
            />
          </section>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen text-[var(--text-primary)]">
      {/* Thanh Taskbar thu gọn tinh tế (~52px): Trái sát mép = Habit Tracker | Giữa = 3 Tab | Phải sát mép = Thống kê & Dark/Light */}
      <header className="sticky top-0 z-40 w-full border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="grid w-full grid-cols-1 items-center gap-2.5 px-4 py-2 md:grid-cols-[1fr_auto_1fr] sm:px-6 lg:px-8">
          {/* Góc trái ngoài cùng */}
          <div className="flex items-center justify-between md:justify-self-start">
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              Habit Tracker
            </h1>
          </div>

          {/* Chính giữa: 3 tab gọn gàng với Liquid Inertia Pill */}
          <div className="flex justify-center md:justify-self-center">
            <LiquidTabs tabs={TABS} value={tab} onChange={switchTab} />
          </div>

          {/* Góc phải ngoài cùng: Nút Thống kê & Đổi Dark / Light theme */}
          <div className="flex flex-wrap items-center justify-center gap-2 md:justify-self-end">
            <button
              type="button"
              onClick={handleToggleStats}
              aria-pressed={tab === 'today' && showStats}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                tab === 'today' && showStats
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'surface-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-3.5 w-3.5"
              >
                <path d="M15.5 2A1.5 1.5 0 0 0 14 3.5v13a1.5 1.5 0 0 0 1.5 1.5h1a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 16.5 2h-1ZM9.5 6A1.5 1.5 0 0 0 8 7.5v9A1.5 1.5 0 0 0 9.5 18h1a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 10.5 6h-1ZM3.5 10A1.5 1.5 0 0 0 2 11.5v5A1.5 1.5 0 0 0 3.5 18h1A1.5 1.5 0 0 0 6 16.5v-5A1.5 1.5 0 0 0 4.5 10h-1Z" />
              </svg>
              <span>Thống kê</span>
            </button>

            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              title={
                isDark
                  ? 'Đang dùng Dark theme (Tím than) — bấm để chuyển sang Light theme'
                  : 'Đang dùng Light theme — bấm để chuyển sang Dark theme (Tím than)'
              }
              className="surface-subtle inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--accent)] active:scale-95"
            >
              {isDark ? (
                <>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="h-3.5 w-3.5 text-violet-400"
                  >
                    <path
                      fillRule="evenodd"
                      d="M7.455 2.004a.75.75 0 0 1 .26.77 7 7 0 0 0 9.958 7.967.75.75 0 0 1 1.067.853A8.5 8.5 0 1 1 6.647 1.921a.75.75 0 0 1 .808.083Z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span>Dark theme</span>
                </>
              ) : (
                <>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="h-3.5 w-3.5 text-amber-500"
                  >
                    <path d="M10 2a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 2ZM10 15a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 15ZM10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM15.657 5.404a.75.75 0 1 0-1.06-1.06l-1.061 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM6.464 14.596a.75.75 0 1 0-1.06-1.06l-1.06 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM18 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 18 10ZM5 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 5 10ZM14.596 15.657a.75.75 0 0 0 1.06-1.06l-1.06-1.061a.75.75 0 1 0-1.06 1.06l1.06 1.06ZM5.404 6.464a.75.75 0 0 0 1.06-1.06l-1.06-1.06a.75.75 0 1 0-1.061 1.06l1.06 1.06Z" />
                  </svg>
                  <span>Light theme</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Khung chính: cả Tab cũ (trượt ra) và Tab mới (trượt vào) di chuyển song song đúng thứ tự trái-phải có quán tính */}
      <main className="grid w-full grid-cols-1 overflow-x-clip">
        {tabState.outgoing !== null && (
          <div
            key={`out-${tabState.outgoing}-${tabState.seq}`}
            aria-hidden="true"
            className={`pointer-events-none col-start-1 row-start-1 w-full select-none ${
              tabState.dir === 1 ? 'anim-tab-out-left' : 'anim-tab-out-right'
            }`}
          >
            {renderTabView(tabState.outgoing, false)}
          </div>
        )}

        <div
          key={tabState.current}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && tabState.outgoing !== null) {
              setTabState((s) => ({ ...s, outgoing: null }))
            }
          }}
          className={`col-start-1 row-start-1 w-full ${
            tabState.outgoing !== null
              ? tabState.dir === 1
                ? 'anim-tab-in-right'
                : 'anim-tab-in-left'
              : ''
          }`}
        >
          {renderTabView(tabState.current, true)}
        </div>
      </main>
    </div>
  )
}
