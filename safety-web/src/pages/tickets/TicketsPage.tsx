import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Modal } from "@/components/common/Modal";
import { WorkOrderDetail } from "@/components/work-order/WorkOrderDetail";
import { WorkOrderForm } from "@/components/work-order/WorkOrderForm";
import { WorkOrderSafetyForm } from "@/components/work-order/WorkOrderSafetyForm";
import { useSafetyData } from "@/hooks/useSafetyData";
import { workOrderPlace, workOrderTypeLabel } from "@/lib/archive";
import { workStatusTone } from "@/lib/format";
import {
  WORK_STATUS_FILTERS,
  type ApprovalRow,
  applyFormToOrder,
  applyWorkApproval,
  createNewWorkOrder,
  emptyWorkOrderCreateDraft,
  formFromOrder,
  workCreateDraftForType,
  pushWorkLog,
  syncTypeDerived,
  workAcceptStamp,
  workCanApproveNode,
  workOrderMatches,
  workOrderSubmitErrors,
  workPeopleOptions,
  workPendingApproval,
  type WorkOrderCreateDraft,
  type WorkOrderFormState,
} from "@/lib/workOrders";
import { WorkbenchSwitch, isArchiveView } from "@/components/common/WorkbenchSwitch";
import { WorkArchivePage } from "@/pages/work-archive/WorkArchivePage";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, WorkOrder } from "@/types/safety";

type ModalState =
  | { kind: "notice"; title: string; lines: string[] }
  | { kind: "create" }
  | { kind: "flow" }
  | { kind: "accept" }
  | null;

function initialFilter(search: Record<string, string>): string {
  const f = search.filter;
  if (f === "已归档" || f === "待审批" || f === "全部") return f;
  return "在办";
}

/**
 * t5/tickets 作业工单 —— 对应 app.js renderWorkOrders + renderWorkOrderDetail +
 * bindWorkOrderActions + 各类审批/验收弹窗。写入统一走 useSafetyData().commit。
 */
export function TicketsPage(props: PageProps) {
  const archive = isArchiveView(props.search);
  const switcher = (
    <WorkbenchSwitch tab="t5" page="tickets" search={props.search} current={archive ? "archive" : "desk"} />
  );
  if (archive) {
    return (
      <main className="main" id="main">
        <WorkArchivePage {...props} leading={switcher} />
      </main>
    );
  }
  return <TicketsWorkbench {...props} switcher={switcher} />;
}

