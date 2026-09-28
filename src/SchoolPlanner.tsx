import { dateKey, mondayKey } from './planner'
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
    <section><h2>주간 세트 적용</h2>
      <label className="setting-line">적용 방식<select aria-label="시간표 적용 방식" value={school.rotation ? 'alternating' : 'weekly'} onChange={event => {
        if (event.target.value === 'weekly') return change({ rotation: undefined })
        const first = school.defaultSetId
        const second = school.sets.find(set => set.id !== first)?.id
        if (second) change({ rotation: { weekStart: mondayKey(dateKey(new Date())), firstSetId: first, secondSetId: second } })
      }}><option value="weekly">매주 같은 세트</option><option value="alternating" disabled={school.sets.length < 2}>두 주 번갈아 반복</option></select></label>
      {school.rotation ? <>
        <p className="muted">기준 주부터 두 주간 세트가 번갈아 적용됩니다. 달이 바뀌어도 이어집니다.</p>
        <div className="planner-fields">
          <label>기준 주 월요일<input type="date" value={school.rotation.weekStart} onChange={event => { if (event.target.value) change({ rotation: { ...school.rotation!, weekStart: mondayKey(event.target.value) } }) }} /></label>
          <label>첫째 주 세트<select aria-label="첫째 주 세트" value={school.rotation.firstSetId} onChange={event => change({ rotation: { ...school.rotation!, firstSetId: event.target.value } })}>{options}</select></label>
          <label>둘째 주 세트<select aria-label="둘째 주 세트" value={school.rotation.secondSetId} onChange={event => change({ rotation: { ...school.rotation!, secondSetId: event.target.value } })}>{options}</select></label>
          {school.rotation.endDate && <label>반복 종료일<input type="date" min={school.rotation.weekStart} value={school.rotation.endDate} onChange={event => change({ rotation: { ...school.rotation!, endDate: event.target.value || undefined } })} /></label>}
        </div>
      </> : <label className="setting-line">사용할 주간 세트<select aria-label="사용할 주간 세트" value={school.defaultSetId} onChange={event => change({ defaultSetId: event.target.value })}>{options}</select></label>}
    </section>
    {exceptions > 0 && <section><details className="legacy-exceptions"><summary>이전 미리보기에서 만든 예외 {exceptions}건</summary><p className="muted">이 예외는 계속 적용됩니다. 필요 없으면 삭제하세요.</p>
      {Object.keys(school.weekOverrides).sort().map(key => <div className="exception-row" key={key}><span>{key} 시작 주</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.weekOverrides }; delete next[key]; change({ weekOverrides: next }) }}>삭제</button></div>)}
      {Object.entries(school.dateOverrides).sort(([a], [b]) => a.localeCompare(b)).map(([key, id]) => <div className="exception-row" key={key}><span>{key} · {presets.find(preset => preset.id === id)?.name ?? '수업 없음'}</span><button className="text-button danger" type="button" onClick={() => { const next = { ...school.dateOverrides }; delete next[key]; change({ dateOverrides: next }) }}>삭제</button></div>)}
    </details></section>}
  </div>
}
