/** Ngày hôm nay theo giờ máy người dùng dạng ISO YYYY-MM-DD (dùng cho API và so sánh). */
export function isoToday(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** Tháng hiện tại theo giờ máy người dùng dạng YYYY-MM. */
export function currentYearMonth(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
}

/** Chuyển chuỗi ISO YYYY-MM-DD sang dd/mm/yyyy để hiển thị nhất quán. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** Chuyển chuỗi YYYY-MM sang mm/yyyy để hiển thị nhất quán. */
export function formatMonth(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym)
  if (!m) return ym
  return `${m[2]}/${m[1]}`
}
