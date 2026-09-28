import { weekdays, type AppData, type SchedulePreset, type School, type WeeklySet, type Weekday } from './types'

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

export function presetForDate(data: AppData, date: Date): { school?: School; set?: WeeklySet; preset?: SchedulePreset } {
  const school = data.schools.find(value => value.id === data.settings.activeSchoolId)
  const day = date.getDay()
  if (!school || day === 0 || day === 6) return { school }
  const key = dateKey(date)
  const monday = mondayKey(key)
  const weekday = weekdays[day - 1] as Weekday
  let setId = school.defaultSetId
  const rotation = school.rotation
  if (rotation && key >= rotation.weekStart && (!rotation.endDate || key <= rotation.endDate)) {
    const weeks = Math.round((Date.parse(monday) - Date.parse(rotation.weekStart)) / 604800000)
    setId = weeks % 2 === 0 ? rotation.firstSetId : rotation.secondSetId
  }
  const set = school.sets.find(value => value.id === setId)
  let id = set?.days[weekday] ?? null
  if (Object.hasOwn(school.weekOverrides, monday)) id = school.weekOverrides[monday][weekday]
  if (Object.hasOwn(school.dateOverrides, key)) id = school.dateOverrides[key]
  return { school, set, preset: data.presets.find(value => value.id === id && value.schoolId === school.id) }
}
