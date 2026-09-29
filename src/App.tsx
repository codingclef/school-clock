import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { useClock, useWakeLock } from './hooks'
import { formatDuration, getScheduleState, sortItems, toMinutes, validateItems } from './schedule'
import { exportAppData, importAppData, loadAppData, saveAppData, updatePreset } from './storage'
import { blankDays, createPreset, createSchool, createSet, weekdayNames, weekdays, type AppData, type ClockOrientation, type ScheduleItem, type SchedulePreset, type School, type WeeklySet } from './types'
import { presetForDate } from './planner'
import SchoolPlanner from './SchoolPlanner'
import { version } from '../package.json'

type Page = 'clock' | 'settings' | 'school' | 'editor' | 'weekset'
const two = (value: number) => String(value).padStart(2, '0')
const durationPresets = [10, 30, 35, 40, 45, 50, 60] as const
const hourOptions = Array.from({ length: 24 }, (_, hour) => two(hour))
const fiveMinuteOptions = Array.from({ length: 12 }, (_, index) => two(index * 5))
const orientationOptions = [
  { value: 'landscape-left', label: '왼쪽 가로' },
  { value: 'portrait', label: '세로' },
  { value: 'landscape-right', label: '오른쪽 가로' }
] as const
const endAfter = (startTime: string, duration: number) => {
  const end = toMinutes(startTime) + duration
  return Number.isFinite(end) && end < 1440 ? `${two(Math.floor(end / 60))}:${two(end % 60)}` : ''
}
const blurOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) event.currentTarget.blur()
}
const showTimePicker = (input: HTMLInputElement | null) => {
  if (!input) return
  input.focus()
  try { input.showPicker() } catch { /* Focus still exposes the native control where showPicker is unavailable. */ }
}
const openTimePicker = (event: MouseEvent<HTMLInputElement>) => showTimePicker(event.currentTarget)

function Status({ now, preset, showRemainingTime }: { now: Date; preset?: SchedulePreset; showRemainingTime: boolean }) {
  const state = getScheduleState(now, preset)
  let title = ''
  let detail = ''
  let remaining = ''
  if (state.kind === 'NO_SCHEDULE') title = '오늘 등록된 수업 없음'
  if (state.kind === 'AFTER_LAST') title = '오늘 수업 종료'
  if (state.kind === 'BEFORE_FIRST') {
    title = '수업 시작 전'
    detail = `${state.next.label} ${state.next.startTime} 시작`
    remaining = `시작까지 ${formatDuration(state.remainingSeconds)}`
  }
  if (state.kind === 'ACTIVE_ITEM') {
    title = state.item.label
    detail = `${state.item.startTime} — ${state.item.endTime}`
    remaining = state.item.type === 'break' && state.next
      ? `다음 ${state.next.label}까지 ${formatDuration(state.remainingSeconds)}`
      : `종료까지 ${formatDuration(state.remainingSeconds)}`
  }
  if (state.kind === 'AUTO_BREAK') {
    title = '쉬는 시간'
    detail = `${state.previous.endTime} — ${state.next.startTime}`
    remaining = `다음 ${state.next.label}까지 ${formatDuration(state.remainingSeconds)}`
  }
  return <div className="status" aria-live="off">
    <div className="status-main"><strong>{title}</strong>{detail && <span>{detail}</span>}</div>
    {showRemainingTime && remaining && <div className="remaining">{remaining}</div>}
  </div>
}

function TimeWheel({ active, label, options, value, suffix, onChange }: { active: boolean; label: string; options: string[]; value: string; suffix: string; onChange: (value: string) => void }) {
  const wheel = useRef<HTMLDivElement>(null)
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (!active) return
    const frame = requestAnimationFrame(() => { if (wheel.current) wheel.current.scrollTop = Math.max(0, options.indexOf(value)) * 44 })
    return () => cancelAnimationFrame(frame)
  }, [active, options, value])
  const select = (index: number) => {
    const next = options[Math.max(0, Math.min(options.length - 1, index))]
    if (next !== value) onChange(next)
  }
  return <div className="time-wheel-column"><div className="time-wheel-label">{label}</div><div ref={wheel} className="time-wheel" role="listbox" aria-label={label} tabIndex={0} onKeyDown={event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    select(options.indexOf(value) + (event.key === 'ArrowDown' ? 1 : -1))
  }} onScroll={event => {
    clearTimeout(scrollTimer.current)
    const target = event.currentTarget
    scrollTimer.current = setTimeout(() => select(Math.round(target.scrollTop / 44)), 80)
  }}>{options.map((option, index) => <button key={option} type="button" role="option" aria-selected={option === value} aria-label={`${option}${suffix}`} onClick={() => { clearTimeout(scrollTimer.current); if (wheel.current) wheel.current.scrollTop = index * 44; onChange(option) }}>{option}</button>)}</div></div>
}

