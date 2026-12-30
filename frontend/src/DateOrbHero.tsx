import type { CSSProperties } from 'react'
import type { TodayItem } from './api'
import DateInput from './DateInput'
import { isoToday } from './dateUtils'
import { hexToRgba } from './habitColors'

const VI_WEEKDAYS = [
  'CHỦ NHẬT',
  'THỨ HAI',
  'THỨ BA',
  'THỨ TƯ',
  'THỨ NĂM',
  'THỨ SÁU',
  'THỨ BẢY',
]

function shiftDate(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const next = new Date(y, m - 1, d + delta)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

function parseDateParts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const weekday = VI_WEEKDAYS[new Date(y, m - 1, d).getDay()] ?? ''
  const day = String(d).padStart(2, '0')
  const monthYear = `THÁNG ${String(m).padStart(2, '0')} · ${y}`
  return { weekday, day, monthYear }
}

function itemRatio(item: TodayItem): number {
  if (item.type === 'quantitative' && item.target && item.target > 0) {
    return Math.min(1, Math.max(0, item.progress / item.target))
  }
  return item.done ? 1 : 0
}

/**
 * Khe trượt ngang có quán tính (cũ trượt ra + mới trượt vào cùng lúc, khung ngoài đứng yên 100%).
 * Nếu prevValue === null hoặc prevValue === value thì đứng yên tuyệt đối.
 */
function InertiaTextSlot({
  value,
  prevValue,
  dir,
  seq,
  className = '',
  textStyle,
  onSettled,
}: {
  value: string
  prevValue: string | null
  dir: 1 | -1
  seq: number
  className?: string
  textStyle?: CSSProperties
  onSettled?: () => void
}) {
  const changed = prevValue !== null && prevValue !== value

  return (
    <div className="relative grid place-items-center overflow-hidden">
      {changed && (
        <span
          key={`out-${seq}`}
          aria-hidden="true"
          style={textStyle}
          className={`pointer-events-none col-start-1 row-start-1 select-none ${className} ${
            dir === 1 ? 'anim-slot-out-left' : 'anim-slot-out-right'
          }`}
        >
          {prevValue}
        </span>
      )}
      <span
        key={value}
        style={textStyle}
        onAnimationEnd={(e) => {
          if (changed && e.target === e.currentTarget) onSettled?.()
        }}
        className={`col-start-1 row-start-1 ${className} ${
          changed ? (dir === 1 ? 'anim-slot-in-right' : 'anim-slot-in-left') : ''
        }`}
      >
        {value}
      </span>
    </div>
  )
}

/**
 * 5 cấu hình bóng mờ to nhỏ khác nhau, độ nhòe cao và bay tự do đan xen/overlap nhau
 * phía sau cụm chữ Ngày (không đóng khung).
 */
const ORB_CONFIGS: {
  style: CSSProperties
  size: number
  blurPx: number
  roamClass: string
}[] = [
  {
    style: { top: '10%', left: '12%' },
    size: 210,
    blurPx: 38,
    roamClass: 'orb-roam-0',
  },
  {
    style: { top: '16%', right: '10%' },
    size: 145,
    blurPx: 30,
    roamClass: 'orb-roam-1',
  },
  {
    style: { bottom: '12%', left: '18%' },
    size: 180,
    blurPx: 35,
    roamClass: 'orb-roam-2',
  },
  {
    style: { bottom: '18%', right: '14%' },
    size: 125,
    blurPx: 28,
    roamClass: 'orb-roam-3',
  },
  {
    style: { top: '22%', left: '22%' },
    size: 235,
    blurPx: 44,
    roamClass: 'orb-roam-4',
  },
]

export interface OrbPulseSignal {
  habitId: number
  seq: number
}

interface DateOrbHeroProps {
  date: string
  prevDate: string | null
  dateDir: 1 | -1
  dateSeq: number
  onDateSettled: () => void
  onDateChange: (nextDate: string) => void
  items: TodayItem[]
  doneCount: number
  total: number
  completionRate: number
  colorFor: (habitId: number) => string
  pulseSignal?: OrbPulseSignal | null
}

