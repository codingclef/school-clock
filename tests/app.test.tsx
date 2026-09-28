import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import App from '../src/App'
import { useWakeLock } from '../src/hooks'
import { getScheduleState } from '../src/schedule'
import { mondayKey, presetForDate } from '../src/planner'
import { exportAppData, importAppData, loadAppData, saveAppData, validateAppData } from '../src/storage'
import { emptySchedules, type SchedulePreset } from '../src/types'
import { version } from '../package.json'

const monday = (hour: number, minute: number, second = 0) => new Date(2026, 8, 21, hour, minute, second)
const preset: SchedulePreset = {
  id: 'normal', name: '일반', schedules: {
    ...emptySchedules(),
    monday: [
      { id: 'one', label: '1교시', type: 'class', startTime: '08:40', endTime: '09:25' },
      { id: 'two', label: '2교시', type: 'class', startTime: '09:35', endTime: '10:20' },
      { id: 'lunch', label: '점심시간', type: 'break', startTime: '10:20', endTime: '11:00' }
    ]
  }
}

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear(),
    get length() { return values.size }
  })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('시간 판정', () => {
  it.each([
    [8, 39, 59, 'BEFORE_FIRST'],
    [8, 40, 0, 'ACTIVE_ITEM'],
    [9, 24, 59, 'ACTIVE_ITEM'],
    [9, 25, 0, 'AUTO_BREAK'],
    [9, 34, 59, 'AUTO_BREAK'],
    [9, 35, 0, 'ACTIVE_ITEM'],
    [11, 0, 0, 'AFTER_LAST']
  ])('%s:%s:%s → %s', (hour, minute, second, kind) => {
    expect(getScheduleState(monday(hour as number, minute as number, second as number), preset).kind).toBe(kind)
  })
  it('명시적 쉬는 시간과 빈 요일을 구분한다', () => {
    const lunch = getScheduleState(monday(10, 30), preset)
    expect(lunch.kind).toBe('ACTIVE_ITEM')
    if (lunch.kind === 'ACTIVE_ITEM') expect(lunch.item.type).toBe('break')
    expect(getScheduleState(new Date(2026, 8, 22, 9), preset).kind).toBe('NO_SCHEDULE')
  })
  it('시작 전과 자동 쉬는 시간의 남은 초를 계산한다', () => {
    expect(getScheduleState(monday(8, 39, 59), preset).remainingSeconds).toBe(1)
    expect(getScheduleState(monday(9, 25), preset).remainingSeconds).toBe(600)
  })
  it('겹치는 수업은 저장 경계에서 거부한다', () => {
    const data = loadAppData()
    const overlap = { ...preset, schedules: { ...preset.schedules, monday: [...preset.schedules.monday, { id: 'bad', label: '겹침', type: 'class' as const, startTime: '09:00', endTime: '09:50' }] } }
    expect(() => saveAppData({ ...data, presets: [overlap], settings: { ...data.settings, activePresetId: overlap.id } })).toThrow('겹칩니다')
  })
})

