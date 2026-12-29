import { useEffect, useState } from 'react'
import type { Habit } from './api'

const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function isoToday(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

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
  onPause: (id: number, startDate?: string) => void
  onResume: (id: number) => void
  onDelete: (id: number) => void
}

export default function HabitList({ habits, onPause, onResume, onDelete }: Props) {
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [pauseTarget, setPauseTarget] = useState<Habit | null>(null)
  const [pauseMode, setPauseMode] = useState<'today' | 'custom'>('today')
  const [pauseDate, setPauseDate] = useState<string>(isoToday)

  const todayISO = isoToday()

  useEffect(() => {
    if (!pauseTarget) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPauseTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pauseTarget])

  function openPauseModal(h: Habit) {
    setPauseTarget(h)
    setPauseMode('today')
    setPauseDate(todayISO)
  }

  function submitPause(e: React.FormEvent) {
    e.preventDefault()
    if (!pauseTarget) return
    const chosen = pauseMode === 'custom' ? pauseDate : undefined
    const id = pauseTarget.id
    setPauseTarget(null)
    onPause(id, chosen)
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
            <li key={h.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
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
                        ? `Tạm dừng từ ${h.paused_since}`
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
              <div className="flex shrink-0 gap-2 text-sm">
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
                  <p className="text-xs text-slate-500">Bắt đầu từ {todayISO}</p>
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
                      Từ {pauseTarget.created_date} đến {todayISO}
                    </p>
                  </div>
                  {pauseMode === 'custom' && (
                    <input
                      aria-label="Ngày bắt đầu tạm dừng"
                      type="date"
                      required
                      min={pauseTarget.created_date}
                      max={todayISO}
                      value={pauseDate}
                      onChange={(e) => setPauseDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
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