import { type SchedulePreset, type School } from './types'

export default function SchoolPlanner({ school, presets, onChange }: {
  school: School
  presets: SchedulePreset[]
  onChange: (school: School) => void
}) {
  const change = (next: Partial<School>) => onChange({ ...school, ...next })
  const exceptions = Object.keys(school.weekOverrides).length + Object.keys(school.dateOverrides).length
  const options = school.sets.map(set => <option key={set.id} value={set.id}>{set.name}</option>)
  return <div className="school-planner">
    <section><h2>현재 사용할 주간 세트</h2>
      <p className="muted">일정이 바뀌면 사용할 세트를 직접 선택하세요.</p>
      <label className="setting-line">주간 세트<select aria-label="현재 사용할 주간 세트" value={school.defaultSetId} onChange={event => change({ defaultSetId: event.target.value })}>{options}</select></label>
    </section>
    {exceptions > 0 && <section><details className="legacy-exceptions"><summary>이전 미리보기에서 만든 예외 {exceptions}건</summary><p className="muted">이 예외는 계속 적용됩니다. 필요 없으면 삭제하세요.</p>
      {Object.keys(school.weekOverrides).sort().map(key => <div className="exception-row" key={key}><span>{key} 시작 주</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.weekOverrides }; delete next[key]; change({ weekOverrides: next }) }}>삭제</button></div>)}
      {Object.entries(school.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><span>{key} · {presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.dateOverrides }; delete next[key]; change({ dateOverrides: next }) }}>삭제</button></div>)}
    </details></section>}
  </div>
}
