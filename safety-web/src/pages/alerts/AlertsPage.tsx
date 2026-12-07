import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { EvidenceGrid } from "@/components/archive/ArchiveDetails";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { ProcessTimeline } from "@/components/common/ProcessTimeline";
import { MonitorUnit } from "@/components/common/MonitorUnit";
import { linkageCamMetaLine } from "@/lib/evidence";
import { useSafetyData } from "@/hooks/useSafetyData";
import { LEVEL_NAME } from "@/lib/analysis";
import { cameraName } from "@/lib/archive";
import {
  ALERT_FLOW,
  ALERT_STATUS_FILTERS,
  alertTimelineSteps,
  EMPTY_ALERT_QUERY,
  type AlertQuery,
  type ManualAlertForm,
  alertAssignee,
  alertDisplayStatus,
  alertHeadActions,
  alertHeldText,
  alertLinkedEvents,
  alertLinkedWorkOrders,
  alertActionRequiresNote,
  alertDisposeSectionTitle,
  applyAlertAction,
  applyTransfer,
  applyUpgrade,
  readAlertAttachmentFiles,
  createManualAlert,
  emptyManualAlertForm,
  filterAlerts,
  manualAlertTypeOptions,
  nearbyCameras,
  queryAlerts,
  statusCapsuleTone,
  transferOptions,
} from "@/lib/alerts";
import { WorkbenchSwitch, isArchiveView } from "@/components/common/WorkbenchSwitch";
import { AlertArchivePage } from "@/pages/alert-archive/AlertArchivePage";
import type { PageProps } from "@/pages/registry";
import type { AlertDisposeAttachment, CameraItem } from "@/types/safety";

type ModalState =
  | { kind: "manual" }
  | { kind: "transfer" }
  | { kind: "upgrade" }
  | { kind: "back"; title: string }
  | { kind: "camera"; cam: CameraItem }
  | null;

/**
 * t2/alerts 告警中心 —— 对应 app.js renderAlertFlow + renderAlertDetail +
 * bindAlertActions。结构与 class 名沿用 app.css，交互改为 React state + commit。
 */
export function AlertsPage(props: PageProps) {
  const archive = isArchiveView(props.search);
  const switcher = (
    <WorkbenchSwitch tab="t2" page="alerts" search={props.search} current={archive ? "archive" : "desk"} />
  );
  if (archive) {
    return (
      <main className="main" id="main">
        <AlertArchivePage {...props} leading={switcher} />
      </main>
    );
  }
  return <AlertsWorkbench {...props} switcher={switcher} />;
}

