import { useRef } from 'react'
import { formatDate } from './dateUtils'

interface DateInputProps {
  id?: string
  value: string
  onChange: (isoDate: string) => void
  min?: string
  max?: string
  required?: boolean
  disabled?: boolean
  ariaLabel?: string
  className?: string
  buttonClassName?: string
}

/**
 * Ô chọn ngày luôn hiển thị theo định dạng dd/mm/yyyy bất kể ngôn ngữ trình duyệt,
 * giữ giá trị nội bộ ISO (YYYY-MM-DD) và mở lịch chọn ngày gốc của trình duyệt.
 */
export default function DateInput({
  id,
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  ariaLabel,
  className = '',
  buttonClassName = '',
}: DateInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  function openPicker() {
    if (disabled) return
    const el = inputRef.current
    if (!el) return
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker()
        return
      }
    } catch {
      // Fallback nếu trình duyệt không cho gọi showPicker trực tiếp
    }
    el.focus()
    el.click()
  }

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={openPicker}
        className={`flex w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus:border-indigo-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${buttonClassName}`}
      >
        <span>{value ? formatDate(value) : 'dd/mm/yyyy'}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-4 w-4 shrink-0 text-slate-400"
        >
          <path
            fillRule="evenodd"
            d="M5.75 2a.75.75 0 0 1 .75.75V4h7V2.75a.75.75 0 0 1 1.5 0V4h.25A2.75 2.75 0 0 1 18 6.75v8.5A2.75 2.75 0 0 1 15.25 18H4.75A2.75 2.75 0 0 1 2 15.25v-8.5A2.75 2.75 0 0 1 4.75 4H5V2.75A.75.75 0 0 1 5.75 2Zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      <input
        ref={inputRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  )
}
