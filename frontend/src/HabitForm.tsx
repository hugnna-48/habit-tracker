import { useState, type FormEvent } from 'react'
import { createHabit, type FrequencyType, type HabitType } from './api'
import DateInput from './DateInput'
import { isoToday } from './dateUtils'
import {
  HABIT_PALETTE,
  hexToRgba,
  pickUnusedColor,
  setHabitColor,
} from './habitColors'

const DAYS: [number, string][] = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [7, 'CN'],
]

const inputCls = 'surface-input w-full rounded-xl px-3.5 py-2 text-sm transition'
const labelCls = 'block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase mb-1.5'

interface HabitFormProps {
  onCreated: () => void
  usedColors: string[]
}

export default function HabitForm({ onCreated, usedColors }: HabitFormProps) {
  const todayISO = isoToday()
  const [name, setName] = useState('')
  const [type, setType] = useState<HabitType>('binary')
  const [unit, setUnit] = useState('')
  const [target, setTarget] = useState('')
  const [freq, setFreq] = useState<FrequencyType>('daily')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [times, setTimes] = useState('3')
  const [createdDate, setCreatedDate] = useState(todayISO)
  const [customColor, setCustomColor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const color = customColor ?? pickUnusedColor(usedColors)

  const toggleDay = (d: number) =>
    setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]))

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await createHabit({
        name,
        type,
        unit: type === 'quantitative' ? unit : undefined,
        created_date: createdDate || undefined,
        schedule: {
          frequency_type: freq,
          weekdays: freq === 'weekdays' ? weekdays : undefined,
          times_per_week: freq === 'times_per_week' ? Number(times) : undefined,
          target_value: type === 'quantitative' ? Number(target) : undefined,
        },
      })
      setHabitColor(created.id, color)
      setName('')
      setUnit('')
      setTarget('')
      setWeekdays([])
      setCreatedDate(isoToday())
      setCustomColor(null)
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Có lỗi xảy ra')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="surface-card space-y-4 rounded-3xl p-5 lg:sticky lg:top-24"
      style={{
        borderTop: `3px solid ${color}`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">Thêm thói quen</h2>
          <p className="font-prose text-xs text-[var(--text-secondary)]">
            Tạo mục tiêu mới kèm sắc màu đại diện riêng
          </p>
        </div>
        <span
          className="h-5 w-5 shrink-0 rounded-full"
          style={{
            backgroundColor: color,
            boxShadow: `0 0 14px ${hexToRgba(color, 0.7)}`,
          }}
        />
      </div>

      <div>
        <label className={labelCls} htmlFor="name">
          Tên thói quen
        </label>
        <input
          id="name"
          placeholder="VD: Đọc sách, Uống nước, Chạy bộ..."
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      {/* Bộ chọn màu tươi sáng */}
      <div>
        <span className={labelCls}>Màu sắc đại diện</span>
        <div className="flex flex-wrap gap-2 pt-0.5">
          {HABIT_PALETTE.map((p) => {
            const active = color.toLowerCase() === p.hex.toLowerCase()
            return (
              <button
                key={p.hex}
                type="button"
                title={p.name}
                aria-label={`Chọn màu ${p.name}`}
                onClick={() => setCustomColor(p.hex)}
                className={`relative h-7 w-7 cursor-pointer rounded-full transition duration-150 ${
                  active ? 'scale-115 ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-card-solid)]' : 'opacity-80 hover:scale-110 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: p.hex,
                  boxShadow: active ? `0 0 14px ${hexToRgba(p.hex, 0.75)}` : undefined,
                }}
              />
            )
          })}
        </div>
      </div>

      <div>
        <label className={labelCls} htmlFor="type">
          Loại theo dõi
        </label>
        <select
          id="type"
          className={inputCls}
          value={type}
          onChange={(e) => setType(e.target.value as HabitType)}
        >
          <option value="binary">Nhị phân (làm / không làm)</option>
          <option value="quantitative">Định lượng (đạt một con số)</option>
        </select>
      </div>

      {type === 'quantitative' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="target">
              Mục tiêu / ngày
            </label>
            <input
              id="target"
              type="number"
              min="0"
              step="any"
              placeholder="2000"
              className={inputCls}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="unit">
              Đơn vị
            </label>
            <input
              id="unit"
              className={inputCls}
              placeholder="ml, phút, trang..."
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </div>
        </div>
      )}

      <div>
        <label className={labelCls} htmlFor="freq">
          Tần suất
        </label>
        <select
          id="freq"
          className={inputCls}
          value={freq}
          onChange={(e) => setFreq(e.target.value as FrequencyType)}
        >
          <option value="daily">Hằng ngày</option>
          <option value="weekdays">Theo thứ trong tuần</option>
          <option value="times_per_week">N lần mỗi tuần</option>
        </select>
      </div>

      {freq === 'weekdays' && (
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map(([d, text]) => {
            const selected = weekdays.includes(d)
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(d)}
                className="h-9 w-9 cursor-pointer rounded-xl border text-xs font-bold transition"
                style={
                  selected
                    ? {
                        backgroundColor: color,
                        borderColor: color,
                        color: '#ffffff',
                        boxShadow: `0 4px 12px ${hexToRgba(color, 0.35)}`,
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

      {freq === 'times_per_week' && (
        <div>
          <label className={labelCls} htmlFor="times">
            Số lần mỗi tuần (1–7)
          </label>
          <input
            id="times"
            type="number"
            min="1"
            max="7"
            className={inputCls}
            value={times}
            onChange={(e) => setTimes(e.target.value)}
          />
        </div>
      )}

      <div>
        <label className={labelCls} htmlFor="created-date">
          Ngày bắt đầu theo dõi
        </label>
        <DateInput
          id="created-date"
          max={todayISO}
          value={createdDate}
          onChange={setCreatedDate}
          className="w-full"
          buttonClassName="py-2 text-sm"
        />
        <p className="font-prose mt-1.5 text-xs text-[var(--text-muted)]">
          Mặc định là hôm nay; có thể chọn ngày trước đó để ghi bù lịch sử.
        </p>
      </div>

      {error && (
        <p className="font-prose rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full cursor-pointer rounded-xl py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        style={{
          backgroundColor: color,
          boxShadow: `0 6px 20px ${hexToRgba(color, 0.36)}`,
        }}
      >
        {busy ? 'Đang lưu...' : '+ Thêm thói quen'}
      </button>
    </form>
  )
}
