import { weekdays, type AppData, type SchedulePreset, type WeeklySet, type Weekday } from './types'

export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function validDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const date = new Date(`${key}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === key
}

export function mondayKey(key: string): string {
  const date = new Date(`${key}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
  return date.toISOString().slice(0, 10)
}

export function presetForDate(data: AppData, date: Date): { set?: WeeklySet; preset?: SchedulePreset } {
  const set = data.sets.find(value => value.id === data.settings.activeSetId)
  const day = date.getDay()
  if (!set || day === 0 || day === 6) return { set }
  const key = dateKey(date)
  const monday = mondayKey(key)
  const weekday = weekdays[day - 1] as Weekday
  let id = set.days[weekday]
  if (Object.hasOwn(set.weekOverrides, monday)) id = set.weekOverrides[monday][weekday]
  if (Object.hasOwn(set.dateOverrides, key)) id = set.dateOverrides[key]
  return { set, preset: data.presets.find(value => value.id === id) }
}
