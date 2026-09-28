export const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const
export const weekdayNames = ['월', '화', '수', '목', '금'] as const
export type Weekday = typeof weekdays[number]

export type ScheduleItem = {
  id: string
  label: string
  type: 'class' | 'break'
  startTime: string
  endTime: string
}

export type SchedulePreset = {
  id: string
  name: string
  schoolId: string
  items: ScheduleItem[]
}

export type DayAssignments = Record<Weekday, string | null>
export type WeeklySet = { id: string; name: string; days: DayAssignments }

export type School = {
  id: string
  name: string
  sets: WeeklySet[]
  defaultSetId: string
  rotation?: { weekStart: string; endDate?: string; firstSetId: string; secondSetId: string }
  // Earlier previews allowed date exceptions. Keep applying them until their owner removes them.
  weekOverrides: Record<string, DayAssignments>
  dateOverrides: Record<string, string | null>
}

export type AppData = {
  version: 2
  settings: {
    activePresetId: string | null
    activeSchoolId: string | null
    theme: 'light' | 'dark' | 'system'
    wakeLockEnabled: boolean
    showRemainingTime: boolean
    clockOrientation?: 'portrait' | 'landscape'
    clockFormat?: '12h' | '24h'
  }
  presets: SchedulePreset[]
  schools: School[]
}

export const blankDays = (presetId: string | null = null): DayAssignments =>
  Object.fromEntries(weekdays.map(day => [day, presetId])) as DayAssignments

export const createPreset = (name: string, schoolId: string): SchedulePreset => ({
  id: crypto.randomUUID(), name, schoolId, items: []
})

export const createSet = (name = '기본 세트', presetId: string | null = null): WeeklySet => ({
  id: crypto.randomUUID(), name, days: blankDays(presetId)
})

export const createSchool = (name = '새 학교', presetId: string | null = null): School => {
  const set = createSet('기본 세트', presetId)
  return { id: crypto.randomUUID(), name, sets: [set], defaultSetId: set.id, weekOverrides: {}, dateOverrides: {} }
}

export const defaultData = (): AppData => {
  const school = createSchool('내 학교')
  const preset = createPreset('내 시간표', school.id)
  school.sets[0].days = blankDays(preset.id)
  return {
    version: 2,
    settings: { activePresetId: preset.id, activeSchoolId: school.id, theme: 'system', wakeLockEnabled: true, showRemainingTime: true, clockFormat: '12h' },
    presets: [preset], schools: [school]
  }
}
