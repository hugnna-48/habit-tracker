import { useState, type FormEvent } from 'react'
import { createHabit, type FrequencyType, type HabitType } from './api'

const DAYS: [number, string][] = [
  [1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [7, 'CN'],
]

const input = 'w-full rounded-md border border-slate-300 px-3 py-2'
const label = 'block text-sm font-medium text-slate-700 mb-1'

function isoToday(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function HabitForm({ onCreated }: { onCreated: () => void }) {
  const todayISO = isoToday()
  const [name, setName] = useState('')
  const [type, setType] = useState<HabitType>('binary')
  const [unit, setUnit] = useState('')
  const [target, setTarget] = useState('')
  const [freq, setFreq] = useState<FrequencyType>('daily')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [times, setTimes] = useState('3')
  const [createdDate, setCreatedDate] = useState(todayISO)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const toggleDay = (d: number) =>
    setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]))

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createHabit({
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
      setName('')
      setUnit('')
      setTarget('')
      setWeekdays([])
      setCreatedDate(isoToday())
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Có lỗi xảy ra')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Thêm thói quen</h2>

      <div>
        <label className={label} htmlFor="name">Tên</label>
        <input id="name" className={input} value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div>
        <label className={label} htmlFor="type">Loại</label>
        <select id="type" className={input} value={type} onChange={(e) => setType(e.target.value as HabitType)}>
          <option value="binary">Nhị phân (làm / không làm)</option>
          <option value="quantitative">Định lượng (đạt một số lượng)</option>
        </select>
      </div>

      {type === 'quantitative' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="target">Mục tiêu mỗi ngày</label>
            <input id="target" type="number" min="0" className={input} value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="unit">Đơn vị</label>
            <input id="unit" className={input} placeholder="ml, phút, trang..." value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
        </div>
      )}

      <div>
        <label className={label} htmlFor="freq">Tần suất</label>
        <select id="freq" className={input} value={freq} onChange={(e) => setFreq(e.target.value as FrequencyType)}>
          <option value="daily">Hằng ngày</option>
          <option value="weekdays">Theo thứ trong tuần</option>
          <option value="times_per_week">N lần mỗi tuần</option>
        </select>
      </div>

      {freq === 'weekdays' && (
        <div className="flex flex-wrap gap-2">
          {DAYS.map(([d, text]) => (
            <button
              key={d}
              type="button"
              onClick={() => toggleDay(d)}
              className={`h-10 w-10 rounded-md border text-sm ${
                weekdays.includes(d) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      )}

      {freq === 'times_per_week' && (
        <div>
          <label className={label} htmlFor="times">Số lần mỗi tuần (1–7)</label>
          <input id="times" type="number" min="1" max="7" className={input} value={times} onChange={(e) => setTimes(e.target.value)} />
        </div>
      )}

      <div>
        <label className={label} htmlFor="created-date">Ngày bắt đầu theo dõi</label>
        <input
          id="created-date"
          type="date"
          max={todayISO}
          className={input}
          value={createdDate}
          onChange={(e) => setCreatedDate(e.target.value)}
        />
        <p className="mt-1 text-xs text-slate-500">
          Mặc định là hôm nay; có thể chọn ngày cũ hơn để ghi bù lịch sử.
        </p>
      </div>

      {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-md bg-indigo-600 py-2 font-medium text-white disabled:opacity-50"
      >
        {busy ? 'Đang lưu...' : 'Thêm thói quen'}
      </button>
    </form>
  )
}