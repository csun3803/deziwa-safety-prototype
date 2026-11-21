import { useEffect, useState } from "react";
import { ConfigTags } from "@/components/common/CheckGroup";
import { Modal } from "@/components/common/Modal";
import { MultiSelectChecks } from "@/components/common/MultiSelectChecks";
import { WorkCfgTable } from "@/components/common/WorkCfgTable";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  WORK_TICKET_ROLES,
  workApprovalRoleOptions,
  workLevelLabel,
  workSuppressableEventTypes,
  workTypeAllowedLevels,
  workTypeApprovalChain,
  workTypeLevelsText,
} from "@/lib/configCenter";
import { workStatusTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";
import type { WorkType } from "@/types/safety";

interface WorkTypeDraft {
  name: string;
  enabled: boolean;
  levels: number[];
  zoneIds: string[];
  suppressEventTypes: string[];
}

type RowKind = "qual" | "measure" | "risk" | "approval";
type Dialog = { kind: RowKind; idx: number | null } | null;

function makeDraft(item: WorkType): WorkTypeDraft {
  return {
    name: item.name || "",
    enabled: item.enabled !== false,
    levels: Array.isArray(item.levels) && item.levels.length ? item.levels.map(Number) : [item.level ?? 2],
    zoneIds: [...(item.zoneIds || [])],
    suppressEventTypes: [...(item.suppressEventTypes || [])],
  };
}

/** t7/work-types 作业配置 —— 对应 app.js renderWorkTypesConfig，改为三页签受控表单 + commit */
export function WorkTypesPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const all = data?.workTypes ?? [];
  const focusFromSearch = search.id ?? search.focus ?? "";
  const [focus, setFocus] = useState<string>(focusFromSearch);
  const [tab, setTab] = useState<string>("basic");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<WorkTypeDraft | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogForm, setDialogForm] = useState<Record<string, string>>({});
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    if (focusFromSearch) setFocus(focusFromSearch);
  }, [focusFromSearch]);

  const item = all.find((row) => row.id === focus) || all[0];
  const zones = data?.zones ?? [];
  const zoneOptions = zones.map((zone) => ({ value: zone.id, label: zone.name }));
  const suppressOptions = workSuppressableEventTypes(data).map((et) => ({ value: et.name, label: `${et.name} · ${et.source || ""}` }));
  const allowed = item ? workTypeAllowedLevels(item) : [1, 2, 3];

  function patchDraft<K extends keyof WorkTypeDraft>(key: K, value: WorkTypeDraft[K]) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function startEdit() {
    if (!item) return;
    setDraft(makeDraft(item));
    setEditing(true);
  }

  function save() {
    if (!item || !draft) return;
    const typeId = item.id;
    commit((next) => {
      const target = next.workTypes?.find((row) => row.id === typeId);
      if (!target) return;
      target.name = draft.name || target.name;
      target.enabled = draft.enabled;
      target.levels = draft.levels.length ? draft.levels : workTypeAllowedLevels(target);
      target.level = target.levels[0] ?? target.level ?? 2;
      target.zoneIds = draft.zoneIds;
      target.suppressEventTypes = draft.suppressEventTypes;
    });
    setEditing(false);
    setDraft(null);
  }

  function mutateItem(mutator: (target: WorkType) => void) {
    if (!item) return;
    const typeId = item.id;
    commit((next) => {
      const target = next.workTypes?.find((row) => row.id === typeId);
      if (target) mutator(target);
    });
  }

  function deleteRow(kind: RowKind, idx: number) {
    mutateItem((target) => {
      if (kind === "qual") target.quals = (target.quals || []).filter((_, i) => i !== idx);
      else if (kind === "measure") target.measures = (target.measures || []).filter((_, i) => i !== idx);
      else if (kind === "risk") target.riskOptions = (target.riskOptions || []).filter((_, i) => i !== idx);
      else target.approval = workTypeApprovalChain(target).filter((_, i) => i !== idx);
    });
  }

  function moveApproval(idx: number, delta: number) {
    mutateItem((target) => {
      const chain = [...workTypeApprovalChain(target)];
      const to = idx + delta;
      if (to < 0 || to >= chain.length) return;
      [chain[idx], chain[to]] = [chain[to], chain[idx]];
      target.approval = chain;
    });
  }

  function openRow(kind: RowKind, idx: number | null) {
    if (!item) return;
    const initial: Record<string, string> = {};
    if (kind === "qual") {
      const row = idx == null ? { role: "作业人", cert: "", required: true } : (item.quals || [])[idx];
      initial["wt-role"] = row?.role || "作业人";
      initial["wt-cert"] = row?.cert || "";
      initial["wt-req"] = row?.required === false ? "0" : "1";
    } else if (kind === "measure") {
      const row = idx == null ? { name: "", fills: [] } : (item.measures || [])[idx];
      initial["wt-m-name"] = row?.name || "";
      initial["wt-m-fills"] = (row?.fills || []).join("，");
    } else if (kind === "risk") {
      initial["wt-risk"] = idx == null ? "" : (item.riskOptions || [])[idx] || "";
    } else {
      const roles = workApprovalRoleOptions(data);
      const row = idx == null ? { step: "", role: roles[0] || "" } : workTypeApprovalChain(item)[idx];
      initial["wf-step"] = row?.step || "";
      initial["wf-role"] = row?.role || roles[0] || "";
    }
    setDialogForm(initial);
    setDialogError("");
    setDialog({ kind, idx });
  }

  function confirmDialog(): boolean {
    if (!dialog || !item) return false;
    const { kind, idx } = dialog;
    if (kind === "qual") {
      const role = dialogForm["wt-role"] || "";
      if (!role) { setDialogError("请选择角色。"); return false; }
      const row = { role, cert: (dialogForm["wt-cert"] || "").trim(), required: dialogForm["wt-req"] !== "0" };
      mutateItem((target) => {
        const rows = [...(target.quals || [])];
        if (idx == null) rows.push(row); else rows[idx] = row;
        target.quals = rows;
      });
    } else if (kind === "measure") {
      const name = (dialogForm["wt-m-name"] || "").trim();
      if (!name) { setDialogError("请填写措施内容。"); return false; }
      const fills = (dialogForm["wt-m-fills"] || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      mutateItem((target) => {
        const rows = [...(target.measures || [])];
        if (idx == null) rows.push({ name, fills }); else rows[idx] = { name, fills };
        target.measures = rows;
      });
    } else if (kind === "risk") {
      const name = (dialogForm["wt-risk"] || "").trim();
      if (!name) { setDialogError("请填写风险项。"); return false; }
      mutateItem((target) => {
        const rows = [...(target.riskOptions || [])];
        if (idx == null) rows.push(name); else rows[idx] = name;
        target.riskOptions = rows;
      });
    } else {
      const step = (dialogForm["wf-step"] || "").trim();
      if (!step) { setDialogError("请填写步骤。"); return false; }
      const row = { step, role: dialogForm["wf-role"] || "" };
      mutateItem((target) => {
        const rows = [...workTypeApprovalChain(target)];
        if (idx == null) rows.push(row); else rows[idx] = row;
        target.approval = rows;
      });
    }
    return true;
  }

  function setForm(key: string, value: string) {
    setDialogForm((prev) => ({ ...prev, [key]: value }));
  }

  const quals = item?.quals || [];
  const measures = item?.measures || [];
  const risks = item?.riskOptions || [];
  const approvals = item ? workTypeApprovalChain(item) : [];
  const zoneNames = (item?.zoneIds || []).map((id) => zones.find((zone) => zone.id === id)?.name).filter(Boolean) as string[];
  const roles = workApprovalRoleOptions(data);

  const dialogTitle = (() => {
    if (!dialog) return "";
    const isNew = dialog.idx == null;
    switch (dialog.kind) {
      case "qual": return isNew ? "新增资格" : "编辑资格";
      case "measure": return isNew ? "新增安全措施" : "编辑安全措施";
      case "risk": return isNew ? "新增风险项" : "编辑风险项";
      case "approval": return isNew ? "新增审批节点" : "编辑审批节点";
    }
  })();

  return (
    <main className="main" id="main">
      <div className="alert-layout">
        <aside className="alert-list-panel config-list-panel">
          <div className="sys-panel-head"><span className="sys-panel-title">作业配置</span></div>
          <div className="sys-panel-body">
            {!ready ? <p className="meta">数据加载中…</p> : all.length ? all.map((row) => (
              <button
                key={row.id}
                type="button"
                className={`alert-card${row.id === item?.id ? " is-on" : ""}`}
                data-id={row.id}
                onClick={() => { setFocus(row.id); setTab("basic"); setEditing(false); setDraft(null); }}
              >
                <div className="row">
                  <strong>{row.name}</strong>
                  <span className={`dot ${workStatusTone(row.enabled ? "启用" : "停用")}`}>{row.enabled ? "启用" : "停用"}</span>
                </div>
                <p className="meta">{row.code} · {workTypeLevelsText(row)}</p>
              </button>
            )) : <p className="meta">暂无作业配置。</p>}
          </div>
        </aside>
        <section className="alert-detail">
          {!item ? null : (
            <>
              <div className="detail-head">
                <div className="detail-head-main">
                  <div className="work-order-title-row">
                    <h2>{item.name}</h2>
                    <span className={`lvl lvl-${item.level || 2}`}>{workTypeLevelsText(item)}</span>
                  </div>
                </div>
                <div className="detail-head-side">
                  <div className="work-order-actions" role="toolbar">
                    {editing && draft ? (
                      <>
                        <button type="button" className="btn" data-wt-cancel onClick={() => { setEditing(false); setDraft(null); }}>取消</button>
                        <button type="button" className="btn btn-primary" data-wt-save onClick={save}>保存</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-primary" data-wt-edit onClick={startEdit}>编辑</button>
                    )}
                  </div>
                </div>
              </div>

              <div className="detail-tabs work-type-detail-tabs" role="tablist">
                <button type="button" className={`detail-tab${tab === "basic" ? " is-on" : ""}`} data-wt-tab="basic" onClick={() => setTab("basic")}>基础与资格</button>
                <button type="button" className={`detail-tab${tab === "measure" ? " is-on" : ""}`} data-wt-tab="measure" onClick={() => setTab("measure")}>安全措施</button>
                <button type="button" className={`detail-tab${tab === "flow" ? " is-on" : ""}`} data-wt-tab="flow" onClick={() => setTab("flow")}>审批</button>
              </div>

              <div className="work-type-detail-panels">
                <div data-wt-panel="basic" hidden={tab !== "basic"}>
                  <div className="white-card">
                    {editing && draft ? (
                      <>
                        <p className="work-form-legend">基础</p>
                        <div className="form-fields">
                          <label>名称<input className="field" name="name" value={draft.name} onChange={(e) => patchDraft("name", e.target.value)} /></label>
                          <label>状态
                            <select className="field" name="enabled" value={draft.enabled ? "启用" : "停用"} onChange={(e) => patchDraft("enabled", e.target.value === "启用")}>
                              <option>启用</option><option>停用</option>
                            </select>
                          </label>
                          <label className="span-2">允许等级
                            <span className="check-row">
                              {allowed.map((level) => (
                                <label key={level}>
                                  <input
                                    type="checkbox"
                                    name="wlevel"
                                    value={level}
                                    checked={draft.levels.includes(level)}
                                    onChange={(e) => patchDraft("levels", e.target.checked
                                      ? [...draft.levels, level]
                                      : draft.levels.filter((n) => n !== level))}
                                  />
                                  {workLevelLabel(level)}
                                </label>
                              ))}
                            </span>
                          </label>
                          <div className="span-2 wo-people-field">
                            <span className="wo-people-label">重点监管区域</span>
                            <div id="wt-zone-select">
                              <MultiSelectChecks value={draft.zoneIds} options={zoneOptions} onChange={(next) => patchDraft("zoneIds", next)} placeholder="搜索并选择区域" notFound="无匹配区域" />
                            </div>
                          </div>
                          <div className="span-2 wo-people-field">
                            <span className="wo-people-label">有效票期间抑制的告警</span>
                            <p className="meta">工单已签发且在时间窗内时，所选类型不进告警中心；识别复核仍留痕。定位闯入还需人员在票上。</p>
                            <div id="wt-suppress-select">
                              <MultiSelectChecks value={draft.suppressEventTypes} options={suppressOptions} onChange={(next) => patchDraft("suppressEventTypes", next)} placeholder="搜索并选择告警类型" notFound="无匹配类型" />
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="alert-facts">
                          <div className="alert-fact"><span className="alert-fact-k">状态</span><span className="alert-fact-v"><span className={`dot ${workStatusTone(item.enabled ? "启用" : "停用")}`}>{item.enabled ? "启用" : "停用"}</span></span></div>
                          <div className="alert-fact"><span className="alert-fact-k">允许等级</span><span className="alert-fact-v">{workTypeLevelsText(item)}</span></div>
                        </div>
                        <p className="work-form-legend">重点监管区域</p>
                        <ConfigTags names={zoneNames} />
                        <p className="work-form-legend">有效票期间抑制的告警</p>
                        <ConfigTags names={item.suppressEventTypes} />
                      </>
                    )}
                  </div>
                  <WorkCfgTable title="人员与资格" headers={["角色", "证照", "必持"]} editing={editing} onAdd={() => openRow("qual", null)} addAttr="data-qual-add">
                    {quals.length ? quals.map((row, idx) => (
                      <tr key={idx}>
                        <td>{row.role}</td>
                        <td>{row.cert || "—"}</td>
                        <td>{row.required === false ? "否" : "是"}</td>
                        {editing ? (
                          <td className="table-actions">
                            <button type="button" className="btn btn-sm" data-qual-edit data-idx={idx} onClick={() => openRow("qual", idx)}>编辑</button>
                            <button type="button" className="btn btn-sm btn-ghost" data-qual-del data-idx={idx} onClick={() => deleteRow("qual", idx)}>删除</button>
                          </td>
                        ) : null}
                      </tr>
                    )) : <tr><td colSpan={editing ? 4 : 3} className="meta">未配置资格</td></tr>}
                  </WorkCfgTable>
                </div>

                <div data-wt-panel="measure" hidden={tab !== "measure"}>
                  <WorkCfgTable title="安全措施" headers={["措施"]} editing={editing} onAdd={() => openRow("measure", null)} addAttr="data-measure-add">
                    {measures.length ? measures.map((row, idx) => (
                      <tr key={idx}>
                        <td>{row.name}{(row.fills || []).length ? <div className="meta">填空：{row.fills!.join("、")}</div> : null}</td>
                        {editing ? (
                          <td className="table-actions">
                            <button type="button" className="btn btn-sm" data-measure-edit data-idx={idx} onClick={() => openRow("measure", idx)}>编辑</button>
                            <button type="button" className="btn btn-sm btn-ghost" data-measure-del data-idx={idx} onClick={() => deleteRow("measure", idx)}>删除</button>
                          </td>
                        ) : null}
                      </tr>
                    )) : <tr><td colSpan={editing ? 2 : 1} className="meta">未配置措施</td></tr>}
                  </WorkCfgTable>
                  <WorkCfgTable title="风险辨识选项" headers={["风险"]} editing={editing} onAdd={() => openRow("risk", null)} addAttr="data-risk-add">
                    {risks.length ? risks.map((name, idx) => (
                      <tr key={idx}>
                        <td>{name}</td>
                        {editing ? (
                          <td className="table-actions">
                            <button type="button" className="btn btn-sm" data-risk-edit data-idx={idx} onClick={() => openRow("risk", idx)}>编辑</button>
                            <button type="button" className="btn btn-sm btn-ghost" data-risk-del data-idx={idx} onClick={() => deleteRow("risk", idx)}>删除</button>
                          </td>
                        ) : null}
                      </tr>
                    )) : <tr><td colSpan={editing ? 2 : 1} className="meta">未配置风险项</td></tr>}
                  </WorkCfgTable>
                </div>

                <div data-wt-panel="flow" hidden={tab !== "flow"}>
                  <WorkCfgTable title="审批节点" headers={["序号", "步骤", "岗位"]} editing={editing} onAdd={() => openRow("approval", null)} addAttr="data-approval-add">
                    {approvals.length ? approvals.map((row, idx) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>{row.step}</td>
                        <td>{row.role || "—"}</td>
                        {editing ? (
                          <td className="table-actions">
                            <button type="button" className="btn btn-sm" data-approval-up data-idx={idx} disabled={idx === 0} onClick={() => moveApproval(idx, -1)}>上移</button>
                            <button type="button" className="btn btn-sm" data-approval-down data-idx={idx} disabled={idx >= approvals.length - 1} onClick={() => moveApproval(idx, 1)}>下移</button>
                            <button type="button" className="btn btn-sm" data-approval-edit data-idx={idx} onClick={() => openRow("approval", idx)}>编辑</button>
                            <button type="button" className="btn btn-sm btn-ghost" data-approval-del data-idx={idx} onClick={() => deleteRow("approval", idx)}>删除</button>
                          </td>
                        ) : null}
                      </tr>
                    )) : <tr><td colSpan={editing ? 4 : 3} className="meta">未配置审批节点</td></tr>}
                  </WorkCfgTable>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {dialog ? (
        <Modal title={dialogTitle} error={dialogError} onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          {dialog.kind === "qual" ? (
            <div className="form-fields">
              <label>角色
                <select className="field" id="wt-role" value={dialogForm["wt-role"] || ""} onChange={(e) => setForm("wt-role", e.target.value)}>
                  {WORK_TICKET_ROLES.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>证照<input className="field" id="wt-cert" value={dialogForm["wt-cert"] || ""} onChange={(e) => setForm("wt-cert", e.target.value)} /></label>
              <label className="span-2 check-inline">必持
                <span><input type="checkbox" id="wt-req" checked={dialogForm["wt-req"] !== "0"} onChange={(e) => setForm("wt-req", e.target.checked ? "1" : "0")} /> 提交时校验资格</span>
              </label>
            </div>
          ) : null}
          {dialog.kind === "measure" ? (
            <div className="form-fields">
              <label className="span-2">措施内容<textarea className="field" id="wt-m-name" rows={3} value={dialogForm["wt-m-name"] || ""} onChange={(e) => setForm("wt-m-name", e.target.value)} /></label>
              <label className="span-2">填空项（逗号分隔）<input className="field" id="wt-m-fills" placeholder="如 盲板块数，灭火器个数" value={dialogForm["wt-m-fills"] || ""} onChange={(e) => setForm("wt-m-fills", e.target.value)} /></label>
            </div>
          ) : null}
          {dialog.kind === "risk" ? (
            <label className="modal-field">风险辨识<input className="field" id="wt-risk" value={dialogForm["wt-risk"] || ""} onChange={(e) => setForm("wt-risk", e.target.value)} /></label>
          ) : null}
          {dialog.kind === "approval" ? (
            <div className="form-fields">
              <label>步骤<input className="field" id="wf-step" placeholder="如 作业单位意见" value={dialogForm["wf-step"] || ""} onChange={(e) => setForm("wf-step", e.target.value)} /></label>
              <label>岗位
                <select className="field" id="wf-role" value={dialogForm["wf-role"] || ""} onChange={(e) => setForm("wf-role", e.target.value)}>
                  {roles.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </main>
  );
}
