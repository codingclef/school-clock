import type { ScheduleItem, SchedulePreset, Weekday } from './types'
import { weekdays } from './types'

export const toMinutes = (time: string): number => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export const sortItems = (items: ScheduleItem[]) => [...items].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime))

export function validateItems(items: ScheduleItem[]): string | null {
  const sorted = sortItems(items)
  for (const [index, item] of sorted.entries()) {
    if (!item.label.trim()) return '이름을 입력해 주세요.'
    if (!Number.isFinite(toMinutes(item.startTime)) || !Number.isFinite(toMinutes(item.endTime))) return '시작과 종료 시각을 입력해 주세요.'
    if (toMinutes(item.startTime) >= toMinutes(item.endTime)) return '종료 시각은 시작 시각보다 늦어야 합니다.'
    if (index && toMinutes(sorted[index - 1].endTime) > toMinutes(item.startTime)) return '다른 항목과 시간이 겹칩니다.'
  }
  return null
}

export type ScheduleState =
  | { kind: 'NO_SCHEDULE' | 'AFTER_LAST'; item?: never; next?: never; previous?: never; remainingSeconds?: never }
  | { kind: 'BEFORE_FIRST'; next: ScheduleItem; remainingSeconds: number; item?: never; previous?: never }
  | { kind: 'ACTIVE_ITEM'; item: ScheduleItem; next?: ScheduleItem; remainingSeconds: number; previous?: never }
  | { kind: 'AUTO_BREAK'; previous: ScheduleItem; next: ScheduleItem; remainingSeconds: number; item?: never }

export function getScheduleState(date: Date, preset?: SchedulePreset): ScheduleState {
  const day = date.getDay()
  if (!preset || day === 0 || day === 6) return { kind: 'NO_SCHEDULE' }
  const items = sortItems(preset.schedules[weekdays[day - 1] as Weekday])
  if (!items.length) return { kind: 'NO_SCHEDULE' }
  const now = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  const start = (item: ScheduleItem) => toMinutes(item.startTime) * 60
  const end = (item: ScheduleItem) => toMinutes(item.endTime) * 60
  if (now < start(items[0])) return { kind: 'BEFORE_FIRST', next: items[0], remainingSeconds: start(items[0]) - now }
  for (const [index, item] of items.entries()) {
    const next = items[index + 1]
    if (now >= start(item) && now < end(item)) {
      return { kind: 'ACTIVE_ITEM', item, next, remainingSeconds: item.type === 'break' && next ? start(next) - now : end(item) - now }
    }
    if (next && now >= end(item) && now < start(next)) {
      return { kind: 'AUTO_BREAK', previous: item, next, remainingSeconds: start(next) - now }
    }
  }
  return { kind: 'AFTER_LAST' }
}

export const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