describe('로컬 저장과 백업', () => {
  it('최초 데이터를 만들고 저장·재로드하며 선택한 프리셋을 유지한다', () => {
    const first = loadAppData()
    expect(first.version).toBe(1)
    expect(first.presets).toHaveLength(1)
    expect(localStorage.length).toBe(1)
    const added = { ...preset, id: 'new' }
    saveAppData({ ...first, presets: [...first.presets, added], settings: { ...first.settings, activePresetId: 'new' } })
    expect(loadAppData().settings.activePresetId).toBe('new')
    saveAppData({ ...loadAppData(), presets: [added] })
    expect(loadAppData().presets).toHaveLength(1)
  })
  it('잘못된 저장 데이터는 fallback하고 이전 값을 덮어쓰지 않는다', () => {
    localStorage.setItem('school-clock-data', '{bad json')
    expect(loadAppData().presets).toHaveLength(1)
    expect(localStorage.getItem('school-clock-data')).toBe('{bad json')
    expect(() => validateAppData({ version: 2, settings: {}, presets: [] })).toThrow()
  })
  it('백업에 모든 설정을 담고 복원 데이터로 덮어쓸 수 있다', () => {
    const first = loadAppData()
    const backup = exportAppData({ ...first, presets: [preset], settings: { ...first.settings, activePresetId: preset.id, theme: 'dark', clockFormat: '24h' } })
    const restored = importAppData(backup)
    saveAppData(restored)
    expect(loadAppData().settings.theme).toBe('dark')
    expect(loadAppData().settings.clockFormat).toBe('24h')
    expect(loadAppData().presets[0].schedules.monday).toHaveLength(3)
    const legacy = loadAppData()
    delete legacy.settings.clockFormat
    expect(importAppData(exportAppData(legacy)).settings.clockFormat).toBeUndefined()
  })
  it('손상된 JSON, 버전 누락, 잘못된 스키마를 거부한다', () => {
    loadAppData()
    const old = localStorage.getItem('school-clock-data')
    expect(() => importAppData('{')).toThrow()
    expect(() => importAppData(JSON.stringify({ exportedAt: new Date().toISOString(), data: loadAppData() }))).toThrow()
    expect(() => importAppData(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: { version: 1, settings: {}, presets: [] } }))).toThrow()
    expect(() => validateAppData({ ...loadAppData(), settings: { ...loadAppData().settings, clockOrientation: 'upside-down' } })).toThrow()
    expect(() => validateAppData({ ...loadAppData(), settings: { ...loadAppData().settings, clockFormat: '25h' } })).toThrow()
    expect(localStorage.getItem('school-clock-data')).toBe(old)
  })
  it('프리셋이 없는 백업도 빈 상태로 복원한다', () => {
    const first = loadAppData()
    const empty = { ...first, presets: [], settings: { ...first.settings, activePresetId: null } }
    expect(importAppData(exportAppData(empty)).presets).toEqual([])
  })
  it('기존 데이터와 백업의 프리셋·항목 ID를 유지하고 첫 저장 전 사본을 남긴다', () => {
    const current = loadAppData()
    const legacy = { ...current, settings: { ...current.settings, activePresetId: preset.id }, presets: [preset] } as Record<string, unknown>
    Reflect.deleteProperty(legacy, 'schools')
    Reflect.deleteProperty(legacy.settings as Record<string, unknown>, 'activeSchoolId')
    const raw = JSON.stringify(legacy)
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(migrated.presets[0].id).toBe('normal')
    expect(migrated.presets[0].schedules.monday[0].id).toBe('one')
    expect(migrated.schools[0].defaultDays.monday).toBe('normal')
    saveAppData(migrated)
    expect(localStorage.getItem('school-clock-data-before-schools')).toBe(raw)
    expect(loadAppData().presets[0].schedules.monday[0].id).toBe('one')
    const imported = importAppData(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: legacy }))
    expect(imported.schools[0].defaultDays.friday).toBe('normal')
  })
})

describe('학교별 적용 규칙', () => {
  it('월초 주말과 달 경계를 넘어 격주가 이어지고 주·날짜 예외가 우선한다', () => {
    const data = loadAppData()
    const schoolId = data.schools[0].id
    const first = { ...preset, schoolId }
    const second = { ...preset, id: 'short', name: '40분', schoolId }
    const school = {
      ...data.schools[0],
      defaultDays: { ...data.schools[0].defaultDays, monday: first.id, tuesday: first.id },
      rotation: { weekStart: '2026-08-31', firstPresetId: first.id, secondPresetId: second.id },
      weekOverrides: { '2026-09-07': { ...data.schools[0].defaultDays, monday: first.id, tuesday: second.id } },
      dateOverrides: { '2026-09-08': first.id }
    }
    const planned = { ...data, presets: [first, second], schools: [school] }
    expect(mondayKey('2026-09-01')).toBe('2026-08-31')
    expect(presetForDate(planned, new Date(2026, 8, 1)).preset?.id).toBe(first.id)
    expect(presetForDate(planned, new Date(2026, 8, 14)).preset?.id).toBe(first.id)
    expect(presetForDate(planned, new Date(2026, 8, 7)).preset?.id).toBe(first.id)
    expect(presetForDate(planned, new Date(2026, 8, 8)).preset?.id).toBe(first.id)
    Reflect.deleteProperty(school.dateOverrides, '2026-09-08')
    expect(presetForDate(planned, new Date(2026, 8, 8)).preset?.id).toBe(second.id)
    Reflect.deleteProperty(school.weekOverrides, '2026-09-07')
    expect(presetForDate(planned, new Date(2026, 8, 8)).preset?.id).toBe(second.id)
  })
})