function AlertsWorkbench({ search, switcher }: PageProps & { switcher: ReactNode }) {
  const { data, ready, commit } = useSafetyData();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<string>(search.filter || "全部");
  const [draft, setDraft] = useState<AlertQuery>(EMPTY_ALERT_QUERY);
  const [query, setQuery] = useState<AlertQuery>(EMPTY_ALERT_QUERY);
  const [focus, setFocus] = useState(search.id ?? search.focus ?? "");
  const [tab, setTab] = useState("detail");
  const [note, setNote] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<AlertDisposeAttachment[]>([]);
  const [actionError, setActionError] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [form, setForm] = useState<ManualAlertForm>(() => emptyManualAlertForm(null));
  const [formError, setFormError] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [upgradeLevel, setUpgradeLevel] = useState(1);
  const [upgradeNote, setUpgradeNote] = useState("");
  const [backNote, setBackNote] = useState("");
  const cameraModalCam = modal?.kind === "camera" ? modal.cam : null;

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
    if (search.filter) setFilter(search.filter);
  }, [search.id, search.focus, search.filter]);
  useEffect(() => {
    setNote("");
    setPendingAttachments([]);
    setActionError("");
  }, [focus]);

  const rows = queryAlerts(filterAlerts(data, filter), query, data);
  const item = rows.find((row) => row.id === focus) || rows[0] || null;
  const alerts = data?.alerts ?? [];
  const typeHints = [...new Set(alerts.map((row) => row.type || "").filter(Boolean))];
  const placeHints = [...new Set(alerts.flatMap((row) => [row.place || "", row.plant || ""].filter(Boolean)))];
  const assigneeHints = [...new Set(alerts.map((row) => alertAssignee(row)))];
  const dirty = Object.values(query).some(Boolean) || Object.values(draft).some(Boolean);

  const linkedEvents = item ? alertLinkedEvents(data, item) : [];
  const linkedOrders = item ? alertLinkedWorkOrders(data, item) : [];
  const nearby = item ? nearbyCameras(data, item) : [];
  const actions = item ? alertHeadActions(data, item) : null;
  const higherLevels = item ? [1, 2, 3, 4].filter((lv) => lv < (item.level ?? 4)) : [];

  function applySearch() { setQuery({ ...draft }); }
  function resetSearch() {
    setDraft(EMPTY_ALERT_QUERY);
    setQuery(EMPTY_ALERT_QUERY);
  }
  function closeModal() {
    setModal(null);
    setFormError("");
  }
  function openManual() {
    setForm(emptyManualAlertForm(data));
    setModal({ kind: "manual" });
  }
  function runAction(act: string, actionLabel?: string) {
    if (!item) return;
    if (act === "transfer") {
      setTransferTo("");
      setTransferNote(note);
      setModal({ kind: "transfer" });
      return;
    }
    if (act === "up") {
      setUpgradeLevel(higherLevels[0] ?? item.level ?? 1);
      setUpgradeNote(note);
      setModal({ kind: "upgrade" });
      return;
    }
    if (act === "back") {
      setBackNote(note);
      setFormError("");
      setModal({ kind: "back", title: actionLabel || "退回" });
      return;
    }
    if (alertActionRequiresNote(act) && !note.trim()) {
      setActionError("请填写说明。");
      return;
    }
    setActionError("");
    commit((next) => applyAlertAction(next, item, act, note.trim(), pendingAttachments));
    setNote("");
    setPendingAttachments([]);
  }

  function submitManual(): boolean {
    if (!form.type || !form.place.trim()) {
      setFormError("请填写告警类型与位置。");
      return false;
    }
    let newId = "";
    commit((next) => { newId = createManualAlert(next, { ...form, place: form.place.trim() }); });
    setFocus(newId);
    setFilter("全部");
    setQuery(EMPTY_ALERT_QUERY);
    setDraft(EMPTY_ALERT_QUERY);
    setTab("detail");
    closeModal();
    return true;
  }

  function submitTransfer(): boolean {
    if (!item || !transferTo) {
      setFormError("请选择转派对象。");
      return false;
    }
    if (!transferNote.trim()) {
      setFormError("请填写说明。");
      return false;
    }
    const label = transferOptions(data).find((o) => o.value === transferTo)?.label || transferTo;
    commit((next) => applyTransfer(next, item, transferTo, label, transferNote.trim()));
    setFocus(item.id);
    closeModal();
    return true;
  }

  function submitBack(): boolean {
    if (!item) return true;
    if (!backNote.trim()) {
      setFormError("请填写说明。");
      return false;
    }
    commit((next) => applyAlertAction(next, item, "back", backNote.trim(), pendingAttachments));
    setNote("");
    setPendingAttachments([]);
    setActionError("");
    closeModal();
    return true;
  }

  function submitUpgrade(): boolean {
    if (!item || !higherLevels.includes(upgradeLevel)) {
      setFormError("请选择有效等级。");
      return false;
    }
    if (!upgradeNote.trim()) {
      setFormError("请填写说明。");
      return false;
    }
    commit((next) => applyUpgrade(next, item, upgradeLevel, upgradeNote.trim()));
    setFocus(item.id);
    closeModal();
    return true;
  }

  if (!ready) {
    return <main className="main" id="main"><p className="meta">数据加载中…</p></main>;
  }

  const manualZones = (data?.zones ?? []).filter((z) => !form.plant || z.plant === form.plant);
  const manualCams = (data?.cameras ?? []).filter((c) => !form.plant || c.plant === form.plant).slice(0, 200);
  const wantPermit = item?.type === "非法闯入" || (item?.rule || "").includes("作业票");
  const step = item ? ALERT_FLOW.indexOf((item.status || "") as typeof ALERT_FLOW[number]) : -1;
  const showDisposeForm = Boolean(
    item && item.status !== "已办结" && item.status !== "待签收" && actions && !actions.transferred,
  );
  const savedAttachments = item?.attachments ?? [];

  return (
    <main className="main" id="main">
      <div className="filter-row alert-toolbar">
        <div className="workbench-switch-slot">{switcher}</div>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <label className="cam-field-label toolbar-status-filter">
          <span className="cam-field-label-name">状态</span>
          <select className="field alert-q-field" id="alert-status-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {ALERT_STATUS_FILTERS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <QueryInput label="编号" name="id" listId="alert-id-hints" hints={[]} draft={draft} setDraft={setDraft} onEnter={applySearch} />
        <QueryInput label="类型" name="type" listId="alert-type-hints" hints={typeHints} draft={draft} setDraft={setDraft} onEnter={applySearch} />
        <QueryInput label="区域" name="place" listId="alert-place-hints" hints={placeHints} draft={draft} setDraft={setDraft} onEnter={applySearch} />
        <QueryInput label="责任人" name="assignee" listId="alert-assignee-hints" hints={assigneeHints} draft={draft} setDraft={setDraft} onEnter={applySearch} />
        <button type="button" className="btn btn-primary alert-q-submit" id="alert-q-search" onClick={applySearch}>查询</button>
        <button type="button" className="btn btn-ghost alert-q-reset" id="alert-q-reset" disabled={!dirty} onClick={resetSearch}>重置</button>
        <button type="button" className="btn" id="alert-manual-add" onClick={openManual}>登记告警</button>
        <datalist id="alert-type-hints">{typeHints.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="alert-place-hints">{placeHints.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="alert-assignee-hints">{assigneeHints.map((name) => <option key={name} value={name} />)}</datalist>
      </div>

      <div className="alert-layout">
        <aside className="alert-list-panel">
          {rows.map((row) => {
            const status = alertDisplayStatus(data, row);
            return (
              <button
                key={row.id}
                type="button"
                className={`alert-card${row.id === item?.id ? " is-on" : ""}${status === "已转派" ? " is-transferred" : ""}`}
                data-alert={row.id}
                onClick={() => { setFocus(row.id); setTab("detail"); }}
              >
                <div className="row">
                  <strong>{row.id}</strong>
                  <span className="alert-card-tags">
                    <span className={`capsule capsule-${statusCapsuleTone(status)}`}>{status}</span>
                    <span className={`lvl lvl-${row.level}`}>{LEVEL_NAME[row.level ?? 0] || "—"}</span>
                  </span>
                </div>
                <p>{row.type} · {row.place}</p>
                <p className="meta">{[alertHeldText(row), row.time].filter(Boolean).join(" · ")}</p>
              </button>
            );
          })}
        </aside>

        <section className="alert-detail">
          {item ? (
            <>
              <div className="detail-head work-order-detail-head">
                <div className="detail-head-main">
                  <div className="work-order-title-row">
                    <h2>{item.id} · {item.type}</h2>
                    <span className={`capsule capsule-${statusCapsuleTone(alertDisplayStatus(data, item))}`}>{alertDisplayStatus(data, item)}</span>
                    <span className={`lvl lvl-${item.level}`}>{LEVEL_NAME[item.level ?? 0] || "—"}</span>
                  </div>
                  <p className="meta">
                    {[item.plant, item.place, alertHeldText(item), item.time].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {actions && (actions.transferred || actions.primary.length > 0 || item.status !== "已办结") ? (
                  <div className="detail-head-side work-order-head-side">
                    <div className="work-order-actions" role="toolbar" aria-label="告警操作">
                      {actions.transferred ? <span className="meta">{alertAssignee(item)}</span> : (
                        <>
                          <button type="button" className="btn" data-act="transfer" data-id={item.id} onClick={() => runAction("transfer")}>转派</button>
                          {actions.more.length ? (
                            <details className="alert-more">
                              <summary className="btn">更多</summary>
                              <div className="alert-more-menu">
                                {actions.more.map((btn) => (
                                  <button key={`${btn.act}-${btn.label}`} type="button" className="btn" data-act={btn.act} data-id={item.id} onClick={() => runAction(btn.act, btn.label)}>{btn.label}</button>
                                ))}
                              </div>
                            </details>
                          ) : null}
                          {actions.primary.map((btn) => (
                            <button key={btn.act} type="button" className="btn btn-primary" data-act={btn.act} data-id={item.id} onClick={() => runAction(btn.act)}>{btn.label}</button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              <ol className="steps" aria-label="办理进度">
                {ALERT_FLOW.map((name, index) => (
                  <li key={name} className={index < step ? "is-done" : index === step ? "is-now" : ""} data-flow={name}>{name}</li>
                ))}
              </ol>

              <div className="detail-tabs" role="tablist">
                <button type="button" className={`detail-tab${tab === "detail" ? " is-on" : ""}`} role="tab" aria-selected={tab === "detail"} data-detail-tab="detail" onClick={() => setTab("detail")}>详情</button>
                <button type="button" className={`detail-tab${tab === "timeline" ? " is-on" : ""}`} role="tab" aria-selected={tab === "timeline"} data-detail-tab="timeline" onClick={() => setTab("timeline")}>
                  时间线<span className="detail-tab-count">{alertTimelineSteps(item).length}</span>
                </button>
              </div>

              <div className="detail-tab-panel">
                {tab === "detail" ? (
                  <div className={`detail-grid${item.status === "待签收" || item.status === "已办结" ? " detail-grid-single" : ""}`}>
                    <div className="white-card flush">
                      <h3>关联信息</h3>
                      <AlertFacts>
                        <Fact label="区域">{item.place || "—"}</Fact>
                        <Fact label="对象">{item.person || "—"}</Fact>
                        <Fact label="责任人">{alertAssignee(item)}</Fact>
                        <Fact label="摄像头">{cameraName(data, item.camera) || "—"}</Fact>
                        <Fact label="已到手"><span className="num">{alertHeldText(item).replace("已到手 ", "") || "—"}</span></Fact>
                        <Fact label="关联事件">
                          {linkedEvents.length ? linkedEvents.map((ev, i) => (
                            <span key={ev.id}>
                              {i ? "；" : ""}
                              <Link className="text-link" to="/$tab/$page" params={{ tab: "t3", page: "review" }} search={{ id: ev.id, view: "archive" }}>{ev.id}</Link>
                            </span>
                          )) : "—"}
                        </Fact>
                        <Fact label="作业工单">
                          {linkedOrders.length ? linkedOrders.map((order, i) => (
                            <span key={order.id}>
                              {i ? "；" : ""}
                              <Link className="text-link" to="/$tab/$page" params={{ tab: "t5", page: "tickets" }} search={order.status === "已归档" ? { id: order.id, view: "archive" } : { id: order.id }}>{order.id}</Link>
                            </span>
                          )) : wantPermit ? <span className="meta">无有效作业票</span> : "—"}
                        </Fact>
                      </AlertFacts>
                    </div>
                    {showDisposeForm ? (
                      <AlertDisposePanel
                        title={alertDisposeSectionTitle(item.status)}
                        note={note}
                        error={actionError}
                        saved={savedAttachments}
                        pending={pendingAttachments}
                        onNoteChange={(value) => { setNote(value); setActionError(""); }}
                        onFiles={(files) => {
                          void readAlertAttachmentFiles(files).then((rows) => {
                            if (rows.length) setPendingAttachments((prev) => [...prev, ...rows]);
                          });
                        }}
                        onRemovePending={(id) => setPendingAttachments((prev) => prev.filter((row) => row.id !== id))}
                      />
                    ) : null}
                    <div className="white-card flush span-2">
                      <h3>视频与证据</h3>
                      <EvidenceGrid data={data} item={item} event={linkedEvents[0] ?? null} framed={false} />
                      <h3 style={{ marginTop: 16 }}>附近实时画面</h3>
                      <div className="alert-nearby-video">
                        {nearby.length ? nearby.map((cam) => (
                          <button key={cam.id} type="button" className="linkage-tile alert-nearby-cam" data-alert-nearby-zoom={cam.id} title="放大查看" onClick={() => setModal({ kind: "camera", cam })}>
                            <MonitorUnit cam={cam} layout="tile" />
                          </button>
                        )) : <p className="meta">附近无其他在线摄像头。</p>}
                      </div>
                    </div>
                  </div>
                ) : null}

                {tab === "timeline" ? (
                  <div className="white-card flush">
                    <ProcessTimeline
                      rows={alertTimelineSteps(item).map((row) => ({
                        time: row.time,
                        title: row.name,
                        detail: [row.actor, row.note].filter(Boolean).join(" · "),
                        state: row.state,
                      }))}
                      empty="暂无处置阶段。"
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </section>
      </div>

      {modal?.kind === "manual" ? (
        <Modal title="登记告警" wide onClose={closeModal} onConfirm={submitManual} error={formError}>
          <div className="form-fields">
            <label>告警类型
              <select className="field" name="ma-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {manualAlertTypeOptions(data).map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>告警等级
              <select className="field" name="ma-level" value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{LEVEL_NAME[n]}</option>)}
              </select>
            </label>
            <label>分厂
              <select className="field" name="ma-plant" value={form.plant} onChange={(e) => setForm({ ...form, plant: e.target.value, zoneId: "", camera: "" })}>
                {(data?.plants ?? []).filter((p) => p.id !== "all").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label>位置 / 区域
              <input className="field" name="ma-place" placeholder="如：磨矿区、电积车间" list="ma-place-hints" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
              <datalist id="ma-place-hints">{placeHints.map((name) => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="span-2">情况说明
              <textarea className="field" name="ma-summary" rows={3} placeholder="简要描述现场情况" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
            </label>
            <label>关联区域（可选）
              <select className="field" name="ma-zone" value={form.zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}>
                <option value="">—</option>
                {manualZones.map((z) => <option key={z.id} value={z.id}>{z.mapLabel || z.name}</option>)}
              </select>
            </label>
            <label>关联摄像头（可选）
              <select className="field" name="ma-camera" value={form.camera} onChange={(e) => setForm({ ...form, camera: e.target.value })}>
                <option value="">—</option>
                {manualCams.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code || c.id}</option>)}
              </select>
            </label>
            <label className="span-2">责任人（可选）
              <select className="field" name="ma-assignee" value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
                <option value="">按规则自动派发</option>
                {transferOptions(data).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
        </Modal>
      ) : null}

      {modal?.kind === "transfer" && item ? (
        <Modal title="转派告警" onClose={closeModal} onConfirm={submitTransfer} error={formError}>
          <p className="meta">{item.id} · {item.type}</p>
          <label className="modal-field">转派给
            <select className="field" value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
              <option value="">请选择人员或岗位</option>
              {transferOptions(data).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="modal-field">说明（必填）
            <textarea className="field" rows={3} placeholder="转派原因或补充要求" value={transferNote}
              onChange={(e) => { setTransferNote(e.target.value); setFormError(""); }} />
          </label>
        </Modal>
      ) : null}

      {modal?.kind === "back" && item ? (
        <Modal title={modal.title} onClose={closeModal} onConfirm={submitBack} error={formError}>
          <p className="meta">{item.id} · {item.type}</p>
          <label className="modal-field">说明（必填）
            <textarea
              className="field"
              rows={3}
              placeholder="填写退回原因或需补充的内容"
              value={backNote}
              onChange={(e) => { setBackNote(e.target.value); setFormError(""); }}
            />
          </label>
        </Modal>
      ) : null}

      {modal?.kind === "upgrade" && item ? (
        higherLevels.length ? (
          <Modal title="告警升级" onClose={closeModal} onConfirm={submitUpgrade} error={formError}>
            <p className="meta">{item.id} · 当前 {LEVEL_NAME[item.level ?? 0] || "—"}。升级后等级提高，请确认。</p>
            <label className="modal-field">升级为
              <select className="field" value={upgradeLevel} onChange={(e) => setUpgradeLevel(Number(e.target.value))}>
                {higherLevels.map((lv) => <option key={lv} value={lv}>{LEVEL_NAME[lv]}</option>)}
              </select>
            </label>
            <label className="modal-field">说明（必填）
              <textarea className="field" rows={3} placeholder="升级原因" value={upgradeNote}
                onChange={(e) => { setUpgradeNote(e.target.value); setFormError(""); }} />
            </label>
          </Modal>
        ) : (
          <Modal title="告警升级" okLabel="关闭" onClose={closeModal} dismissOnly>
            <p className="meta">当前为{LEVEL_NAME[item.level ?? 0] || "—"}，已是最高等级，无法继续升级。</p>
          </Modal>
        )
      ) : null}

      {cameraModalCam ? (
        <Modal
          title={`实时画面 · ${cameraModalCam.name}`}
          okLabel="关闭"
          wide
          onClose={closeModal}
          dismissOnly
          headerExtra={
            <button
              type="button"
              className="btn btn-sm scene-cam-modal-goto"
              onClick={() => {
                closeModal();
                navigate({
                  to: "/$tab/$page",
                  params: { tab: "t1", page: "overview" },
                  search: { cam: cameraModalCam.id },
                });
              }}
            >查看</button>
          }
        >
          <div className="linkage-modal-video">
            <MonitorUnit cam={cameraModalCam} active layout="feed" />
          </div>
          <p className="meta linkage-modal-meta">{linkageCamMetaLine(data, cameraModalCam)}</p>
        </Modal>
      ) : null}
    </main>
  );
}

type AttachKind = "image" | "pdf" | "doc" | "file";

function attachmentKind(row: AlertDisposeAttachment): AttachKind {
  const mime = row.mime || "";
  const name = row.name || "";
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name)) return "image";
  if (mime.includes("pdf") || /\.pdf$/i.test(name)) return "pdf";
  if (mime.includes("word") || mime.includes("officedocument.wordprocessing") || /\.docx?$/i.test(name)) return "doc";
  return "file";
}

function attachmentKindLabel(kind: AttachKind): string {
  if (kind === "image") return "图片";
  if (kind === "pdf") return "PDF";
  if (kind === "doc") return "Word";
  return "附件";
}

function AlertDisposePanel({
  title,
  note,
  error,
  saved,
  pending,
  onNoteChange,
  onFiles,
  onRemovePending,
}: {
  title: string;
  note: string;
  error: string;
  saved: AlertDisposeAttachment[];
  pending: AlertDisposeAttachment[];
  onNoteChange: (value: string) => void;
  onFiles: (files: FileList | File[] | null) => void;
  onRemovePending: (id: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const attachments = [...saved, ...pending];
  const pendingIds = new Set(pending.map((row) => row.id));

  return (
    <div className="white-card flush alert-dispose">
      <h3>{title}</h3>
      <div className="alert-dispose-body">
        <label className="alert-dispose-field">
          <span className="alert-dispose-label">
            说明<span className="alert-dispose-req">必填</span>
          </span>
          <textarea
            id="alert-note"
            className={`field alert-dispose-note${error ? " is-invalid" : ""}`}
            rows={4}
            placeholder="填写本环节办理说明"
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
          />
        </label>
        {error ? <p className="alert-dispose-err" role="alert">{error}</p> : null}
        <div className="alert-dispose-attach">
          <span className="alert-dispose-label">附件</span>
          <label
            className={`alert-dispose-drop${dragOver ? " is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragOver(true);
            }}
            onDragLeave={(e) => {
              const next = e.relatedTarget;
              if (!(next instanceof Node) || !e.currentTarget.contains(next)) setDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              onFiles(e.dataTransfer.files);
            }}
          >
            <input
              className="alert-dispose-file"
              type="file"
              accept="image/*,.pdf,.doc,.docx"
              multiple
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <span className="alert-dispose-drop-mark" aria-hidden="true">+</span>
            <span className="alert-dispose-drop-title">点击或拖入材料</span>
            <span className="alert-dispose-drop-hint">图片、PDF、Word</span>
          </label>
          {attachments.length ? (
            <AlertMaterialThumbs
              attachments={attachments}
              pendingIds={pendingIds}
              onRemovePending={onRemovePending}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function AlertMaterialThumbs({
  attachments,
  pendingIds,
  onRemovePending,
}: {
  attachments: AlertDisposeAttachment[];
  pendingIds: Set<string>;
  onRemovePending: (id: string) => void;
}) {
  const [preview, setPreview] = useState<AlertDisposeAttachment | null>(null);
  const previewKind = preview ? attachmentKind(preview) : "file";
  return (
    <div className="alert-dispose-materials">
      {attachments.map((row) => {
        const kind = attachmentKind(row);
        const pending = pendingIds.has(row.id);
        return (
          <div key={row.id} className={`alert-dispose-chip${pending ? " is-pending" : ""}`}>
            <button
              type="button"
              className="alert-dispose-chip-main"
              onClick={() => setPreview(row)}
            >
              <span
                className={`alert-dispose-chip-thumb is-${kind}`}
                style={kind === "image" && row.dataUrl ? { backgroundImage: `url('${row.dataUrl}')` } : undefined}
              >
                {kind === "image" ? null : attachmentKindLabel(kind)}
              </span>
              <span className="alert-dispose-chip-copy">
                <span className="alert-dispose-chip-name">{row.name}</span>
                <span className="meta">{pending ? "待提交" : [row.time, row.actor].filter(Boolean).join(" · ") || "已提交"}</span>
              </span>
            </button>
            {pending ? (
              <button
                type="button"
                className="alert-dispose-chip-remove"
                aria-label={`移除 ${row.name}`}
                onClick={() => onRemovePending(row.id)}
              >×</button>
            ) : null}
          </div>
        );
      })}
      {preview ? (
        <Modal title={`材料 · ${preview.name}`} okLabel="关闭" wide={previewKind === "image"} onClose={() => setPreview(null)} dismissOnly>
          {previewKind === "image" && preview.dataUrl ? (
            <div className="alert-dispose-preview-img" role="img" aria-label={preview.name} style={{ backgroundImage: `url('${preview.dataUrl}')` }} />
          ) : (
            <div className="alert-dispose-preview-doc">
              <span className={`alert-dispose-chip-thumb is-${previewKind}`}>{attachmentKindLabel(previewKind)}</span>
              <p><strong>{preview.name}</strong></p>
              <p className="meta">{[preview.mime, preview.actor, preview.time].filter(Boolean).join(" · ") || "文档材料"}</p>
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

function QueryInput({
  label,
  name,
  listId,
  hints,
  draft,
  setDraft,
  onEnter,
}: {
  label: string;
  name: keyof AlertQuery;
  listId: string;
  hints: string[];
  draft: AlertQuery;
  setDraft: (value: AlertQuery) => void;
  onEnter: () => void;
}) {
  return (
    <label className="cam-field-label">
      <span className="cam-field-label-name">{label}</span>
      <input
        type="search"
        className="field alert-q-field"
        id={`alert-q-${name}`}
        list={hints.length ? listId : undefined}
        autoComplete="off"
        value={draft[name]}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }}
      />
    </label>
  );
}