function TicketsWorkbench({ search, switcher }: PageProps & { switcher: ReactNode }) {
  const { data, commit } = useSafetyData();
  const [filter, setFilter] = useState(() => initialFilter(search));
  const [draftQuery, setDraftQuery] = useState("");
  const [draftTypeId, setDraftTypeId] = useState("");
  const [query, setQuery] = useState("");
  const [typeId, setTypeId] = useState("");
  const [focus, setFocus] = useState(search.id ?? search.focus ?? "");
  const [tabState, setTabState] = useState({ id: "", tab: "info" });
  const [editingId, setEditingId] = useState("");
  const [formState, setFormState] = useState<{ id: string; value: WorkOrderFormState } | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [opinion, setOpinion] = useState("同意");
  const [modalError, setModalError] = useState("");
  const [acceptForm, setAcceptForm] = useState({ time: "", person: "" });
  const [createForm, setCreateForm] = useState<WorkOrderCreateDraft>(() => emptyWorkOrderCreateDraft(null));
  const [createTab, setCreateTab] = useState<"info" | "safety">("info");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
    if (search.filter) setFilter(initialFilter(search));
  }, [search.id, search.focus, search.filter]);

  const rows = (data?.workOrders || []).filter((row) => workOrderMatches(data, row, filter, query, typeId));
  const item: WorkOrder | null = rows.find((row) => row.id === focus) || rows[0] || null;
  const itemId = item?.id || "";
  const tab = tabState.id === itemId ? tabState.tab : "info";
  const editing = editingId === itemId;
  const form = formState?.id === itemId
    ? formState.value
    : (item ? formFromOrder(data, item) : null);
  const types = data?.workTypes || [];
  const people = workPeopleOptions(data);

  function setTab(next: string) { setTabState({ id: itemId, tab: next }); }
  function setForm(next: WorkOrderFormState) { setFormState({ id: itemId, value: next }); }
  function closeModal() { setModal(null); setModalError(""); }

  function mutate(fn: (target: WorkOrder, next: SafetyData) => void) {
    if (!itemId) return;
    commit((next) => {
      const target = (next.workOrders || []).find((row) => row.id === itemId);
      if (target) fn(target, next);
    });
  }

  function handleFormChange(nextForm: WorkOrderFormState) {
    setForm(nextForm);
    mutate((target, next) => {
      applyFormToOrder(next, target, nextForm);
      syncTypeDerived(next, target, nextForm);
    });
  }

  function notice(title: string, lines: string[]) { setModal({ kind: "notice", title, lines }); }

  function handleCreateFormChange(next: WorkOrderFormState) {
    applyCreatePatch(next);
  }

  function applyCreatePatch(fields: Partial<WorkOrderFormState>) {
    setCreateForm((prev) => {
      let merged: WorkOrderCreateDraft = { ...prev, ...fields };
      if (fields.typeId && fields.typeId !== prev.typeId) {
        merged = workCreateDraftForType(data, merged, fields.typeId);
      }
      if (fields.supervisor && fields.supervisor !== prev.supervisor) {
        merged = {
          ...merged,
          briefBy: prev.briefBy && prev.briefBy !== prev.supervisor ? prev.briefBy : fields.supervisor,
          measures: merged.measures.map((row) => ({
            ...row,
            confirmer: !row.confirmer || row.confirmer === prev.supervisor ? fields.supervisor! : row.confirmer,
          })),
        };
      }
      if (fields.workers?.length && !merged.briefedTo.length) {
        merged = { ...merged, briefedTo: [...fields.workers] };
      }
      return merged;
    });
  }

  function runAction(act: string) {
    if (!item) return;
    if (act === "edit") {
      setEditingId(itemId);
      setTab("info");
      return;
    }
    if (act === "cancel-edit") {
      setEditingId("");
      return;
    }
    if (act === "save") {
      if (!form) return;
      if (!form.typeId) { notice("无法提交", ["请选择作业类型。"]); return; }
      if (!form.zoneId) { notice("无法提交", ["请选择区域。"]); return; }
      if (!form.workers.length) { notice("无法提交", ["请选择作业人。"]); return; }
      mutate((target, next) => {
        applyFormToOrder(next, target, form);
        syncTypeDerived(next, target, form);
        if (target.status === "新建") {
          target.status = "草稿";
          pushWorkLog(next, target, "草稿", "保存工单");
        } else {
          pushWorkLog(next, target, target.status || "草稿", "保存修改");
        }
      });
      setEditingId("");
      return;
    }
    if (act === "submit") {
      if (item.status === "新建") {
        notice("无法提交", ["请先保存工单，状态变为草稿后再提交审批。"]);
        return;
      }
      if (editing && form) {
        mutate((target, next) => {
          applyFormToOrder(next, target, form);
          syncTypeDerived(next, target, form);
        });
        setEditingId("");
      }
      const errors = workOrderSubmitErrors(data, item);
      if (errors.length) { notice("无法提交", errors); return; }
      mutate((target, next) => {
        target.status = "待审批";
        target.approvals = (target.approvals || []).map((row) => ({ ...row, result: "", opinion: "", actor: "", time: "" }));
        pushWorkLog(next, target, "待审批", "提交审批");
      });
      return;
    }
    if (act === "flow") {
      setOpinion("同意");
      setModalError("");
      setModal({ kind: "flow" });
      return;
    }
    if (act === "start" || act === "close-ask" || act === "void") {
      const status = act === "start" ? "作业中" : act === "close-ask" ? "待销项" : "已作废";
      const note = act === "start" ? "开始作业" : act === "close-ask" ? "申请验收" : "作废";
      mutate((target, next) => { target.status = status; pushWorkLog(next, target, status, note); });
      return;
    }
    if (act === "archive") {
      setAcceptForm({ time: workAcceptStamp(), person: item.applicant || data?.operator?.name || "" });
      setModal({ kind: "accept" });
    }
  }

  function submitFlow(): boolean {
    if (!item || !data) return true;
    if (!workCanApproveNode(data, item, workPendingApproval(item))) return true;
    let err = "";
    commit((next) => {
      const target = (next.workOrders || []).find((row) => row.id === item.id);
      if (target) err = applyWorkApproval(next, target, false, opinion.trim());
    });
    if (err) { setModalError(err); return false; }
    closeModal();
    return true;
  }
  function rejectFlow() {
    if (!item || !data) return;
    let err = "";
    commit((next) => {
      const target = (next.workOrders || []).find((row) => row.id === item.id);
      if (target) err = applyWorkApproval(next, target, true, opinion.trim());
    });
    if (err) { setModalError(err); return; }
    closeModal();
  }
  function submitAccept(): boolean {
    const stamp = acceptForm.time.trim() || workAcceptStamp();
    const acceptor = acceptForm.person || data?.operator?.name || "";
    mutate((target, next) => {
      target.status = "已归档";
      target.acceptedAt = stamp;
      target.acceptor = acceptor;
      target.closedAt = stamp;
      pushWorkLog(next, target, "已归档", `完工验收 · ${acceptor}`);
    });
    closeModal();
    return true;
  }

  const pending = item ? workPendingApproval(item) : null;
  const canApprove = item && data ? workCanApproveNode(data, item, pending) : false;
  const approvals = (item?.approvals || []) as ApprovalRow[];
  const createStub: WorkOrder = {
    id: "__create__",
    status: "草稿",
    typeId: createForm.typeId || types.find((row) => row.enabled)?.id || "",
    level: createForm.level,
    zoneIds: [],
    measures: [],
    approvals: [],
    people: [],
    timeline: [],
    risks: [],
    gasChecks: [],
  };

  return (
    <main className="main" id="main">
      <div className="filter-row alert-toolbar">
        <div className="workbench-switch-slot">{switcher}</div>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <label className="cam-field-label toolbar-status-filter">
          <span className="cam-field-label-name">状态</span>
          <select className="field alert-q-field" id="work-status-filter" value={filter}
            onChange={(e) => setFilter(e.currentTarget.value || "在办")}>
            {WORK_STATUS_FILTERS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <label className="cam-field-label"><span className="cam-field-label-name">作业类型</span>
          <select className="field alert-q-field" id="work-type-filter" value={draftTypeId}
            onChange={(e) => setDraftTypeId(e.currentTarget.value)}>
            <option value="">全部</option>
            {types.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        <label className="cam-field-label"><span className="cam-field-label-name">关键词</span>
          <input type="search" className="field alert-q-field" id="work-q" value={draftQuery} autoComplete="off"
            onChange={(e) => setDraftQuery(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { setQuery(draftQuery); setTypeId(draftTypeId); } }} />
        </label>
        <button type="button" className="btn btn-primary" data-search
          onClick={() => { setQuery(draftQuery); setTypeId(draftTypeId); }}>查询</button>
        <button type="button" className="btn btn-ghost alert-q-reset" data-reset disabled={!query && !typeId}
          onClick={() => { setQuery(""); setTypeId(""); setDraftQuery(""); setDraftTypeId(""); }}>重置</button>
        <button type="button" className="btn" data-work-create onClick={() => {
          const enabled = types.filter((row) => row.enabled);
          if (!enabled.length) { notice("创建工单", ["没有已启用的作业类型，请先在作业配置中启用。"]); return; }
          setCreateForm(emptyWorkOrderCreateDraft(data));
          setCreateTab("info");
          setModalError("");
          setModal({ kind: "create" });
        }}>创建工单</button>
      </div>

      <div className="alert-layout">
        <aside className="alert-list-panel">
          {rows.length ? rows.map((row) => (
            <button key={row.id} type="button" className={`alert-card${row.id === itemId ? " is-on" : ""}`}
              data-id={row.id} onClick={() => setFocus(row.id)}>
              <div className="row">
                <strong>{row.id}</strong>
                <span className={`dot ${workStatusTone(row.status)}`}>{row.status}</span>
              </div>
              <p>{workOrderTypeLabel(data, row)} · {workOrderPlace(data, row)}</p>
              <p className="meta">{row.start || ""}</p>
            </button>
          )) : <p className="meta" style={{ padding: 16 }}>无匹配工单</p>}
        </aside>
        <section className="alert-detail">
          {item && form ? (
            <WorkOrderDetail
              data={data}
              item={item}
              tab={tab}
              editing={editing}
              form={form}
              onTabChange={setTab}
              onFormChange={handleFormChange}
              onAction={runAction}
              mutate={mutate}
            />
          ) : null}
        </section>
      </div>

      {modal?.kind === "create" ? (
        <Modal title="创建工单" okLabel="保存草稿" wide extraClass="work-modal work-create-modal" error={modalError}
          onClose={closeModal}
          onConfirm={() => {
            if (!createForm.typeId) { setCreateTab("info"); setModalError("请选择作业类型。"); return false; }
            if (!createForm.zoneId) { setCreateTab("info"); setModalError("请选择作业区域。"); return false; }
            if (!createForm.workers.length) { setCreateTab("info"); setModalError("请选择作业人。"); return false; }
            let newId = "";
            commit((next) => {
              newId = createNewWorkOrder(next, { ...createForm });
            });
            if (!newId) { setModalError("没有已启用的作业类型。"); return false; }
            setFocus(newId);
            setFilter("在办");
            setQuery(""); setTypeId(""); setDraftQuery(""); setDraftTypeId("");
            setTabState({ id: newId, tab: "info" });
            setFormState(null);
            setEditingId("");
            closeModal();
            return true;
          }}
        >
          <div className="detail-tabs work-create-tabs" role="tablist">
            <button type="button" className={`detail-tab${createTab === "info" ? " is-on" : ""}`} role="tab"
              aria-selected={createTab === "info"} onClick={() => setCreateTab("info")}>基本信息</button>
            <button type="button" className={`detail-tab${createTab === "safety" ? " is-on" : ""}`} role="tab"
              aria-selected={createTab === "safety"} onClick={() => setCreateTab("safety")}>
              风险措施
              {createForm.risks.length ? <span className="detail-tab-count">{createForm.risks.length}</span> : null}
            </button>
          </div>
          <div className="work-create-panel" hidden={createTab !== "info"}>
            <WorkOrderForm data={data} item={createStub} form={createForm} onChange={handleCreateFormChange} onPatch={applyCreatePatch} />
          </div>
          <div className="work-create-panel" hidden={createTab !== "safety"}>
            <WorkOrderSafetyForm data={data} draft={createForm} onChange={setCreateForm} />
          </div>
        </Modal>
      ) : null}

      {modal?.kind === "notice" ? (
        <Modal title={modal.title} okLabel="知道了" onClose={closeModal}>
          <p className="meta">
            {modal.lines.map((line, idx) => (
              <Fragment key={idx}>{idx ? <br /> : null}{line}</Fragment>
            ))}
          </p>
        </Modal>
      ) : null}

      {modal?.kind === "flow" && item ? (
        <Modal
          title="审批"
          okLabel={canApprove ? "通过" : "关闭"}
          onClose={closeModal}
          onConfirm={submitFlow}
          extraClass="work-modal"
          error={modalError}
          footerExtra={canApprove ? (
            <button type="button" className="btn" onClick={rejectFlow}>驳回</button>
          ) : null}
        >
          <div className="work-flow-dialog">
            <p className="meta">{item.id} · {pending ? `当前节点 ${pending.step}（${pending.role}）` : "签批已完成"}</p>
            {approvals.length ? (
              <ol className="work-approve-steps" aria-label="审批流转">
                {approvals.map((row, idx) => {
                  let state = "待签";
                  let cls = "";
                  if (row.result === "同意") { state = "已通过"; cls = "is-done"; }
                  else if (row.result === "驳回") { state = "已驳回"; cls = "is-reject"; }
                  else if (pending && row.step === pending.step) { state = "待签"; cls = "is-now"; }
                  const tone = workStatusTone(row.result === "驳回" ? "已驳回" : row.result === "同意" ? "合格" : "待审批");
                  return (
                    <li key={`${row.step}-${idx}`} className={cls}>
                      <div className="work-approve-step-title">{row.step}</div>
                      <p className="meta work-approve-step-role">审批岗位 · {row.role}</p>
                      <span className={`dot ${tone}`}>{state}</span>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="meta">未配置审批链</p>}
            {canApprove ? (
              <label className="modal-field">审批意见（必填）
                <textarea id="wo-opinion" className="field" rows={3} value={opinion} placeholder="填写本节点审批说明"
                  onChange={(e) => { setOpinion(e.currentTarget.value); setModalError(""); }} />
              </label>
            ) : pending
              ? <p className="meta">当前节点需「{pending.role}」审批，您的岗位为「{data?.operator?.role || "当前用户"}」，仅可查看。</p>
              : null}
          </div>
        </Modal>
      ) : null}

      {modal?.kind === "accept" ? (
        <Modal title="完工验收" onClose={closeModal} onConfirm={submitAccept}>
          <div className="form-fields">
            <label>验收时间
              <input className="field" id="wo-acc-time" value={acceptForm.time}
                onChange={(e) => setAcceptForm({ ...acceptForm, time: e.currentTarget.value })} />
            </label>
            <label>验收人
              <select className="field" id="wo-acc-person" value={acceptForm.person}
                onChange={(e) => setAcceptForm({ ...acceptForm, person: e.currentTarget.value })}>
                {people.map((row) => <option key={row.name} value={row.name}>{row.name}</option>)}
              </select>
            </label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}

