/**
 * 作业工单（t5/tickets）业务口径：从 app.js 的 workOrder* / bindWorkOrderActions /
 * workOrderSubmitErrors / applyWorkApproval 平移。页面只负责渲染与弹窗编排。
 */
import { nowTime } from "@/lib/alerts";
import {
  firstPersonByRole,
  peopleByRole,
  workOrderPlace,
  workOrderTypeLabel,
  workTypeById,
} from "@/lib/archive";
import { WORK_APPROVAL_DEFAULT, plantName, workTypeLevels } from "@/lib/configCenter";
import type {
  SafetyData,
  TimelineEntry,
  WorkMeasure,
  WorkOrder,
  WorkPerson,
  WorkType,
} from "@/types/safety";

export const WORK_FLOW = ["草稿", "待审批", "已签发", "作业中", "待销项", "已归档"] as const;
export const WORK_OPEN = ["新建", "草稿", "待审批", "已签发", "作业中", "待销项", "已驳回"] as const;
export const WORK_STATUS_FILTERS = ["在办", "待审批", "已归档", "全部"] as const;
export const WORK_MEASURE_RESULTS = ["是", "否", "不适用"] as const;
export const WORK_TICKET_ROLES = ["申请人", "作业负责人", "作业人", "监护人", "动火人", "采样人"] as const;
export { WORK_APPROVAL_DEFAULT };

export interface ApprovalRow {
  step: string;
  role?: string;
  result?: string;
  opinion?: string;
  actor?: string;
  time?: string;
  [key: string]: unknown;
}

export interface WorkPersonOption { name: string; job: string }

export function workExtras(type: WorkType | null): Record<string, any> {
  return (type?.extras as Record<string, any>) || {};
}

export function workPeopleOptions(data: SafetyData | null): WorkPersonOption[] {
  const active = (data?.employees || []).filter((row) => row.status === "在册");
  if (active.length) return active.map((row) => ({ name: row.name, job: String(row.job || "") }));
  const names = new Map<string, string>();
  (data?.people || []).forEach((p) => names.set(String(p.name ?? ""), String(p.job ?? "")));
  (data?.sysUsers || []).forEach((u) => {
    if (!names.has(u.name)) names.set(u.name, String(u.role || ""));
  });
  (data?.workCerts || []).forEach((row) => {
    if (row.person && !names.has(row.person)) names.set(row.person, "");
  });
  return [...names.entries()].map(([name, job]) => ({ name, job }));
}

export function workOrgOptions(data: SafetyData | null): string[] {
  const names = new Set<string>();
  (data?.plants || []).forEach((p) => { if (p.id !== "all") names.add(p.name); });
  (data?.orgs || []).forEach((o) => names.add(o));
  (data?.sysUsers || []).forEach((u) => { if (u.org) names.add(String(u.org)); });
  return [...names];
}

export function lookupWorkCert(
  data: SafetyData | null,
  person?: string,
  cert?: string,
): { qual: string; certNo: string } {
  if (!person || !cert) return { qual: "合格", certNo: "" };
  const emp = (data?.employees || []).find((row) => row.name === person);
  const row = (data?.workCerts || []).find((item) => item.cert === cert && (
    (emp && item.employeeId === emp.id) || item.person === person
  ));
  if (!row) return { qual: "缺失", certNo: "" };
  return { qual: row.status || "合格", certNo: row.no || "" };
}

export function workPersonSnapshot(
  data: SafetyData | null,
  name: string,
  roleOnTicket: string,
  type: WorkType | null,
): WorkPerson {
  const qualRule = (type?.quals || []).find((row) => row.role === roleOnTicket);
  const cert = qualRule?.cert || "";
  const found = lookupWorkCert(data, name, cert);
  return {
    name,
    roleOnTicket,
    cert,
    certNo: found.certNo,
    qual: cert && qualRule?.required ? found.qual : (cert ? found.qual : "合格"),
  };
}

export function workPersonCertSuffix(data: SafetyData | null, name: string, certNames: string[]): string {
  for (const cert of certNames) {
    const found = lookupWorkCert(data, name, cert);
    if (found.qual === "合格" || found.certNo) return ` · ${cert}${found.certNo ? ` ${found.certNo}` : ""}`;
  }
  const row = (data?.workCerts || []).find((item) => (
    item.person === name && item.status === "合格" && (certNames.length === 0 || certNames.includes(item.cert))
  ));
  if (row?.cert) return ` · ${row.cert}${row.no ? ` ${row.no}` : ""}`;
  return "";
}

