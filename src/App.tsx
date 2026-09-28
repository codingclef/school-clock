import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useClock, useWakeLock } from './hooks'
import { formatDuration, getScheduleState, sortItems, validateItems } from './schedule'
import { exportAppData, importAppData, loadAppData, saveAppData, updatePreset } from './storage'
import { blankDays, createPreset, createSchool, createSet, weekdayNames, weekdays, type AppData, type ScheduleItem, type SchedulePreset, type School, type WeeklySet } from './types'
import { presetForDate } from './planner'
import SchoolPlanner from './SchoolPlanner'
import { version } from '../package.json'

type Page = 'clock' | 'settings' | 'school' | 'editor' | 'weekset'
const two = (value: number) => String(value).padStart(2, '0')
const blurOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) event.currentTarget.blur()
}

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

function ItemEditor({ preset, onSave, onDelete, onMove }: {
  preset: SchedulePreset
  onSave: (item: ScheduleItem) => boolean
  onDelete: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [draft, setDraft] = useState<Omit<ScheduleItem, 'id'>>({ label: '', type: 'class', startTime: '', endTime: '' })
  const [error, setError] = useState('')
  const items = sortItems(preset.items)
  const reset = () => {
    setEditingId(null)
    setDraft({ label: '', type: 'class', startTime: '', endTime: '' })
    setError('')
  }
  useEffect(() => { reset(); setReordering(false) }, [preset.id])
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
    {items.length > 1 && <div className="item-order-toolbar"><button type="button" className="text-button" aria-pressed={reordering} onClick={() => { reset(); setReordering(!reordering) }}>{reordering ? '순서 변경 완료' : '순서 변경'}</button></div>}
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
            <button type="button" className="item-action" aria-label={`${item.label} 수정`} title="수정" onClick={() => { setEditingId(item.id); setDraft({ label: item.label, type: item.type, startTime: item.startTime, endTime: item.endTime }); setError('') }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4z"/></svg></button>
            <button type="button" className="item-action danger" aria-label={`${item.label} 삭제`} title="삭제" onClick={() => onDelete(item.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6"/></svg></button>
          </>}
        </div>
      </div>)}
    </div>
    {!reordering && <form className="item-form" onSubmit={submit}>
      <h3>{editingId ? '항목 수정' : '항목 추가'}</h3>
      <div className="field-grid">
        <label>이름<input value={draft.label} onChange={event => setDraft({ ...draft, label: event.target.value })} placeholder="예: 1교시, 점심시간" required maxLength={40} /></label>
        <label>종류<select value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as ScheduleItem['type'] })}><option value="class">수업/활동</option><option value="break">쉬는 시간</option></select></label>
        <label>시작<span className="time-field"><span aria-hidden="true" className={draft.startTime ? '' : 'time-placeholder'}>{draft.startTime || '시간 선택'}</span><input type="time" value={draft.startTime} onChange={event => setDraft({ ...draft, startTime: event.target.value })} required /></span></label>
        <label>종료<span className="time-field"><span aria-hidden="true" className={draft.endTime ? '' : 'time-placeholder'}>{draft.endTime || '시간 선택'}</span><input type="time" value={draft.endTime} onChange={event => setDraft({ ...draft, endTime: event.target.value })} required /></span></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button className="primary" type="submit">{editingId ? '변경 저장' : '항목 추가'}</button>{editingId && <button type="button" onClick={reset}>취소</button>}</div>
    </form>}
  </>
}

