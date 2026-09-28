import { createSchool, defaultData, weekdays, type AppData, type DayAssignments, type ScheduleItem, type SchedulePreset, type School } from './types'
import { validateItems } from './schedule'
import { mondayKey, validDateKey } from './planner'

const KEY = 'school-clock-data'
const MIGRATION_BACKUP_KEY = 'school-clock-data-before-schools'
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const nullableId = (value: unknown) => value === null || typeof value === 'string'

function validateDays(value: unknown): asserts value is DayAssignments {
  if (!object(value) || weekdays.some(day => !nullableId(value[day]))) throw new Error('요일별 시간표 선택이 올바르지 않습니다.')
}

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
  if (value.schools !== undefined && !Array.isArray(value.schools)) throw new Error('학교 정보가 올바르지 않습니다.')
  const schools = value.schools as unknown[] | undefined
  const schoolIds = new Set<string>()
  if (schools) for (const school of schools) {
    if (!object(school) || typeof school.id !== 'string' || !school.id || schoolIds.has(school.id) ||
        typeof school.name !== 'string' || !school.name.trim() || !object(school.weekOverrides) || !object(school.dateOverrides)) throw new Error('학교 정보가 올바르지 않습니다.')
    schoolIds.add(school.id)
    validateDays(school.defaultDays)
    if (school.rotation !== undefined) {
      const rotation = school.rotation
      if (!object(rotation) || typeof rotation.weekStart !== 'string' || !validDateKey(rotation.weekStart) || mondayKey(rotation.weekStart) !== rotation.weekStart ||
          typeof rotation.firstPresetId !== 'string' || typeof rotation.secondPresetId !== 'string' ||
          (rotation.endDate !== undefined && (typeof rotation.endDate !== 'string' || !validDateKey(rotation.endDate) || rotation.endDate < rotation.weekStart))) throw new Error('격주 설정이 올바르지 않습니다.')
    }
    for (const [key, days] of Object.entries(school.weekOverrides)) {
      if (!validDateKey(key) || mondayKey(key) !== key) throw new Error('주차 날짜가 올바르지 않습니다.')
      validateDays(days)
    }
    for (const [key, id] of Object.entries(school.dateOverrides)) {
      if (!validDateKey(key) || !nullableId(id)) throw new Error('예외 날짜가 올바르지 않습니다.')
    }
  }
  const legacy = !schools?.length
  const migratedSchool = legacy ? createSchool('기존 시간표', ids.has(settings.activePresetId as string) ? settings.activePresetId as string : null) : undefined
  const normalizedSchools = (legacy ? [migratedSchool!] : schools) as School[]
  const firstSchoolId = normalizedSchools[0].id
  const presets = (value.presets as SchedulePreset[]).map(preset => ({ ...preset, schoolId: schoolIds.has(preset.schoolId ?? '') ? preset.schoolId : firstSchoolId }))
  const bySchool = (id: string) => new Set(presets.filter(preset => preset.schoolId === id).map(preset => preset.id))
  const cleanDays = (days: DayAssignments, available: Set<string>): DayAssignments => Object.fromEntries(weekdays.map(day => [day, available.has(days[day] ?? '') ? days[day] : null])) as DayAssignments
  const cleanSchools = normalizedSchools.map(school => {
    const available = bySchool(school.id)
    const rotation = school.rotation && available.has(school.rotation.firstPresetId) && available.has(school.rotation.secondPresetId) ? school.rotation : undefined
    return {
      ...school,
      defaultDays: cleanDays(school.defaultDays, available),
      ...(rotation ? { rotation } : { rotation: undefined }),
      weekOverrides: Object.fromEntries(Object.entries(school.weekOverrides).map(([key, days]) => [key, cleanDays(days, available)])),
      dateOverrides: Object.fromEntries(Object.entries(school.dateOverrides).map(([key, id]) => [key, available.has(id ?? '') ? id : null]))
    }
  })
  const activeSchoolId = schoolIds.has(settings.activeSchoolId as string) ? settings.activeSchoolId as string : firstSchoolId
  const activePresetId = presets.some(preset => preset.id === settings.activePresetId && preset.schoolId === activeSchoolId)
    ? settings.activePresetId as string : presets.find(preset => preset.schoolId === activeSchoolId)?.id ?? null
  return { ...value, settings: { ...settings, activeSchoolId, activePresetId }, presets, schools: cleanSchools } as AppData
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

export function saveAppData(data: AppData): AppData {
  const next = validateAppData(data)
  const previous = localStorage.getItem(KEY)
  if (previous && !localStorage.getItem(MIGRATION_BACKUP_KEY)) {
    let old: unknown
    try { old = JSON.parse(previous) } catch { /* malformed data remains in the original key until this write */ }
    if (object(old) && !Array.isArray(old.schools)) localStorage.setItem(MIGRATION_BACKUP_KEY, previous)
  }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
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
