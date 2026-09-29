import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import App from '../src/App'
import { useWakeLock } from '../src/hooks'
import { getScheduleState } from '../src/schedule'
import { mondayKey, presetForDate } from '../src/planner'
import { exportAppData, importAppData, loadAppData, saveAppData, validateAppData } from '../src/storage'
import { blankDays, createSchool, createSet, type SchedulePreset } from '../src/types'
import { version } from '../package.json'

const monday = (hour: number, minute: number, second = 0) => new Date(2026, 8, 21, hour, minute, second)
const items: SchedulePreset['items'] = [
  { id: 'one', label: '1교시', type: 'class', startTime: '08:40', endTime: '09:25' },
  { id: 'two', label: '2교시', type: 'class', startTime: '09:35', endTime: '10:20' },
  { id: 'lunch', label: '점심시간', type: 'break', startTime: '10:20', endTime: '11:00' }
]
const preset: SchedulePreset = { id: 'normal', name: '45분', schoolId: 'school', items }
const oldSchedules = () => ({ monday: items, tuesday: items.map(item => ({ ...item, id: `${item.id}-t` })), wednesday: [], thursday: [], friday: [] })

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
  it('명시적 쉬는 시간과 빈 프리셋을 구분한다', () => {
    const lunch = getScheduleState(monday(10, 30), preset)
    expect(lunch.kind).toBe('ACTIVE_ITEM')
    if (lunch.kind === 'ACTIVE_ITEM') expect(lunch.item.type).toBe('break')
    expect(getScheduleState(monday(9, 0), { ...preset, items: [] }).kind).toBe('NO_SCHEDULE')
    expect(getScheduleState(new Date(2026, 8, 20, 9), preset).kind).toBe('NO_SCHEDULE')
  })
  it('남은 초를 계산하고 겹치는 교시는 저장하지 않는다', () => {
    expect(getScheduleState(monday(8, 39, 59), preset).remainingSeconds).toBe(1)
    expect(getScheduleState(monday(9, 25), preset).remainingSeconds).toBe(600)
    const data = loadAppData()
    const overlap = { ...preset, schoolId: data.schools[0].id, items: [...items, { id: 'bad', label: '겹침', type: 'class' as const, startTime: '09:00', endTime: '09:50' }] }
    expect(() => saveAppData({ ...data, presets: [overlap] })).toThrow('겹칩니다')
  })
})

describe('저장·백업·마이그레이션', () => {
  it('새 설치는 학교·하루 프리셋·주간 세트 하나로 시작한다', () => {
    const data = loadAppData()
    expect(data.version).toBe(2)
    expect(data.presets).toHaveLength(1)
    expect(data.schools[0].sets).toHaveLength(1)
    expect(data.schools[0].sets[0].days.monday).toBe(data.presets[0].id)
    expect(localStorage.length).toBe(1)
  })
  it('v2 백업과 이전 v1 백업을 가져온다', () => {
    const data = loadAppData()
    const copy = importAppData(exportAppData({ ...data, settings: { ...data.settings, theme: 'dark', clockFormat: '24h' } }))
    expect(copy.settings.theme).toBe('dark')
    expect(copy.settings.clockFormat).toBe('24h')
    const legacy = { version: 1, settings: { ...data.settings, activePresetId: 'old' }, presets: [{ id: 'old', name: '원래', schedules: oldSchedules() }] }
    const imported = importAppData(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: legacy }))
    expect(imported.schools[0].name).toBe('기존 시간표')
    expect(presetForDate(imported, monday(9, 0)).preset?.items[0].label).toBe('1교시')
  })
  it('기존 요일 배정과 격주 데이터를 현재 세트로 옮기고 첫 저장 전 원본을 남긴다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 28, 9))
    const data = loadAppData()
    const oldSchool = { id: 'a', name: 'A학교', defaultDays: { ...blankDays('long'), tuesday: 'short' },
      rotation: { weekStart: '2026-09-21', firstPresetId: 'long', secondPresetId: 'short' },
      weekOverrides: { '2026-09-28': blankDays('long') }, dateOverrides: { '2026-09-29': 'short' } }
    const long = { id: 'long', name: '45분', schoolId: 'a', schedules: oldSchedules() }
    const short = { id: 'short', name: '40분', schoolId: 'a', schedules: { ...oldSchedules(), tuesday: [{ id: 's', label: '단축', type: 'class', startTime: '09:00', endTime: '09:40' }] } }
    const raw = JSON.stringify({ version: 1, settings: { ...data.settings, activeSchoolId: 'a', activePresetId: 'long' }, schools: [oldSchool], presets: [long, short] })
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(migrated.version).toBe(2)
    expect(migrated.schools[0].sets.some(set => set.days.tuesday === migrated.presets.find(value => value.items[0]?.label === '단축')?.id)).toBe(true)
    expect(presetForDate(migrated, new Date(2026, 8, 29, 9)).preset?.items[0].label).toBe('단축')
    Reflect.deleteProperty(migrated.schools[0].dateOverrides, '2026-09-29')
    expect(presetForDate(migrated, new Date(2026, 8, 29, 9)).preset?.items[0].label).toBe('1교시')
    expect(presetForDate(migrated, new Date(2026, 9, 6, 9)).preset?.items[0].label).toBe('단축')
    saveAppData(migrated)
    expect(localStorage.getItem('school-clock-data-before-daily-presets')).toBe(raw)
    expect(loadAppData().schools[0].defaultSetId).toBe('short')
    expect(localStorage.getItem('school-clock-data')).not.toContain('rotation')
  })
  it('손상된 데이터는 원본을 덮지 않고, 잘못된 백업은 거부한다', () => {
    localStorage.setItem('school-clock-data', '{bad json')
    expect(loadAppData().version).toBe(2)
    expect(localStorage.getItem('school-clock-data')).toBe('{bad json')
    expect(() => importAppData('{')).toThrow()
    expect(() => validateAppData({ version: 2, settings: {}, presets: [], schools: [] })).toThrow()
  })
})

