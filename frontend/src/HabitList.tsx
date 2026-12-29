import { useEffect, useState, type FormEvent } from 'react'
import {
  changeSchedule,
  updateHabit,
  type FrequencyType,
  type Habit,
  type HabitUpdateInput,
  type ScheduleInput,
} from './api'
import DateInput from './DateInput'
import { formatDate, isoToday } from './dateUtils'

const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const DAYS: [number, string][] = [
  [1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [7, 'CN'],
]

const fieldInput = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none'
const fieldLabel = 'block text-sm font-medium text-slate-700 mb-1'

function describe(h: Habit): string {
  const s = h.schedule
  if (!s) return '—'
  let text = ''
  if (s.frequency_type === 'daily') text = 'Hằng ngày'
  else if (s.frequency_type === 'weekdays') text = (s.weekdays ?? []).map((d) => DAY_NAMES[d - 1]).join(', ')
  else text = `${s.times_per_week} lần/tuần`
  if (h.type === 'quantitative' && s.target_value != null) {
    text += ` · mục tiêu ${s.target_value} ${h.unit ?? ''}`
  }
  return text
}

interface Props {
  habits: Habit[]
  onUpdated: () => void
  onPause: (id: number, startDate?: string) => void
  onResume: (id: number) => void
  onDelete: (id: number) => void
}

export default function HabitList({ habits, onUpdated, onPause, onResume, onDelete }: Props) {
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [pauseTarget, setPauseTarget] = useState<Habit | null>(null)
  const [pauseMode, setPauseMode] = useState<'today' | 'custom'>('today')
  const [pauseDate, setPauseDate] = useState<string>(isoToday)

  const [editTarget, setEditTarget] = useState<Habit | null>(null)
  const [editName, setEditName] = useState('')
  const [editUnit, setEditUnit] = useState('')
  const [editTargetValue, setEditTargetValue] = useState('')
  const [editFreq, setEditFreq] = useState<FrequencyType>('daily')
  const [editWeekdays, setEditWeekdays] = useState<number[]>([])
  const [editTimes, setEditTimes] = useState('3')
  const [editCreatedDate, setEditCreatedDate] = useState(isoToday)
  const [editError, setEditError] = useState<string | null>(null)
  const [editBusy, setEditBusy] = useState(false)

  const todayISO = isoToday()

  useEffect(() => {
    if (!pauseTarget && !editTarget) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pauseTarget) setPauseTarget(null)
        if (editTarget && !editBusy) setEditTarget(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pauseTarget, editTarget, editBusy])

  function openPauseModal(h: Habit) {
    setPauseTarget(h)
    setPauseMode('today')
    setPauseDate(todayISO)
  }

  function submitPause(e: FormEvent) {
    e.preventDefault()
    if (!pauseTarget) return
    const chosen = pauseMode === 'custom' ? pauseDate : undefined
    const id = pauseTarget.id
    setPauseTarget(null)
    onPause(id, chosen)
  }

  function openEditModal(h: Habit) {
    setEditTarget(h)
    setEditName(h.name)
    setEditUnit(h.unit ?? '')
    setEditTargetValue(h.schedule?.target_value != null ? String(h.schedule.target_value) : '')
    setEditFreq(h.schedule?.frequency_type ?? 'daily')
    setEditWeekdays(h.schedule?.weekdays ? [...h.schedule.weekdays] : [])
    setEditTimes(String(h.schedule?.times_per_week ?? 3))
    setEditCreatedDate(h.created_date)
    setEditError(null)
  }

  function toggleEditDay(d: number) {
    setEditWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]))
  }

  async function submitEdit(e: FormEvent) {
    e.preventDefault()
    if (!editTarget) return

    const trimmedName = editName.trim()
    if (!trimmedName) {
      setEditError('Tên thói quen không được để trống')
      return
    }

    const isQuant = editTarget.type === 'quantitative'
    const trimmedUnit = editUnit.trim()
    let parsedTarget: number | undefined
    if (isQuant) {
      if (!trimmedUnit) {
        setEditError('Thói quen định lượng cần đơn vị')
        return
      }
      parsedTarget = Number(editTargetValue)
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        setEditError('Mục tiêu mỗi ngày phải lớn hơn 0')
        return
      }
    }

    if (editFreq === 'weekdays' && editWeekdays.length === 0) {
      setEditError('Vui lòng chọn ít nhất 1 thứ trong tuần')
      return
    }

    let parsedTimes: number | undefined
    if (editFreq === 'times_per_week') {
      parsedTimes = Number(editTimes)
      if (!Number.isInteger(parsedTimes) || parsedTimes < 1 || parsedTimes > 7) {
        setEditError('Số lần mỗi tuần phải là số nguyên từ 1 đến 7')
        return
      }
    }

    if (!editCreatedDate) {
      setEditError('Vui lòng chọn ngày bắt đầu theo dõi')
      return
    }
    if (editCreatedDate > todayISO) {
      setEditError('Ngày bắt đầu theo dõi không được ở tương lai')
      return
    }

    const infoPayload: HabitUpdateInput = {}
    if (trimmedName !== editTarget.name) infoPayload.name = trimmedName
    if (isQuant && trimmedUnit !== (editTarget.unit ?? '')) infoPayload.unit = trimmedUnit
    if (editCreatedDate !== editTarget.created_date) infoPayload.created_date = editCreatedDate

    const cur = editTarget.schedule
    const sortedNewDays = editFreq === 'weekdays' ? [...editWeekdays].sort((a, b) => a - b) : null
    const sortedOldDays = cur?.weekdays ? [...cur.weekdays].sort((a, b) => a - b) : null
    const scheduleChanged =
      !cur ||
      cur.frequency_type !== editFreq ||
      JSON.stringify(sortedOldDays) !== JSON.stringify(sortedNewDays) ||
      (cur.times_per_week ?? null) !== (parsedTimes ?? null) ||
      (cur.target_value ?? null) !== (parsedTarget ?? null)

    if (Object.keys(infoPayload).length === 0 && !scheduleChanged) {
      setEditTarget(null)
      return
    }

    setEditBusy(true)
    setEditError(null)
    let updatedAny = false
    try {
      if (Object.keys(infoPayload).length > 0) {
        await updateHabit(editTarget.id, infoPayload)
        updatedAny = true
      }
      if (scheduleChanged) {
        const schedulePayload: ScheduleInput = {
          frequency_type: editFreq,
          weekdays: editFreq === 'weekdays' ? sortedNewDays ?? undefined : undefined,
          times_per_week: editFreq === 'times_per_week' ? parsedTimes : undefined,
          target_value: isQuant ? parsedTarget : undefined,
        }
        await changeSchedule(editTarget.id, schedulePayload)
        updatedAny = true
      }
      setEditTarget(null)
      onUpdated()
    } catch (err) {
      if (updatedAny) onUpdated()
      setEditError(err instanceof Error ? err.message : 'Có lỗi xảy ra')
    } finally {
      setEditBusy(false)
    }
  }

  if (habits.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">Chưa có thói quen nào.</p>
  }

  return (
    <>
      <ul className="space-y-2">
        {habits.map((h) => {
          const unitLabel = h.streak_unit === 'week' ? 'tuần' : 'ngày'
          return (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{h.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      h.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {h.status === 'active'
                      ? 'Đang hoạt động'
                      : h.paused_since
                        ? `Tạm dừng từ ${formatDate(h.paused_since)}`
                        : 'Tạm dừng'}
                  </span>
                </div>
                <p className="text-sm text-slate-500">{describe(h)}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium text-orange-700">
                    Chuỗi: {h.current_streak} {unitLabel}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                    Kỷ lục: {h.best_streak}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 text-sm">
                {confirmId === h.id ? (
                  <>
                    <button
                      type="button"
                      className="rounded-md bg-red-600 px-3 py-1 font-medium text-white"
                      onClick={() => {
                        setConfirmId(null)
                        onDelete(h.id)
                      }}
                    >
                      Chắc chắn xóa?
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-slate-300 px-3 py-1"
                      onClick={() => setConfirmId(null)}
                    >
                      Hủy
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label="Chỉnh sửa"
                      title="Chỉnh sửa"
                      className="inline-flex items-center justify-center rounded-md border border-indigo-300 p-1.5 text-indigo-700 hover:bg-indigo-50"
                      onClick={() => openEditModal(h)}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        className="h-4 w-4"
                      >
                        <path d="m5.433 13.917 1.262-3.155A4 4 0 0 1 7.58 9.42l6.92-6.918a2.121 2.121 0 0 1 3 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 0 1-.65-.65Z" />
                        <path d="M3.5 5.75c0-.69.56-1.25 1.25-1.25H10A.75.75 0 0 0 10 3H4.75A2.75 2.75 0 0 0 2 5.75v9.5A2.75 2.75 0 0 0 4.75 18h9.5A2.75 2.75 0 0 0 17 15.25V10a.75.75 0 0 0-1.5 0v5.25c0 .69-.56 1.25-1.25 1.25h-9.5c-.69 0-1.25-.56-1.25-1.25v-9.5Z" />
                      </svg>
                    </button>
                    {h.status === 'active' ? (
                      <button
                        type="button"
                        className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50"
                        onClick={() => openPauseModal(h)}
                      >
                        Tạm dừng
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50"
                        onClick={() => onResume(h.id)}
                      >
                        Tiếp tục
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded-md border border-red-300 px-3 py-1 text-red-700 hover:bg-red-50"
                      onClick={() => setConfirmId(h.id)}
                    >
                      Xóa
                    </button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {/* Modal chỉnh sửa thói quen */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => !editBusy && setEditTarget(null)}
        >
          <form
            onSubmit={submitEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div>
              <h2 id="edit-modal-title" className="text-base font-semibold text-slate-900">
                Chỉnh sửa thói quen
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Loại: <span className="font-medium text-slate-700">{editTarget.type === 'binary' ? 'Nhị phân' : 'Định lượng'}</span>
              </p>
            </div>

            <div>
              <label className={fieldLabel} htmlFor="edit-name">Tên</label>
              <input
                id="edit-name"
                className={fieldInput}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            {editTarget.type === 'quantitative' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={fieldLabel} htmlFor="edit-target">Mục tiêu mỗi ngày</label>
                  <input
                    id="edit-target"
                    type="number"
                    min="0"
                    step="any"
                    className={fieldInput}
                    value={editTargetValue}
                    onChange={(e) => setEditTargetValue(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className={fieldLabel} htmlFor="edit-unit">Đơn vị</label>
                  <input
                    id="edit-unit"
                    className={fieldInput}
                    placeholder="ml, phút, trang..."
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    maxLength={30}
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className={fieldLabel} htmlFor="edit-freq">Tần suất</label>
              <select
                id="edit-freq"
                className={fieldInput}
                value={editFreq}
                onChange={(e) => setEditFreq(e.target.value as FrequencyType)}
              >
                <option value="daily">Hằng ngày</option>
                <option value="weekdays">Theo thứ trong tuần</option>
                <option value="times_per_week">N lần mỗi tuần</option>
              </select>
            </div>

            {editFreq === 'weekdays' && (
              <div className="flex flex-wrap gap-2">
                {DAYS.map(([d, text]) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleEditDay(d)}
                    className={`h-10 w-10 rounded-md border text-sm ${
                      editWeekdays.includes(d)
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}

            {editFreq === 'times_per_week' && (
              <div>
                <label className={fieldLabel} htmlFor="edit-times">Số lần mỗi tuần (1–7)</label>
                <input
                  id="edit-times"
                  type="number"
                  min="1"
                  max="7"
                  className={fieldInput}
                  value={editTimes}
                  onChange={(e) => setEditTimes(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label className={fieldLabel} htmlFor="edit-created-date">Ngày bắt đầu theo dõi</label>
              <DateInput
                id="edit-created-date"
                max={todayISO}
                value={editCreatedDate}
                onChange={setEditCreatedDate}
                required
                className="w-full"
                buttonClassName="py-2 text-sm font-normal text-slate-900"
              />
            </div>

            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Thay đổi tần suất hoặc mục tiêu sẽ áp dụng từ hôm nay ({formatDate(todayISO)}); lịch sử check-in trước đó được giữ nguyên.
            </p>

            {editError && (
              <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{editError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={editBusy}
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {editBusy ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal chọn ngày tạm dừng */}
      {pauseTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setPauseTarget(null)}
        >
          <form
            onSubmit={submitPause}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div>
              <h2 id="pause-modal-title" className="text-base font-semibold text-slate-900">
                Tạm dừng “{pauseTarget.name}”
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Chọn thời điểm bắt đầu tạm dừng. Các ngày tạm dừng không phá chuỗi và vẫn giữ nguyên check-in cũ trong hệ thống.
              </p>
            </div>

            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50/50">
                <input
                  type="radio"
                  name="pause-mode"
                  checked={pauseMode === 'today'}
                  onChange={() => setPauseMode('today')}
                  className="mt-0.5 accent-indigo-600"
                />
                <div className="text-sm">
                  <p className="font-medium text-slate-900">Tạm dừng từ hôm nay</p>
                  <p className="text-xs text-slate-500">Bắt đầu từ {formatDate(todayISO)}</p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50/50">
                <input
                  type="radio"
                  name="pause-mode"
                  checked={pauseMode === 'custom'}
                  onChange={() => setPauseMode('custom')}
                  className="mt-0.5 accent-indigo-600"
                />
                <div className="w-full space-y-2 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">Chọn ngày bắt đầu tạm dừng</p>
                    <p className="text-xs text-slate-500">
                      Từ {formatDate(pauseTarget.created_date)} đến {formatDate(todayISO)}
                    </p>
                  </div>
                  {pauseMode === 'custom' && (
                    <DateInput
                      ariaLabel="Ngày bắt đầu tạm dừng"
                      required
                      min={pauseTarget.created_date}
                      max={todayISO}
                      value={pauseDate}
                      onChange={setPauseDate}
                      className="w-full"
                    />
                  )}
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPauseTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={pauseMode === 'custom' && (!pauseDate || pauseDate < pauseTarget.created_date || pauseDate > todayISO)}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Xác nhận tạm dừng
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
