import { useEffect, useState, type MouseEvent } from 'react'

export type ThemeId = 'dark' | 'light'

const STORAGE_KEY = 'habit_tracker_theme_v2'
const LEGACY_KEY = 'habit_tracker_theme_v1'

function readInitialTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved

    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy === 'light') return 'light'
  } catch {
    // Ignore storage errors
  }
  return 'dark'
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => {
    ready: Promise<void>
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>(readInitialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Ignore storage errors
    }
  }, [theme])

  function toggleTheme(e?: MouseEvent<HTMLButtonElement>) {
    const next: ThemeId = theme === 'dark' ? 'light' : 'dark'
    const doc = document as ViewTransitionDoc
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (!doc.startViewTransition || prefersReduced || !e) {
      setThemeState(next)
      return
    }

    const x = e.clientX
    const y = e.clientY
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )

    document.documentElement.classList.add('theme-transitioning')
    const transition = doc.startViewTransition(() => {
      document.documentElement.setAttribute('data-theme', next)
      setThemeState(next)
    })

    transition.ready
      .then(() => {
        const anim = document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 540,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        )
        anim.onfinish = () => {
          document.documentElement.classList.remove('theme-transitioning')
        }
        anim.oncancel = () => {
          document.documentElement.classList.remove('theme-transitioning')
        }
      })
      .catch(() => {
        document.documentElement.classList.remove('theme-transitioning')
      })
  }

  return {
    theme,
    isDark: theme === 'dark',
    setTheme: setThemeState,
    toggleTheme,
  }
}