describe('화면과 기기 기능', () => {
  it('버튼으로 시계 보기 방향을 바꾸고 다시 열어도 유지한다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '세로 보기' }))
    expect(document.querySelector('.clock-page')?.classList.contains('view-portrait')).toBe(true)
    expect(loadAppData().settings.clockOrientation).toBe('portrait')
    unmount()
    const reopened = render(<App />)
    expect(screen.getByRole('button', { name: '가로 보기' })).toBeTruthy()
    reopened.unmount()
  })
  it('월요일 시간표를 여러 요일에 복사하고 기존 일정은 확인 후 덮어쓴다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    const data = loadAppData()
    const source = { ...preset, schedules: { ...preset.schedules, tuesday: [{ id: 'old', label: '기존', type: 'class' as const, startTime: '12:00', endTime: '13:00' }] } }
    saveAppData({ ...data, presets: [source], settings: { ...data.settings, activePresetId: source.id, wakeLockEnabled: false } })
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    fireEvent.click(screen.getByRole('button', { name: '내 학교 열기' }))
    fireEvent.click(screen.getByRole('button', { name: '편집' }))
    fireEvent.click(screen.getByRole('button', { name: '이 요일 복사' }))
    for (const target of ['화요일', '목요일', '금요일']) fireEvent.click(screen.getByLabelText(target))
    fireEvent.click(screen.getByRole('button', { name: '복사하기' }))
    expect(loadAppData().presets[0].schedules.tuesday[0].label).toBe('기존')
    fireEvent.click(screen.getByRole('button', { name: '복사하기' }))
    const schedules = loadAppData().presets[0].schedules
    for (const target of [schedules.tuesday, schedules.thursday, schedules.friday]) {
      expect(target.map(item => item.label)).toEqual(schedules.monday.map(item => item.label))
      expect(target[0].id).not.toBe(schedules.monday[0].id)
    }
    expect(new Set([schedules.tuesday[0].id, schedules.thursday[0].id, schedules.friday[0].id]).size).toBe(3)
    expect(confirm).toHaveBeenCalledTimes(2)
    unmount()
  })
  it('설정 진입 시 저장공간 보호를 한 번 자동 요청하고 거부 시 수동 재요청한다', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const persist = vi.fn().mockResolvedValue(false)
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: vi.fn().mockResolvedValue(false), persist } })
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem('school-clock-persistence-requested')).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: /시계/ }))
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    expect(persist).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: '보호 요청' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '보호 요청' }))
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(2))
    unmount()
    Reflect.deleteProperty(navigator, 'storage')
  })
  it('요일 기본 시간표를 바꾸면 시계 화면의 현재 교시가 바로 바뀐다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(monday(9, 0))
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const other: SchedulePreset = { ...preset, id: 'other', name: '시험', schedules: { ...emptySchedules(), monday: [{ id: 'exam', label: '시험', type: 'class', startTime: '08:00', endTime: '10:00' }] } }
    const data = loadAppData()
    const schoolId = data.schools[0].id
    saveAppData({ ...data, presets: [{ ...preset, schoolId }, { ...other, schoolId }], schools: [{ ...data.schools[0], defaultDays: { ...data.schools[0].defaultDays, monday: preset.id } }], settings: { ...data.settings, activePresetId: preset.id, wakeLockEnabled: false } })
    render(<App />)
    expect(screen.getByText('1교시')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    expect(screen.getByText(`버전 ${version} · 빌드 test`)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '내 학교 열기' }))
    fireEvent.change(screen.getByLabelText('월요일 시간표'), { target: { value: 'other' } })
    fireEvent.click(screen.getByRole('button', { name: '설정' }))
    fireEvent.click(screen.getByRole('button', { name: '시계' }))
    expect(screen.getByText('시험')).toBeTruthy()
  })
  it('화면 복귀 시 Wake Lock을 다시 요청한다', async () => {
    const release = vi.fn().mockResolvedValue(undefined)
    const request = vi.fn().mockImplementation(async () => ({ released: false, release }))
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    let visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
    const { unmount } = renderHook(() => useWakeLock(true))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    visibility = 'hidden'; fireEvent(document, new Event('visibilitychange'))
    visibility = 'visible'; fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    unmount()
    Reflect.deleteProperty(navigator, 'wakeLock')
  })
  it('Wake Lock 미지원 환경에서도 훅을 사용할 수 있다', () => {
    Reflect.deleteProperty(navigator, 'wakeLock')
    const { result } = renderHook(() => useWakeLock(true))
    expect(result.current).toBe(false)
  })
})
