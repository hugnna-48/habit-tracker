import { useEffect, useState } from 'react'
import {
  deleteHabit, listHabits, pauseHabit, resumeHabit,
  type Habit, type HabitStatus,
} from './api'
import CalendarView from './CalendarView'
import HabitForm from './HabitForm'
import HabitList from './HabitList'
import StatsView from './StatsView'
import TodayView from './TodayView'

type Filter = 'all' | HabitStatus
type Tab = 'today' | 'habits' | 'calendar' | 'stats'

const FILTERS: [Filter, string][] = [
  ['all', 'Tất cả'], ['active', 'Đang hoạt động'], ['paused', 'Tạm dừng'],
]

const TABS: [Tab, string][] = [
  ['today', 'Hôm nay'],
  ['habits', 'Thói quen'],
  ['calendar', 'Lịch'],
  ['stats', 'Thống kê'],
]

function isoToday(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function App() {
  const [tab, setTab] = useState<Tab>('today')
  const [selectedDate, setSelectedDate] = useState<string>(isoToday)
  const [selectedHabitId, setSelectedHabitId] = useState<number | null>(null)
  const [habits, setHabits] = useState<Habit[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const reload = () => setReloadKey((k) => k + 1)

  useEffect(() => {
    if (tab !== 'habits') return
    let cancelled = false
    listHabits(filter === 'all' ? undefined : filter)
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
    setSelectedDate(date)
    setTab('today')
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-2xl space-y-6 p-4">
        <h1 className="text-2xl font-bold">Habit Tracker</h1>

        <nav className="flex gap-2 border-b border-slate-200 pb-2">
          {TABS.map(([value, text]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`rounded-md px-3 py-1 text-sm ${
                tab === value ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              {text}
            </button>
          ))}
        </nav>

        {tab === 'today' && (
          <TodayView date={selectedDate} onDateChange={setSelectedDate} />
        )}
        {tab === 'calendar' && (
          <CalendarView
            habitId={selectedHabitId}
            onHabitChange={setSelectedHabitId}
            onSelectDate={handleSelectDateFromCalendar}
          />
        )}
        {tab === 'stats' && (
          <StatsView
            selectedId={selectedHabitId}
            onSelectHabit={setSelectedHabitId}
          />
        )}

        {tab === 'habits' && <HabitForm onCreated={reload} />}

        {tab === 'habits' && (
          <section className="space-y-3">
            <div className="flex gap-2">
              {FILTERS.map(([value, text]) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-full border px-3 py-1 text-sm ${
                    filter === value ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>

            {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

            <HabitList
              habits={habits}
              onPause={(id, startDate) => act(() => pauseHabit(id, startDate))}
              onResume={(id) => act(() => resumeHabit(id))}
              onDelete={(id) => act(() => deleteHabit(id))}
            />
          </section>
        )}
      </main>
    </div>
  )
}