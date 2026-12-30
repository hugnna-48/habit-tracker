import { useEffect, useRef } from 'react'

interface LiquidTabsProps<T extends string> {
  tabs: readonly [T, string][]
  value: T
  onChange: (next: T) => void
}

/**
 * Thanh Tab thu gọn với viên nền Liquid Inertia:
 * Mép trước phóng nhanh, mép sau lướt theo tạo độ giãn chất lỏng nhưng dùng hệ cản tới hạn
 * (critically damped: c = 2 * sqrt(k)) để hãm êm có quán tính mà không bị dội ngược.
 */
export default function LiquidTabs<T extends string>({
  tabs,
  value,
  onChange,
}: LiquidTabsProps<T>) {
  const navRef = useRef<HTMLElement | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const physicsRef = useRef({
    left: 0,
    right: 0,
    vLeft: 0,
    vRight: 0,
    initialized: false,
    raf: 0,
  })

  useEffect(() => {
    const physics = physicsRef.current

    const animateToActive = (immediate = false) => {
      const btn = btnRefs.current[value]
      const pill = pillRef.current
      if (!btn || !pill) return

      const targetLeft = btn.offsetLeft
      const targetRight = btn.offsetLeft + btn.offsetWidth

      if (!physics.initialized || immediate) {
        physics.left = targetLeft
        physics.right = targetRight
        physics.vLeft = 0
        physics.vRight = 0
        physics.initialized = true
        pill.style.opacity = '1'
        pill.style.width = `${Math.max(20, targetRight - targetLeft)}px`
        pill.style.transform = `translate3d(${targetLeft}px, 0, 0) scaleY(1)`
        return
      }

      cancelAnimationFrame(physics.raf)
      const movingRight = targetLeft >= physics.left
      let lastTime = performance.now()

      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000))
        lastTime = now

        // Hệ cản tới hạn (c >= 2*sqrt(k)) giúp lướt nhanh lúc đầu và hãm mượt như trackpad macOS/iOS, không bị nảy dội
        const kLead = 440
        const cLead = 42
        const kTrail = 230
        const cTrail = 31

        const kLeft = movingRight ? kTrail : kLead
        const cLeft = movingRight ? cTrail : cLead
        const kRight = movingRight ? kLead : kTrail
        const cRight = movingRight ? cLead : cTrail

        const aLeft = kLeft * (targetLeft - physics.left) - cLeft * physics.vLeft
        const aRight = kRight * (targetRight - physics.right) - cRight * physics.vRight

        physics.vLeft += aLeft * dt
        physics.vRight += aRight * dt
        physics.left += physics.vLeft * dt
        physics.right += physics.vRight * dt

        const currentWidth = Math.max(20, physics.right - physics.left)
        const targetWidth = Math.max(20, targetRight - targetLeft)
        const stretchRatio = Math.max(0, (currentWidth - targetWidth) / targetWidth)
        const scaleY = Math.max(0.89, 1 - stretchRatio * 0.16)

        pill.style.width = `${currentWidth}px`
        pill.style.transform = `translate3d(${physics.left}px, 0, 0) scaleY(${scaleY})`

        const settled =
          Math.abs(targetLeft - physics.left) < 0.2 &&
          Math.abs(targetRight - physics.right) < 0.2 &&
          Math.abs(physics.vLeft) < 1 &&
          Math.abs(physics.vRight) < 1

        if (settled) {
          physics.left = targetLeft
          physics.right = targetRight
          physics.vLeft = 0
          physics.vRight = 0
          pill.style.width = `${targetWidth}px`
          pill.style.transform = `translate3d(${targetLeft}px, 0, 0) scaleY(1)`
        } else {
          physics.raf = requestAnimationFrame(tick)
        }
      }

      physics.raf = requestAnimationFrame(tick)
    }

    animateToActive(false)

    const navEl = navRef.current
    if (!navEl || typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(physics.raf)
    }

    const ro = new ResizeObserver(() => animateToActive(true))
    ro.observe(navEl)

    return () => {
      ro.disconnect()
      cancelAnimationFrame(physics.raf)
    }
  }, [value, tabs])

  return (
    <nav
      ref={navRef}
      aria-label="Điều hướng chính"
      className="surface-subtle relative flex items-center gap-1 rounded-xl p-1"
    >
      <div
        ref={pillRef}
        aria-hidden="true"
        className="liquid-tab-pill pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg opacity-0 will-change-transform"
      />

      {tabs.map(([tabKey, label]) => {
        const active = value === tabKey
        return (
          <button
            key={tabKey}
            ref={(el) => {
              btnRefs.current[tabKey] = el
            }}
            type="button"
            onClick={() => onChange(tabKey)}
            className={`relative z-10 cursor-pointer rounded-lg px-5 py-1.5 text-xs font-bold tracking-wide transition-colors duration-200 sm:px-7 sm:text-sm ${
              active
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        )
      })}
    </nav>
  )
}
