import type { Recipe, RecipeFields } from '../api'

/** Seconds → m:ss */
export function formatTime(s: number | null | undefined): string {
  if (s == null) return '—'
  const m = Math.floor(s / 60)
  const sec = Math.round(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

/**
 * Parses a brew time typed in a hurry. Bare digits go by length:
 * "3" is 3 minutes, "45" is 45 seconds, "535" is 5:35 and "1205" is 12:05.
 * A single digit with a decimal is minutes ("2.5" is 2:30). "3:15" and
 * "3m15s" also work. Returns NaN for anything it can't read.
 */
export function parseTime(input: string): number | null {
  const v = input.trim().toLowerCase()
  if (!v) return null
  let m = v.match(/^(\d+):(\d{1,2})$/)
  if (m) return Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : NaN
  m = v.match(/^(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/)
  if (m && (m[1] || m[2])) return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)
  if (/^\d?\.\d*$/.test(v) && v !== '.') return Math.round(Number(v) * 60)
  if (/^\d$/.test(v)) return Number(v) * 60
  if (/^\d{2}$/.test(v)) return Number(v)
  m = v.match(/^(\d{1,2})(\d{2})$/)
  if (m) return Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : NaN
  return NaN
}

export const cToF = (c: number) => (c * 9) / 5 + 32
export const fToC = (f: number) => ((f - 32) * 5) / 9

export function formatTemp(c: number | null | undefined, unit: 'C' | 'F'): string {
  if (c == null) return '—'
  return unit === 'F' ? `${Math.round(cToF(c))}°F` : `${Math.round(c * 10) / 10}°C`
}

export function round(n: number, digits = 1) {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

export function formatRatio(r: RecipeFields): string {
  const parts = [`1:${round(r.ratio, 2)}`]
  if (r.doseG != null) {
    const out = round(r.doseG * r.ratio, 0)
    parts.push(`${round(r.doseG, 1)}g → ${out}${r.method === 'Espresso' ? 'g' : 'mL'}`)
  }
  return parts.join(' · ')
}

// One-line summary of a preset, listing only the fields it sets.
export function formatPreset(r: Recipe, unit: 'C' | 'F'): string {
  const parts: string[] = []
  if (r.method) parts.push(r.method)
  if (r.ratio != null) parts.push(formatRatio({ ...r, ratio: r.ratio }))
  else if (r.doseG != null) parts.push(`${round(r.doseG, 1)}g in`)
  if (r.tempC != null) parts.push(formatTemp(r.tempC, unit))
  if (r.targetTimeS != null) parts.push(formatTime(r.targetTimeS))
  return parts.join(' · ')
}

export function formatRating(r: number | null | undefined): string {
  return r == null ? '—' : r.toFixed(2).replace(/0$/, '')
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function plural(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`
}