export default function App() {
  const now = useClock()
  const [data, setData] = useState<AppData>(loadAppData)
  const [page, setPage] = useState<Page>('clock')
  const [viewingSchoolId, setViewingSchoolId] = useState<string | null>(null)
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null)
  const [editingSetId, setEditingSetId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [storageStatus, setStorageStatus] = useState<'checking' | 'persistent' | 'temporary' | 'unsupported'>('checking')
  const fileInput = useRef<HTMLInputElement>(null)
  const persistenceRequested = useRef(false)
  const initialOrientation = useRef<'portrait' | 'landscape'>(window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait')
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
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#171d1b' : '#f4f1e9')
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
  const useSchool = (id: string) => { if (selectSchool(id)) setPage('clock') }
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
    if (!school || school.sets.length < 2 || !confirm('이 주간 세트를 삭제할까요?')) return
    const sets = school.sets.filter(set => set.id !== id)
    changeSchool({ ...school, sets, defaultSetId: school.defaultSetId === id ? sets[0].id : school.defaultSetId })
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
      <div className="clock-controls"><button className="view-button" type="button" aria-label={clockOrientation === 'portrait' ? '가로 보기' : '세로 보기'} title={clockOrientation === 'portrait' ? '가로 보기' : '세로 보기'} onClick={() => commit(current => ({ ...current, settings: { ...current.settings, clockOrientation: clockOrientation === 'portrait' ? 'landscape' : 'portrait' } }))}>
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.5 11a10.5 10.5 0 0 1 19 0"/><path d="m22.3 8.8 3.2 2.2 1.1-3.4"/>
          {clockOrientation === 'portrait' ? <><rect x="5" y="15" width="22" height="12" rx="2.5"/><path d="M23.5 19.5v3"/></> : <><rect x="10" y="13" width="12" height="16" rx="2.5"/><path d="M14.5 25.5h3"/></>}
        </svg>
      </button>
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
    {page === 'settings' ? <div className="settings-content">
      <section><h2>학교별 시간표</h2><p className="muted">학교 이름은 시간표 관리, 오른쪽 버튼은 시계에 사용할 학교 선택입니다.</p>
        <div className="school-list">{data.schools.map(value => <div className="school-row" key={value.id}><button className="school-row-open" type="button" aria-label={`${value.name} 시간표 관리`} onClick={() => { setViewingSchoolId(value.id); setPage('school') }}><strong>{value.name}</strong><small>하루 시간표 {data.presets.filter(preset => preset.schoolId === value.id).length}개 · 주간 세트 {value.sets.length}개</small></button><button className="school-row-use" type="button" aria-label={value.id === activeSchool?.id ? `${value.name} 시계 사용 중` : `${value.name} 시계에 사용`} disabled={value.id === activeSchool?.id} onClick={() => useSchool(value.id)}>{value.id === activeSchool?.id ? '사용 중' : '사용하기'}</button></div>)}</div>
        <button className="secondary" type="button" onClick={addSchool}>+ 학교 만들기</button>
      </section>
      <section><h2>표시</h2><label className="setting-line">테마<select value={data.settings.theme} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, theme: event.target.value as AppData['settings']['theme'] } }))}><option value="system">시스템</option><option value="light">라이트</option><option value="dark">다크</option></select></label><label className="setting-line">시계 표시<select value={data.settings.clockFormat ?? '12h'} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, clockFormat: event.target.value as '12h' | '24h' } }))}><option value="12h">12시간제 (AM/PM)</option><option value="24h">24시간제</option></select></label><label className="setting-line">남은 시간 표시<input type="checkbox" checked={data.settings.showRemainingTime} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, showRemainingTime: event.target.checked } }))} /></label></section>
      <section><h2>화면</h2><label className="setting-line">화면 항상 켜기<input type="checkbox" checked={data.settings.wakeLockEnabled} disabled={!wakeSupported} onChange={event => commit(current => ({ ...current, settings: { ...current.settings, wakeLockEnabled: event.target.checked } }))} /></label>{!wakeSupported && <p className="muted">이 기기에서는 지원되지 않습니다.</p>}</section>
      <section><h2>데이터</h2><div className="button-row"><button type="button" className="secondary" onClick={backup}>설정 백업</button><button type="button" className="secondary" onClick={() => fileInput.current?.click()}>백업에서 복원</button><input ref={fileInput} className="visually-hidden" type="file" accept=".json,application/json" aria-label="백업 파일 선택" onChange={event => void restore(event.target.files?.[0])} /></div><div className="storage-line"><span>저장공간 보호: {storageStatus === 'persistent' ? '켜짐' : storageStatus === 'temporary' ? '꺼짐' : storageStatus === 'checking' ? '확인 중' : '지원되지 않음'}</span>{storageStatus === 'temporary' && typeof navigator.storage?.persist === 'function' && <button type="button" className="text-button" onClick={() => void requestPersistence(true)}>보호 요청</button>}</div></section>
    </div> : page === 'school' ? <div className="settings-content">
      {school && <>
        <section className="school-usage"><p>{school.id === activeSchool?.id ? '현재 시계에 사용 중' : '이 학교는 현재 시계에 사용되지 않습니다.'}</p><button className="primary" type="button" disabled={school.id === activeSchool?.id} onClick={() => useSchool(school.id)}>{school.id === activeSchool?.id ? '사용 중' : '이 학교 시계에 사용하기'}</button></section>
        <section><label className="school-name">학교 이름<input key={school.id} defaultValue={school.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); if (!name) { event.currentTarget.value = school.name; setNotice('학교 이름을 입력해 주세요.'); return } if (name !== school.name) changeSchool({ ...school, name }) }} /></label></section>
        <SchoolPlanner key={school.id} school={school} presets={schoolPresets} onChange={changeSchool} />
        <section><h2>하루 시간표</h2><p className="muted">교시를 한 번 입력하고 주간 세트의 여러 요일에 적용하세요.</p><div className="preset-list">{schoolPresets.map(preset => <div className="preset-row" key={preset.id}><input aria-label={`${preset.name} 이름`} defaultValue={preset.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); if (!name) { event.currentTarget.value = preset.name; setNotice('시간표 이름을 입력해 주세요.'); return } if (name !== preset.name) commit(current => updatePreset(current, { ...preset, name })) }} /><div className="row-actions"><button type="button" className="text-button" aria-label={`${preset.name} 편집`} onClick={() => { setEditingPresetId(preset.id); setPage('editor') }}>편집</button><button type="button" className="text-button" aria-label={`${preset.name} 복제`} onClick={() => clonePreset(preset)}>복제</button><button type="button" className="text-button danger" aria-label={`${preset.name} 삭제`} onClick={() => deletePreset(preset.id)}>삭제</button></div></div>)}</div><button className="secondary" type="button" onClick={addPreset}>+ 하루 시간표 만들기</button></section>
        <section><h2>주간 세트</h2><p className="muted">월~금에 하루 시간표를 배치합니다. 일정별로 세트를 만들어 직접 전환하세요.</p><div className="preset-list">{school.sets.map(set => <div className="preset-row" key={set.id}><strong className="set-name">{set.name}</strong><div className="row-actions"><button type="button" className="text-button" aria-label={`${set.name} 요일 배치`} onClick={() => { setEditingSetId(set.id); setPage('weekset') }}>요일 배치</button><button type="button" className="text-button danger" aria-label={`${set.name} 삭제`} disabled={school.sets.length < 2} onClick={() => deleteSet(set.id)}>삭제</button></div></div>)}</div><button className="secondary" type="button" onClick={addSet}>+ 주간 세트 만들기</button></section>
        <section><button className="text-button danger" type="button" disabled={data.schools.length < 2} onClick={deleteSchool}>이 학교 삭제</button></section>
      </>}
    </div> : page === 'weekset' ? <div className="editor-content">{editingSet && school ? <>
      <label className="school-name">세트 이름<input key={editingSet.id} defaultValue={editingSet.name} maxLength={40} onKeyDown={blurOnEnter} onBlur={event => { const name = event.currentTarget.value.trim(); if (!name) { event.currentTarget.value = editingSet.name; setNotice('세트 이름을 입력해 주세요.'); return } if (name !== editingSet.name) changeSet({ ...editingSet, name }) }} /></label>
      <p className="muted">같은 하루 시간표를 여러 요일에 선택할 수 있습니다.</p>
      <div className="planner-days">{weekdays.map((day, index) => <label key={day}>{weekdayNames[index]}요일<select aria-label={`${weekdayNames[index]}요일 하루 시간표`} value={editingSet.days[day] ?? ''} onChange={event => changeSet({ ...editingSet, days: { ...editingSet.days, [day]: event.target.value || null } })}><option value="">수업 없음</option>{schoolPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>)}</div>
    </> : <p>선택된 주간 세트가 없습니다.</p>}</div> : <div className="editor-content">{active ? <>
      <label className="editor-preset">{school?.name} · 하루 시간표<select value={active.id} onChange={event => setEditingPresetId(event.target.value)}>{schoolPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
      <ItemEditor preset={active} onSave={saveItem} onDelete={deleteItem} onMove={moveItem} />
    </> : <><p>선택된 하루 시간표가 없습니다.</p><button className="primary" type="button" onClick={addPreset}>시간표 만들기</button></>}</div>}
    {page === 'settings' && <footer className="app-version">버전 {version} · 빌드 {__BUILD_TIME__}</footer>}
  </main>
}