export default function DateOrbHero({
  date,
  prevDate,
  dateDir,
  dateSeq,
  onDateSettled,
  onDateChange,
  items,
  doneCount,
  total,
  completionRate,
  colorFor,
  pulseSignal,
}: DateOrbHeroProps) {
  const todayISO = isoToday()
  const isToday = date === todayISO
  const isFuture = date > todayISO

  const curParts = parseDateParts(date)
  const prevParts = prevDate ? parseDateParts(prevDate) : null
  const totalPct = Math.round(completionRate * 100)

  // Tối đa 5 bóng mờ: nếu ngày có > 5 thói quen thì ưu tiên các thói quen đang làm / đã hoàn thành lên trước
  const rankedItems =
    items.length <= 5
      ? items
      : [...items]
          .sort((a, b) => {
            const diff = itemRatio(b) - itemRatio(a)
            return diff !== 0 ? diff : a.habit_id - b.habit_id
          })
          .slice(0, 5)

  const extraCount = Math.max(0, items.length - 5)

  return (
    <aside className="relative w-full max-w-[420px] overflow-visible px-2 py-4">
      {/* Nhãn trạng thái ngày & nút về hôm nay — đứng yên tuyệt đối */}
      <div className="relative z-20 flex min-h-9 flex-wrap items-center justify-center gap-2.5">
        <span
          className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold tracking-wider uppercase transition-colors duration-300 ${
            isToday
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : isFuture
                ? 'surface-elevated text-[var(--text-secondary)]'
                : 'bg-amber-500/15 text-amber-400'
          }`}
        >
          <span
            className="h-2.5 w-2.5 rounded-full transition-colors duration-300"
            style={{
              backgroundColor: isToday
                ? 'var(--accent)'
                : isFuture
                  ? 'var(--text-muted)'
                  : '#f59e0b',
            }}
          />
          {isToday ? 'Hôm nay' : isFuture ? 'Sắp tới · Xem lịch' : 'Ngày cũ · Ghi bù'}
        </span>

        {!isToday && (
          <button
            type="button"
            onClick={() => onDateChange(todayISO)}
            className="surface-elevated cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-95"
          >
            Về hôm nay ↺
          </button>
        )}
      </div>

      {/* Không gian mở phía sau Ngày: các bóng mờ to nhỏ bay tự do, overlap và sáng dần theo % */}
      <div className="relative my-2 flex min-h-[340px] flex-col items-center justify-center overflow-visible py-6 select-none">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-12 overflow-visible"
        >
          {rankedItems.map((item, idx) => {
            const cfg = ORB_CONFIGS[idx % ORB_CONFIGS.length]
            const ratio = itemRatio(item)
            const color = colorFor(item.habit_id)
            const isPulsing = pulseSignal?.habitId === item.habit_id

            const idleOpacity = Math.max(0.1, 1 - ratio * 0.9)
            const activeOpacity = ratio === 0 ? 0 : 0.3 + 0.7 * ratio
            const activeScale = 0.84 + 0.28 * ratio
            const coreOpacity = Math.pow(ratio, 1.35) * 0.72

            return (
              <div
                key={item.habit_id}
                className={`absolute ${cfg.roamClass}`}
                style={{
                  ...cfg.style,
                  width: `${Math.round(cfg.size * 1.12)}px`,
                  height: `${Math.round(cfg.size * 1.12)}px`,
                  mixBlendMode: 'var(--orb-blend)' as CSSProperties['mixBlendMode'],
                }}
              >
                <div
                  key={isPulsing ? `pulse-${pulseSignal.seq}` : 'idle'}
                  className={`relative h-full w-full ${isPulsing ? 'anim-orb-bloom' : ''}`}
                >
                  {/* Lớp sương sáng dịu khi chưa hoàn thành (đẩy sáng hơn trên nền tối, vẫn mờ mịn) */}
                  <div
                    className="absolute inset-0 rounded-full transition-opacity duration-700"
                    style={{
                      opacity: idleOpacity,
                      filter: `blur(${cfg.blurPx}px)`,
                      background:
                        'radial-gradient(circle, var(--orb-idle-core) 0%, var(--orb-idle) 44%, transparent 74%)',
                    }}
                  />

                  <div
                    className="absolute inset-0 rounded-full transition-all duration-700 ease-out"
                    style={{
                      opacity: activeOpacity,
                      transform: `scale(${activeScale})`,
                      filter: `blur(${cfg.blurPx}px)`,
                      background: `radial-gradient(circle at 46% 44%, ${hexToRgba(color, 1)} 0%, ${hexToRgba(color, 0.66)} 48%, ${hexToRgba(color, 0)} 78%)`,
                    }}
                  />

                  <div
                    className="absolute inset-[20%] rounded-full transition-opacity duration-700"
                    style={{
                      opacity: coreOpacity,
                      filter: `blur(${Math.round(cfg.blurPx * 0.6)}px)`,
                      background: `radial-gradient(circle, #ffffff 0%, ${hexToRgba(color, 0.9)} 45%, transparent 76%)`,
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        {/* Cụm chữ Ngày (đẩy kích cỡ toàn cụm lên >20%): chỉ riêng Thứ / Số Ngày / Tháng·Năm slide trái-phải */}
        <div className="relative z-10 flex w-full flex-col items-center text-center">
          {/* Khe slide Thứ */}
          <div className="w-64">
            <InertiaTextSlot
              value={curParts.weekday}
              prevValue={prevParts?.weekday ?? null}
              dir={dateDir}
              seq={dateSeq}
              className="py-0.5 text-base font-bold tracking-[0.28em] text-[var(--text-secondary)] uppercase sm:text-lg"
            />
          </div>

          {/* Khe slide Số Ngày cỡ đại */}
          <div className="mt-1 w-80">
            <InertiaTextSlot
              value={curParts.day}
              prevValue={prevParts?.day ?? null}
              dir={dateDir}
              seq={dateSeq}
              onSettled={onDateSettled}
              textStyle={{ textShadow: '0 12px 42px rgba(0, 0, 0, 0.3)' }}
              className="py-1 text-[9.25rem] leading-none font-extrabold tracking-tighter text-[var(--text-primary)] sm:text-[10.6rem]"
            />
          </div>

          {/* Khe slide Tháng · Năm (đứng yên hoàn toàn khi đổi ngày trong cùng một tháng!) */}
          <div className="mt-1.5 w-80">
            <InertiaTextSlot
              value={curParts.monthYear}
              prevValue={prevParts?.monthYear ?? null}
              dir={dateDir}
              seq={dateSeq}
              className="py-0.5 text-lg font-bold tracking-[0.22em] text-[var(--text-secondary)] uppercase sm:text-xl"
            />
          </div>

          {/* Cụm điều khiển [ ‹ | dd/mm/yyyy 📅 | › ] đặt ngay dưới, đứng yên tuyệt đối khi bấm */}
          <div className="mt-5 inline-flex items-center gap-2">
            <button
              type="button"
              aria-label="Ngày trước"
              onClick={() => onDateChange(shiftDate(date, -1))}
              className="surface-input flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-lg font-bold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:brightness-110 active:scale-95"
            >
              ‹
            </button>

            <DateInput
              ariaLabel="Chọn ngày xem"
              value={date}
              onChange={(v) => v && onDateChange(v)}
              buttonClassName="h-10 rounded-xl px-4 text-sm"
            />

            <button
              type="button"
              aria-label="Ngày sau"
              onClick={() => onDateChange(shiftDate(date, 1))}
              className="surface-input flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-lg font-bold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:brightness-110 active:scale-95"
            >
              ›
            </button>
          </div>
        </div>
      </div>

      {/* Chú giải bóng mờ thu gọn & Thanh tiến độ tổng của ngày — đứng yên */}
      <div className="relative z-20 mx-auto max-w-sm space-y-3.5 pt-2">
        {rankedItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {rankedItems.map((item) => {
              const ratio = itemRatio(item)
              const pct = Math.round(ratio * 100)
              const color = colorFor(item.habit_id)
              return (
                <span
                  key={item.habit_id}
                  title={`${item.name}: ${pct}%`}
                  className="surface-subtle inline-flex max-w-[145px] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs"
                >
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-500"
                    style={{
                      backgroundColor:
                        pct > 0 ? hexToRgba(color, 0.3 + 0.7 * ratio) : 'var(--orb-idle)',
                      boxShadow:
                        pct > 0
                          ? `0 0 ${6 + Math.round(8 * ratio)}px ${hexToRgba(color, 0.4 + 0.5 * ratio)}`
                          : undefined,
                    }}
                  />
                  <span className="font-prose truncate text-[var(--text-secondary)]">
                    {item.name}
                  </span>
                </span>
              )
            })}
            {extraCount > 0 && (
              <span className="font-prose rounded-full px-2 py-0.5 text-xs text-[var(--text-muted)]">
                +{extraCount} khác
              </span>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="font-prose font-medium text-[var(--text-secondary)]">
              Hoàn thành trong ngày
            </span>
            <span className="font-bold text-[var(--text-primary)]">
              {doneCount}/{total} ({totalPct}%)
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)] p-0.5">
            <div
              className="h-full rounded-full transition-all duration-500 ease-[var(--ease-inertia)]"
              style={{
                width: `${totalPct}%`,
                background:
                  rankedItems.length > 0
                    ? `linear-gradient(90deg, ${rankedItems.map((i) => colorFor(i.habit_id)).join(', ')})`
                    : 'var(--accent)',
              }}
            />
          </div>
        </div>
      </div>
    </aside>
  )
}
