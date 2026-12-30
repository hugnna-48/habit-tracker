import { useCallback, useEffect, useState } from 'react'

export interface PaletteColor {
  hex: string
  name: string
}

/** Bảng 12 màu tươi sáng nổi bật trên cả 3 nền tối (Xanh/Tím/Xám than) lẫn nền sáng */
export const HABIT_PALETTE: PaletteColor[] = [
  { hex: '#10b981', name: 'Ngọc lục bảo' },
  { hex: '#06b6d4', name: 'Xanh ngọc lam' },
  { hex: '#f43f5e', name: 'Đỏ san hô' },
  { hex: '#f59e0b', name: 'Vàng hổ phách' },
  { hex: '#8b5cf6', name: 'Tím điện' },
  { hex: '#f97316', name: 'Cam tươi' },
  { hex: '#ec4899', name: 'Hồng sen' },
  { hex: '#3b82f6', name: 'Xanh dương sáng' },
  { hex: '#84cc16', name: 'Xanh cốm' },
  { hex: '#14b8a6', name: 'Xanh đại dương' },
  { hex: '#eab308', name: 'Vàng nắng' },
  { hex: '#d946ef', name: 'Tím hồng' },
]

const STORAGE_KEY = 'habit_tracker_colors_v1'
const COLOR_EVENT = 'habit-colors-updated'

type ColorMap = Record<string, string>

function loadColorMap(): ColorMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object') {
      return parsed as ColorMap
    }
  } catch {
    // Ignore storage errors
  }
  return {}
}

function saveColorMap(map: ColorMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(COLOR_EVENT))
}

/** Gợi ý một màu tươi sáng chưa được dùng bởi các thói quen hiện có */
export function pickUnusedColor(usedColors: string[]): string {
  const usedLower = new Set(usedColors.map((c) => c.toLowerCase()))
  const unused = HABIT_PALETTE.find((p) => !usedLower.has(p.hex.toLowerCase()))
  if (unused) return unused.hex
  return HABIT_PALETTE[usedColors.length % HABIT_PALETTE.length].hex
}

/** Đảm bảo danh sách habitIds đều đã được gán màu ổn định trong localStorage */
export function ensureHabitColors(habitIds: number[]): ColorMap {
  const map = loadColorMap()
  let changed = false
  const activeUsed = habitIds
    .map((id) => map[String(id)])
    .filter((c): c is string => Boolean(c))

  for (const id of habitIds) {
    const key = String(id)
    if (!map[key]) {
      const next = pickUnusedColor(activeUsed)
      map[key] = next
      activeUsed.push(next)
      changed = true
    }
  }

  if (changed) {
    saveColorMap(map)
  }
  return map
}

export function getHabitColor(habitId: number, map?: ColorMap): string {
  const current = map ?? loadColorMap()
  const key = String(habitId)
  if (current[key]) return current[key]
  // Tự động gán và lưu nếu chưa có
  const updated = ensureHabitColors([habitId])
  return updated[key] ?? HABIT_PALETTE[habitId % HABIT_PALETTE.length].hex
}

export function setHabitColor(habitId: number, color: string) {
  const map = loadColorMap()
  map[String(habitId)] = color
  saveColorMap(map)
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgba(99, 102, 241, ${alpha})`
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function useHabitColors(habitIds?: number[]) {
  const [colors, setColors] = useState<ColorMap>(() => loadColorMap())
  const idsKey = habitIds ? habitIds.join(',') : ''

  useEffect(() => {
    const refresh = () => setColors(loadColorMap())
    window.addEventListener(COLOR_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(COLOR_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  useEffect(() => {
    if (!idsKey) return
    const parsedIds = idsKey.split(',').map(Number).filter(Number.isFinite)
    if (parsedIds.length > 0) {
      ensureHabitColors(parsedIds)
    }
  }, [idsKey])

  const colorFor = useCallback(
    (habitId: number) => colors[String(habitId)] ?? getHabitColor(habitId, colors),
    [colors],
  )

  const updateColor = useCallback((habitId: number, hex: string) => {
    setHabitColor(habitId, hex)
  }, [])

  return { colors, colorFor, updateColor }
}