function StartTimePicker({ open, initialValue, onClose, onConfirm }: { open: boolean; initialValue: string; onClose: () => void; onConfirm: (value: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pickerValue = initialValue || '09:00'
  const [value, setValue] = useState(pickerValue)
  const legacyMinute = pickerValue.slice(3, 5)
  const minuteOptions = legacyMinute && !fiveMinuteOptions.includes(legacyMinute) ? [...fiveMinuteOptions, legacyMinute].sort() : fiveMinuteOptions
  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open) {
      setValue(pickerValue)
      if (!node.open) node.showModal()
    } else if (node.open) node.close()
  }, [open, pickerValue])
  const hour = value.slice(0, 2)
  const minute = value.slice(3, 5)
  return <dialog ref={dialog} className="time-picker-dialog" aria-labelledby="time-picker-title" onCancel={event => { event.preventDefault(); onClose() }} onClose={onClose}>
    <div className="time-picker-panel">
      <header><button type="button" className="time-picker-cancel" onClick={onClose}>취소</button><strong id="time-picker-title">시작시간</strong><button type="button" className="time-picker-done" onClick={() => { onConfirm(value); onClose() }}>완료</button></header>
      <div className="time-wheels"><TimeWheel active={open} label="시" options={hourOptions} value={hour} suffix="시" onChange={next => setValue(`${next}:${minute}`)} /><TimeWheel active={open} label="분 · 5분 단위" options={minuteOptions} value={minute} suffix="분" onChange={next => setValue(`${hour}:${next}`)} /></div>
    </div>
  </dialog>
}