export function cloneWorkMeasures(type: WorkType | null): WorkMeasure[] {
  return (type?.measures || []).map((row) => {
    const name = typeof row === "string" ? row : row.name;
    const keys = typeof row === "string" ? [] : (row.fills || []);
    const fills: Record<string, string> = {};
    keys.forEach((key) => { fills[key] = ""; });
    return { name, result: "", confirmer: "", fills };
  });
}

export function cloneWorkApprovals(type: WorkType | null): ApprovalRow[] {
  const chain = Array.isArray(type?.approval) ? type!.approval! : [];
  const steps = chain.length ? chain : WORK_APPROVAL_DEFAULT;
  return steps.map((row) => ({
    step: row.step,
    role: row.role,
    result: "",
    opinion: "",
    actor: "",
    time: "",
  }));
}

export function workPendingApproval(order: WorkOrder): ApprovalRow | null {
  return ((order.approvals || []) as ApprovalRow[]).find((row) => !row.result) || null;
}

export function workCanApproveNode(
  data: SafetyData | null,
  item: WorkOrder,
  node: ApprovalRow | null,
): boolean {
  if (!item || item.status !== "待审批" || !node || node.result) return false;
  const role = (data?.operator?.role || "").trim();
  if (role.includes("超级管理员") || role === "系统管理员") return true;
  const need = (node.role || "").trim();
  if (role && need && (role === need || role.includes(need) || need.includes(role))) return true;
  const opName = data?.operator?.name || "";
  if (!opName) return false;
  return peopleByRole(item, node.role || "").includes(opName)
    || (node.role === "作业负责人" && (firstPersonByRole(item, "作业负责人") === opName || item.applicant === opName));
}

export function pushWorkLog(data: SafetyData | null, order: WorkOrder, status: string, note: string): void {
  order.timeline = order.timeline || [];
  order.timeline.push({
    status,
    time: nowTime(),
    actor: data?.operator?.name || "值班员",
    note: note || "",
  });
}

