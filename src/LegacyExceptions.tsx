import { type SchedulePreset, type WeeklySet } from './types'

export default function LegacyExceptions({ set, presets, onChange }: {
  set: WeeklySet
  presets: SchedulePreset[]
  onChange: (set: WeeklySet) => void
}) {
  const exceptions = Object.keys(set.weekOverrides).length + Object.keys(set.dateOverrides).length
  if (!exceptions) return null
  return <div className="legacy-planner">
    <section><details className="legacy-exceptions"><summary>이전 미리보기에서 만든 예외 {exceptions}건</summary><p className="muted">이 예외는 이 주간 세트에서 계속 적용됩니다. 필요 없으면 삭제하세요.</p>
      {Object.keys(set.weekOverrides).sort().map(key => <div className="exception-row" key={key}><span>{key} 시작 주</span><button className="text-button danger" type="button" onClick={() => { const next = { ...set.weekOverrides }; delete next[key]; onChange({ ...set, weekOverrides: next }) }}>삭제</button></div>)}
      {Object.entries(set.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><span>{key} · {presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...set.dateOverrides }; delete next[key]; onChange({ ...set, dateOverrides: next }) }}>삭제</button></div>)}
    </details></section>
  </div>
}
