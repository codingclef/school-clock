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
  schedules: Record<Weekday, ScheduleItem[]>
}

export type AppData = {
  version: 1
  settings: {
    activePresetId: string | null
    theme: 'light' | 'dark' | 'system'
    wakeLockEnabled: boolean
    showRemainingTime: boolean
    clockOrientation?: 'portrait' | 'landscape'
    clockFormat?: '12h' | '24h'
  }
  presets: SchedulePreset[]
}

export const emptySchedules = (): SchedulePreset['schedules'] => ({
  monday: [], tuesday: [], wednesday: [], thursday: [], friday: []
})

export const createPreset = (name = '새 시간표'): SchedulePreset => ({
  id: crypto.randomUUID(), name, schedules: emptySchedules()
})

export const defaultData = (): AppData => {
  const preset = createPreset('내 시간표')
  return {
    version: 1,
    settings: { activePresetId: preset.id, theme: 'system', wakeLockEnabled: true, showRemainingTime: true, clockFormat: '12h' },
    presets: [preset]
  }
}
