import { useEffect, useState } from "react";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { WorkCfgTable } from "@/components/common/WorkCfgTable";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  FENCE_KINDS,
  LEVEL_NAME,
  NOTIFY_WAYS,
  RISK_LVL,
  RISK_NAMES,
  RULE_STATUSES,
  STRATEGIES,
  admissionDateText,
  admissionStatus,
  admissionStatusTone,
  bumpVersion,
  normalizeAdmissionRow,
  normalizeAlertStrategy,
  plantName,
  statusTone,
  syncFenceAlertToRules,
  syncZoneLegacyFromAdmissions,
  zoneAdmissions,
  zoneFenceAlert,
  zoneOwnerText,
} from "@/lib/configCenter";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SafetyZone } from "@/types/safety";

interface ZoneDraft {
  name: string;
  plant: string;
  risk: string;
  fence: string;
  owner: string;
  note: string;
  mapLabel: string;
  zaStatus: string;
  zaStrategy: string;
  zaName: string;
  zaStay: string;
  zaWindow: string;
  zaRecover: string;
  zaLevel: string;
  zaSla: string;
  zaOrg: string;
  zaRole: string;
  zaNotify: string;
  zaShift: string;
}

function makeDraft(data: SafetyData | null, zone: SafetyZone): ZoneDraft {
  const fa = zoneFenceAlert(data, zone);
  return {
    name: zone.name || "",
    plant: zone.plant || "",
    risk: zone.risk || "中",
    fence: zone.fence || "风险区",
    owner: zone.owner || "",
    note: zone.note || "",
    mapLabel: zone.mapLabel || "",
    zaStatus: RULE_STATUSES.includes(fa.status || "") ? fa.status! : "停用",
    zaStrategy: normalizeAlertStrategy(fa.strategy),
    zaName: fa.name || "",
    zaStay: String(fa.stay ?? 0),
    zaWindow: String(fa.window ?? 0),
    zaRecover: String(fa.recover ?? 0),
    zaLevel: String(fa.level ?? 2),
    zaSla: fa.sla || "",
    zaOrg: fa.org || "",
    zaRole: fa.role || "",
    zaNotify: fa.notify || NOTIFY_WAYS[0],
    zaShift: fa.shift || "",
  };
}

type Dialog = { kind: "create" } | { kind: "admission"; idx: number | null } | null;

