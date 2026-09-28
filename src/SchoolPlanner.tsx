import { useState, type FormEvent } from 'react'
import { dateKey, mondayKey } from './planner'
import { weekdayNames, weekdays, type DayAssignments, type SchedulePreset, type School } from './types'

export default function SchoolPlanner({ school, presets, onChange }: {
  school: School
  presets: SchedulePreset[]
  onChange: (school: School) => void
}) {
  const [weekDate, setWeekDate] = useState(dateKey(new Date()))
  const [exceptionDate, setExceptionDate] = useState(dateKey(new Date()))
  const [exceptionPreset, setExceptionPreset] = useState('')
  const [error, setError] = useState('')
  const options = <><option value="">수업 없음</option>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</>
  const change = (next: Partial<School>) => onChange({ ...school, ...next })
  const addWeek = (event: FormEvent) => {
    event.preventDefault()
    const monday = mondayKey(weekDate)
    const rotation = school.rotation
    const even = rotation && monday >= rotation.weekStart && (!rotation.endDate || monday <= rotation.endDate) &&
      Math.round((Date.parse(monday) - Date.parse(rotation.weekStart)) / 604800000) % 2 === 0
    const presetId = rotation && monday >= rotation.weekStart && (!rotation.endDate || monday <= rotation.endDate)
      ? even ? rotation.firstPresetId : rotation.secondPresetId : null
    const days = Object.fromEntries(weekdays.map(day => [day, presetId ?? school.defaultDays[day]])) as DayAssignments
    change({ weekOverrides: { ...school.weekOverrides, [monday]: days } })
  }
  const addException = (event: FormEvent) => {
    event.preventDefault()
    if ([0, 6].includes(new Date(`${exceptionDate}T00:00:00Z`).getUTCDay())) return setError('토·일요일에는 시간표를 지정할 수 없습니다.')
    setError('')
    change({ dateOverrides: { ...school.dateOverrides, [exceptionDate]: exceptionPreset || null } })
  }
  return <div className="school-planner">
    <section><h2>요일 기본 시간표</h2><p className="muted">학교의 평소 월~금 시간표를 선택하세요.</p>
      <div className="planner-days">{weekdays.map((day, index) => <label key={day}>{weekdayNames[index]}요일<select aria-label={`${weekdayNames[index]}요일 기본 시간표`} value={school.defaultDays[day] ?? ''} onChange={event => change({ defaultDays: { ...school.defaultDays, [day]: event.target.value || null } })}>{options}</select></label>)}</div>
    </section>
    <section><h2>격주 반복</h2><p className="muted">기준 주의 월요일부터 학기 동안 두 시간표를 한 주씩 번갈아 적용합니다. 달이 바뀌어도 순서가 이어집니다.</p>
      <label className="setting-line">격주 사용<input type="checkbox" checked={!!school.rotation} disabled={presets.length < 2} onChange={event => change({ rotation: event.target.checked ? { weekStart: mondayKey(dateKey(new Date())), firstPresetId: presets[0].id, secondPresetId: presets[1].id } : undefined })} /></label>
      {presets.length < 2 && <p className="muted">이 학교에 시간표를 두 개 이상 만들면 사용할 수 있습니다.</p>}
      {school.rotation && <div className="planner-fields">
        <label>기준 주 시작일 (월요일)<input type="date" value={school.rotation.weekStart} onChange={event => { if (event.target.value) change({ rotation: { ...school.rotation!, weekStart: mondayKey(event.target.value) } }) }} /></label>
        <label>반복 종료일 (선택)<input type="date" min={school.rotation.weekStart} value={school.rotation.endDate ?? ''} onChange={event => change({ rotation: { ...school.rotation!, endDate: event.target.value || undefined } })} /></label>
        <label>기준 주<select aria-label="기준 주 시간표" value={school.rotation.firstPresetId} onChange={event => change({ rotation: { ...school.rotation!, firstPresetId: event.target.value } })}>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
        <label>다음 주<select aria-label="다음 주 시간표" value={school.rotation.secondPresetId} onChange={event => change({ rotation: { ...school.rotation!, secondPresetId: event.target.value } })}>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
      </div>}
    </section>
    <section><h2>특정 주 변경</h2><p className="muted">격주 규칙보다 우선합니다. 날짜를 선택하면 그 주 월요일로 맞춰집니다.</p>
      <form className="planner-add" onSubmit={addWeek}><label>변경할 주의 날짜<input type="date" required value={weekDate} onChange={event => setWeekDate(event.target.value)} /></label><button className="secondary" type="submit">주 추가</button></form>
      {Object.entries(school.weekOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([monday, days]) => <div className="plan-card" key={monday}>
        <div className="plan-card-heading"><strong>{monday} 시작 주</strong><button className="text-button danger" type="button" onClick={() => { const next = { ...school.weekOverrides }; delete next[monday]; change({ weekOverrides: next }) }}>삭제</button></div>
        <div className="planner-days">{weekdays.map((day, index) => <label key={day}>{weekdayNames[index]}요일<select aria-label={`${monday} ${weekdayNames[index]}요일 시간표`} value={days[day] ?? ''} onChange={event => change({ weekOverrides: { ...school.weekOverrides, [monday]: { ...days, [day]: event.target.value || null } } })}>{options}</select></label>)}</div>
      </div>)}
    </section>
    <section><h2>특정 날짜 변경</h2><p className="muted">하루만 다를 때 사용합니다. 모든 주차 규칙보다 우선합니다.</p>
      <form className="planner-add" onSubmit={addException}><label>날짜<input type="date" required value={exceptionDate} onChange={event => setExceptionDate(event.target.value)} /></label><label>시간표<select aria-label="예외 날짜 시간표" value={exceptionPreset} onChange={event => setExceptionPreset(event.target.value)}>{options}</select></label><button className="secondary" type="submit">날짜 추가</button></form>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="exception-list">{Object.entries(school.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><strong>{key}</strong><span>{presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.dateOverrides }; delete next[key]; change({ dateOverrides: next }) }}>삭제</button></div>)}</div>
    </section>
  </div>
}
