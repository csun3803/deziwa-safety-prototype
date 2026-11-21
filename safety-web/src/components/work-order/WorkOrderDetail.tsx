import { Link } from "@tanstack/react-router";
import { Fact } from "@/components/common/AlertFacts";
import { MultiSelectChecks } from "@/components/common/MultiSelectChecks";
import {
  firstPersonByRole,
  peopleByRole,
  workLevelLabel,
  workOrderPlace,
  workOrderTypeLabel,
  workTypeById,
  workTypeName,
} from "@/lib/archive";
import { workStatusTone } from "@/lib/format";
import {
  WORK_FLOW,
  WORK_MEASURE_RESULTS,
  formatBriefedTo,
  parseBriefedToNames,
  workExtras,
  workOrderActions,
  workOrderIsEditing,
  workOrderStepIndex,
  workTimelineSteps,
  workPeopleOptions,
  workPeopleSelectOptions,
  workPersonCertSuffix,
  type WorkOrderFormState,
} from "@/lib/workOrders";
import { WorkOrderForm } from "@/components/work-order/WorkOrderForm";
import { ProcessTimeline } from "@/components/common/ProcessTimeline";
import type { SafetyData, WorkOrder } from "@/types/safety";

interface Props {
  data: SafetyData | null;
  item: WorkOrder;
  tab: string;
  editing: boolean;
  form: WorkOrderFormState;
  onTabChange: (tab: string) => void;
  onFormChange: (form: WorkOrderFormState) => void;
  onAction: (act: string) => void;
  /** 就地修改当前工单（页面统一走 commit） */
  mutate: (fn: (target: WorkOrder) => void) => void;
}

