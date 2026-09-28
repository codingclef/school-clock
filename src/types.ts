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
  schoolId?: string
  schedules: Record<Weekday, ScheduleItem[]>
}

export type DayAssignments = Record<Weekday, string | null>

export type School = {
  id: string
  name: string
  defaultDays: DayAssignments
  rotation?: { weekStart: string; endDate?: string; firstPresetId: string; secondPresetId: string }
  weekOverrides: Record<string, DayAssignments>
  dateOverrides: Record<string, string | null>
}

export type AppData = {
  version: 1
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

export const emptySchedules = (): SchedulePreset['schedules'] => ({
  monday: [], tuesday: [], wednesday: [], thursday: [], friday: []
})

export const createPreset = (name = '새 시간표', schoolId?: string): SchedulePreset => ({
  id: crypto.randomUUID(), name, schoolId, schedules: emptySchedules()
})

export const createSchool = (name = '새 학교', presetId: string | null = null): School => ({
  id: crypto.randomUUID(), name,
  defaultDays: Object.fromEntries(weekdays.map(day => [day, presetId])) as DayAssignments,
  weekOverrides: {}, dateOverrides: {}
})

export const defaultData = (): AppData => {
  const school = createSchool('내 학교')
  const preset = createPreset('내 시간표', school.id)
  school.defaultDays = Object.fromEntries(weekdays.map(day => [day, preset.id])) as DayAssignments
  return {
    version: 1,
    settings: { activePresetId: preset.id, activeSchoolId: school.id, theme: 'system', wakeLockEnabled: true, showRemainingTime: true, clockFormat: '12h' },
    presets: [preset], schools: [school]
  }
}
