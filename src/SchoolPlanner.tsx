import { dateKey, mondayKey } from './planner'
import { weekdayNames, weekdays, type SchedulePreset, type School } from './types'

export default function SchoolPlanner({ school, presets, onChange }: {
  school: School
  presets: SchedulePreset[]
  onChange: (school: School) => void
}) {
  const options = <><option value="">수업 없음</option>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</>
  const change = (next: Partial<School>) => onChange({ ...school, ...next })
  const exceptions = Object.keys(school.weekOverrides).length + Object.keys(school.dateOverrides).length
  return <div className="school-planner">
    <section><h2>반복 시간표</h2>
      <label className="setting-line">적용 방식<select aria-label="시간표 적용 방식" value={school.rotation ? 'alternating' : 'weekly'} onChange={event => {
        if (event.target.value === 'weekly') return change({ rotation: undefined })
        const first = school.defaultDays.monday ?? presets[0]?.id
        const second = presets.find(preset => preset.id !== first)?.id ?? first
        if (first && second) change({ rotation: { weekStart: mondayKey(dateKey(new Date())), firstPresetId: first, secondPresetId: second } })
      }}><option value="weekly">매주 같은 요일 패턴</option><option value="alternating" disabled={presets.length < 2}>두 주 번갈아 반복</option></select></label>
      {school.rotation ? <>
        <p className="muted">기준 주부터 두 시간표가 한 주씩 번갈아 적용됩니다. 달이 바뀌어도 이어집니다.</p>
        <div className="planner-fields">
          <label>기준 주 월요일<input type="date" value={school.rotation.weekStart} onChange={event => { if (event.target.value) change({ rotation: { ...school.rotation!, weekStart: mondayKey(event.target.value) } }) }} /></label>
          <label>첫째 주<select aria-label="첫째 주 시간표" value={school.rotation.firstPresetId} onChange={event => change({ rotation: { ...school.rotation!, firstPresetId: event.target.value } })}>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
          <label>둘째 주<select aria-label="둘째 주 시간표" value={school.rotation.secondPresetId} onChange={event => change({ rotation: { ...school.rotation!, secondPresetId: event.target.value } })}>{presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
          {school.rotation.endDate && <label>반복 종료일<input type="date" min={school.rotation.weekStart} value={school.rotation.endDate} onChange={event => change({ rotation: { ...school.rotation!, endDate: event.target.value || undefined } })} /></label>}
        </div>
      </> : <>
        <p className="muted">요일마다 사용할 시간표를 고르세요.</p>
        <div className="planner-days">{weekdays.map((day, index) => <label key={day}>{weekdayNames[index]}요일<select aria-label={`${weekdayNames[index]}요일 시간표`} value={school.defaultDays[day] ?? ''} onChange={event => change({ defaultDays: { ...school.defaultDays, [day]: event.target.value || null } })}>{options}</select></label>)}</div>
      </>}
    </section>
    {exceptions > 0 && <section><details className="legacy-exceptions"><summary>이전 미리보기에서 만든 예외 {exceptions}건</summary><p className="muted">이 예외는 계속 적용됩니다. 필요 없으면 삭제하세요.</p>
      {Object.keys(school.weekOverrides).sort().map(key => <div className="exception-row" key={key}><span>{key} 시작 주</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.weekOverrides }; delete next[key]; change({ weekOverrides: next }) }}>삭제</button></div>)}
      {Object.entries(school.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><span>{key} · {presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.dateOverrides }; delete next[key]; change({ dateOverrides: next }) }}>삭제</button></div>)}
    </details></section>}
  </div>
}