/** t7/zones 区域配置 —— 对应 app.js renderZoneAccess，改为受控表单 + commit */
export function ZonesPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const zones = data?.zones ?? [];
  const focusFromSearch = search.id ?? search.focus ?? "";
  const [focus, setFocus] = useState<string>(focusFromSearch);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ZoneDraft | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogForm, setDialogForm] = useState<Record<string, string>>({});
  const [dialogError, setDialogError] = useState("");

  useEffect(() => {
    if (focusFromSearch) setFocus(focusFromSearch);
  }, [focusFromSearch]);

  const item = zones.find((row) => row.id === focus) || zones[0];
  const plants = (data?.plants ?? []).filter((row) => row.id !== "all");
  const orgs = data?.orgs ?? [];

  function patchDraft(key: keyof ZoneDraft, value: string) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function startEdit() {
    if (!item) return;
    setDraft(makeDraft(data, item));
    setEditing(true);
  }

  function save() {
    if (!item || !draft) return;
    const zoneId = item.id;
    commit((next) => {
      const target = next.zones?.find((row) => row.id === zoneId);
      if (!target) return;
      target.name = draft.name || target.name;
      target.plant = draft.plant || target.plant;
      target.risk = draft.risk || target.risk;
      target.fence = draft.fence || target.fence;
      target.owner = draft.owner;
      target.note = draft.note;
      if (draft.mapLabel) target.mapLabel = draft.mapLabel;
      const version = target.version || "v1";
      target.version = bumpVersion(version.includes(".") ? version : `${version}.0`);
      const fa = zoneFenceAlert(next, target);
      fa.status = RULE_STATUSES.includes(draft.zaStatus) ? draft.zaStatus : "停用";
      fa.name = draft.zaName || fa.name;
      fa.stay = Number(draft.zaStay) || 0;
      fa.window = Number(draft.zaWindow) || 0;
      fa.recover = Number(draft.zaRecover) || 0;
      fa.level = Number(draft.zaLevel) || fa.level;
      fa.sla = draft.zaSla;
      fa.org = draft.zaOrg;
      fa.role = draft.zaRole;
      fa.notify = draft.zaNotify;
      fa.shift = draft.zaShift;
      if (fa.status === "启用" && draft.zaStrategy) {
        fa.strategy = normalizeAlertStrategy(draft.zaStrategy, fa.strategy);
      }
      syncFenceAlertToRules(next, target);
    });
    setEditing(false);
    setDraft(null);
  }

  function openCreate() {
    setDialogForm({
      "zone-id": "",
      "zone-name": "",
      "zone-plant": plants[0]?.id || "",
      "zone-risk": "中",
      "zone-fence-type": "风险区",
    });
    setDialogError("");
    setDialog({ kind: "create" });
  }

  function openAdmission(idx: number | null) {
    if (!item) return;
    const rows = zoneAdmissions(item);
    const row = idx == null
      ? normalizeAdmissionRow({ hours: item.hours || "全天" }, item)
      : rows[idx] || normalizeAdmissionRow({}, item);
    setDialogForm({
      "adm-person": row.person || "",
      "adm-hours": row.hours || "",
      "adm-start": row.startDate || "",
      "adm-end": row.endDate || "",
    });
    setDialogError("");
    setDialog({ kind: "admission", idx });
  }

  function deleteAdmission(idx: number) {
    if (!item) return;
    const zoneId = item.id;
    commit((next) => {
      const target = next.zones?.find((row) => row.id === zoneId);
      if (!target) return;
      const rows = zoneAdmissions(target);
      target.admissions = rows;
      rows.splice(idx, 1);
      syncZoneLegacyFromAdmissions(next, target);
    });
  }

  function confirmDialog(): boolean {
    if (dialog?.kind === "create") {
      const id = (dialogForm["zone-id"] || "").trim();
      const name = (dialogForm["zone-name"] || "").trim();
      if (!id || !name) {
        setDialogError("请填写区域 ID 与名称。");
        return false;
      }
      if (zones.some((row) => row.id === id)) {
        setDialogError("区域 ID 已存在。");
        return false;
      }
      const fresh: SafetyZone = {
        id,
        name,
        plant: dialogForm["zone-plant"] || plants[0]?.id || "",
        risk: dialogForm["zone-risk"] || "中",
        fence: dialogForm["zone-fence-type"] || "风险区",
        admissions: [],
        note: "",
      };
      fresh.admissions = zoneAdmissions(fresh);
      commit((next) => {
        zoneFenceAlert(next, fresh);
        next.zones = next.zones || [];
        next.zones.push(fresh);
      });
      setFocus(id);
      setDraft(makeDraft(null, fresh));
      setEditing(true);
      return true;
    }
    if (dialog?.kind === "admission" && item) {
      const row = normalizeAdmissionRow({
        person: (dialogForm["adm-person"] || "").trim(),
        hours: (dialogForm["adm-hours"] || "").trim(),
        startDate: dialogForm["adm-start"] || "",
        endDate: dialogForm["adm-end"] || "",
      }, item);
      if (!row.person) {
        setDialogError("请填写岗位或人员");
        return false;
      }
      if (row.startDate && row.endDate && row.endDate < row.startDate) {
        setDialogError("结束日期不能早于开始日期");
        return false;
      }
      const zoneId = item.id;
      const idx = dialog.idx;
      commit((nextData) => {
        const target = nextData.zones?.find((z) => z.id === zoneId);
        if (!target) return;
        const rows = zoneAdmissions(target);
        target.admissions = rows;
        if (idx == null) rows.push(row);
        else rows[idx] = row;
        syncZoneLegacyFromAdmissions(nextData, target);
      });
      return true;
    }
    return false;
  }

  function setForm(key: string, value: string) {
    setDialogForm((prev) => ({ ...prev, [key]: value }));
  }

  const fa = item ? zoneFenceAlert(data, item) : null;
  const st = fa && RULE_STATUSES.includes(fa.status || "") ? fa.status : "停用";
  const fieldsOff = st === "停用";
  const admissionRows = item ? zoneAdmissions(item) : [];

  return (
    <main className="main" id="main">
      <div className="alert-layout">
        <aside className="alert-list-panel config-list-panel">
          <div className="sys-panel-head">
            <span className="sys-panel-title">区域列表</span>
            <button type="button" className="btn btn-sm btn-primary" data-zone-add onClick={openCreate}>新增</button>
          </div>
          <div className="sys-panel-body">
            {!ready ? <p className="meta">数据加载中…</p> : zones.length ? zones.map((row) => (
              <button
                key={row.id}
                type="button"
                className={`alert-card${row.id === item?.id ? " is-on" : ""}`}
                data-id={row.id}
                onClick={() => { setFocus(row.id); setEditing(false); setDraft(null); }}
              >
                <div className="row">
                  <strong>{row.name}</strong>
                  <span className={`lvl lvl-${RISK_LVL[row.risk || ""] || 4}`}>{row.risk}</span>
                </div>
              </button>
            )) : <p className="meta">暂无区域。</p>}
          </div>
        </aside>
        <section className="alert-detail">
          {!item ? null : (
            <>
              <div className="detail-head">
                <div className="detail-head-main">
                  <div className="work-order-title-row"><h2>{item.name}</h2></div>
                </div>
                <div className="detail-head-side">
                  <div className="work-order-actions" role="toolbar">
                    {editing && draft ? (
                      <>
                        <button type="button" className="btn" data-zone-cancel onClick={() => { setEditing(false); setDraft(null); }}>取消</button>
                        <button type="button" className="btn btn-primary" data-zone-save onClick={save}>保存</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-primary" data-zone-edit onClick={startEdit}>编辑</button>
                    )}
                  </div>
                </div>
              </div>
              <div className="work-type-detail-panels">
                {editing && draft ? (
                  <>
                    <div className="white-card">
                      <h3>基础</h3>
                      <div className="form-fields">
                        <label>区域名称<input className="field" name="zone-name" value={draft.name} onChange={(e) => patchDraft("name", e.target.value)} /></label>
                        <label>分厂
                          <select className="field" name="zone-plant" value={draft.plant} onChange={(e) => patchDraft("plant", e.target.value)}>
                            {plants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                          </select>
                        </label>
                        <label>风险等级
                          <select className="field" name="zone-risk" value={draft.risk} onChange={(e) => patchDraft("risk", e.target.value)}>
                            {RISK_NAMES.map((name) => <option key={name}>{name}</option>)}
                          </select>
                        </label>
                        <label>风险类型
                          <select className="field" name="zone-fence-type" value={draft.fence} onChange={(e) => patchDraft("fence", e.target.value)}>
                            {FENCE_KINDS.map((name) => <option key={name}>{name}</option>)}
                          </select>
                        </label>
                        <label>责任人<input className="field" name="zone-owner" placeholder="姓名或岗位" value={draft.owner} onChange={(e) => patchDraft("owner", e.target.value)} /></label>
                        <label className="span-2">注意事项<textarea className="field" name="zone-note" rows={2} value={draft.note} onChange={(e) => patchDraft("note", e.target.value)} /></label>
                      </div>
                    </div>
                    <div className="white-card">
                      <h3>空间标识</h3>
                      <div className="form-fields">
                        <label>区域 ID<input className="field" value={item.id} readOnly /></label>
                        <label>地图标注<input className="field" name="zone-map-label" placeholder={item.name} value={draft.mapLabel} onChange={(e) => patchDraft("mapLabel", e.target.value)} /></label>
                      </div>
                      <p className="meta">边界坐标由孪生维护，本页仅支持标注。</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="white-card">
                      <h3>基础</h3>
                      <AlertFacts>
                        <Fact label="区域名称">{item.name}</Fact>
                        <Fact label="分厂">{plantName(data, item.plant)}</Fact>
                        <Fact label="风险等级"><span className={`lvl lvl-${RISK_LVL[item.risk || ""] || 4}`}>{item.risk || "—"}</span></Fact>
                        <Fact label="风险类型">{item.fence || "—"}</Fact>
                        <Fact label="责任人">{zoneOwnerText(item)}</Fact>
                        <Fact label="注意事项" wide>{item.note || "—"}</Fact>
                      </AlertFacts>
                    </div>
                    <div className="white-card">
                      <h3>空间标识</h3>
                      <AlertFacts>
                        <Fact label="区域 ID">{item.id}</Fact>
                        <Fact label="地图标注">{item.mapLabel || item.name || "—"}</Fact>
                      </AlertFacts>
                    </div>
                  </>
                )}

                <div className="white-card zone-fence-alert">
                  <h3>定位告警</h3>
                  {editing && draft ? (
                    <div className="form-fields">
                      <label>状态
                        <select className="field" name="za-status" value={draft.zaStatus} onChange={(e) => patchDraft("zaStatus", e.target.value)}>
                          {RULE_STATUSES.map((name) => <option key={name}>{name}</option>)}
                        </select>
                      </label>
                      {draft.zaStatus === "停用" ? (
                        <p className="meta span-2">定位告警为停用时不可配置告警规则与参数，请先启用。</p>
                      ) : (
                        <>
                          <label>告警规则
                            <select className="field" name="za-strategy" value={draft.zaStrategy} onChange={(e) => patchDraft("zaStrategy", e.target.value)}>
                              {STRATEGIES.map((name) => <option key={name}>{name}</option>)}
                            </select>
                          </label>
                          <label>告警名称<input className="field" name="za-name" value={draft.zaName} onChange={(e) => patchDraft("zaName", e.target.value)} /></label>
                          <label>停留时长（秒）<input className="field" type="number" name="za-stay" value={draft.zaStay} onChange={(e) => patchDraft("zaStay", e.target.value)} /></label>
                          <label>统计窗口（秒）<input className="field" type="number" name="za-window" value={draft.zaWindow} onChange={(e) => patchDraft("zaWindow", e.target.value)} /></label>
                          <label>恢复时长（秒）<input className="field" type="number" name="za-recover" value={draft.zaRecover} onChange={(e) => patchDraft("zaRecover", e.target.value)} /></label>
                          <label>告警等级
                            <select className="field" name="za-level" value={draft.zaLevel} onChange={(e) => patchDraft("zaLevel", e.target.value)}>
                              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{LEVEL_NAME[n]}</option>)}
                            </select>
                          </label>
                          <label>处置时限<input className="field" name="za-sla" value={draft.zaSla} onChange={(e) => patchDraft("zaSla", e.target.value)} /></label>
                          <label>责任组织
                            <select className="field" name="za-org" value={draft.zaOrg} onChange={(e) => patchDraft("zaOrg", e.target.value)}>
                              {orgs.map((name) => <option key={name}>{name}</option>)}
                            </select>
                          </label>
                          <label>责任岗位<input className="field" name="za-role" value={draft.zaRole} onChange={(e) => patchDraft("zaRole", e.target.value)} /></label>
                          <label>通知方式
                            <select className="field" name="za-notify" value={draft.zaNotify} onChange={(e) => patchDraft("zaNotify", e.target.value)}>
                              {NOTIFY_WAYS.map((name) => <option key={name}>{name}</option>)}
                            </select>
                          </label>
                          <label>生效班次<input className="field" name="za-shift" value={draft.zaShift} onChange={(e) => patchDraft("zaShift", e.target.value)} /></label>
                        </>
                      )}
                    </div>
                  ) : (
                    <AlertFacts>
                      <Fact label="状态"><span className={`dot ${statusTone(st)}`}>{st}</span></Fact>
                      {!fieldsOff && fa ? (
                        <>
                          <Fact label="告警规则">{normalizeAlertStrategy(fa.strategy)}</Fact>
                          <Fact label="告警名称">{fa.name || "—"}</Fact>
                          <Fact label="停留时长">{fa.stay ?? 0} 秒</Fact>
                          <Fact label="统计窗口">{fa.window ?? 0} 秒</Fact>
                          <Fact label="恢复时长">{fa.recover ?? 0} 秒</Fact>
                          <Fact label="告警等级"><span className={`lvl lvl-${fa.level}`}>{LEVEL_NAME[fa.level || 2] || "—"}</span></Fact>
                          <Fact label="处置时限">{fa.sla || "—"}</Fact>
                          <Fact label="责任组织">{fa.org || "—"}</Fact>
                          <Fact label="责任岗位">{fa.role || "—"}</Fact>
                          <Fact label="通知方式">{fa.notify || "—"}</Fact>
                          <Fact label="生效班次">{fa.shift || "—"}</Fact>
                        </>
                      ) : null}
                    </AlertFacts>
                  )}
                </div>

                <WorkCfgTable
                  title="准入与名单"
                  headers={["岗位或人员", "有效时段", "有效期", "状态"]}
                  alwaysAdd
                  onAdd={() => openAdmission(null)}
                  addAttr="data-admission-add"
                >
                  {admissionRows.length ? admissionRows.map((row, idx) => {
                    const status = admissionStatus(row);
                    return (
                      <tr key={idx} data-admission-row={idx}>
                        <td>{row.person || "—"}</td>
                        <td>{row.hours || "—"}</td>
                        <td>{admissionDateText(row)}</td>
                        <td><span className={`dot ${admissionStatusTone(status)}`}>{status}</span></td>
                        <td className="table-actions">
                          <button type="button" className="btn btn-sm" data-admission-edit data-idx={idx} onClick={() => openAdmission(idx)}>编辑</button>
                          <button type="button" className="btn btn-sm btn-ghost" data-admission-del data-idx={idx} onClick={() => deleteAdmission(idx)}>删除</button>
                        </td>
                      </tr>
                    );
                  }) : <tr><td colSpan={5} className="meta">暂无准入条目</td></tr>}
                </WorkCfgTable>
              </div>
            </>
          )}
        </section>
      </div>

      {dialog?.kind === "create" ? (
        <Modal title="新增区域" okLabel="保存" wide error={dialogError} onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <div className="form-fields">
            <label>区域 ID<input className="field" name="zone-id" placeholder="z-xxx" autoComplete="off" value={dialogForm["zone-id"] || ""} onChange={(e) => setForm("zone-id", e.target.value)} /></label>
            <label>区域名称<input className="field" name="zone-name" autoComplete="off" value={dialogForm["zone-name"] || ""} onChange={(e) => setForm("zone-name", e.target.value)} /></label>
            <label>分厂
              <select className="field" name="zone-plant" value={dialogForm["zone-plant"] || ""} onChange={(e) => setForm("zone-plant", e.target.value)}>
                {plants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </label>
            <label>风险等级
              <select className="field" name="zone-risk" value={dialogForm["zone-risk"] || "中"} onChange={(e) => setForm("zone-risk", e.target.value)}>
                {RISK_NAMES.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
            <label>风险类型
              <select className="field" name="zone-fence-type" value={dialogForm["zone-fence-type"] || "风险区"} onChange={(e) => setForm("zone-fence-type", e.target.value)}>
                {FENCE_KINDS.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>
        </Modal>
      ) : null}

      {dialog?.kind === "admission" ? (
        <Modal title={dialog.idx == null ? "新增准入" : "编辑准入"} okLabel="确定" wide error={dialogError} onClose={() => setDialog(null)} onConfirm={confirmDialog}>
          <div className="admission-modal-form form-fields">
            <label className="span-2">岗位或人员
              <input className="field" id="adm-person" placeholder="岗位或人员" autoComplete="off" list="adm-job-hints" value={dialogForm["adm-person"] || ""} onChange={(e) => setForm("adm-person", e.target.value)} />
            </label>
            <datalist id="adm-job-hints">{(data?.jobs ?? []).map((job) => <option key={job} value={job} />)}</datalist>
            <label className="span-2">有效时段
              <input className="field" id="adm-hours" placeholder="如 08:00–20:00 或 全天" value={dialogForm["adm-hours"] || ""} onChange={(e) => setForm("adm-hours", e.target.value)} />
            </label>
            <label>开始日期<input type="date" className="field" id="adm-start" value={dialogForm["adm-start"] || ""} onChange={(e) => setForm("adm-start", e.target.value)} /></label>
            <label>结束日期<input type="date" className="field" id="adm-end" value={dialogForm["adm-end"] || ""} onChange={(e) => setForm("adm-end", e.target.value)} /></label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
