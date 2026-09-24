import { defaultData, weekdays, type AppData, type ScheduleItem, type SchedulePreset } from './types'
import { validateItems } from './schedule'

const KEY = 'school-clock-data'
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function validateAppData(value: unknown): AppData {
  if (!object(value) || value.version !== 1 || !object(value.settings) || !Array.isArray(value.presets)) throw new Error('지원하지 않는 데이터 형식입니다.')
  const settings = value.settings
  if (!(settings.activePresetId === null || typeof settings.activePresetId === 'string') ||
      typeof settings.theme !== 'string' || !['light', 'dark', 'system'].includes(settings.theme) ||
      typeof settings.wakeLockEnabled !== 'boolean' || typeof settings.showRemainingTime !== 'boolean' ||
      (settings.clockOrientation !== undefined && !['portrait', 'landscape'].includes(settings.clockOrientation as string)) ||
      (settings.clockFormat !== undefined && !['12h', '24h'].includes(settings.clockFormat as string))) throw new Error('설정이 올바르지 않습니다.')
  const ids = new Set<string>()
  for (const preset of value.presets as unknown[]) {
    if (!object(preset) || typeof preset.id !== 'string' || !preset.id || typeof preset.name !== 'string' || !preset.name.trim() || !object(preset.schedules) || ids.has(preset.id)) throw new Error('시간표 정보가 올바르지 않습니다.')
    ids.add(preset.id)
    for (const day of weekdays) {
      const items = preset.schedules[day]
      if (!Array.isArray(items)) throw new Error('요일별 시간표가 올바르지 않습니다.')
      const itemIds = new Set<string>()
      for (const item of items as unknown[]) {
        if (!object(item) || typeof item.id !== 'string' || !item.id || itemIds.has(item.id) ||
            typeof item.label !== 'string' || typeof item.type !== 'string' || !['class', 'break'].includes(item.type) ||
            typeof item.startTime !== 'string' || typeof item.endTime !== 'string') throw new Error('항목 정보가 올바르지 않습니다.')
        itemIds.add(item.id)
      }
      const error = validateItems(items as ScheduleItem[])
      if (error) throw new Error(error)
    }
  }
  if (settings.activePresetId !== null && !ids.has(settings.activePresetId)) throw new Error('선택한 시간표가 없습니다.')
  return value as AppData
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return validateAppData(JSON.parse(raw))
    const initial = defaultData()
    saveAppData(initial)
    return initial
  } catch {
    return defaultData()
  }
}

export function saveAppData(data: AppData): void {
  localStorage.setItem(KEY, JSON.stringify(validateAppData(data)))
}

export function exportAppData(data: AppData): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: validateAppData(data) }, null, 2)
}

export function importAppData(text: string): AppData {
  const backup: unknown = JSON.parse(text)
  if (!object(backup) || backup.version !== 1 || typeof backup.exportedAt !== 'string' || !Number.isFinite(Date.parse(backup.exportedAt))) throw new Error('올바른 백업 파일이 아닙니다.')
  return validateAppData(backup.data)
}

export function updatePreset(data: AppData, preset: SchedulePreset): AppData {
  return { ...data, presets: data.presets.map(current => current.id === preset.id ? preset : current) }
}