describe('주간 세트 적용', () => {
  it('한 하루 프리셋을 여러 요일에 쓰고 학교 간에는 분리한다', () => {
    const data = loadAppData()
    const first = { ...preset, schoolId: data.schools[0].id }
    const another = { ...preset, id: 'other', name: '40분', schoolId: data.schools[0].id, items: [{ id: 'short', label: '단축', type: 'class' as const, startTime: '09:00', endTime: '09:40' }] }
    const school = { ...data.schools[0], sets: [{ ...data.schools[0].sets[0], days: { ...blankDays(first.id), thursday: another.id, friday: another.id } }] }
    const planned = { ...data, presets: [first, another], schools: [school] }
    expect(presetForDate(planned, monday(9, 0)).preset?.id).toBe(first.id)
    expect(presetForDate(planned, new Date(2026, 8, 24, 9)).preset?.id).toBe(another.id)
    const otherSchool = createSchool('B학교', first.id)
    const separated = saveAppData({ ...planned, schools: [school, otherSchool], settings: { ...planned.settings, activeSchoolId: otherSchool.id } })
    expect(separated.schools[1].sets[0].days.monday).toBeNull()
    expect(presetForDate(separated, monday(9, 0)).preset).toBeUndefined()
  })
  it('기존 v2 격주는 현재 세트로 한 번 변환되고 이후에는 직접 바꾼 세트가 유지된다', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 8, 9))
    const data = loadAppData()
    const schoolId = data.schools[0].id
    const first = { ...preset, schoolId }
    const second = { ...preset, id: 'short', schoolId, items: [{ id: 's', label: '단축', type: 'class' as const, startTime: '09:00', endTime: '09:40' }] }
    const setA = createSet('첫째', first.id)
    const setB = createSet('둘째', second.id)
    const school = { ...data.schools[0], sets: [setA, setB], defaultSetId: setA.id,
      rotation: { weekStart: '2026-08-31', firstSetId: setA.id, secondSetId: setB.id },
      dateOverrides: { '2026-09-08': first.id } }
    const planned = { ...data, presets: [first, second], schools: [school] }
    const raw = JSON.stringify(planned)
    localStorage.setItem('school-clock-data', raw)
    const migrated = loadAppData()
    expect(mondayKey('2026-09-01')).toBe('2026-08-31')
    expect(migrated.schools[0].defaultSetId).toBe(setB.id)
    expect(presetForDate(migrated, new Date(2026, 8, 8)).preset?.id).toBe(first.id)
    expect(presetForDate(migrated, new Date(2026, 8, 15)).preset?.id).toBe(second.id)
    saveAppData(migrated)
    expect(localStorage.getItem('school-clock-data-before-manual-sets')).toBe(raw)
    vi.setSystemTime(new Date(2026, 8, 15, 9))
    expect(loadAppData().schools[0].defaultSetId).toBe(setB.id)
    const changed = { ...migrated, schools: [{ ...migrated.schools[0], defaultSetId: setA.id }] }
    expect(presetForDate(saveAppData(changed), new Date(2026, 8, 15)).preset?.id).toBe(first.id)
  })
})

describe('화면과 기기 기능', () => {
  it('설정에서 학교 안의 하루 시간표와 주간 세트를 구분한다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    expect(screen.getByText(`버전 ${version} · 빌드 test`)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '하루 시간표' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '내 학교 시간표 관리' }))
    expect(screen.getByRole('heading', { name: '하루 시간표' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '기본 세트 요일 배치' }))
    expect(screen.getByLabelText('월요일 하루 시간표')).toBeTruthy()
  })
  it('한글 조합 중 Enter는 이름 입력을 확정하지 않는다', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }))
    fireEvent.click(screen.getByRole('button', { name: '내 학교 시간표 관리' }))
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
