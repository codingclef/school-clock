import { blankDays, defaultData, weekdayNames, weekdays, type AppData, type DayAssignments, type ScheduleItem, type SchedulePreset, type WeeklySet } from './types'
import { validateItems } from './schedule'
import { dateKey, mondayKey, validDateKey } from './planner'

const KEY = 'school-clock-data'
const MIGRATION_BACKUP_KEY = 'school-clock-data-before-daily-presets'
const ROTATION_BACKUP_KEY = 'school-clock-data-before-manual-sets'
const SHARED_BACKUP_KEY = 'school-clock-data-before-shared-schedules'
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const nullableId = (value: unknown) => value === null || typeof value === 'string'
type StoredSettings = Omit<AppData['settings'], 'activeSetId' | 'clockOrientation'> & {
  activePresetId: string | null
  activeSchoolId?: string | null
  clockOrientation?: AppData['settings']['clockOrientation'] | 'landscape'
}
type LegacyPreset = SchedulePreset & { schoolId: string }
type LegacySet = Pick<WeeklySet, 'id' | 'name' | 'days'>
type LegacySchool = { id: string; name: string; sets: LegacySet[]; defaultSetId: string; weekOverrides: Record<string, DayAssignments>; dateOverrides: Record<string, string | null> }
type LegacyData = { version: 2; settings: StoredSettings; presets: LegacyPreset[]; schools: LegacySchool[] }

function validateDays(value: unknown): asserts value is DayAssignments {
  if (!object(value) || weekdays.some(day => !nullableId(value[day]))) throw new Error('요일별 시간표 선택이 올바르지 않습니다.')
}

