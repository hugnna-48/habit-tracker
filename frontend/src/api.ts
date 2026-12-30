export type HabitType = 'binary' | 'quantitative'
export type HabitStatus = 'active' | 'paused'
export type FrequencyType = 'daily' | 'weekdays' | 'times_per_week'
export type StreakUnit = 'day' | 'week'
export type PeriodKind = 'week' | 'month'

export interface Schedule {
  id: number
  frequency_type: FrequencyType
  weekdays: number[] | null
  times_per_week: number | null
  target_value: number | null
  effective_from: string
  effective_to: string | null
}

export interface Habit {
  id: number
  name: string
  type: HabitType
  unit: string | null
  status: HabitStatus
  created_date: string
  paused_since: string | null
  schedule: Schedule | null
  current_streak: number
  best_streak: number
  streak_unit: StreakUnit
}

export interface ScheduleInput {
  frequency_type: FrequencyType
  weekdays?: number[]
  times_per_week?: number
  target_value?: number
}

export interface HabitInput {
  name: string
  type: HabitType
  unit?: string
  created_date?: string
  schedule: ScheduleInput
}

export interface HabitUpdateInput {
  name?: string
  unit?: string
  created_date?: string
}

export interface CheckIn {
  id: number
  habit_id: number
  local_date: string
  value: number
  note: string | null
  created_at: string
  day_progress: number
  day_done: boolean
}

export interface TodayItem {
  habit_id: number
  name: string
  type: HabitType
  unit: string | null
  target: number | null
  progress: number
  done: boolean
  partial: boolean
  week_done: number
  week_required: number
  current_streak: number
  best_streak: number
  streak_unit: StreakUnit
}

export interface Today {
  date: string
  items: TodayItem[]
  done_count: number
  total: number
  completion_rate: number
}

export type DayState =
  | 'done' | 'partial' | 'missed' | 'pending' | 'rest'
  | 'not_scheduled' | 'paused' | 'before_created'

export interface CalendarDay {
  date: string
  state: DayState
  target: number | null
  progress: number
  week_done: number
  week_required: number
}

export interface Calendar {
  habit_id: number
  month: string
  days: CalendarDay[]
  done_days: number
  missed_days: number
  counted_days: number
}

export interface PeriodBucket {
  label: string
  start: string
  end: string
  done_count: number
  due_count: number
  missed_count: number
  completion_rate: number
  total_value: number
}

export interface HabitStats {
  habit_id: number
  streak_unit: StreakUnit
  current_streak: number
  best_streak: number
  completed_count: number
  due_count: number
  completion_rate: number
  unit: string | null
  check_in_days: number
  total_value: number
  weekday_done: number[]
  series: PeriodBucket[]
}

export interface HabitRankItem {
  habit_id: number
  name: string
  type: HabitType
  unit: string | null
  done_count: number
  due_count: number
  missed_count: number
  completion_rate: number
  total_value: number
  current_streak: number
  streak_unit: StreakUnit
}

export interface StatsSummary {
  period: PeriodKind
  start: string
  end: string
  active_habits: number
  done_count: number
  due_count: number
  missed_count: number
  completion_rate: number
  previous_rate: number
  rate_delta: number
  best_habit: HabitRankItem | null
  weekday_done: number[]
  habits: HabitRankItem[]
}

// Dev (Vite :5173) gọi backend :8000; khi build phục vụ chung domain với FastAPI dùng relative path ''
const BASE =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')

// FastAPI trả lỗi 422 dạng mảng, lỗi 404/409 dạng chuỗi
function errorMessage(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((d: { msg?: string }) => (d.msg ?? '').replace('Value error, ', ''))
      .join('; ')
  }
  return `Lỗi ${status}`
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(errorMessage(body, res.status))
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const listHabits = (status?: HabitStatus) =>
  request<Habit[]>(status ? `/habits?status=${status}` : '/habits')

export const createHabit = (input: HabitInput) =>
  request<Habit>('/habits', { method: 'POST', body: JSON.stringify(input) })

export const updateHabit = (id: number, input: HabitUpdateInput) =>
  request<Habit>(`/habits/${id}`, { method: 'PATCH', body: JSON.stringify(input) })

export const changeSchedule = (id: number, input: ScheduleInput) =>
  request<Habit>(`/habits/${id}/schedule`, { method: 'PUT', body: JSON.stringify(input) })

export const pauseHabit = (id: number, startDate?: string) =>
  request<Habit>(`/habits/${id}/pause`, {
    method: 'POST',
    ...(startDate ? { body: JSON.stringify({ start_date: startDate }) } : {}),
  })

export const resumeHabit = (id: number, resumeDate?: string) =>
  request<Habit>(`/habits/${id}/resume`, {
    method: 'POST',
    ...(resumeDate ? { body: JSON.stringify({ resume_date: resumeDate }) } : {}),
  })

export const deleteHabit = (id: number) =>
  request<void>(`/habits/${id}`, { method: 'DELETE' })

export const getToday = (date?: string) =>
  request<Today>(date ? `/today?date=${date}` : '/today')

export const addCheckIn = (habitId: number, value?: number, date?: string) =>
  request<CheckIn>(`/habits/${habitId}/check-ins`, {
    method: 'POST',
    body: JSON.stringify({ ...(value !== undefined && { value }), ...(date && { date }) }),
  })

export const listCheckIns = (habitId: number, date?: string) =>
  request<CheckIn[]>(
    `/habits/${habitId}/check-ins${date ? `?date=${date}` : ''}`,
  )

export const deleteCheckIn = (checkInId: number) =>
  request<void>(`/check-ins/${checkInId}`, { method: 'DELETE' })

export const getCalendar = (habitId: number, month: string) =>
  request<Calendar>(`/habits/${habitId}/calendar?month=${month}`)

export const getHabitStats = (
  habitId: number,
  period: PeriodKind = 'week',
  count = 8,
) => request<HabitStats>(`/habits/${habitId}/stats?period=${period}&count=${count}`)

export const getStatsSummary = (period: PeriodKind, date?: string) =>
  request<StatsSummary>(
    `/stats/summary?period=${period}${date ? `&date=${date}` : ''}`,
  ) 