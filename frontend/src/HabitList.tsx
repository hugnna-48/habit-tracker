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
import { HABIT_PALETTE, hexToRgba, useHabitColors } from './habitColors'

const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const DAYS: [number, string][] = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [7, 'CN'],
]

const fieldInput = 'surface-input w-full rounded-xl px-3.5 py-2 text-sm transition'
const fieldLabel =
  'block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase mb-1.5'

function describe(h: Habit): string {
  const s = h.schedule
  if (!s) return '—'
  let text = ''
  if (s.frequency_type === 'daily') text = 'Hằng ngày'
  else if (s.frequency_type === 'weekdays')
    text = (s.weekdays ?? []).map((d) => DAY_NAMES[d - 1]).join(', ')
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
  onResume: (id: number, resumeDate?: string) => void
  onDelete: (id: number) => void
}

export default function HabitList({
  habits,
  onUpdated,
  onPause,
  onResume,
  onDelete,
}: Props) {
  const habitIds = habits.map((h) => h.id)
  const { colorFor, updateColor } = useHabitColors(habitIds)

  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [paletteOpenId, setPaletteOpenId] = useState<number | null>(null)
  const [pauseTarget, setPauseTarget] = useState<Habit | null>(null)
  const [pauseMode, setPauseMode] = useState<'today' | 'custom'>('today')
  const [pauseDate, setPauseDate] = useState<string>(isoToday)

  const [resumeTarget, setResumeTarget] = useState<Habit | null>(null)
  const [resumeMode, setResumeMode] = useState<'today' | 'custom'>('today')
  const [resumeDate, setResumeDate] = useState<string>(isoToday)

  const [editTarget, setEditTarget] = useState<Habit | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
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
    if (!pauseTarget && !resumeTarget && !editTarget && paletteOpenId === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (paletteOpenId !== null) setPaletteOpenId(null)
        if (pauseTarget) setPauseTarget(null)
        if (resumeTarget) setResumeTarget(null)
        if (editTarget && !editBusy) setEditTarget(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pauseTarget, resumeTarget, editTarget, editBusy, paletteOpenId])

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

  function openResumeModal(h: Habit) {
    setResumeTarget(h)
    setResumeMode('today')
    setResumeDate(todayISO)
  }

  function submitResume(e: FormEvent) {
    e.preventDefault()
    if (!resumeTarget) return
    const chosen = resumeMode === 'custom' ? resumeDate : undefined
    const id = resumeTarget.id
    setResumeTarget(null)
    onResume(id, chosen)
  }

  function openEditModal(h: Habit) {
    setEditTarget(h)
    setEditName(h.name)
    setEditColor(colorFor(h.id))
    setEditUnit(h.unit ?? '')
    setEditTargetValue(
      h.schedule?.target_value != null ? String(h.schedule.target_value) : '',
    )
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

    // Cập nhật màu tươi sáng vào localStorage
    if (editColor && editColor !== colorFor(editTarget.id)) {
      updateColor(editTarget.id, editColor)
    }

    const infoPayload: HabitUpdateInput = {}
    if (trimmedName !== editTarget.name) infoPayload.name = trimmedName
    if (isQuant && trimmedUnit !== (editTarget.unit ?? ''))
      infoPayload.unit = trimmedUnit
    if (editCreatedDate !== editTarget.created_date)
      infoPayload.created_date = editCreatedDate

    const cur = editTarget.schedule
    const sortedNewDays =
      editFreq === 'weekdays' ? [...editWeekdays].sort((a, b) => a - b) : null
    const sortedOldDays = cur?.weekdays
      ? [...cur.weekdays].sort((a, b) => a - b)
      : null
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
    return (
      <div className="surface-card rounded-3xl border-dashed p-10 text-center">
        <p className="text-base font-bold text-[var(--text-primary)]">
          Chưa có thói quen nào
        </p>
        <p className="font-prose mt-1 text-sm text-[var(--text-secondary)]">
          Hãy thêm thói quen đầu tiên ở khung bên trái và chọn một màu sắc yêu thích.
        </p>
      </div>
    )
  }

  return (
    <>
      <ul className="space-y-3">
        {habits.map((h) => {
          const unitLabel = h.streak_unit === 'week' ? 'tuần' : 'ngày'
          const color = colorFor(h.id)
          const showPalette = paletteOpenId === h.id

          return (
            <li
              key={h.id}
              className="surface-card relative overflow-hidden rounded-2xl p-4 transition duration-200 hover:brightness-105"
              style={{
                borderLeft: `5px solid ${color}`,
                backgroundImage: `linear-gradient(135deg, ${hexToRgba(color, 0.12)}, transparent 62%)`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      title="Đổi màu nhanh cho thói quen này"
                      aria-label={`Đổi màu ${h.name}`}
                      onClick={() =>
                        setPaletteOpenId((cur) => (cur === h.id ? null : h.id))
                      }
                      className="h-4 w-4 shrink-0 cursor-pointer rounded-full ring-2 ring-white/40 transition hover:scale-125"
                      style={{
                        backgroundColor: color,
                        boxShadow: `0 0 12px ${hexToRgba(color, 0.75)}`,
                      }}
                    />

                    <span className="truncate text-base font-bold text-[var(--text-primary)]">
                      {h.name}
                    </span>

                    <span
                      className="font-prose rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                      style={
                        h.status === 'active'
                          ? {
                              backgroundColor: hexToRgba(color, 0.16),
                              borderColor: hexToRgba(color, 0.4),
                              color,
                            }
                          : {
                              backgroundColor: 'rgba(245, 158, 11, 0.14)',
                              borderColor: 'rgba(245, 158, 11, 0.35)',
                              color: '#fbbf24',
                            }
                      }
                    >
                      {h.status === 'active'
                        ? 'Đang hoạt động'
                        : h.paused_since
                          ? `Tạm dừng từ ${formatDate(h.paused_since)}`
                          : 'Tạm dừng'}
                    </span>
                  </div>

                  <p className="font-prose text-sm text-[var(--text-secondary)]">
                    {describe(h)}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                    <span
                      className="rounded-full px-2.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: hexToRgba(color, 0.14),
                        color,
                      }}
                    >
                      🔥 Chuỗi: {h.current_streak} {unitLabel}
                    </span>
                    <span className="surface-elevated rounded-full px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
                      Kỷ lục: {h.best_streak}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                  {confirmId === h.id ? (
                    <>
                      <button
                        type="button"
                        className="cursor-pointer rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white transition hover:bg-rose-500"
                        onClick={() => {
                          setConfirmId(null)
                          onDelete(h.id)
                        }}
                      >
                        Chắc chắn xóa?
                      </button>
                      <button
                        type="button"
                        className="surface-elevated cursor-pointer rounded-xl px-3 py-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        onClick={() => setConfirmId(null)}
                      >
                        Hủy
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label="Đổi màu"
                        title="Đổi màu đại diện"
                        onClick={() =>
                          setPaletteOpenId((cur) => (cur === h.id ? null : h.id))
                        }
                        className="surface-elevated inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        Màu
                      </button>

                      <button
                        type="button"
                        aria-label="Chỉnh sửa"
                        title="Chỉnh sửa"
                        className="surface-elevated inline-flex cursor-pointer items-center justify-center rounded-xl p-2 text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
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
                          className="surface-elevated cursor-pointer rounded-xl px-3 py-1.5 font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                          onClick={() => openPauseModal(h)}
                        >
                          Tạm dừng
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="cursor-pointer rounded-xl px-3 py-1.5 font-bold text-white transition hover:brightness-110"
                          style={{ backgroundColor: color }}
                          onClick={() => openResumeModal(h)}
                        >
                          Tiếp tục
                        </button>
                      )}

                      <button
                        type="button"
                        className="cursor-pointer rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-400 transition hover:bg-rose-500/20"
                        onClick={() => setConfirmId(h.id)}
                      >
                        Xóa
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Khay chọn đổi màu nhanh ngay trên thẻ */}
              {showPalette && (
                <div className="anim-modal-in mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <span className="font-prose text-xs text-[var(--text-secondary)]">
                    Chọn màu tươi sáng mới:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {HABIT_PALETTE.map((p) => {
                      const active = color.toLowerCase() === p.hex.toLowerCase()
                      return (
                        <button
                          key={p.hex}
                          type="button"
                          title={p.name}
                          aria-label={`Đặt màu ${p.name} cho ${h.name}`}
                          onClick={() => {
                            updateColor(h.id, p.hex)
                            setPaletteOpenId(null)
                          }}
                          className={`h-6 w-6 cursor-pointer rounded-full transition ${
                            active
                              ? 'scale-120 ring-2 ring-white'
                              : 'opacity-80 hover:scale-115 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: p.hex,
                            boxShadow: active
                              ? `0 0 12px ${hexToRgba(p.hex, 0.8)}`
                              : undefined,
                          }}
                        />
                      )
                    })}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {/* Modal Chỉnh sửa thói quen */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
          className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => !editBusy && setEditTarget(null)}
        >
          <form
            onSubmit={submitEdit}
            onClick={(e) => e.stopPropagation()}
            className="anim-modal-in surface-solid w-full max-w-md space-y-4 rounded-3xl p-6"
            style={{ borderTop: `4px solid ${editColor}` }}
          >
            <div>
              <h2
                id="edit-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Chỉnh sửa thói quen
              </h2>
              <p className="font-prose mt-1 text-xs text-[var(--text-secondary)]">
                Loại:{' '}
                <span className="font-semibold text-[var(--text-primary)]">
                  {editTarget.type === 'binary' ? 'Nhị phân' : 'Định lượng'}
                </span>
              </p>
            </div>

            <div>
              <label className={fieldLabel} htmlFor="edit-name">
                Tên
              </label>
              <input
                id="edit-name"
                className={fieldInput}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div>
              <span className={fieldLabel}>Màu đại diện</span>
              <div className="flex flex-wrap gap-2">
                {HABIT_PALETTE.map((p) => {
                  const active = editColor.toLowerCase() === p.hex.toLowerCase()
                  return (
                    <button
                      key={p.hex}
                      type="button"
                      title={p.name}
                      onClick={() => setEditColor(p.hex)}
                      className={`h-6 w-6 cursor-pointer rounded-full transition ${
                        active
                          ? 'scale-115 ring-2 ring-white'
                          : 'opacity-80 hover:scale-110 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  )
                })}
              </div>
            </div>

            {editTarget.type === 'quantitative' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={fieldLabel} htmlFor="edit-target">
                    Mục tiêu mỗi ngày
                  </label>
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
                  <label className={fieldLabel} htmlFor="edit-unit">
                    Đơn vị
                  </label>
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
              <label className={fieldLabel} htmlFor="edit-freq">
                Tần suất
              </label>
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
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map(([d, text]) => {
                  const selected = editWeekdays.includes(d)
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleEditDay(d)}
                      className="h-9 w-9 cursor-pointer rounded-xl border text-xs font-bold transition"
                      style={
                        selected
                          ? {
                              backgroundColor: editColor,
                              borderColor: editColor,
                              color: '#ffffff',
                            }
                          : {
                              backgroundColor: 'var(--bg-input)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {text}
                    </button>
                  )
                })}
              </div>
            )}

            {editFreq === 'times_per_week' && (
              <div>
                <label className={fieldLabel} htmlFor="edit-times">
                  Số lần mỗi tuần (1–7)
                </label>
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
              <label className={fieldLabel} htmlFor="edit-created-date">
                Ngày bắt đầu theo dõi
              </label>
              <DateInput
                id="edit-created-date"
                max={todayISO}
                value={editCreatedDate}
                onChange={setEditCreatedDate}
                required
                className="w-full"
                buttonClassName="py-2 text-sm"
              />
            </div>

            <p className="font-prose surface-subtle rounded-xl px-3 py-2 text-xs text-[var(--text-secondary)]">
              Thay đổi tần suất hoặc mục tiêu áp dụng từ hôm nay ({formatDate(todayISO)});
              lịch sử check-in trước đó được giữ nguyên.
            </p>

            {editError && (
              <p className="font-prose rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={editBusy}
                onClick={() => setEditTarget(null)}
                className="surface-elevated cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: editColor }}
              >
                {editBusy ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tạm dừng thói quen */}
      {pauseTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-title"
          className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setPauseTarget(null)}
        >
          <form
            onSubmit={submitPause}
            onClick={(e) => e.stopPropagation()}
            className="anim-modal-in surface-solid w-full max-w-md space-y-4 rounded-3xl p-6"
          >
            <div>
              <h2
                id="pause-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Tạm dừng “{pauseTarget.name}”
              </h2>
              <p className="font-prose mt-1 text-xs text-[var(--text-secondary)]">
                Chọn thời điểm bắt đầu tạm dừng. Các ngày tạm dừng không phá chuỗi và vẫn giữ
                nguyên check-in cũ trong hệ thống.
              </p>
            </div>

            <div className="space-y-2.5">
              <label className="surface-subtle flex cursor-pointer items-start gap-2.5 rounded-2xl p-3.5 has-[:checked]:border-[var(--accent)]">
                <input
                  type="radio"
                  name="pause-mode"
                  checked={pauseMode === 'today'}
                  onChange={() => setPauseMode('today')}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <div className="text-sm">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Tạm dừng từ hôm nay
                  </p>
                  <p className="font-prose text-xs text-[var(--text-secondary)]">
                    Bắt đầu từ {formatDate(todayISO)}
                  </p>
                </div>
              </label>

              <label className="surface-subtle flex cursor-pointer items-start gap-2.5 rounded-2xl p-3.5 has-[:checked]:border-[var(--accent)]">
                <input
                  type="radio"
                  name="pause-mode"
                  checked={pauseMode === 'custom'}
                  onChange={() => setPauseMode('custom')}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <div className="w-full space-y-2 text-sm">
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      Chọn ngày bắt đầu tạm dừng
                    </p>
                    <p className="font-prose text-xs text-[var(--text-secondary)]">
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
                className="surface-elevated cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={
                  pauseMode === 'custom' &&
                  (!pauseDate ||
                    pauseDate < pauseTarget.created_date ||
                    pauseDate > todayISO)
                }
                className="cursor-pointer rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
              >
                Xác nhận tạm dừng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tiếp tục thói quen */}
      {resumeTarget && (() => {
        const resumeMin = resumeTarget.paused_since ?? resumeTarget.created_date
        const resumeColor = colorFor(resumeTarget.id)
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resume-modal-title"
            className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setResumeTarget(null)}
          >
            <form
              onSubmit={submitResume}
              onClick={(e) => e.stopPropagation()}
              className="anim-modal-in surface-solid w-full max-w-md space-y-4 rounded-3xl p-6"
              style={{ borderTop: `4px solid ${resumeColor}` }}
            >
              <div>
                <h2
                  id="resume-modal-title"
                  className="text-base font-bold text-[var(--text-primary)]"
                >
                  Tiếp tục “{resumeTarget.name}”
                </h2>
                <p className="font-prose mt-1 text-xs text-[var(--text-secondary)]">
                  Chọn ngày bắt đầu hoạt động trở lại. Chọn đúng ngày bắt đầu tạm dừng (
                  {formatDate(resumeMin)}) sẽ hủy kỳ tạm dừng hiện tại.
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="surface-subtle flex cursor-pointer items-start gap-2.5 rounded-2xl p-3.5 has-[:checked]:border-[var(--accent)]">
                  <input
                    type="radio"
                    name="resume-mode"
                    checked={resumeMode === 'today'}
                    onChange={() => setResumeMode('today')}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div className="text-sm">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Tiếp tục từ hôm nay
                    </p>
                    <p className="font-prose text-xs text-[var(--text-secondary)]">
                      Hoạt động lại từ {formatDate(todayISO)}
                    </p>
                  </div>
                </label>

                <label className="surface-subtle flex cursor-pointer items-start gap-2.5 rounded-2xl p-3.5 has-[:checked]:border-[var(--accent)]">
                  <input
                    type="radio"
                    name="resume-mode"
                    checked={resumeMode === 'custom'}
                    onChange={() => setResumeMode('custom')}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div className="w-full space-y-2 text-sm">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        Chọn ngày tiếp tục
                      </p>
                      <p className="font-prose text-xs text-[var(--text-secondary)]">
                        Từ {formatDate(resumeMin)} đến {formatDate(todayISO)}
                      </p>
                    </div>
                    {resumeMode === 'custom' && (
                      <DateInput
                        ariaLabel="Ngày tiếp tục"
                        required
                        min={resumeMin}
                        max={todayISO}
                        value={resumeDate}
                        onChange={setResumeDate}
                        className="w-full"
                      />
                    )}
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResumeTarget(null)}
                  className="surface-elevated cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    resumeMode === 'custom' &&
                    (!resumeDate || resumeDate < resumeMin || resumeDate > todayISO)
                  }
                  className="cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                  style={{ backgroundColor: resumeColor }}
                >
                  Xác nhận tiếp tục
                </button>
              </div>
            </form>
          </div>
        )
      })()}
    </>
  )
}
