import { MultiSelectChecks } from "@/components/common/MultiSelectChecks";
import { workTypeById } from "@/lib/archive";
import {
  WORK_MEASURE_RESULTS,
  workPeopleOptions,
  workPeopleSelectOptions,
  type WorkOrderCreateDraft,
} from "@/lib/workOrders";
import type { SafetyData, WorkMeasure } from "@/types/safety";

interface Props {
  data: SafetyData | null;
  draft: WorkOrderCreateDraft;
  onChange: (next: WorkOrderCreateDraft | ((prev: WorkOrderCreateDraft) => WorkOrderCreateDraft)) => void;
}

export function WorkOrderSafetyForm({ data, draft, onChange }: Props) {
  const type = workTypeById(data, draft.typeId);
  const people = workPeopleOptions(data);
  const measures = draft.measures || [];
  const risks = type?.riskOptions || [];

  function patch(fields: Partial<WorkOrderCreateDraft>) {
    onChange((prev) => ({ ...prev, ...fields }));
  }
  function setRisk(name: string, checked: boolean) {
    onChange((prev) => {
      const next = new Set(prev.risks);
      if (checked) next.add(name); else next.delete(name);
      return { ...prev, risks: [...next] };
    });
  }
  function setMeasure(idx: number, field: "result" | "confirmer", value: string) {
    onChange((prev) => ({
      ...prev,
      measures: (prev.measures || []).map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    }));
  }
  function setMeasureFill(idx: number, key: string, value: string) {
    onChange((prev) => ({
      ...prev,
      measures: (prev.measures || []).map((row, i) => {
        if (i !== idx) return row;
        return { ...row, fills: { ...(row.fills || {}), [key]: value } };
      }),
    }));
  }

  const personOptions = () => (
    <>
      <option value="">请选择</option>
      {people.map((row) => (
        <option key={row.name} value={row.name}>{row.name}</option>
      ))}
    </>
  );

  return (
    <div className="work-order-form work-create-safety">
      <p className="work-form-legend">风险辨识</p>
      <div className="check-row">
        {risks.length
          ? risks.map((name) => (
            <label key={name}>
              <input type="checkbox" value={name} checked={draft.risks.includes(name)}
                onChange={(e) => setRisk(name, e.currentTarget.checked)} /> {name}
            </label>
          ))
          : <span className="meta">该类型未配置风险项</span>}
      </div>
      <textarea className="field" rows={2} placeholder="补充说明" value={draft.riskNote}
        onChange={(e) => patch({ riskNote: e.currentTarget.value })} />

      <p className="work-form-legend">安全措施</p>
      {measures.length ? (
        <div className="table-wrap">
          <table className="work-measure-grid">
            <thead><tr><th>序号</th><th>安全措施</th><th>是/否</th><th>确认人</th></tr></thead>
            <tbody>
              {measures.map((row: WorkMeasure, idx) => {
                const fillKeys = Object.keys(row.fills || {});
                return (
                  <tr key={`${row.name}-${idx}`}>
                    <td>{idx + 1}</td>
                    <td>
                      <div className="work-measure-name">{row.name}</div>
                      {fillKeys.length ? (
                        <div className="work-measure-fills">
                          {fillKeys.map((key) => (
                            <label key={key}>
                              {key}
                              <input className="field" value={String(row.fills?.[key] ?? "")}
                                onChange={(e) => setMeasureFill(idx, key, e.currentTarget.value)} />
                            </label>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <select className="field" value={row.result || ""}
                        onChange={(e) => setMeasure(idx, "result", e.currentTarget.value)}>
                        <option value="">—</option>
                        {WORK_MEASURE_RESULTS.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    </td>
                    <td>
                      <input className="field" value={row.confirmer || ""}
                        onChange={(e) => setMeasure(idx, "confirmer", e.currentTarget.value)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="meta">该类型未配置措施模板。</p>}

      <p className="work-form-legend">安全交底</p>
      <div className="work-info-grid work-brief-grid">
        <label>交底人
          <select className="field" value={draft.briefBy} onChange={(e) => patch({ briefBy: e.currentTarget.value })}>
            {personOptions()}
          </select>
        </label>
        <label>监护人
          <select className="field" value={draft.guardian} onChange={(e) => patch({ guardian: e.currentTarget.value })}>
            {personOptions()}
          </select>
        </label>
        <div className="span-all wo-people-field">
          <span className="wo-people-label">接受交底人</span>
          <MultiSelectChecks
            id="wo-create-briefed"
            value={draft.briefedTo}
            options={workPeopleSelectOptions(data)}
            placeholder="搜索并选择接受交底人"
            onChange={(briefedTo) => patch({ briefedTo })}
          />
        </div>
      </div>
    </div>
  );
}