function ItemEditor({ preset, onSave, onDelete, onMove }: {
  preset: SchedulePreset
  onSave: (item: ScheduleItem) => boolean
  onDelete: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [draft, setDraft] = useState<Omit<ScheduleItem, 'id'>>({ label: '', type: 'class', startTime: '', endTime: '' })
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [startPickerOpen, setStartPickerOpen] = useState(false)
  const items = sortItems(preset.items)
  const customDuration = selectedDuration !== null && !durationPresets.some(duration => duration === selectedDuration) ? selectedDuration : ''
  const reset = () => {
    setEditingId(null)
    setDraft({ label: '', type: 'class', startTime: '', endTime: '' })
    setSelectedDuration(null)
    setError('')
  }
  useEffect(() => { reset(); setReordering(false); setStartPickerOpen(false) }, [preset.id])
  const changeStartTime = (startTime: string) => {
    const currentDuration = toMinutes(draft.endTime) - toMinutes(draft.startTime)
    const duration = selectedDuration ?? currentDuration
    const endTime = duration > 0 ? endAfter(startTime, duration) : draft.endTime
    setDraft({ ...draft, startTime, endTime })
    if (selectedDuration !== null && !endTime) setSelectedDuration(null)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const item = { ...draft, label: draft.label.trim(), id: editingId ?? crypto.randomUUID() }
    const next = [...items.filter(current => current.id !== editingId), item]
    const message = validateItems(next)
    if (message) return setError(message)
    if (onSave(item)) reset()
    else setError('저장할 수 없습니다. 기기 저장공간을 확인해 주세요.')
  }
  return <>
    <div className="item-order-toolbar"><h2>시간표 항목</h2>{items.length > 1 && <button type="button" className="text-button" aria-pressed={reordering} onClick={() => { reset(); setReordering(!reordering) }}>{reordering ? '순서 변경 완료' : '순서 변경'}</button>}</div>
    {reordering && <p className="order-hint">시간 칸은 그대로 두고 항목 이름과 종류를 이동합니다.</p>}
    <div className="item-list">
      {items.length === 0 && <p className="muted">등록된 항목이 없습니다. 첫 수업을 추가해 주세요.</p>}
      {items.map((item, index) => <div className="item-row" key={item.id}>
        <div className="item-summary"><strong title={item.label}>{item.label}</strong><span className="item-type">{item.type === 'break' ? '쉬는 시간' : '수업/활동'}</span></div>
        <time>{item.startTime}–{item.endTime}</time>
        <div className="row-actions">
          {reordering ? <>
            <button type="button" className="item-action move-action" aria-label={`${item.label} 위로 이동`} title="위로 이동" disabled={index === 0} onClick={() => onMove(item.id, -1)}>↑</button>
            <button type="button" className="item-action move-action" aria-label={`${item.label} 아래로 이동`} title="아래로 이동" disabled={index === items.length - 1} onClick={() => onMove(item.id, 1)}>↓</button>
          </> : <>
            <button type="button" className="item-action" aria-label={`${item.label} 수정`} title="수정" onClick={() => { setEditingId(item.id); setDraft({ label: item.label, type: item.type, startTime: item.startTime, endTime: item.endTime }); setSelectedDuration(null); setError('') }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4z"/></svg></button>
            <button type="button" className="item-action danger" aria-label={`${item.label} 삭제`} title="삭제" onClick={() => onDelete(item.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6"/></svg></button>
          </>}
        </div>
      </div>)}
    </div>
    {!reordering && <><h2 className="item-form-heading">{editingId ? '항목 수정' : '항목 추가'}</h2><form className="item-form" onSubmit={submit}>
      <h3>{editingId ? '수업 또는 쉬는 시간 수정' : '새 수업 또는 쉬는 시간'}</h3>
      <div className="field-grid">
        <label>이름<input value={draft.label} onChange={event => setDraft({ ...draft, label: event.target.value })} placeholder="예: 1교시, 점심시간" required maxLength={40} /></label>
        <fieldset className="type-choice"><legend>종류</legend><div><button type="button" aria-pressed={draft.type === 'class'} onClick={() => setDraft({ ...draft, type: 'class' })}>수업/활동</button><button type="button" aria-pressed={draft.type === 'break'} onClick={() => setDraft({ ...draft, type: 'break' })}>쉬는 시간</button></div></fieldset>
        <div className="start-time-control"><span>시작</span><button type="button" className={draft.startTime ? '' : 'time-placeholder'} aria-label="시작시간 선택" onClick={() => setStartPickerOpen(true)}>{draft.startTime || '시간 선택'}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg></button></div>
        <label>종료<span className="time-field"><span aria-hidden="true" className={draft.endTime ? '' : 'time-placeholder'}>{draft.endTime || '시간 선택'}</span><input type="time" value={draft.endTime} onClick={openTimePicker} onChange={event => { setDraft({ ...draft, endTime: event.target.value }); setSelectedDuration(null) }} required /></span></label>
      </div>
      <StartTimePicker open={startPickerOpen} initialValue={draft.startTime || '09:00'} onClose={() => setStartPickerOpen(false)} onConfirm={changeStartTime} />
      <fieldset className="duration-shortcuts"><legend>종료시간 빠른 입력</legend><div>{durationPresets.map(duration => <button key={duration} type="button" aria-pressed={selectedDuration === duration} disabled={!endAfter(draft.startTime, duration)} onClick={() => { setDraft({ ...draft, endTime: endAfter(draft.startTime, duration) }); setSelectedDuration(duration); setError('') }}>+{duration}분</button>)}<label className="duration-custom"><span className="visually-hidden">사용자 입력 분</span><input type="number" inputMode="numeric" min="1" max="1439" placeholder="직접" value={customDuration} onChange={event => { const duration = Number(event.target.value); if (!event.target.value) return setSelectedDuration(null); if (!Number.isInteger(duration) || duration < 1) return; setSelectedDuration(duration); const endTime = endAfter(draft.startTime, duration); if (endTime) { setDraft({ ...draft, endTime }); setError('') } else if (draft.startTime) setError('종료시간은 같은 날 안에서 계산되어야 합니다.') }} /><span>분</span></label></div></fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button className="primary" type="submit">{editingId ? '변경 저장' : '항목 추가'}</button>{editingId && <button type="button" onClick={reset}>취소</button>}</div>
    </form></>}
  </>
}

export default function App() {
  const now = useClock()
  const [data, setData] = useState<AppData>(loadAppData)
  const [page, setPage] = useState<Page>('clock')
  const [viewingSchoolId, setViewingSchoolId] = useState<string | null>(null)
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null)
  const [editingSetId, setEditingSetId] = useState<string | null>(null)
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [storageStatus, setStorageStatus] = useState<'checking' | 'persistent' | 'temporary' | 'unsupported'>('checking')
  const fileInput = useRef<HTMLInputElement>(null)
  const persistenceRequested = useRef(false)
  const initialOrientation = useRef<ClockOrientation>(window.innerWidth >= window.innerHeight ? 'landscape-left' : 'portrait')
  const clockOrientation = data.settings.clockOrientation ?? initialOrientation.current
  const use24HourClock = data.settings.clockFormat === '24h'
  const displayHour = two(use24HourClock ? now.getHours() : now.getHours() % 12 || 12)
  const activeSchool = data.schools.find(value => value.id === data.settings.activeSchoolId)
  const school = data.schools.find(value => value.id === viewingSchoolId)
  const schoolPresets = data.presets.filter(preset => preset.schoolId === school?.id)
  const active = schoolPresets.find(preset => preset.id === editingPresetId)
  const editingSet = school?.sets.find(set => set.id === editingSetId)
  const today = presetForDate(data, now)
  const wakeSupported = useWakeLock(data.settings.wakeLockEnabled)

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      const dark = data.settings.theme === 'dark' || (data.settings.theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e141c' : '#f4f1e9')
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [data.settings.theme])

  useEffect(() => {
    if (!navigator.storage?.persisted) return setStorageStatus('unsupported')
    navigator.storage.persisted().then(value => { if (!persistenceRequested.current) setStorageStatus(value ? 'persistent' : 'temporary') }).catch(() => { if (!persistenceRequested.current) setStorageStatus('unsupported') })
  }, [])

  const requestPersistence = async (manual = false) => {
    persistenceRequested.current = true
    try {
      const granted = await navigator.storage.persist()
      setStorageStatus(granted ? 'persistent' : 'temporary')
      if (manual) setNotice(granted ? '저장공간 보호가 켜졌습니다.' : '브라우저가 저장공간 보호 요청을 허용하지 않았습니다.')
    } catch {
      if (manual) setNotice('저장공간 보호를 요청할 수 없습니다.')
    }
  }
  const requestPersistenceOnce = () => {
    if (!navigator.storage?.persist || storageStatus === 'persistent') return
    try {
      if (localStorage.getItem('school-clock-persistence-requested')) return
      localStorage.setItem('school-clock-persistence-requested', '1')
    } catch { return }
    void requestPersistence()
  }

  const commit = (change: (current: AppData) => AppData) => {
    try {
      const next = change(data)
      setData(saveAppData(next))
      setNotice('')
      requestPersistenceOnce()
      return true
    } catch {
      setNotice('저장할 수 없습니다. 기기 저장공간을 확인해 주세요.')
      return false
    }
  }
  const selectSchool = (id: string) => commit(current => ({ ...current, settings: { ...current.settings, activeSchoolId: id, activePresetId: current.presets.find(preset => preset.schoolId === id)?.id ?? null } }))
  const changeSchool = (next: School) => commit(current => ({ ...current, schools: current.schools.map(value => value.id === next.id ? next : value) }))
  const addSchool = () => {
    const next = createSchool()
    const preset = createPreset('새 하루 시간표', next.id)
    next.sets[0].days = blankDays(preset.id)
    if (commit(current => ({ ...current, schools: [...current.schools, next], presets: [...current.presets, preset] }))) { setViewingSchoolId(next.id); setPage('school') }
  }
  const deleteSchool = () => {
    if (!school || data.schools.length < 2 || !confirm(`${school.name}와 그 안의 시간표를 모두 삭제할까요?`)) return
    if (commit(current => {
      const schools = current.schools.filter(value => value.id !== school.id)
      const presets = current.presets.filter(preset => preset.schoolId !== school.id)
      return { ...current, schools, presets, settings: current.settings.activeSchoolId === school.id
        ? { ...current.settings, activeSchoolId: schools[0].id, activePresetId: presets.find(preset => preset.schoolId === schools[0].id)?.id ?? null }
        : current.settings }
    })) setPage('settings')
  }
  const addPreset = () => {
    if (!school) return
    const preset = createPreset('새 하루 시간표', school.id)
    if (commit(current => ({ ...current, presets: [...current.presets, preset], schools: schoolPresets.length ? current.schools : current.schools.map(value => value.id === school.id ? { ...value, sets: value.sets.map(set => ({ ...set, days: blankDays(preset.id) })) } : value) }))) { setEditingPresetId(preset.id); setPage('editor') }
  }
  const clonePreset = (preset: SchedulePreset) => {
    const copy = { ...preset, id: crypto.randomUUID(), name: `${preset.name} 복사본`, items: preset.items.map(item => ({ ...item, id: crypto.randomUUID() })) }
    commit(current => ({ ...current, presets: [...current.presets, copy] }))
  }
  const deletePreset = (id: string) => {
    if (!confirm('이 하루 시간표를 삭제할까요? 사용하는 주간 세트의 요일도 수업 없음으로 바뀝니다.')) return
    commit(current => {
      const presets = current.presets.filter(preset => preset.id !== id)
      return { ...current, presets, settings: { ...current.settings, activePresetId: current.settings.activePresetId === id ? presets.find(preset => preset.schoolId === school?.id)?.id ?? null : current.settings.activePresetId } }
    })
  }
  const saveItem = (item: ScheduleItem) => {
    if (!active) return false
    const preset = { ...active, items: sortItems([...active.items.filter(current => current.id !== item.id), item]) }
    return commit(current => updatePreset(current, preset))
  }
  const deleteItem = (id: string) => {
    if (!active) return
    const preset = { ...active, items: active.items.filter(item => item.id !== id) }
    commit(current => updatePreset(current, preset))
  }
  const moveItem = (id: string, direction: -1 | 1) => {
    if (!active) return
    const items = sortItems(active.items)
    const index = items.findIndex(item => item.id === id)
    const selected = items[index]
    const neighbor = items[index + direction]
    if (!selected || !neighbor) return
    const moved = items.map(item => item.id === selected.id
      ? { ...item, startTime: neighbor.startTime, endTime: neighbor.endTime }
      : item.id === neighbor.id
        ? { ...item, startTime: selected.startTime, endTime: selected.endTime }
        : item)
    commit(current => updatePreset(current, { ...active, items: sortItems(moved) }))
  }
  const changeSet = (next: WeeklySet) => {
    if (!school) return
    changeSchool({ ...school, sets: school.sets.map(set => set.id === next.id ? next : set) })
  }
  const addSet = () => {
    if (!school) return
    const copy = school.sets.find(set => set.id === school.defaultSetId)
    const next = createSet('새 주간 세트')
    if (copy) next.days = { ...copy.days }
    if (changeSchool({ ...school, sets: [...school.sets, next] })) { setEditingSetId(next.id); setPage('weekset') }
  }
  const deleteSet = (id: string) => {
    if (!school || school.sets.length < 2 || !confirm('이 주간 세트를 삭제할까요?')) return false
    const sets = school.sets.filter(set => set.id !== id)
    return changeSchool({ ...school, sets, defaultSetId: school.defaultSetId === id ? sets[0].id : school.defaultSetId })
  }
  const backup = () => {
    const blob = new Blob([exportAppData(data)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `school-clock-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const restore = async (file?: File) => {
    if (!file) return
    try {
      const restored = importAppData(await file.text())
      if (!confirm('현재 설정이 백업 파일의 설정으로 교체됩니다. 계속할까요?')) return
      setData(saveAppData(restored))
      setPage('settings')
      setNotice('복원이 완료되었습니다.')
    } catch {
      setNotice('올바른 백업 파일이 아닙니다.')
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  return page === 'clock' ? <main className={`clock-page view-${clockOrientation}`}>
    <header className="clock-header">
      <div className="date">{now.getFullYear()}년 {now.getMonth() + 1}월 {now.getDate()}일 ({['일', '월', '화', '수', '목', '금', '토'][now.getDay()]})</div>
      <div className="clock-controls"><div className="orientation-controls" role="group" aria-label="화면 방향">{orientationOptions.map(option => <button className="orientation-button" key={option.value} type="button" aria-label={option.label} aria-pressed={clockOrientation === option.value} title={option.label} onClick={() => commit(current => ({ ...current, settings: { ...current.settings, clockOrientation: option.value } }))}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {option.value === 'portrait' ? <rect x="8" y="3" width="8" height="18" rx="2"/> : <><rect x="3" y="10" width="18" height="11" rx="2"/>{option.value === 'landscape-left' ? <><path d="M20 8A8 8 0 0 0 6 4.8"/><path d="m3.7 3.2 2.4 1.7 1.7-2.5"/></> : <><path d="M4 8a8 8 0 0 1 14-3.2"/><path d="m20.3 3.2-2.4 1.7-1.7-2.5"/></>}</>}
        </svg>
      </button>)}</div>
      <button className="icon-button" type="button" aria-label="설정 열기" onClick={() => { requestPersistenceOnce(); setPage('settings') }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l-1.86 1.86a1.7 1.7 0 0 0-1.88-.34l-1.16.48a1.7 1.7 0 0 0-1.04 1.56v.06h-2.6v-.06a1.7 1.7 0 0 0-1.04-1.56L9 18.4a1.7 1.7 0 0 0-1.88.34l-1.86-1.86A1.7 1.7 0 0 0 5.6 15l-.48-1.16A1.7 1.7 0 0 0 3.56 12.8H3.5v-2.6h.06a1.7 1.7 0 0 0 1.56-1.04L5.6 8a1.7 1.7 0 0 0-.34-1.88l1.86-1.86A1.7 1.7 0 0 0 9 4.6l1.16-.48A1.7 1.7 0 0 0 11.2 2.56V2.5h2.6v.06a1.7 1.7 0 0 0 1.04 1.56L16 4.6a1.7 1.7 0 0 0 1.88-.34l1.86 1.86A1.7 1.7 0 0 0 19.4 8l.48 1.16a1.7 1.7 0 0 0 1.56 1.04h.06v2.6h-.06a1.7 1.7 0 0 0-1.56 1.04z"/></svg></button>
      </div>
    </header>
    <div className="plan-context">{today.school?.name}{today.set && ` · ${today.set.name}`}{today.preset && ` · ${today.preset.name}`}</div>
    <Status now={now} preset={today.preset} showRemainingTime={data.settings.showRemainingTime} />
    <div className="clock-center" aria-label={`현재 시각 ${use24HourClock ? '' : `${now.getHours() < 12 ? '오전' : '오후'} `}${displayHour}시 ${two(now.getMinutes())}분 ${two(now.getSeconds())}초`}>
      <div className="clock-display">
        <time className="clock-time" aria-hidden="true" dateTime={`${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`}>{displayHour}:{two(now.getMinutes())}:{two(now.getSeconds())}</time>
        {!use24HourClock && <span className="meridiem" aria-hidden="true">{now.getHours() < 12 ? 'AM' : 'PM'}</span>}
      </div>
    </div>
    {!data.presets.some(preset => preset.schoolId === activeSchool?.id) && <button className="setup-link" type="button" onClick={() => { setViewingSchoolId(activeSchool?.id ?? null); setPage('school') }}>시간표 만들기</button>}
  </main> : <main className="settings-page">
    <header className="page-header"><button className="back-button" type="button" aria-label={page === 'editor' || page === 'weekset' ? school?.name ?? '학교' : page === 'school' ? '설정' : '시계'} onClick={() => setPage(page === 'editor' || page === 'weekset' ? 'school' : page === 'school' ? 'settings' : 'clock')}>← <span>{page === 'editor' || page === 'weekset' ? school?.name ?? '학교' : page === 'school' ? '설정' : '시계'}</span></button><h1>{page === 'editor' ? '하루 시간표 편집' : page === 'weekset' ? '주간 세트 편집' : page === 'school' ? school?.name ?? '학교' : '설정'}</h1></header>
    {notice && <p className="notice" role="status">{notice}</p>}
    {page === 'settings' ? <div className="settings-content settings-grid">
      <div className="settings-main-column">
        {activeSchool && <div className="current-school-context"><span>현재 시계</span><strong>{activeSchool.name} · {activeSchool.sets.find(set => set.id === activeSchool.defaultSetId)?.name ?? '주간 세트'}</strong></div>}
        <section className="settings-section"><div className="section-heading"><h2>학교</h2><button className="section-action" type="button" aria-label="+ 학교 만들기" onClick={addSchool}>＋ 학교 추가</button></div>
          <div className="group-panel school-list">{data.schools.map(value => <div className="school-row" key={value.id}><button className="school-row-open" type="button" aria-label={`${value.name} 시간표 관리`} onClick={() => { setViewingSchoolId(value.id); setPage('school') }}><strong>{value.name}</strong><small>주간 세트 {value.sets.length}개 · 하루 시간표 {data.presets.filter(preset => preset.schoolId === value.id).length}개</small></button><button className="school-row-use" type="button" aria-label={value.id === activeSchool?.id ? `${value.name} 시계 사용 중` : `${value.name} 시계에 사용`} disabled={value.id === activeSchool?.id} onClick={() => selectSchool(value.id)}>{value.id === activeSchool?.id ? '사용 중' : '사용하기'}</button></div>)}</div>
        </section>
      </div>
      <div className="settings-options-column">
        <section className="settings-section"><div className="section-heading"><h2>시계 표시</h2></div><div className="group-panel"><label className="setting-line">테마<select value={data.settings.theme} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, theme: event.target.value as AppData['settings']['theme'] } }))}><option value="system">시스템</option><option value="light">라이트</option><option value="dark">다크</option></select></label><label className="setting-line">시간 형식<select value={data.settings.clockFormat ?? '12h'} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, clockFormat: event.target.value as '12h' | '24h' } }))}><option value="12h">12시간제 (AM/PM)</option><option value="24h">24시간제</option></select></label><label className="setting-line">종료까지 남은 시간<input type="checkbox" checked={data.settings.showRemainingTime} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, showRemainingTime: event.target.checked } }))} /></label></div></section>
        <section className="settings-section"><div className="section-heading"><h2>화면</h2></div><div className="group-panel"><label className="setting-line">화면 항상 켜기<input type="checkbox" checked={data.settings.wakeLockEnabled} disabled={!wakeSupported} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, wakeLockEnabled: event.target.checked } }))} /></label></div>{!wakeSupported && <p className="muted">이 기기에서는 지원되지 않습니다.</p>}</section>
        <section className="settings-section"><div className="section-heading"><h2>데이터</h2></div><div className="group-panel"><div className="storage-line"><span><strong>저장공간 보호</strong><small>이 기기에 시간표를 보관해요</small></span><span className="storage-status">{storageStatus === 'persistent' ? '켜짐' : storageStatus === 'temporary' ? '꺼짐' : storageStatus === 'checking' ? '확인 중' : '지원되지 않음'}</span>{storageStatus === 'temporary' && typeof navigator.storage?.persist === 'function' && <button type="button" className="text-button" onClick={() => void requestPersistence(true)}>보호 요청</button>}</div><div className="button-row"><button type="button" className="secondary" onClick={backup}>설정 백업</button><button type="button" className="secondary" onClick={() => fileInput.current?.click()}>백업에서 복원</button><input ref={fileInput} className="visually-hidden" type="file" accept=".json,application/json" aria-label="백업 파일 선택" onChange={event => void restore(event.target.files?.[0])} /></div></div></section>
      </div>
    </div> : page === 'school' ? <div className="settings-content school-detail">
      {school && <>
        <div className="school-intro"><h2>시간표 관리</h2>{school.id === activeSchool?.id ? <span className="status-pill">시계에 사용 중</span> : <div className="school-inactive"><p>이 학교는 현재 시계에 사용되지 않습니다.</p><button className="primary" type="button" onClick={() => selectSchool(school.id)}>이 학교 시계에 사용하기</button></div>}</div>
        <div className="school-detail-grid"><div>
          <section className="settings-section"><div className="section-heading"><h2>학교 정보</h2></div><div className="group-panel school-name-panel"><label className="school-name">학교 이름<input key={school.id} defaultValue={school.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); if (!name) { event.currentTarget.value = school.name; setNotice('학교 이름을 입력해 주세요.'); return } if (name !== school.name) changeSchool({ ...school, name }) }} /></label></div></section>
          <section className="settings-section"><div className="section-heading"><h2>주간 세트</h2><button className="section-action" type="button" aria-label="+ 주간 세트 만들기" onClick={addSet}>＋ 만들기</button></div><div className="group-panel set-list">{school.sets.map(set => <div className="set-row" key={set.id}><button className="set-row-open" type="button" aria-label={`${set.name} 요일 배치`} onClick={() => { setEditingSetId(set.id); setPage('weekset') }}><strong>{set.name}</strong><small>{set.id === school.defaultSetId ? '현재 시계에 적용 중' : '월~금 배치 편집'}</small></button><button className="set-row-apply" type="button" disabled={set.id === school.defaultSetId} aria-label={set.id === school.defaultSetId ? `${set.name} 사용 중` : `${set.name} 적용`} onClick={() => changeSchool({ ...school, defaultSetId: set.id })}>{set.id === school.defaultSetId ? '사용 중' : '적용'}</button></div>)}</div></section>
        </div><div>
          <section className="settings-section"><div className="section-heading"><h2>하루 시간표</h2><button className="section-action" type="button" aria-label="+ 하루 시간표 만들기" onClick={addPreset}>＋ 만들기</button></div><div className="group-panel preset-list">{schoolPresets.map(preset => <div className="preset-row" key={preset.id}>{renamingPresetId === preset.id ? <input autoFocus aria-label={`${preset.name} 이름`} defaultValue={preset.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); setRenamingPresetId(null); if (!name) { setNotice('시간표 이름을 입력해 주세요.'); return } if (name !== preset.name) commit(current => updatePreset(current, { ...preset, name })) }} /> : <button className="preset-row-open" type="button" aria-label={`${preset.name} 편집`} onClick={() => { setEditingPresetId(preset.id); setPage('editor') }}><strong>{preset.name}</strong><small>교시 {preset.items.length}개</small></button>}<details className="row-menu"><summary aria-label={`${preset.name} 더보기`}>···</summary><div className="row-menu-popover"><button type="button" onClick={event => { const details = event.currentTarget.closest('details'); if (details) details.open = false; setRenamingPresetId(preset.id) }}>이름 변경</button><button type="button" onClick={event => { const details = event.currentTarget.closest('details'); if (details) details.open = false; clonePreset(preset) }}>복제</button><button className="danger" type="button" onClick={event => { const details = event.currentTarget.closest('details'); if (details) details.open = false; deletePreset(preset.id) }}>삭제</button></div></details></div>)}</div><p className="helper">시간표를 누르면 편집합니다. ···에서 이름 변경, 복제, 삭제를 선택합니다.</p></section>
        </div></div>
        <SchoolPlanner key={school.id} school={school} presets={schoolPresets} onChange={changeSchool} />
        <button className="text-button danger delete-school" type="button" disabled={data.schools.length < 2} onClick={deleteSchool}>이 학교 삭제</button>
      </>}
    </div> : page === 'weekset' ? <div className="editor-content">{editingSet && school ? <>
      <div className="editor-intro"><h2>{editingSet.name}</h2><p>요일마다 사용할 하루 시간표를 선택하세요.</p></div>
      <label className="weekset-name">세트 이름<input key={editingSet.id} defaultValue={editingSet.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); if (!name) { event.currentTarget.value = editingSet.name; setNotice('세트 이름을 입력해 주세요.'); return } if (name !== editingSet.name) changeSet({ ...editingSet, name }) }} /></label>
      <div className="section-heading"><h2>요일별 시간표</h2></div><div className="group-panel planner-days">{weekdays.map((day, index) => <label className="weekday-row" key={day}><span className="day-letter" aria-hidden="true">{weekdayNames[index]}</span><select aria-label={`${weekdayNames[index]}요일 하루 시간표`} value={editingSet.days[day] ?? ''} onChange={event => changeSet({ ...editingSet, days: { ...editingSet.days, [day]: event.target.value || null } })}><option value="">수업 없음</option>{schoolPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>)}</div><p className="helper">변경하면 바로 저장됩니다. 같은 시간표를 여러 요일에 사용할 수 있습니다.</p><button className="text-button danger delete-set" type="button" disabled={school.sets.length < 2} onClick={() => { if (deleteSet(editingSet.id)) setPage('school') }}>이 주간 세트 삭제</button>
    </> : <p>선택된 주간 세트가 없습니다.</p>}</div> : <div className="editor-content">{active ? <>
      <div className="editor-intro"><h2>{active.name}</h2><p>{school?.name} · 교시 {active.items.length}개</p></div>
      <ItemEditor preset={active} onSave={saveItem} onDelete={deleteItem} onMove={moveItem} />
    </> : <><p>선택된 하루 시간표가 없습니다.</p><button className="primary" type="button" onClick={addPreset}>시간표 만들기</button></>}</div>}
    {page === 'settings' && <footer className="app-version">버전 {version} · 빌드 {__BUILD_TIME__}</footer>}
  </main>
}