/** app.js renderWorkOrderDetail + bindWorkOrderActions 的 React 版 */
export function WorkOrderDetail({
  data, item, tab, editing, form, onTabChange, onFormChange, onAction, mutate,
}: Props) {
  const type = workTypeById(data, item.typeId);
  const extras = workExtras(type);
  const step = workOrderStepIndex(item);
  const timelineSteps = workTimelineSteps(data, item);
  const measures = item.measures || [];
  const canBody = workOrderIsEditing(item, editing);
  const actions = workOrderActions(data, item, editing);
  const people = workPeopleOptions(data);
  const personSelectOptions = () => people.map((row) => (
    <option key={row.name} value={row.name}>{row.name}</option>
  ));
  const logCount = timelineSteps.length;
  const gasChecks = (item.gasChecks || []) as Array<Record<string, unknown>>;
  const gasEditable = !!(extras.gas && (canBody || item.status === "作业中"));
  const showGas = !!(extras.gas || gasChecks.length);
  const place = workOrderPlace(data, item);
  const placeText = item.plant && place && place !== "—" ? `${item.plant} · ${place}` : (item.plant || place || "");
  const timeText = [item.start, item.end].filter(Boolean).join(" — ");
  const acceptText = item.acceptedAt ? `${item.acceptedAt}${item.acceptor ? ` · ${item.acceptor}` : ""}` : "";
  const supervisor = firstPersonByRole(item, "作业负责人");
  const workers = peopleByRole(item, "作业人").join("、");
  const hotWorkers = peopleByRole(item, "动火人")
    .map((name) => `${name}${workPersonCertSuffix(data, name, ["特种作业资格证", "动火作业证"])}`)
    .join("、");

  function setRisk(name: string, checked: boolean) {
    mutate((target) => {
      const next = new Set(target.risks || []);
      if (checked) next.add(name); else next.delete(name);
      target.risks = [...next];
    });
  }
  function setMeasure(idx: number, field: "result" | "confirmer", value: string) {
    mutate((target) => { if (target.measures?.[idx]) target.measures[idx][field] = value; });
  }
  function setMeasureFill(idx: number, key: string, value: string) {
    mutate((target) => {
      const row = target.measures?.[idx];
      if (!row) return;
      row.fills = row.fills || {};
      row.fills[key] = value;
    });
  }
  function setGas(idx: number, key: string, value: string) {
    mutate((target) => {
      const rows = (target.gasChecks || []) as Array<Record<string, unknown>>;
      if (rows[idx]) rows[idx][key] = value;
    });
  }
  function addGas() {
    mutate((target) => {
      const rows = (target.gasChecks || []) as Array<Record<string, unknown>>;
      rows.push({ time: `${new Date().toISOString().slice(0, 10)} ${String(new Date().getHours()).padStart(2, "0")}:${String(new Date().getMinutes()).padStart(2, "0")}`, lel: "", sampler: data?.operator?.name || "" });
    });
  }
  function delGas(idx: number) {
    mutate((target) => { (target.gasChecks || []).splice(idx, 1); });
  }

  return (
    <>
      <div className="detail-head work-order-detail-head">
        <div className="detail-head-main">
          <div className="work-order-title-row">
            <h2>{item.id} · {workOrderTypeLabel(data, item)}</h2>
            <span className={`dot ${workStatusTone(item.status)}`}>{item.status}</span>
          </div>
          <p className="meta">{place} · {item.start || ""}–{String(item.end || "").slice(-5)}</p>
        </div>
        {actions.length ? (
          <div className="detail-head-side work-order-head-side">
            <div className="work-order-actions" role="toolbar" aria-label="工单操作">
              {actions.map(([act, label, primary]) => (
                <button key={act} type="button" className={`btn${primary ? " btn-primary" : ""}`}
                  data-work-act={act} onClick={() => onAction(act)}>{label}</button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <ol className="steps">
        {WORK_FLOW.map((name, index) => (
          <li key={name} className={step < 0 ? "" : index < step ? "is-done" : index === step ? "is-now" : ""}>{name}</li>
        ))}
      </ol>

      <div className="detail-tabs" role="tablist">
        <button type="button" className={`detail-tab${tab === "info" ? " is-on" : ""}`} role="tab"
          aria-selected={tab === "info"} data-work-detail-tab="info" onClick={() => onTabChange("info")}>基本信息</button>
        <button type="button" className={`detail-tab${tab === "safety" ? " is-on" : ""}`} role="tab"
          aria-selected={tab === "safety"} data-work-detail-tab="safety" onClick={() => onTabChange("safety")}>风险措施</button>
        <button type="button" className={`detail-tab${tab === "log" ? " is-on" : ""}`} role="tab"
          aria-selected={tab === "log"} data-work-detail-tab="log" onClick={() => onTabChange("log")}>
          时间线{logCount ? <span className="detail-tab-count">{logCount}</span> : null}
        </button>
      </div>

      <div className="detail-tab-panel work-order-detail-panels">
        <div data-work-panel="info" hidden={tab !== "info"}>
          <div className="white-card flush">
            <h3>工单信息</h3>
            {canBody ? (
              <WorkOrderForm data={data} item={item} form={form} onChange={onFormChange} />
            ) : (
              <div className="alert-facts">
                <Fact label="作业类型">
                  <Link className="text-link" to="/$tab/$page" params={{ tab: "t7", page: "work-types" }} search={{ id: item.typeId || "" }}>
                    {workTypeName(data, item.typeId)}
                  </Link>
                </Fact>
                <Fact label="作业等级">{workLevelLabel(item.level) || "—"}</Fact>
                <Fact label="作业区域">{placeText || "—"}</Fact>
                <Fact label="申请单位">{item.applyOrg || "—"}</Fact>
                <Fact label="申请人">{item.applicant || "—"}</Fact>
                <Fact label="作业时间">{timeText || "—"}</Fact>
                <Fact label="作业负责人">{supervisor || item.applicant || "—"}</Fact>
                <Fact label="作业人">{workers || "—"}</Fact>
                {hotWorkers ? <Fact label="动火人" wide>{hotWorkers}</Fact> : null}
                {extras.hotWorker || item.hotSpot ? <Fact label="动火设施/部位" wide>{item.hotSpot || "—"}</Fact> : null}
                {extras.heightRequired || item.height ? <Fact label="作业高度">{item.height || "—"}</Fact> : null}
                {acceptText ? <Fact label="完工验收">{acceptText}</Fact> : null}
                <Fact label="作业内容" wide>{item.content || "—"}</Fact>
              </div>
            )}
          </div>
        </div>

        <div data-work-panel="safety" hidden={tab !== "safety"}>
          <div className="white-card">
            <h3>风险辨识</h3>
            <div className="check-row">
              {(type?.riskOptions || []).length
                ? (type?.riskOptions || []).map((name) => (
                  <label key={name}>
                    <input type="checkbox" data-risk value={name}
                      checked={(item.risks || []).includes(name)} disabled={!canBody}
                      onChange={(e) => setRisk(name, e.currentTarget.checked)} /> {name}
                  </label>
                ))
                : <span className="meta">该类型未配置风险项</span>}
            </div>
            {canBody
              ? <textarea className="field" data-risk-note rows={2} placeholder="补充说明"
                  value={item.riskNote || ""} onChange={(e) => mutate((t) => { t.riskNote = e.currentTarget.value; })} />
              : (item.riskNote ? <p className="meta">{item.riskNote}</p> : null)}
          </div>

          <div className="white-card">
            <h3>安全措施</h3>
            {measures.length ? (
              <div className="table-wrap">
                <table className="work-measure-grid">
                  <thead><tr><th>序号</th><th>安全措施</th><th>是/否</th><th>确认人</th></tr></thead>
                  <tbody>
                    {measures.map((row, idx) => {
                      const fillKeys = Object.keys(row.fills || {});
                      return (
                        <tr key={`${row.name}-${idx}`}>
                          <td>{idx + 1}</td>
                          <td>
                            <div className="work-measure-name">{row.name}</div>
                            {fillKeys.length ? (
                              <div className="work-measure-fills">
                                {fillKeys.map((key) => (canBody
                                  ? (
                                    <label key={key}>
                                      {key}
                                      <input className="field" data-measure-fill={idx} data-fill={key}
                                        value={String(row.fills?.[key] ?? "")}
                                        onChange={(e) => setMeasureFill(idx, key, e.currentTarget.value)} />
                                    </label>
                                  )
                                  : (row.fills?.[key] ? <span key={key} className="meta">{key} {String(row.fills[key])}</span> : null)))}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            {canBody
                              ? (
                                <select className="field" data-measure-result={idx} value={row.result || ""}
                                  onChange={(e) => setMeasure(idx, "result", e.currentTarget.value)}>
                                  <option value="">—</option>
                                  {WORK_MEASURE_RESULTS.map((name) => <option key={name} value={name}>{name}</option>)}
                                </select>
                              )
                              : <span className={`dot ${workStatusTone(row.result)}`}>{row.result || "—"}</span>}
                          </td>
                          <td>
                            {canBody
                              ? <input className="field" data-measure-confirmer={idx} value={row.confirmer || ""}
                                  onChange={(e) => setMeasure(idx, "confirmer", e.currentTarget.value)} />
                              : (row.confirmer || "—")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="meta">该类型未配置措施模板。</p>}
          </div>

          {showGas ? (
            <div className="white-card">
              <div className="zone-admission-toolbar">
                <h3>气体分析</h3>
                {gasEditable ? <button type="button" className="btn btn-sm btn-primary" data-gas-add onClick={addGas}>新增</button> : null}
              </div>
              <p className="meta">{`${item.gasStandard || extras.gasStandard || ""}${extras.gasHint ? ` · ${extras.gasHint}` : ""}`}</p>
              <div className="table-wrap">
                <table className="work-gas-grid">
                  <thead><tr>
                    <th>分析时间</th><th>%LEL</th><th>采样人</th>
                    {gasEditable ? <th>操作</th> : null}
                  </tr></thead>
                  <tbody>
                    {gasChecks.length ? gasChecks.map((row, idx) => (gasEditable ? (
                      <tr key={idx}>
                        <td><input className="field" data-gas-time={idx} value={String(row.time || "")} autoComplete="off"
                          onChange={(e) => setGas(idx, "time", e.currentTarget.value)} /></td>
                        <td><input className="field" data-gas-lel={idx} value={String(row.lel ?? "")} inputMode="decimal" autoComplete="off"
                          onChange={(e) => setGas(idx, "lel", e.currentTarget.value)} /></td>
                        <td>
                          <select className="field" data-gas-sampler={idx} value={String(row.sampler || "")}
                            onChange={(e) => setGas(idx, "sampler", e.currentTarget.value)}>
                            <option value="">请选择</option>
                            {people.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                          </select>
                        </td>
                        <td className="td-act">
                          <button type="button" className="btn btn-ghost btn-sm" data-gas-del={idx} onClick={() => delGas(idx)}>删除</button>
                        </td>
                      </tr>
                    ) : (
                      <tr key={idx}><td>{String(row.time || "")}</td><td>{String(row.lel ?? "")}</td><td>{String(row.sampler || "")}</td></tr>
                    ))) : (
                      <tr><td colSpan={gasEditable ? 4 : 3} className="meta">{gasEditable ? "尚未录入，请点击「新增」。" : "尚未录入"}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="white-card">
            <h3>安全交底</h3>
            {canBody ? (
              <div className="work-info-grid work-brief-grid">
                <label>交底人
                  <select className="field" data-field="briefBy" value={item.briefBy || ""}
                    onChange={(e) => mutate((t) => { t.briefBy = e.currentTarget.value; })}>
                    {personSelectOptions()}
                  </select>
                </label>
                <label>监护人
                  <select className="field" data-field="guardian" value={item.guardian || ""}
                    onChange={(e) => mutate((t) => { t.guardian = e.currentTarget.value; })}>
                    {personSelectOptions()}
                  </select>
                </label>
                <div className="span-all wo-people-field">
                  <span className="wo-people-label">接受交底人</span>
                  <MultiSelectChecks
                    id="wo-briefed-select"
                    value={parseBriefedToNames(item.briefedTo)}
                    options={workPeopleSelectOptions(data)}
                    placeholder="搜索并选择接受交底人"
                    onChange={(names) => mutate((t) => { t.briefedTo = formatBriefedTo(names); })}
                  />
                </div>
              </div>
            ) : (
              <div className="alert-facts">
                <Fact label="交底人">{item.briefBy || "—"}</Fact>
                <Fact label="监护人">{item.guardian || "—"}</Fact>
                <Fact label="接受交底人" wide>{String(item.briefedTo || "—")}</Fact>
              </div>
            )}
          </div>
        </div>

        <div data-work-panel="log" hidden={tab !== "log"}>
          <div className="white-card flush">
            <ProcessTimeline
              rows={timelineSteps.map((row) => ({
                time: row.time,
                title: row.name,
                detail: [row.actor, row.note].filter(Boolean).join(" · "),
                state: row.state,
              }))}
              empty="暂无流转阶段。"
            />
          </div>
        </div>
      </div>
    </>
  );
}
