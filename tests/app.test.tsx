import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import App from '../src/App'
import { useWakeLock } from '../src/hooks'
import { getScheduleState } from '../src/schedule'
import { mondayKey, presetForDate } from '../src/planner'
import { exportAppData, importAppData, loadAppData, saveAppData, validateAppData } from '../src/storage'
import { blankDays, createSet, type SchedulePreset } from '../src/types'
import { version } from '../package.json'

const monday = (hour: number, minute: number, second = 0) => new Date(2026, 8, 21, hour, minute, second)
const items: SchedulePreset['items'] = [
  { id: 'one', label: '1교시', type: 'class', startTime: '08:40', endTime: '09:25' },
  { id: 'two', label: '2교시', type: 'class', startTime: '09:35', endTime: '10:20' },
  { id: 'lunch', label: '점심시간', type: 'break', startTime: '10:20', endTime: '11:00' }
]
const preset: SchedulePreset = { id: 'normal', name: '45분', items }
const oldSchedules = () => ({ monday: items, tuesday: items.map(item => ({ ...item, id: `${item.id}-t` })), wednesday: [], thursday: [], friday: [] })
const settings = { activePresetId: 'a', activeSchoolId: 'A', theme: 'light', wakeLockEnabled: false, showRemainingTime: true }
const v2Data = () => ({
  version: 2,
  settings,
  presets: [
    { ...preset, id: 'a', schoolId: 'A' },
    { id: 'b', name: '40분', schoolId: 'B', items: [{ id: 'short', label: 'B 수업', type: 'class', startTime: '09:00', endTime: '09:40' }] }
  ],
  schools: [
    { id: 'A', name: 'A학교', sets: [{ id: 'a-set', name: '기본', days: blankDays('a') }], defaultSetId: 'a-set', weekOverrides: { '2026-09-21': blankDays('a') }, dateOverrides: { '2026-09-22': null } },
    { id: 'B', name: 'B학교', sets: [{ id: 'b-set', name: '기본', days: blankDays('b') }], defaultSetId: 'b-set', weekOverrides: {}, dateOverrides: {} }
  ]
})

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
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('시간 판정', () => {
  it.each([
    [8, 39, 59, 'BEFORE_FIRST'], [8, 40, 0, 'ACTIVE_ITEM'], [9, 24, 59, 'ACTIVE_ITEM'],
    [9, 25, 0, 'AUTO_BREAK'], [9, 34, 59, 'AUTO_BREAK'], [9, 35, 0, 'ACTIVE_ITEM'], [11, 0, 0, 'AFTER_LAST']
  ])('%s:%s:%s → %s', (hour, minute, second, kind) => {
    expect(getScheduleState(monday(hour as number, minute as number, second as number), preset).kind).toBe(kind)
  })
  it('명시적 쉬는 시간과 빈 시간표를 구분한다', () => {
    const lunch = getScheduleState(monday(10, 30), preset)
    expect(lunch.kind).toBe('ACTIVE_ITEM')
    if (lunch.kind === 'ACTIVE_ITEM') expect(lunch.item.type).toBe('break')
    expect(getScheduleState(monday(9, 0), { ...preset, items: [] }).kind).toBe('NO_SCHEDULE')
  })
  it('남은 초를 계산하고 겹치는 교시는 저장하지 않는다', () => {
    expect(getScheduleState(monday(8, 39, 59), preset).remainingSeconds).toBe(1)
    const data = loadAppData()
    const overlap = { ...preset, items: [...items, { id: 'bad', label: '겹침', type: 'class' as const, startTime: '09:00', endTime: '09:50' }] }
    expect(() => saveAppData({ ...data, presets: [overlap] })).toThrow('겹칩니다')
  })
})