function validateItemsData(value: unknown) {
  if (!Array.isArray(value)) throw new Error('항목 정보가 올바르지 않습니다.')
  const ids = new Set<string>()
  for (const item of value) {
    if (!object(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
        typeof item.label !== 'string' || !['class', 'break'].includes(item.type as string) ||
        typeof item.startTime !== 'string' || typeof item.endTime !== 'string') throw new Error('항목 정보가 올바르지 않습니다.')
    ids.add(item.id)
  }
  const error = validateItems(value as ScheduleItem[])
  if (error) throw new Error(error)
}

function validateSettings(value: unknown): asserts value is StoredSettings {
  if (!object(value) || !nullableId(value.activePresetId) ||
      (value.activeSchoolId !== undefined && !nullableId(value.activeSchoolId)) ||
      !['light', 'dark', 'system'].includes(value.theme as string) ||
      typeof value.wakeLockEnabled !== 'boolean' || typeof value.showRemainingTime !== 'boolean' ||
      (value.clockOrientation !== undefined && !['portrait', 'landscape', 'landscape-left', 'landscape-right'].includes(value.clockOrientation as string)) ||
      (value.clockFormat !== undefined && !['12h', '24h'].includes(value.clockFormat as string))) throw new Error('설정이 올바르지 않습니다.')
}

function validateRotation(value: unknown, first: string, second: string) {
  if (!object(value) || typeof value.weekStart !== 'string' || !validDateKey(value.weekStart) || mondayKey(value.weekStart) !== value.weekStart ||
      typeof value[first] !== 'string' || typeof value[second] !== 'string' ||
      (value.endDate !== undefined && (typeof value.endDate !== 'string' || !validDateKey(value.endDate) || value.endDate < value.weekStart))) throw new Error('격주 설정이 올바르지 않습니다.')
}

type LegacyRotation = { weekStart: string; endDate?: string; firstSetId: string; secondSetId: string }
function selectedSetFromRotation(rotation: LegacyRotation, fallback: string): string {
  const today = dateKey(new Date())
  if (today < rotation.weekStart || (rotation.endDate && today > rotation.endDate)) return fallback
  const weeks = Math.round((Date.parse(mondayKey(today)) - Date.parse(rotation.weekStart)) / 604800000)
  return weeks % 2 === 0 ? rotation.firstSetId : rotation.secondSetId
}

function validateExceptions(value: Record<string, unknown>) {
  if (!object(value.weekOverrides) || !object(value.dateOverrides)) throw new Error('예외 시간표 정보가 올바르지 않습니다.')
  for (const [key, days] of Object.entries(value.weekOverrides)) {
    if (!validDateKey(key) || mondayKey(key) !== key) throw new Error('주차 날짜가 올바르지 않습니다.')
    validateDays(days)
  }
  for (const [key, id] of Object.entries(value.dateOverrides)) {
    if (!validDateKey(key) || !nullableId(id)) throw new Error('예외 날짜가 올바르지 않습니다.')
  }
}

function migrateLegacy(value: Record<string, unknown>): LegacyData {
  validateSettings(value.settings)
  if (!Array.isArray(value.presets) || (value.schools !== undefined && !Array.isArray(value.schools))) throw new Error('지원하지 않는 데이터 형식입니다.')
  type OldPreset = { id: string; name: string; schoolId?: string; schedules: Record<string, ScheduleItem[]> }
  type OldSchool = { id: string; name: string; defaultDays: DayAssignments; rotation?: { weekStart: string; endDate?: string; firstPresetId: string; secondPresetId: string }; weekOverrides: Record<string, DayAssignments>; dateOverrides: Record<string, string | null> }
  const oldPresets = value.presets as OldPreset[]
  const ids = new Set<string>()
  for (const preset of oldPresets) {
    if (!object(preset) || typeof preset.id !== 'string' || !preset.id || ids.has(preset.id) || typeof preset.name !== 'string' || !preset.name.trim() || !object(preset.schedules)) throw new Error('시간표 정보가 올바르지 않습니다.')
    ids.add(preset.id)
    for (const day of weekdays) validateItemsData(preset.schedules[day])
  }
  const oldSchools = (value.schools as OldSchool[] | undefined)?.length ? value.schools as OldSchool[] : [{
    id: crypto.randomUUID(), name: '기존 시간표',
    defaultDays: blankDays(ids.has(value.settings.activePresetId ?? '') ? value.settings.activePresetId : null),
    weekOverrides: {}, dateOverrides: {}
  }]
  const schoolIds = new Set<string>()
  for (const school of oldSchools) {
    if (!object(school) || typeof school.id !== 'string' || !school.id || schoolIds.has(school.id) || typeof school.name !== 'string' || !school.name.trim()) throw new Error('학교 정보가 올바르지 않습니다.')
    schoolIds.add(school.id)
    validateDays(school.defaultDays)
    validateExceptions(school)
    if (school.rotation !== undefined) validateRotation(school.rotation, 'firstPresetId', 'secondPresetId')
  }
  const presets: LegacyPreset[] = []
  const schools: LegacySchool[] = []
  const activeDailyByOldPreset = new Map<string, string>()
  const ownedBy = (preset: OldPreset) => schoolIds.has(preset.schoolId ?? '') ? preset.schoolId! : oldSchools[0].id
  for (const oldSchool of oldSchools) {
    const oldOwned = oldPresets.filter(preset => ownedBy(preset) === oldSchool.id)
    const daily = new Map<string, DayAssignments>()
    const sets: LegacySet[] = []
    for (const old of oldOwned) {
      const days = blankDays()
      const keys = new Map<string, string>()
      // ponytail: identical days share one template; the saved v1 snapshot retains every original item ID.
      const distinct = new Set(weekdays.filter(day => old.schedules[day].length).map(day => JSON.stringify(old.schedules[day].map(({ id: _id, ...item }) => item))))
      for (const [index, day] of weekdays.entries()) {
        const items = old.schedules[day]
        if (!items.length && distinct.size) continue
        const key = JSON.stringify(items.map(({ id: _id, ...item }) => item))
        let id = keys.get(key)
        if (!id) {
          id = crypto.randomUUID()
          keys.set(key, id)
          presets.push({ id, name: distinct.size <= 1 ? old.name : `${old.name} · ${weekdayNames[index]}요일`, schoolId: oldSchool.id, items: structuredClone(items) })
        }
        days[day] = id
      }
      daily.set(old.id, days)
      activeDailyByOldPreset.set(old.id, weekdays.map(day => days[day]).find((id): id is string => Boolean(id)) ?? '')
      sets.push({ id: old.id, name: old.name, days })
    }
    const defaultDays = Object.fromEntries(weekdays.map(day => [day, daily.get(oldSchool.defaultDays[day] ?? '')?.[day] ?? null])) as DayAssignments
    let defaultSet = sets.find(set => weekdays.every(day => set.days[day] === defaultDays[day]))
    if (!defaultSet) {
      defaultSet = { id: crypto.randomUUID(), name: '기본 세트', days: defaultDays }
      sets.unshift(defaultSet)
    }
    const rotation = oldSchool.rotation && sets.some(set => set.id === oldSchool.rotation!.firstPresetId) && sets.some(set => set.id === oldSchool.rotation!.secondPresetId)
      ? { weekStart: oldSchool.rotation.weekStart, endDate: oldSchool.rotation.endDate, firstSetId: oldSchool.rotation.firstPresetId, secondSetId: oldSchool.rotation.secondPresetId } : undefined
    schools.push({ id: oldSchool.id, name: oldSchool.name, sets, defaultSetId: rotation ? selectedSetFromRotation(rotation, defaultSet.id) : defaultSet.id,
      weekOverrides: Object.fromEntries(Object.entries(oldSchool.weekOverrides).map(([key, days]) => [key, Object.fromEntries(weekdays.map(day => [day, daily.get(days[day] ?? '')?.[day] ?? null])) as DayAssignments])),
      dateOverrides: Object.fromEntries(Object.entries(oldSchool.dateOverrides).map(([key, id]) => {
        const day = new Date(`${key}T00:00:00Z`).getUTCDay()
        return [key, day > 0 && day < 6 ? daily.get(id ?? '')?.[weekdays[day - 1]] ?? null : null]
      }))
    })
  }
  const activeSchoolId = schoolIds.has(value.settings.activeSchoolId ?? '') ? value.settings.activeSchoolId! : schools[0].id
  const selected = activeDailyByOldPreset.get(value.settings.activePresetId ?? '')
  const activePresetId = presets.some(preset => preset.id === selected && preset.schoolId === activeSchoolId) ? selected : presets.find(preset => preset.schoolId === activeSchoolId)?.id ?? null
  return validateV2({ version: 2, settings: { ...value.settings, activeSchoolId, activePresetId }, presets, schools })
}

function validateV2(value: Record<string, unknown>): LegacyData {
  validateSettings(value.settings)
  if (!Array.isArray(value.presets) || !Array.isArray(value.schools) || !value.schools.length) throw new Error('지원하지 않는 데이터 형식입니다.')
  const ids = new Set<string>()
  for (const preset of value.presets) {
    if (!object(preset) || typeof preset.id !== 'string' || !preset.id || ids.has(preset.id) || typeof preset.name !== 'string' || !preset.name.trim() || typeof preset.schoolId !== 'string') throw new Error('하루 시간표 정보가 올바르지 않습니다.')
    ids.add(preset.id)
    validateItemsData(preset.items)
  }
  const schoolIds = new Set<string>()
  const cleanSchools: LegacySchool[] = []
  for (const school of value.schools) {
    if (!object(school) || typeof school.id !== 'string' || !school.id || schoolIds.has(school.id) || typeof school.name !== 'string' || !school.name.trim() || !Array.isArray(school.sets) || !school.sets.length || typeof school.defaultSetId !== 'string') throw new Error('학교 정보가 올바르지 않습니다.')
    schoolIds.add(school.id)
    validateExceptions(school)
    const available = new Set((value.presets as LegacyPreset[]).filter(preset => preset.schoolId === school.id).map(preset => preset.id))
    const cleanDays = (days: DayAssignments) => Object.fromEntries(weekdays.map(day => [day, available.has(days[day] ?? '') ? days[day] : null])) as DayAssignments
    const setIds = new Set<string>()
    const sets = (school.sets as LegacySet[]).map(set => {
      if (!object(set) || typeof set.id !== 'string' || !set.id || setIds.has(set.id) || typeof set.name !== 'string' || !set.name.trim()) throw new Error('주간 세트 정보가 올바르지 않습니다.')
      setIds.add(set.id)
      validateDays(set.days)
      return { ...set, days: cleanDays(set.days) }
    })
    if (!setIds.has(school.defaultSetId)) throw new Error('기본 세트가 올바르지 않습니다.')
    if (school.rotation !== undefined) validateRotation(school.rotation, 'firstSetId', 'secondSetId')
    const rotation = school.rotation as LegacyRotation | undefined
    const defaultSetId = rotation && setIds.has(rotation.firstSetId) && setIds.has(rotation.secondSetId)
      ? selectedSetFromRotation(rotation, school.defaultSetId) : school.defaultSetId
    const { rotation: _rotation, ...schoolWithoutRotation } = school
    cleanSchools.push({ ...schoolWithoutRotation, sets, defaultSetId,
      weekOverrides: Object.fromEntries(Object.entries(school.weekOverrides as Record<string, DayAssignments>).map(([key, days]) => [key, cleanDays(days)])),
      dateOverrides: Object.fromEntries(Object.entries(school.dateOverrides as Record<string, string | null>).map(([key, id]) => [key, available.has(id ?? '') ? id : null]))
    } as LegacySchool)
  }
  if ((value.presets as LegacyPreset[]).some(preset => !schoolIds.has(preset.schoolId))) throw new Error('시간표에 연결된 학교가 없습니다.')
  const storedSettings = value.settings as StoredSettings
  const settings: StoredSettings = { ...storedSettings, clockOrientation: storedSettings.clockOrientation === 'landscape' ? 'landscape-left' : storedSettings.clockOrientation }
  const activeSchoolId = schoolIds.has(settings.activeSchoolId ?? '') ? settings.activeSchoolId! : cleanSchools[0].id
  const activePresetId = (value.presets as LegacyPreset[]).some(preset => preset.id === settings.activePresetId && preset.schoolId === activeSchoolId)
    ? settings.activePresetId : (value.presets as LegacyPreset[]).find(preset => preset.schoolId === activeSchoolId)?.id ?? null
  return { version: 2, settings: { ...settings, activeSchoolId, activePresetId }, presets: value.presets as LegacyPreset[], schools: cleanSchools }
}

function migrateV2(old: LegacyData): AppData {
  const schools = new Map(old.schools.map(school => [school.id, school.name]))
  const label = (schoolName: string, name: string) => old.schools.length === 1 && schoolName === '내 학교' ? name : `${schoolName} · ${name}`
  const presets = old.presets.map(preset => ({ ...preset }))
  const ids = new Set<string>()
  let activeSetId = ''
  const sets = old.schools.flatMap(school => school.sets.map(set => {
    const id = ids.has(set.id) ? crypto.randomUUID() : set.id
    ids.add(id)
    if (school.id === old.settings.activeSchoolId && set.id === school.defaultSetId) activeSetId = id
    return {
      ...set, id, name: label(school.name, set.name),
      weekOverrides: structuredClone(school.weekOverrides), dateOverrides: { ...school.dateOverrides }
    }
  }))
  const { activePresetId: _preset, activeSchoolId: _school, ...settings } = old.settings
  return validateCurrent({ version: 3, settings: { ...settings, activeSetId: activeSetId || sets[0].id }, presets, sets, schools: old.schools.map(({ id, name }) => ({ id, name })) })
}

function validateCurrent(value: Record<string, unknown>): AppData {
  const settings = value.settings
  if (!object(settings) || typeof settings.activeSetId !== 'string' || !settings.activeSetId ||
      !['light', 'dark', 'system'].includes(settings.theme as string) ||
      typeof settings.wakeLockEnabled !== 'boolean' || typeof settings.showRemainingTime !== 'boolean' ||
      (settings.clockOrientation !== undefined && !['portrait', 'landscape-left', 'landscape-right'].includes(settings.clockOrientation as string)) ||
      (settings.clockFormat !== undefined && !['12h', '24h'].includes(settings.clockFormat as string))) throw new Error('설정이 올바르지 않습니다.')
  if (!Array.isArray(value.presets) || !Array.isArray(value.sets) || !value.sets.length || (value.schools !== undefined && !Array.isArray(value.schools))) throw new Error('지원하지 않는 데이터 형식입니다.')
  const schoolIds = new Set<string>()
  const schools = (value.schools ?? []) as unknown[]
  for (const school of schools) {
    if (!object(school) || typeof school.id !== 'string' || !school.id || schoolIds.has(school.id) || typeof school.name !== 'string' || !school.name.trim()) throw new Error('학교 정보가 올바르지 않습니다.')
    schoolIds.add(school.id)
  }
  const presetIds = new Set<string>()
  for (const preset of value.presets) {
    if (!object(preset) || typeof preset.id !== 'string' || !preset.id || presetIds.has(preset.id) || typeof preset.name !== 'string' || !preset.name.trim() || (preset.schoolId !== undefined && preset.schoolId !== null && !schoolIds.has(preset.schoolId as string))) throw new Error('하루 시간표 정보가 올바르지 않습니다.')
    presetIds.add(preset.id)
    validateItemsData(preset.items)
  }
  const setIds = new Set<string>()
  const cleanDays = (days: DayAssignments) => Object.fromEntries(weekdays.map(day => [day, presetIds.has(days[day] ?? '') ? days[day] : null])) as DayAssignments
  const sets = value.sets.map(set => {
    if (!object(set) || typeof set.id !== 'string' || !set.id || setIds.has(set.id) || typeof set.name !== 'string' || !set.name.trim()) throw new Error('주간 세트 정보가 올바르지 않습니다.')
    setIds.add(set.id)
    validateDays(set.days)
    validateExceptions(set)
    return {
      ...set, days: cleanDays(set.days),
      weekOverrides: Object.fromEntries(Object.entries(set.weekOverrides as Record<string, DayAssignments>).map(([key, days]) => [key, cleanDays(days)])),
      dateOverrides: Object.fromEntries(Object.entries(set.dateOverrides as Record<string, string | null>).map(([key, id]) => [key, presetIds.has(id ?? '') ? id : null]))
    } as WeeklySet
  })
  return { version: 3, settings: { ...settings, activeSetId: setIds.has(settings.activeSetId) ? settings.activeSetId : sets[0].id } as AppData['settings'], presets: value.presets as SchedulePreset[], sets, schools: schools as AppData['schools'] }
}

export function validateAppData(value: unknown): AppData {
  if (!object(value)) throw new Error('지원하지 않는 데이터 형식입니다.')
  if (value.version === 1) return migrateV2(migrateLegacy(value))
  if (value.version === 2) return migrateV2(validateV2(value))
  if (value.version === 3) return validateCurrent(value)
  throw new Error('지원하지 않는 데이터 형식입니다.')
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
    try { old = JSON.parse(previous) } catch { /* Preserve malformed data before the first successful write. */ }
    if (!object(old) || old.version !== 2) localStorage.setItem(MIGRATION_BACKUP_KEY, previous)
  }
  if (previous && !localStorage.getItem(ROTATION_BACKUP_KEY)) {
    try {
      const old = JSON.parse(previous)
      if (object(old) && Array.isArray(old.schools) && old.schools.some((school: unknown) => object(school) && school.rotation !== undefined)) localStorage.setItem(ROTATION_BACKUP_KEY, previous)
    } catch { /* The existing malformed value remains under the primary key until this write. */ }
  }
  if (previous && !localStorage.getItem(SHARED_BACKUP_KEY)) {
    try {
      const old = JSON.parse(previous)
      if (object(old) && (old.version === 1 || old.version === 2)) localStorage.setItem(SHARED_BACKUP_KEY, previous)
    } catch { /* The existing malformed value remains under the primary key until this write. */ }
  }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

export function exportAppData(data: AppData): string {
  return JSON.stringify({ version: 3, exportedAt: new Date().toISOString(), data: validateAppData(data) }, null, 2)
}

export function importAppData(text: string): AppData {
  const backup: unknown = JSON.parse(text)
  if (!object(backup) || ![1, 2, 3].includes(backup.version as number) || typeof backup.exportedAt !== 'string' || !Number.isFinite(Date.parse(backup.exportedAt))) throw new Error('올바른 백업 파일이 아닙니다.')
  return validateAppData(backup.data)
}

export function updatePreset(data: AppData, preset: SchedulePreset): AppData {
  return { ...data, presets: data.presets.map(current => current.id === preset.id ? preset : current) }
}
