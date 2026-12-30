import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addCheckIn,
  deleteCheckIn,
  getToday,
  listCheckIns,
  type CheckIn,
  type Today,
  type TodayItem,
} from './api'
import DateOrbHero, { type OrbPulseSignal } from './DateOrbHero'
import { formatDate, isoToday } from './dateUtils'
import { hexToRgba, useHabitColors } from './habitColors'

/** Gợi ý mức cộng nhanh dựa trên mục tiêu (VD: 2000 -> [200, 500], 30 -> [5, 10]) */
function quickSteps(target: number | null): number[] {
  if (!target || target <= 1) return [1]
  const exp = Math.max(0, Math.floor(Math.log10(target)) - 1)
  const base = Math.pow(10, exp)
  const steps = [1, 2, 5].map((m) => m * base).filter((s) => s <= target)
  return steps.length > 0 ? steps : [1]
}

interface RowProps {
  item: TodayItem
  color: string
  logs: CheckIn[]
  busy: boolean
  isFuture: boolean
  pulseSeq: number
  onAdd: (id: number, v?: number) => void
  onUndoBinary: (id: number) => void
  onDeleteLog: (habitId: number, checkInId: number) => void
}

function Row({
  item,
  color,
  logs,
  busy,
  isFuture,
  pulseSeq,
  onAdd,
  onUndoBinary,
  onDeleteLog,
}: RowProps) {
  const [amount, setAmount] = useState('')
  const quant = item.type === 'quantitative'
  const disabled = busy || isFuture
  const pct =
    quant && item.target
      ? Math.min(100, Math.round((item.progress / item.target) * 100))
      : item.done
        ? 100
        : 0

  const statusBadge = item.done
    ? {
        label: 'Đã xong',
        style: {
          backgroundColor: hexToRgba(color, 0.2),
          color,
          borderColor: hexToRgba(color, 0.45),
        },
      }
    : item.partial
      ? {
          label: 'Đang làm',
          style: {
            backgroundColor: hexToRgba(color, 0.13),
            color,
            borderColor: hexToRgba(color, 0.3),
          },
        }
      : {
          label: 'Chưa làm',
          style: {
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
            borderColor: 'var(--border-subtle)',
          },
        }

  const steps = quant ? quickSteps(item.target) : []
  const unitLabel = item.streak_unit === 'week' ? 'tuần' : 'ngày'
  const glowStrength = item.done ? 1 : item.partial ? Math.max(0.28, (pct / 100) * 0.72) : 0

  return (
    <li
      key={pulseSeq > 0 ? `pop-${pulseSeq}` : 'steady'}
      className={`relative rounded-2xl transition-all duration-500 ease-[var(--ease-inertia)] ${
        pulseSeq > 0 ? 'anim-card-pop' : ''
      }`}
    >
      {/* Vầng sáng mềm tỏa ra nền ngoài lệch về cạnh trái & góc trên-trái (khớp đúng chiều 135° bên trong thẻ) */}
      {glowStrength > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 -bottom-1 -left-4 w-44 rounded-full blur-2xl transition-opacity duration-500"
          style={{
            opacity: glowStrength,
            background: `radial-gradient(ellipse at 25% 40%, ${hexToRgba(color, 0.3)} 0%, ${hexToRgba(color, 0.12)} 45%, transparent 74%)`,
          }}
        />
      )}

      <div
        className="surface-card relative z-10 overflow-hidden rounded-2xl p-4 sm:p-5 transition duration-300 hover:brightness-105"
        style={{
          borderTopColor: glowStrength > 0 ? hexToRgba(color, 0.24 * glowStrength) : undefined,
          borderRightColor: glowStrength > 0 ? hexToRgba(color, 0.2 * glowStrength) : undefined,
          borderBottomColor: glowStrength > 0 ? hexToRgba(color, 0.2 * glowStrength) : undefined,
          borderLeftWidth: '4px',
          borderLeftStyle: 'solid',
          borderLeftColor: color,
          boxShadow:
            glowStrength > 0
              ? `-10px -4px 26px -6px ${hexToRgba(color, 0.26 * glowStrength)}, var(--shadow-card)`
              : undefined,
          backgroundImage: item.done
            ? `linear-gradient(135deg, ${hexToRgba(color, 0.14)}, transparent 65%)`
            : item.partial
              ? `linear-gradient(135deg, ${hexToRgba(color, 0.08)}, transparent 60%)`
              : undefined,
        }}
      >
        {pulseSeq > 0 && (
          <div
            aria-hidden="true"
            className="anim-card-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2"
            style={{
              background: `linear-gradient(90deg, transparent, ${hexToRgba(color, 0.28)}, transparent)`,
            }}
          />
        )}

        <div className="relative z-10 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full"
                style={{
                  backgroundColor: color,
                  boxShadow: `0 0 12px ${hexToRgba(color, 0.75)}`,
                }}
              />
              <p
                className={`text-base sm:text-lg font-bold ${
                  item.done
                    ? 'text-[var(--text-secondary)] line-through decoration-2'
                    : 'text-[var(--text-primary)]'
                }`}
                style={item.done ? { textDecorationColor: hexToRgba(color, 0.65) } : undefined}
              >
                {item.name}
              </p>
              <span
                className="font-prose rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                style={statusBadge.style}
              >
                {statusBadge.label}
              </span>
            </div>

            <p className="font-prose text-xs sm:text-sm text-[var(--text-secondary)]">
              {quant ? (
                <>
                  <span className="font-mono-brand font-bold text-[var(--text-primary)]">
                    {item.progress}
                  </span>{' '}
                  / <span className="font-mono-brand">{item.target}</span> {item.unit ?? ''}{' '}
                  <span className="font-mono-brand font-semibold" style={{ color }}>
                    ({pct}%)
                  </span>
                </>
              ) : item.done ? (
                'Đã hoàn thành mục tiêu hôm nay'
              ) : (
                'Chưa thực hiện trong ngày'
              )}
              {item.week_required > 0 && (
                <span className="ml-1 font-medium" style={{ color }}>
                  · tuần này{' '}
                  <span className="font-mono-brand">
                    {item.week_done}/{item.week_required}
                  </span>
                </span>
              )}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
              <span
                className="rounded-full px-2.5 py-0.5 font-semibold"
                style={{
                  backgroundColor: 'rgba(249, 115, 22, 0.15)',
                  color: '#fb923c',
                }}
              >
                🔥 Chuỗi: {item.current_streak} {unitLabel}
              </span>
              <span className="surface-elevated rounded-full px-2.5 py-0.5 font-medium text-[var(--text-secondary)]">
                Kỷ lục: {item.best_streak}
              </span>
            </div>
          </div>

          {quant ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault()
                const v = Number(amount)
                if (v > 0 && !disabled) {
                  onAdd(item.habit_id, v)
                  setAmount('')
                }
              }}
            >
              <div className="surface-input flex items-center gap-1.5 rounded-xl px-2.5 py-1.5">
                <input
                  aria-label={`Lượng ${item.name}`}
                  type="number"
                  min="0"
                  step="any"
                  disabled={disabled}
                  placeholder="Nhập số"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-20 bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] disabled:opacity-50"
                />
                {item.unit && (
                  <span className="font-prose max-w-[72px] shrink-0 truncate text-xs text-[var(--text-muted)]">
                    {item.unit}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={disabled}
                className="cursor-pointer rounded-xl px-3.5 py-1.5 text-sm font-bold text-white transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: color,
                  boxShadow: `0 4px 14px ${hexToRgba(color, 0.36)}`,
                }}
              >
                +
              </button>
            </form>
          ) : item.done ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onUndoBinary(item.habit_id)}
              className="cursor-pointer rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                borderColor: hexToRgba(color, 0.45),
                backgroundColor: hexToRgba(color, 0.14),
                color,
              }}
            >
              ✓ Hoàn tác
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAdd(item.habit_id)}
              className="cursor-pointer rounded-xl px-4 py-1.5 text-sm font-bold text-white transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                backgroundColor: color,
                boxShadow: `0 4px 16px ${hexToRgba(color, 0.36)}`,
              }}
            >
              Xong
            </button>
          )}
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full transition-all duration-500 ease-[var(--ease-inertia)]"
            style={{
              width: `${pct}%`,
              backgroundColor: color,
              boxShadow: pct > 0 ? `0 0 12px ${hexToRgba(color, 0.58)}` : undefined,
            }}
          />
        </div>

        {quant && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-prose text-xs text-[var(--text-muted)]">Cộng nhanh:</span>
              {steps.map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={disabled}
                  onClick={() => onAdd(item.habit_id, step)}
                  className="surface-subtle cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition hover:brightness-115 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    borderColor: hexToRgba(color, 0.32),
                  }}
                >
                  +{step} {item.unit ?? ''}
                </button>
              ))}
            </div>

            {logs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {logs.map((ci) => (
                  <span
                    key={ci.id}
                    className="surface-subtle inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs text-[var(--text-secondary)]"
                  >
                    +{ci.value} {item.unit ?? ''}
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Xóa lần ghi ${ci.value}`}
                      title="Xóa lần ghi này"
                      onClick={() => onDeleteLog(item.habit_id, ci.id)}
                      className="ml-0.5 cursor-pointer font-bold text-[var(--text-muted)] transition hover:text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    </li>
  )
}

interface DaySnapshot {
  data: Today
  logs: Record<number, CheckIn[]>
}

interface TodayViewProps {
  date: string
  prevDate: string | null
  dateDir: 1 | -1
  dateSeq: number
  onDateSettled: () => void
  onDateChange: (nextDate: string) => void
  showStats: boolean
  statsPanel?: ReactNode
  onProgressUpdated?: () => void
}

export default function TodayView({
  date,
  prevDate,
  dateDir,
  dateSeq,
  onDateSettled,
  onDateChange,
  showStats,
  statsPanel,
  onProgressUpdated,
}: TodayViewProps) {
  const todayISO = isoToday()
  const isFuture = date > todayISO

  const [currentSnap, setCurrentSnap] = useState<DaySnapshot | null>(null)
  const [outgoingSnap, setOutgoingSnap] = useState<DaySnapshot | null>(null)
  const [slideDir, setSlideDir] = useState<1 | -1>(1)
  const [slideSeq, setSlideSeq] = useState(0)
  const currentSnapRef = useRef<DaySnapshot | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [key, setKey] = useState(0)
  const [pulseSignal, setPulseSignal] = useState<OrbPulseSignal | null>(null)

  const data = currentSnap?.data ?? null
  const logsByHabit = currentSnap?.logs ?? {}

  const habitIds = [
    ...(currentSnap?.data.items.map((i) => i.habit_id) ?? []),
    ...(outgoingSnap?.data.items.map((i) => i.habit_id) ?? []),
  ]
  const { colorFor } = useHabitColors(habitIds)

  useEffect(() => {
    let cancelled = false
    getToday(date)
      .then(async (d) => {
        if (cancelled) return

        const withProgress = d.items.filter((i) => i.progress > 0 || i.done)
        const entries = await Promise.all(
          withProgress.map(async (i) => {
            const logs = await listCheckIns(i.habit_id, d.date)
            return [i.habit_id, logs] as const
          }),
        )
        if (cancelled) return

        const nextSnap: DaySnapshot = {
          data: d,
          logs: Object.fromEntries(entries),
        }

        const prevSnap = currentSnapRef.current
        if (prevSnap && prevSnap.data.date !== d.date) {
          setOutgoingSnap(prevSnap)
          setSlideDir(d.date > prevSnap.data.date ? 1 : -1)
          setSlideSeq((s) => s + 1)
        }

        currentSnapRef.current = nextSnap
        setCurrentSnap(nextSnap)
        setError(null)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [date, key])

  async function run(habitId: number, fn: () => Promise<unknown>, triggerBloom = false) {
    setBusyId(habitId)
    setError(null)
    try {
      await fn()
      setKey((k) => k + 1)
      if (triggerBloom) {
        setPulseSignal((prev) => ({
          habitId,
          seq: (prev?.seq ?? 0) + 1,
        }))
      }
      onProgressUpdated?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    } finally {
      setBusyId(null)
    }
  }

  function handleAdd(id: number, value?: number) {
    run(id, () => addCheckIn(id, value, date), true)
  }

  function handleUndoBinary(id: number) {
    run(id, async () => {
      const logs = logsByHabit[id] ?? (await listCheckIns(id, date))
      await Promise.all(logs.map((ci) => deleteCheckIn(ci.id)))
    })
  }

  function handleDeleteLog(habitId: number, checkInId: number) {
    run(habitId, () => deleteCheckIn(checkInId))
  }

  function renderDayItems(snap: DaySnapshot, interactive: boolean) {
    const snapIsFuture = snap.data.date > todayISO
    if (snap.data.items.length === 0) {
      return (
        <div className="surface-card rounded-3xl border-dashed p-10 text-center">
          <p className="text-lg font-bold text-[var(--text-primary)]">
            Ngày thảnh thơi ✨
          </p>
          <p className="font-prose mt-1.5 text-sm text-[var(--text-secondary)]">
            Ngày {formatDate(snap.data.date)} không có thói quen nào đến lịch cần làm.
          </p>
        </div>
      )
    }

    return (
      <ul className="space-y-3.5">
        {snap.data.items.map((i) => (
          <Row
            key={`${snap.data.date}-${i.habit_id}`}
            item={i}
            color={colorFor(i.habit_id)}
            logs={snap.logs[i.habit_id] ?? []}
            busy={!interactive || busyId === i.habit_id}
            isFuture={snapIsFuture}
            pulseSeq={
              interactive && pulseSignal?.habitId === i.habit_id ? pulseSignal.seq : 0
            }
            onAdd={handleAdd}
            onUndoBinary={handleUndoBinary}
            onDeleteLog={handleDeleteLog}
          />
        ))}
      </ul>
    )
  }

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] w-full px-4 sm:px-6 lg:px-8">
      {/*
       * Bố cục cố định vị trí tuyệt đối cho [Cụm Ngày] và [Danh sách thực hiện]:
       * - Cột Ngày (trái): nằm chính giữa theo chiều dọc màn hình (sticky h-[calc(100vh-3.5rem)] items-center)
       * - Cột Danh sách (giữa): khóa cố định ở khu vực trung tâm màn hình (mx-auto max-w-[590px])
       * - Khung Thống kê (phải): nổi độc lập sát mép phải, trượt từ phải sang trái có quán tính mà không làm xê dịch 2 cột kia
       */}
      <div className="mx-auto flex flex-col items-center gap-6 lg:grid lg:max-w-[1000px] lg:grid-cols-[350px_minmax(0,1fr)] lg:items-start xl:block xl:max-w-none">
        {/* Cánh trái trên màn hình rộng: căn giữa chiều dọc màn hình */}
        <div className="flex w-full justify-center xl:pointer-events-none xl:absolute xl:inset-y-0 xl:left-0 xl:w-[calc(50%-300px)]">
          <div className="flex w-full justify-center xl:pointer-events-auto xl:sticky xl:top-14 xl:h-[calc(100vh-3.5rem)] xl:items-center xl:justify-end xl:pr-8 2xl:justify-center 2xl:pr-0">
            <DateOrbHero
              date={date}
              prevDate={prevDate}
              dateDir={dateDir}
              dateSeq={dateSeq}
              onDateSettled={onDateSettled}
              onDateChange={onDateChange}
              items={data?.items ?? []}
              doneCount={data?.done_count ?? 0}
              total={data?.total ?? 0}
              completionRate={data?.completion_rate ?? 0}
              colorFor={colorFor}
              pulseSignal={pulseSignal}
            />
          </div>
        </div>

        {/* Cột giữa: khóa cố định tại trung tâm màn hình, không hề xê dịch khi bật/tắt Thống kê */}
        <section className="w-full max-w-[590px] min-w-0 space-y-4 py-6 xl:mx-auto">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                Danh sách thực hiện
              </h2>
              <p className="font-prose text-sm text-[var(--text-secondary)]">
                {isFuture
                  ? 'Ngày trong tương lai — chỉ xem trước lịch dự kiến.'
                  : 'Tick hoàn thành hoặc cộng tiến độ để thắp sáng các bóng mờ bên trái.'}
              </p>
            </div>
            {data && (
              <span className="surface-subtle rounded-full px-3.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                {data.done_count}/{data.total} mục tiêu
              </span>
            )}
          </div>

          {error && (
            <p className="font-prose rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-400">
              {error}
            </p>
          )}

          {/* Vùng trượt ngang danh sách thẻ: overflow-visible lúc bình thường để outer glow tan tự nhiên không bị cắt đường biên */}
          <div
            className={`grid grid-cols-1 ${
              outgoingSnap ? '-mx-16 overflow-x-clip px-16 py-4' : 'overflow-visible'
            }`}
          >
            {outgoingSnap && (
              <div
                key={`out-${slideSeq}`}
                aria-hidden="true"
                className={`pointer-events-none col-start-1 row-start-1 ${
                  slideDir === 1 ? 'anim-list-out-left' : 'anim-list-out-right'
                }`}
              >
                {renderDayItems(outgoingSnap, false)}
              </div>
            )}

            {currentSnap && (
              <div
                key={currentSnap.data.date}
                onAnimationEnd={(e) => {
                  if (outgoingSnap && e.target === e.currentTarget) {
                    setOutgoingSnap(null)
                  }
                }}
                className={`col-start-1 row-start-1 ${
                  outgoingSnap
                    ? slideDir === 1
                      ? 'anim-list-in-right'
                      : 'anim-list-in-left'
                    : ''
                }`}
              >
                {renderDayItems(currentSnap, true)}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Khung Thống kê nổi độc lập sát mép phải: trượt từ phải sang trái có quán tính */}
      {statsPanel && (
        <div className="pointer-events-none fixed top-14 right-0 bottom-0 z-30 flex items-start justify-end p-4 sm:p-5 xl:absolute xl:inset-y-0 xl:right-0 xl:top-0">
          <aside
            aria-hidden={!showStats}
            className={`max-h-[calc(100vh-5.25rem)] w-[min(395px,calc(100vw-2rem))] overflow-y-auto rounded-3xl transition-[transform,opacity] duration-500 ease-[var(--ease-inertia)] xl:sticky xl:top-[4.5rem] ${
              showStats
                ? 'pointer-events-auto translate-x-0 opacity-100'
                : 'pointer-events-none translate-x-[calc(100%+2.5rem)] opacity-0'
            }`}
          >
            {statsPanel}
          </aside>
        </div>
      )}
    </div>
  )
}