describe('저장·백업·마이그레이션', () => {
  it('새 설치는 하루 시간표와 주간 세트 하나로 시작한다', () => {
    const data = loadAppData()
    expect(data.version).toBe(3)
    expect(data.presets).toHaveLength(1)
    expect(data.sets).toHaveLength(1)
    expect(data.sets[0].days.monday).toBe(data.presets[0].id)
  })
  it('v1·v2 백업과 새 백업을 가져온다', () => {
    const data = loadAppData()
    const copy = importAppData(exportAppData({ ...data, settings: { ...data.settings, theme: 'dark', clockFormat: '24h' } }))
    expect(copy.settings.theme).toBe('dark')
    expect(copy.settings.clockFormat).toBe('24h')
    const v2 = importAppData(JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), data: v2Data() }))
    expect(v2.sets).toHaveLength(2)
    const legacy = { version: 1, settings: { ...settings, activePresetId: 'old' }, presets: [{ id: 'old', name: '원래', schedules: oldSchedules() }] }
    const imported = importAppData(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: legacy }))
    expect(presetForDate(imported, monday(9, 0)).preset?.items[0].label).toBe('1교시')
  })
  it('두 학교의 모든 세트와 시간표를 보존하고 한 주에 함께 배치한다', () => {
    const raw = JSON.stringify(v2Data())
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(migrated.presets.map(value => value.name)).toEqual(['45분', '40분'])
    expect(migrated.schools.map(value => value.name)).toEqual(['A학교', 'B학교'])
    expect(migrated.presets.map(value => value.schoolId)).toEqual(['A', 'B'])
    expect(migrated.sets.map(value => value.name)).toEqual(['A학교 · 기본', 'B학교 · 기본'])
    expect(migrated.settings.activeSetId).toBe('a-set')
    expect(migrated.sets[0].dateOverrides['2026-09-22']).toBeNull()
    expect(migrated.sets[0].weekOverrides['2026-09-21'].monday).toBe('a')
    const mixed = { ...migrated, sets: migrated.sets.map(set => set.id === 'a-set' ? { ...set, days: { ...set.days, thursday: 'b', friday: 'b' } } : set) }
    const saved = saveAppData(mixed)
    expect(localStorage.getItem('school-clock-data-before-shared-schedules')).toBe(raw)
    expect(presetForDate(saved, new Date(2026, 9, 1, 9)).preset?.id).toBe('b')
    expect(presetForDate(loadAppData(), new Date(2026, 9, 2, 9)).preset?.id).toBe('b')
    expect(presetForDate(saved, new Date(2026, 8, 22, 9)).preset).toBeUndefined()
  })
  it('v1 격주 설정은 현재 세트 선택으로 옮기고 원본을 남긴다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 28, 9))
    const data = loadAppData()
    const school = { id: 'A', name: 'A학교', defaultDays: blankDays('long'), rotation: { weekStart: '2026-09-21', firstPresetId: 'long', secondPresetId: 'short' }, weekOverrides: {}, dateOverrides: {} }
    const raw = JSON.stringify({ version: 1, settings: { ...data.settings, activeSchoolId: 'A', activePresetId: 'long' }, schools: [school], presets: [
      { id: 'long', name: '45분', schoolId: 'A', schedules: oldSchedules() },
      { id: 'short', name: '40분', schoolId: 'A', schedules: { ...oldSchedules(), monday: [{ id: 's', label: '단축', type: 'class', startTime: '09:00', endTime: '09:40' }] } }
    ] })
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(migrated.sets.find(set => set.id === migrated.settings.activeSetId)?.name).toBe('A학교 · 40분')
    saveAppData(migrated)
    expect(localStorage.getItem('school-clock-data-before-daily-presets')).toBe(raw)
    expect(localStorage.getItem('school-clock-data-before-shared-schedules')).toBe(raw)
  })
  it('손상된 데이터는 원본을 덮지 않는다', () => {
    localStorage.setItem('school-clock-data', '{bad json')
    expect(loadAppData().version).toBe(3)
    expect(localStorage.getItem('school-clock-data')).toBe('{bad json')
    expect(() => importAppData('{')).toThrow()
    expect(() => validateAppData({ version: 3, settings: {}, presets: [], sets: [] })).toThrow()
  })
  it('이전 v3 데이터와 학교 분류를 포함한 백업을 유지한다', () => {
    const { schools: _schools, ...previous } = loadAppData()
    localStorage.setItem('school-clock-data', JSON.stringify(previous))
    const loaded = loadAppData()
    expect(loaded.schools).toEqual([])
    const school = { id: 'A', name: 'A학교' }
    const classified = saveAppData({ ...loaded, schools: [school], presets: loaded.presets.map(value => ({ ...value, schoolId: school.id })) })
    expect(importAppData(exportAppData(classified)).presets[0].schoolId).toBe('A')
    expect(loadAppData().schools).toEqual([school])
  })
})

