import { type SchedulePreset, type School } from './types'

export default function SchoolPlanner({ school, presets, onChange }: {
  school: School
  presets: SchedulePreset[]
  onChange: (school: School) => void
}) {
  const change = (next: Partial<School>) => onChange({ ...school, ...next })
  const exceptions = Object.keys(school.weekOverrides).length + Object.keys(school.dateOverrides).length
  if (!exceptions) return null
  return <div className="school-planner">
    <section><details className="legacy-exceptions"><summary>이전 미리보기에서 만든 예외 {exceptions}건</summary><p className="muted">이 예외는 계속 적용됩니다. 필요 없으면 삭제하세요.</p>
      {Object.keys(school.weekOverrides).sort().map(key => <div className="exception-row" key={key}><span>{key} 시작 주</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.weekOverrides }; delete next[key]; change({ weekOverrides: next }) }}>삭제</button></div>)}
      {Object.entries(school.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><span>{key} · {presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.dateOverrides }; delete next[key]; change({ dateOverrides: next }) }}>삭제</button></div>)}
    </details></section>
  </div>
}