export function workNowStamp(hour = 8, minute = 0): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(hour)}:${pad(minute)}`;
}

export function workOrderStepIndex(order: WorkOrder): number {
  if (order.status === "新建") return WORK_FLOW.indexOf("草稿");
  if (order.status === "已驳回") return WORK_FLOW.indexOf("待审批");
  if (order.status === "已作废") return -1;
  return WORK_FLOW.indexOf(order.status as typeof WORK_FLOW[number]);
}

const WORK_POST_STAGE_LABELS = ["已签发", "作业执行", "完工待销项", "已归档"] as const;

export interface WorkTimelineStep {
  name: string;
  time: string;
  actor: string;
  note: string;
  state: "done" | "now";
}

function workTimelineLogHit(order: WorkOrder, names: string[]): { time: string; actor: string; note: string } | null {
  const rows = order.timeline || [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (names.includes(row.status || "") || names.some((name) => (row.note || "").includes(name))) {
      return { time: row.time || "", actor: row.actor || "", note: row.note || "" };
    }
  }
  return null;
}

function workTimelineShiftClock(time: string, minutes: number): string {
  const match = String(time || "").match(/(\d{1,2}):(\d{2})$/);
  if (!match) return time;
  let hour = Number(match[1]);
  let minute = Number(match[2]) + minutes;
  while (minute < 0) {
    minute += 60;
    hour -= 1;
  }
  while (minute >= 60) {
    minute -= 60;
    hour += 1;
  }
  hour = ((hour % 24) + 24) % 24;
  const clock = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return String(time).replace(/\d{1,2}:\d{2}$/, clock);
}

/** 草稿编制时间：优先用工单流水；历史票没有「草稿」记录时，按首次提交/审批往前补 */
function workTimelineDraftHit(order: WorkOrder): { time: string; actor: string; note: string } {
  const logged = workTimelineLogHit(order, ["草稿", "新建"]);
  if (logged?.time) return { ...logged, note: logged.note || "创建工单" };

  const anchors = [
    ...(order.timeline || []).map((row) => row.time || ""),
    ...((order.approvals || []) as ApprovalRow[]).map((row) => row.time || ""),
    String(order.start || "").replace(/^\S+\s+/, ""),
  ].filter((time) => /\d{1,2}:\d{2}/.test(time));
  const earliest = anchors.slice().sort((a, b) => a.localeCompare(b))[0] || "";
  const actor = order.applicant
    || firstPersonByRole(order, "作业负责人")
    || order.timeline?.[0]?.actor
    || "";
  return {
    time: earliest ? workTimelineShiftClock(earliest, -8) : "",
    actor,
    note: "创建工单",
  };
}

/** 审批链（工单未写入时按作业类型默认链展示） */
export function workTimelineApprovalRows(data: SafetyData | null, order: WorkOrder): ApprovalRow[] {
  const rows = (order.approvals || []) as ApprovalRow[];
  if (rows.length) return rows;
  return cloneWorkApprovals(workTypeById(data, order.typeId));
}

export function workTimelineStageNames(data: SafetyData | null, order: WorkOrder): string[] {
  const approvals = workTimelineApprovalRows(data, order);
  return ["草稿编制", ...approvals.map((row) => row.step || "审批"), ...WORK_POST_STAGE_LABELS];
}

function workTimelineMaxReachedIndex(
  order: WorkOrder,
  approvals: ApprovalRow[],
  capAt?: number,
): number {
  const postStart = 1 + approvals.length;
  const postOff: Record<string, number> = { 已签发: 0, 作业中: 1, 待销项: 2, 已归档: 3 };
  let maxIdx = 0;
  (order.timeline || []).forEach((row) => {
    const st = row.status || "";
    if (st === "草稿" || st === "新建") maxIdx = Math.max(maxIdx, 0);
    if (st === "待审批") maxIdx = Math.max(maxIdx, 1);
    const off = postOff[st];
    if (off != null) maxIdx = Math.max(maxIdx, postStart + off);
  });
  approvals.forEach((row, i) => {
    if (row.result) maxIdx = Math.max(maxIdx, 1 + i);
  });
  if (capAt != null) return Math.min(maxIdx, capAt);
  return maxIdx;
}

export function workTimelineNowIndex(data: SafetyData | null, order: WorkOrder): number {
  const approvals = workTimelineApprovalRows(data, order);
  const postStart = 1 + approvals.length;
  const status = order.status || "草稿";
  if (status === "新建" || status === "草稿") return 0;
  if (status === "已作废") return workTimelineMaxReachedIndex(order, approvals);
  if (status === "待审批") {
    const pending = workPendingApproval(order);
    const idx = pending ? approvals.findIndex((row) => row.step === pending.step) : 0;
    return 1 + Math.max(0, idx);
  }
  if (status === "已驳回") {
    const rejectedIdx = approvals.findIndex((row) => row.result === "驳回");
    return 1 + (rejectedIdx >= 0 ? rejectedIdx : 0);
  }
  const postOff: Record<string, number> = { 已签发: 0, 作业中: 1, 待销项: 2, 已归档: 3 };
  const off = postOff[status];
  if (off == null) return 0;
  return postStart + off;
}

function workTimelineRejectedAt(order: WorkOrder, approvals: ApprovalRow[]): number {
  const fromRow = approvals.findIndex((row) => row.result === "驳回");
  if (fromRow >= 0) return fromRow;
  if (order.status === "已驳回" && workTimelineLogHit(order, ["已驳回"])) return 0;
  return -1;
}

function workTimelineOperationTitle(row: TimelineEntry): string | null {
  const st = row.status || "";
  const note = row.note || "";
  if (st === "已驳回") return "审批驳回";
  if (st === "已作废") return "工单作废";
  if (note.includes("气体分析")) return "气体分析";
  if (st === "草稿" && /保存/.test(note)) return /保存工单/.test(note) ? "保存工单" : "保存修改";
  if (st === "待审批") {
    if (/提交/.test(note)) return "提交审批";
    // 「××通过，待××」已落在对应审批阶段上，不再另插「审批流转」
    if (/通过，待/.test(note)) return null;
    if (/驳回/.test(note)) return "审批驳回";
    return null;
  }
  if (st === "已归档" && /完工验收/.test(note)) return "完工验收";
  if (st === "作业中" && note && !/开始作业/.test(note)) return "作业记录";
  return null;
}

function workTimelineSupplementalSteps(order: WorkOrder, main: WorkTimelineStep[]): WorkTimelineStep[] {
  const skipNote = new Set<string>();
  main.forEach((step) => {
    if (step.time && step.note) skipNote.add(`${step.time}|${step.note}`);
    if (step.name.includes("驳回") && step.time) skipNote.add(`reject|${step.time}|${step.note}`);
  });

  const extra: WorkTimelineStep[] = [];
  const rows = [...(order.timeline || [])].sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));
  rows.forEach((row) => {
    const title = workTimelineOperationTitle(row);
    if (!title) return;
    const note = row.note || "";
    if (skipNote.has(`${row.time}|${note}`)) return;
    if (title === "审批驳回" && [...skipNote].some((key) => key.startsWith("reject|") && key.includes(String(row.time || "")))) return;
    extra.push({
      name: title,
      time: row.time || "",
      actor: row.actor || "",
      note,
      state: "done",
    });
  });
  return extra;
}

/** 阶段保持流程顺序（无时间的草稿编制始终在最前）；操作记录按时间插入 */
function workTimelineMergeChronological(
  stages: WorkTimelineStep[],
  operations: WorkTimelineStep[],
): WorkTimelineStep[] {
  const ops = [...operations].sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));
  const out: WorkTimelineStep[] = [];
  let opIdx = 0;
  stages.forEach((stage) => {
    const stageTime = stage.time || "";
    while (opIdx < ops.length) {
      const opTime = ops[opIdx].time || "";
      if (!stageTime) break;
      if (opTime && opTime <= stageTime) {
        out.push(ops[opIdx]);
        opIdx += 1;
      } else {
        break;
      }
    }
    out.push(stage);
  });
  while (opIdx < ops.length) {
    out.push(ops[opIdx]);
    opIdx += 1;
  }
  return out;
}

/** 固定阶段条 + 驳回/作废/气体/流转等操作记录；按时间正序 */
export function workTimelineSteps(data: SafetyData | null, order: WorkOrder): WorkTimelineStep[] {
  const approvals = workTimelineApprovalRows(data, order);
  const names = workTimelineStageNames(data, order);
  const nowIdx = workTimelineNowIndex(data, order);
  const rejectedAt = workTimelineRejectedAt(order, approvals);

  const packed: Array<{ time: string; actor: string; note: string } | null> = [workTimelineDraftHit(order)];

  approvals.forEach((row, i) => {
    if (row.result) {
      const note = row.result === "驳回"
        ? ["驳回", row.opinion].filter(Boolean).join(" · ")
        : [row.result, row.opinion].filter(Boolean).join(" · ");
      packed.push({
        time: row.time || "",
        actor: row.actor || row.role || "",
        note,
      });
    } else if (rejectedAt === i) {
      const hit = workTimelineLogHit(order, ["已驳回"]);
      packed.push(hit ? { time: hit.time, actor: hit.actor, note: hit.note } : null);
    } else if (order.status === "待审批" && workPendingApproval(order)?.step === row.step) {
      const submit = workTimelineLogHit(order, ["待审批"]);
      packed.push({
        time: submit?.time || "",
        actor: row.role || submit?.actor || "",
        note: submit?.note?.includes("提交") ? submit.note : "待签批",
      });
    } else {
      packed.push(null);
    }
  });

  const postStatus = ["已签发", "作业中", "待销项", "已归档"];
  WORK_POST_STAGE_LABELS.forEach((_, i) => {
    packed.push(workTimelineLogHit(order, [postStatus[i]]) || null);
  });

  const out: WorkTimelineStep[] = [];
  names.forEach((name, index) => {
    if (index > nowIdx) return;
    const hit = packed[index];
    const state: WorkTimelineStep["state"] = index < nowIdx ? "done" : "now";
    let displayName = name;
    if (index > 0 && index < 1 + approvals.length) {
      const appr = approvals[index - 1];
      if (appr.result === "驳回" || (order.status === "已驳回" && index === nowIdx)) {
        displayName = `${name} · 驳回`;
      } else if (appr.result === "同意") {
        displayName = `${name} · 通过`;
      }
    }
    out.push({
      name: displayName,
      time: hit?.time || "",
      actor: hit?.actor || "",
      note: hit?.note || "",
      state,
    });
  });

  const supplemental = workTimelineSupplementalSteps(order, out);
  const merged = workTimelineMergeChronological(out, supplemental);
  if (order.status === "已作废") {
    const voidIdx = merged.findIndex((row) => row.name === "工单作废");
    if (voidIdx >= 0) {
      merged.forEach((row, i) => {
        row.state = i < voidIdx ? "done" : i === voidIdx ? "now" : "done";
      });
    }
  }
  return merged;
}

export function workOrderMatches(
  data: SafetyData | null,
  order: WorkOrder,
  filter: string,
  query: string,
  typeId: string,
): boolean {
  if (typeId && order.typeId !== typeId) return false;
  if (filter === "在办" && !WORK_OPEN.includes(order.status as typeof WORK_OPEN[number])) return false;
  if (filter === "待审批" && order.status !== "待审批") return false;
  if (filter === "已归档" && order.status !== "已归档") return false;
  const q = (query || "").trim().toLowerCase();
  if (!q) return true;
  const people = (order.people || []).map((p) => p.name).join(" ");
  const hay = `${order.id} ${workOrderTypeLabel(data, order)} ${workOrderPlace(data, order)} ${people} ${order.applicant || ""} ${order.content || ""}`.toLowerCase();
  return hay.includes(q);
}

/** editing 仅针对当前聚焦工单，等价于 app.js 的 editingIds.has(item.id) */
export function workOrderIsEditing(item: WorkOrder | null, editing: boolean): boolean {
  if (!item) return false;
  if (item.status === "新建") return true;
  return (item.status === "草稿" || item.status === "已驳回") && editing;
}

export function workOrderActions(
  _data: SafetyData | null,
  item: WorkOrder,
  editing: boolean,
): Array<[string, string, boolean]> {
  const isEditing = workOrderIsEditing(item, editing);
  if (item.status === "新建") return [["save", "保存", true], ["void", "作废", false]];
  if (item.status === "草稿") {
    if (isEditing) return [["save", "保存", true], ["cancel-edit", "取消", false], ["void", "作废", false]];
    return [["edit", "编辑", false], ["submit", "提交审批", true], ["void", "作废", false]];
  }
  if (item.status === "待审批") return [["flow", "审批", true]];
  if (item.status === "已签发") return [["start", "开始作业", true]];
  if (item.status === "作业中") return [["close-ask", "申请验收", true]];
  if (item.status === "待销项") return [["archive", "完工验收", true]];
  if (item.status === "已驳回") {
    if (isEditing) return [["save", "保存", true], ["cancel-edit", "取消", false], ["void", "作废", false]];
    return [["edit", "编辑", false], ["submit", "重新提交", true], ["void", "作废", false]];
  }
  return [];
}

function workHoursBetween(start?: string, end?: string): number {
  const a = Date.parse(String(start || "").replace(" ", "T"));
  const b = Date.parse(String(end || "").replace(" ", "T"));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return (b - a) / 3600000;
}

export function parseBriefedToNames(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((name) => String(name).trim()).filter(Boolean);
  return String(value).split(/[、,，;；]/).map((name) => name.trim()).filter(Boolean);
}

export function formatBriefedTo(names: string[]): string {
  return names.filter(Boolean).join("、");
}

/** app.js workOrderSubmitErrors：提交审批前的完整校验 */
export function workOrderSubmitErrors(data: SafetyData | null, item: WorkOrder): string[] {
  const type = workTypeById(data, item.typeId);
  const extras = workExtras(type);
  const errors: string[] = [];
  if (!item.content) errors.push("请填写作业内容。");
  if (!item.applyOrg) errors.push("请填写申请单位。");
  if (!item.applicant) errors.push("请填写申请人。");
  if (!firstPersonByRole(item, "作业负责人") && !item.applicant) errors.push("请指定作业负责人。");
  if (!peopleByRole(item, "作业人").length) errors.push("请指定作业人。");
  if (!firstPersonByRole(item, "监护人") && !item.guardian) errors.push("请指定监护人。");
  if (extras.hotWorker && !item.hotSpot) errors.push("请填写动火设施/部位。");
  if (extras.heightRequired && !item.height) errors.push("请填写作业高度。");
  const maxH = extras.maxHours || type?.validityHours;
  if (maxH && workHoursBetween(item.start, item.end) > maxH + 0.01) errors.push(`作业时长不能超过 ${maxH} 小时。`);
  (item.people || []).forEach((row) => {
    const rule = (type?.quals || []).find((q) => q.role === row.roleOnTicket);
    if (rule?.required && (row.qual === "缺失" || row.qual === "过期")) {
      errors.push(`${row.roleOnTicket} ${row.name} 的${rule.cert || "资格"}为${row.qual}。`);
    }
  });
  (item.measures || []).forEach((row, i) => {
    if (!row.result) errors.push(`安全措施第 ${i + 1} 条未确认。`);
    else if (!row.confirmer) errors.push(`安全措施第 ${i + 1} 条缺少确认人。`);
  });
  if (extras.gas) {
    const checks = (item.gasChecks || []) as Array<Record<string, unknown>>;
    if (!checks.length) errors.push("请至少录入一条作业前气体分析。");
    else {
      const limit = Number(extras.gasLimit) || 20;
      checks.forEach((row, i) => {
        const lel = Number(row.lel);
        if (!Number.isFinite(lel)) errors.push(`气体分析第 ${i + 1} 条缺少 %LEL。`);
        else if (lel >= limit) errors.push(`气体分析第 ${i + 1} 条 %LEL 未达合格标准（<${limit}%）。`);
        if (!row.sampler) errors.push(`气体分析第 ${i + 1} 条缺少采样人。`);
      });
    }
  }
  if (!item.briefBy || !parseBriefedToNames(item.briefedTo).length) {
    errors.push("请完成安全交底（交底人、接受交底人）。");
  }
  return errors;
}

/** app.js applyWorkApproval：返回空字符串表示成功 */
export function applyWorkApproval(
  data: SafetyData,
  item: WorkOrder,
  reject: boolean,
  opinion: string,
): string {
  const node = workPendingApproval(item);
  if (!node) return "";
  const text = opinion.trim();
  if (!text) return reject ? "请填写驳回意见。" : "请填写审批意见。";
  node.result = reject ? "驳回" : "同意";
  node.opinion = text;
  node.actor = data.operator?.name || "值班员";
  node.time = nowTime();
  if (reject) {
    item.status = "已驳回";
    pushWorkLog(data, item, "已驳回", `${node.step}驳回：${text}`);
  } else if (!workPendingApproval(item)) {
    item.status = "已签发";
    pushWorkLog(data, item, "已签发", `${node.step}通过，签发`);
  } else {
    const next = workPendingApproval(item)!;
    pushWorkLog(data, item, "待审批", `${node.step}通过，待${next.step}`);
  }
  return "";
}

export interface WorkLogRow {
  time: string;
  status: string;
  actor: string;
  note: string;
}

/** 时间线 + 已签批的审批记录，按时间合并成一条流 */
export function workMergedLog(order: WorkOrder): WorkLogRow[] {
  const rows: WorkLogRow[] = [];
  (order.timeline || []).forEach((row) => {
    rows.push({
      time: row.time || "",
      status: row.status || "",
      actor: row.actor || "",
      note: row.note || "",
    });
  });
  ((order.approvals || []) as ApprovalRow[]).filter((row) => row.result).forEach((row) => {
    const note = `签字 ${row.actor || "—"}${row.opinion ? ` · 意见：${row.opinion}` : ""}`;
    const dup = rows.some((item) => item.time === (row.time || "") && (item.note || "").includes(row.step || ""));
    if (dup) return;
    rows.push({
      time: row.time || "",
      status: `${row.step || "审批"} · ${row.result}`,
      actor: row.role || row.actor || "",
      note,
    });
  });
  return rows.sort((a, b) => String(b.time).localeCompare(String(a.time)));
}

/** 创建工单：可带弹窗里填好的关键信息 */
export function createNewWorkOrder(data: SafetyData, seed?: Partial<WorkOrderCreateDraft>): string {
  const types = (data.workTypes || []).filter((row) => row.enabled);
  if (!types.length) return "";
  const type = types.find((row) => row.id === seed?.typeId) || types[0];
  const levels = workTypeLevels(type);
  const draft: WorkOrder = {
    id: nextWorkOrderId(data),
    status: "草稿",
    typeId: type.id,
    level: levels.includes(Number(type.level)) ? Number(type.level) : (levels[0] || 1),
    measures: cloneWorkMeasures(type),
    approvals: cloneWorkApprovals(type),
    risks: [],
    riskNote: "",
    gasChecks: [],
    gasStandard: workExtras(type).gasStandard || "",
    zoneIds: [],
    place: "",
    plant: "",
    start: workNowStamp(8, 0),
    end: workNowStamp(16, 0),
    content: "",
    hotSpot: "",
    applyOrg: workOrgOptions(data)[0] || "",
    applicant: "",
    people: [],
    timeline: [{ status: "草稿", time: nowTime(), actor: data.operator?.name || "值班员", note: "创建工单" }],
  };
  data.workOrders = data.workOrders || [];
  data.workOrders.unshift(draft);
  if (seed) {
    const form = { ...formFromOrder(data, draft), ...seed };
    applyFormToOrder(data, draft, form);
    syncTypeDerived(data, draft, form);
    if (seed.risks) draft.risks = [...seed.risks];
    if (seed.riskNote != null) draft.riskNote = seed.riskNote;
    if (seed.measures?.length) draft.measures = seed.measures.map((row) => ({
      ...row,
      fills: { ...(row.fills || {}) },
    }));
    if (seed.briefBy) draft.briefBy = seed.briefBy;
    if (seed.briefedTo?.length) draft.briefedTo = formatBriefedTo(seed.briefedTo);
  }
  return draft.id;
}

export function nextWorkOrderId(data: SafetyData): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const n = (data.workOrders || []).filter((row) => (row.id || "").includes(stamp)).length + 1;
  return `WO-${stamp}-${String(n).padStart(2, "0")}`;
}

/** 编辑表单字段写回工单（对应 fillWorkOrderFromDialog + collectWorkPeople） */
export interface WorkOrderFormState {
  typeId: string;
  level: number;
  zoneId: string;
  applyOrg: string;
  applicant: string;
  supervisor: string;
  workers: string[];
  hotWorkers: string[];
  guardian: string;
  start: string;
  end: string;
  content: string;
  height: string;
  hotSpot: string;
}

/** 创建工单弹窗：基本信息 + 风险措施 */
export interface WorkOrderCreateDraft extends WorkOrderFormState {
  risks: string[];
  riskNote: string;
  measures: WorkMeasure[];
  briefBy: string;
  briefedTo: string[];
}

export function emptyWorkOrderCreateDraft(data: SafetyData | null): WorkOrderCreateDraft {
  const type = (data?.workTypes || []).find((row) => row.enabled) || null;
  const levels = workTypeLevels(type ?? ({} as WorkType));
  const operator = data?.operator?.name || "";
  return {
    typeId: type?.id || "",
    level: levels.includes(Number(type?.level)) ? Number(type?.level) : (levels[0] || 1),
    zoneId: "",
    applyOrg: workOrgOptions(data)[0] || "",
    applicant: operator,
    supervisor: operator,
    workers: [],
    hotWorkers: [],
    guardian: "",
    start: workNowStamp(8, 0),
    end: workNowStamp(16, 0),
    content: "",
    height: "",
    hotSpot: "",
    risks: [],
    riskNote: "",
    measures: cloneWorkMeasures(type).map((row) => ({
      ...row,
      confirmer: operator,
    })),
    briefBy: operator,
    briefedTo: [],
  };
}

export function workCreateDraftForType(data: SafetyData | null, draft: WorkOrderCreateDraft, typeId: string): WorkOrderCreateDraft {
  const type = workTypeById(data, typeId);
  const levels = workTypeLevels(type ?? ({} as WorkType));
  const keep = Number(draft.level);
  const level = levels.includes(keep)
    ? keep
    : (levels.includes(Number(type?.level)) ? Number(type?.level) : (levels[0] || 1));
  const allowed = new Set(type?.riskOptions || []);
  const zoneIds = type?.zoneIds?.length ? type.zoneIds : [];
  const zoneId = zoneIds.length && draft.zoneId && !zoneIds.includes(draft.zoneId) ? "" : draft.zoneId;
  return {
    ...draft,
    typeId,
    level,
    zoneId,
    risks: draft.risks.filter((name) => allowed.has(name)),
    measures: cloneWorkMeasures(type).map((row) => ({
      ...row,
      confirmer: row.confirmer || draft.supervisor || draft.applicant || "",
    })),
  };
}

export function formFromOrder(data: SafetyData | null, item: WorkOrder): WorkOrderFormState {
  return {
    typeId: item.typeId || (data?.workTypes || []).find((row) => row.enabled)?.id || "",
    level: Number(item.level ?? 1),
    zoneId: item.zoneIds?.[0] || "",
    applyOrg: item.applyOrg || "",
    applicant: item.applicant || "",
    supervisor: firstPersonByRole(item, "作业负责人") || item.applicant || "",
    workers: peopleByRole(item, "作业人"),
    hotWorkers: peopleByRole(item, "动火人"),
    guardian: firstPersonByRole(item, "监护人") || item.guardian || "",
    start: item.start || workNowStamp(8, 0),
    end: item.end || workNowStamp(16, 0),
    content: item.content || "",
    height: item.height || "",
    hotSpot: item.hotSpot || "",
  };
}

export function applyFormToOrder(data: SafetyData, item: WorkOrder, form: WorkOrderFormState): void {
  const type = workTypeById(data, form.typeId);
  const extras = workExtras(type);
  const zone = (data.zones || []).find((row) => row.id === form.zoneId);
  item.typeId = type?.id || form.typeId;
  item.level = form.level;
  item.plant = zone?.plant ? plantName(data, zone.plant) : "";
  item.zoneIds = form.zoneId ? [form.zoneId] : [];
  item.place = zone?.name || "";
  item.start = form.start;
  item.end = form.end;
  item.content = form.content.trim();
  item.applyOrg = form.applyOrg;
  item.applicant = form.applicant;
  item.height = form.height.trim();
  item.hotSpot = extras.hotWorker ? form.hotSpot.trim() : "";

  const rows: WorkPerson[] = [];
  const push = (name: string, role: string) => {
    if (!name) return;
    if (rows.some((row) => row.name === name && row.roleOnTicket === role)) return;
    rows.push(workPersonSnapshot(data, name, role, type));
  };
  push(form.applicant, "申请人");
  push(form.supervisor, "作业负责人");
  form.workers.forEach((name) => push(name, "作业人"));
  push(form.guardian, "监护人");
  if (extras.hotWorker) (form.hotWorkers.length ? form.hotWorkers : form.workers).forEach((name) => push(name, "动火人"));
  item.people = rows;
  item.briefBy = form.supervisor || form.applicant;
  item.guardian = form.guardian;
  if (!parseBriefedToNames(item.briefedTo).length && form.workers.length) {
    item.briefedTo = formatBriefedTo(form.workers);
  }
}

export function syncTypeDerived(data: SafetyData, item: WorkOrder, form: WorkOrderFormState): void {
  const type = workTypeById(data, form.typeId);
  if ((item.measures || []).length !== (type?.measures || []).length) item.measures = cloneWorkMeasures(type);
  if ((item.approvals || []).length !== (type?.approval || []).length) item.approvals = cloneWorkApprovals(type);
  item.gasStandard = workExtras(type).gasStandard || "";
}

export function workPeopleSelectOptions(data: SafetyData | null): Array<{ value: string; label: string }> {
  return workPeopleOptions(data).map((row) => ({ value: row.name, label: row.job ? `${row.name} · ${row.job}` : row.name }));
}

export function workHotPeopleSelectOptions(data: SafetyData | null): Array<{ value: string; label: string }> {
  return workPeopleOptions(data).map((row) => ({
    value: row.name,
    label: `${row.name}${workPersonCertSuffix(data, row.name, ["特种作业资格证", "动火作业证"])}`,
  }));
}

export function workAcceptStamp(): string {
  return `${new Date().toISOString().slice(0, 10)} ${nowTime()}`;
}