describe('주간 세트 적용', () => {
  it('공용 하루 시간표를 여러 세트와 요일에서 참조하고 수동 전환한다', () => {
    const data = loadAppData()
    const first = preset
    const second = { ...preset, id: 'other', name: 'B학교', items: [{ id: 'short', label: '단축', type: 'class' as const, startTime: '09:00', endTime: '09:40' }] }
    const mixed = { ...data.sets[0], days: { ...blankDays(first.id), thursday: second.id, friday: second.id } }
    const alternate = createSet('다른 주', second.id)
    const planned = saveAppData({ ...data, presets: [first, second], sets: [mixed, alternate] })
    expect(presetForDate(planned, monday(9, 0)).preset?.id).toBe(first.id)
    expect(presetForDate(planned, new Date(2026, 8, 24, 9)).preset?.id).toBe(second.id)
    const switched = saveAppData({ ...planned, settings: { ...planned.settings, activeSetId: alternate.id } })
    expect(presetForDate(switched, monday(9, 0)).preset?.id).toBe(second.id)
  })
  it('v2 격주는 한 번 변환되고 이후 선택한 세트가 유지된다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 8, 9))
    const old = v2Data()
    const setA = { id: 'first', name: '첫째', days: blankDays('a') }
    const setB = { id: 'second', name: '둘째', days: blankDays('a') }
    old.schools[0].sets = [setA, setB]
    old.schools[0].defaultSetId = setA.id
    const raw = JSON.stringify({ ...old, schools: [{ ...old.schools[0], rotation: { weekStart: '2026-08-31', firstSetId: setA.id, secondSetId: setB.id } }, old.schools[1]] })
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(mondayKey('2026-09-01')).toBe('2026-08-31')
    expect(migrated.settings.activeSetId).toBe(setB.id)
    saveAppData(migrated)
    expect(localStorage.getItem('school-clock-data-before-manual-sets')).toBe(raw)
    vi.setSystemTime(new Date(2026, 8, 15, 9))
    expect(loadAppData().settings.activeSetId).toBe(setB.id)
  })
})

describe('화면과 기기 기능', () => {
  it('시간표와 앱 설정을 분리하고 편집 뒤 시간표로 돌아온다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    expect(screen.getByRole('tab', { name: '시간표' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: '주간 세트' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '하루 시간표' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '시계 표시' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: '앱 설정' }))
    expect(screen.getByRole('heading', { name: '시계 표시' })).toBeTruthy()
    expect(screen.getByText(`버전 ${version} · 빌드 test`)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '주간 세트' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: '시간표' }))
    fireEvent.click(screen.getByRole('button', { name: '기본 세트 요일 배치' }))
    expect(screen.getByLabelText('월요일 하루 시간표')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '설정' }))
    expect(screen.getByRole('tab', { name: '시간표' }).getAttribute('aria-selected')).toBe('true')
  })
  it('한글 조합 중 Enter는 이름 입력을 확정하지 않는다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    fireEvent.click(screen.getByLabelText('내 시간표 더보기'))
    fireEvent.click(screen.getByRole('button', { name: '이름 변경' }))
    const input = screen.getByRole('textbox', { name: '내 시간표 이름' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '월요일' } })
    input.focus()
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 })
    expect(document.activeElement).toBe(input)
    expect(loadAppData().presets[0].name).toBe('내 시간표')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(loadAppData().presets[0].name).toBe('월요일')
  })
  it('방향 전환을 저장하고 재진입 시 유지한다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '오른쪽 가로' }))
    expect(loadAppData().settings.clockOrientation).toBe('landscape-right')
    unmount()
    render(<App />)
    expect(screen.getByRole('button', { name: '오른쪽 가로' }).getAttribute('aria-pressed')).toBe('true')
  })
  it('설정 진입 시 저장공간 보호를 한 번 요청한다', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const persist = vi.fn().mockResolvedValue(false)
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: vi.fn().mockResolvedValue(false), persist } })
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: '시계' }))
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    expect(persist).toHaveBeenCalledTimes(1)
    unmount()
    Reflect.deleteProperty(navigator, 'storage')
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
})
