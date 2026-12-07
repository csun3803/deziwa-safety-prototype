/** 告警中心（t2）业务口径：从 app.js 的 renderAlertFlow / bindAlertActions 平移 */
import { LEVEL_NAME, workOrdersForAlert } from "@/lib/analysis";
import { cameraName, eventsForAlert } from "@/lib/archive";
import type { AlertDisposeAttachment, AlertItem, CameraItem, SafetyData, SafetyEvent, WorkOrder } from "@/types/safety";

export const ALERT_FLOW = ["待签收", "核查中", "处理中", "待复核", "已办结"] as const;
/** 告警处置阶段：与 ALERT_FLOW 一一对应，进入该状态才出现 */
export const ALERT_STAGE_LABELS = [
  "告警生成，待签收",
  "已签收，进入核查",
  "已核查，进入处理",
  "已处置，进入复核",
  "复核完成，已办结",
] as const;
export const ALERT_STATUS_FILTERS = ["全部", "待签收", "处理中", "已办结"] as const;

export interface AlertTimelineStep {
  name: string;
  time: string;
  actor: string;
  note: string;
  state: "done" | "now";
}

function timelineHit(item: AlertItem, names: string[]): { time: string; actor: string; note: string } | null {
  const rows = item.timeline || [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (names.includes(row.status || "") || names.some((name) => (row.note || "").includes(name))) {
      return { time: row.time || "", actor: row.actor || "", note: row.note || "" };
    }
  }
  return null;
}

/** 按当前状态补齐时间线：与顶栏流程一一对应，未进入的阶段不出现 */
export function alertTimelineSteps(item: AlertItem): AlertTimelineStep[] {
  const status = item.status || "待签收";
  const nowIdx = Math.max(0, ALERT_FLOW.indexOf(status as typeof ALERT_FLOW[number]));
  const formal = timelineHit(item, ["正式告警", "人工登记", "原始事件", "AI识别", "待签收"])
    || { time: item.time || "", actor: "规则引擎", note: item.type || "" };
  const ack = timelineHit(item, ["签收", "核查中"])
    || (item.lastAction === "签收" ? { time: item.time || "", actor: String(item.assignee || ""), note: "值班签收" } : null);
  const handle = timelineHit(item, ["处理中"]);
  const review = timelineHit(item, ["待复核"]);
  const close = timelineHit(item, ["已办结"]);
  const packed: Array<{ time: string; actor: string; note: string } | null> = [
    formal,
    ack,
    handle,
    review,
    close,
  ];
  const out: AlertTimelineStep[] = [];
  ALERT_STAGE_LABELS.forEach((name, index) => {
    if (index > nowIdx) return;
    const hit = packed[index];
    if (index > 0 && index < nowIdx && !hit) return;
    const state: AlertTimelineStep["state"] = index < nowIdx ? "done" : "now";
    out.push({
      name,
      time: hit?.time || (index === 0 ? item.time || "" : ""),
      actor: hit?.actor || "",
      note: hit?.note || "",
      state,
    });
  });
  return out;
}

export interface AlertQuery {
  id: string;
  type: string;
  place: string;
  assignee: string;
}

export const EMPTY_ALERT_QUERY: AlertQuery = { id: "", type: "", place: "", assignee: "" };

const PLANT_ASSIGNEE: Record<string, string> = {
  湿法分厂: "湿法分厂值班",
  选矿分厂: "选矿分厂值班",
  尾矿库作业区: "尾矿库值班",
};

export function defaultPlantAssignee(plant?: string): string {
  return PLANT_ASSIGNEE[plant ?? ""] || "当班值班";
}

export function operatorDefaultAssignee(data: SafetyData | null): string {
  const role = data?.operator?.role || "";
  if (role.includes("选矿")) return defaultPlantAssignee("选矿分厂");
  if (role.includes("尾矿")) return defaultPlantAssignee("尾矿库作业区");
  return defaultPlantAssignee("湿法分厂");
}

export function alertAssignee(item: AlertItem): string {
  return item.assignee || defaultPlantAssignee(item.plant);
}

export function isTransferredOutByMe(data: SafetyData | null, item: AlertItem): boolean {
  if (!item || item.status === "已办结") return false;
  if (item.lastTransferActor !== data?.operator?.name) return false;
  return alertAssignee(item) !== operatorDefaultAssignee(data);
}

export function alertDisplayStatus(data: SafetyData | null, item: AlertItem): string {
  return isTransferredOutByMe(data, item) ? "已转派" : item.status || "—";
}

function parseWait(wait: unknown): number | null {
  if (!wait || wait === "—") return null;
  const parts = String(wait).trim().split(":");
  if (parts.length !== 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 3600 + minutes * 60;
}

export function alertHeldDuration(item: AlertItem): string {
  if (item.status === "已办结") return "";
  const sec = parseWait(item.wait);
  if (sec == null || sec < 0) return "";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const min = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (d >= 1) return `${d}天${h}时`;
  if (h >= 1) return `${h}时${min}分`;
  if (min >= 1) return s ? `${min}分${s}秒` : `${min}分`;
  return `${s}秒`;
}

export function alertHeldText(item: AlertItem): string {
  const d = alertHeldDuration(item);
  return d ? `已到手 ${d}` : "";
}

export function statusCapsuleTone(status: string): string {
  if (status === "已办结" || status === "在线" || status === "真警") return "ok";
  if (status === "待签收" || status === "离线") return "danger";
  if (status === "待复核" || status === "处理中") return "info";
  if (status === "已转派" || status === "误报") return "muted";
  return "warn";
}

export function openAlertCount(data: SafetyData | null): number {
  return (data?.alerts || []).filter((row) => !row.workSuppressed && row.status !== "已办结").length;
}

export function filterAlerts(data: SafetyData | null, filter: string): AlertItem[] {
  return (data?.alerts || []).filter((item) => {
    if (item.workSuppressed) return false;
    if (filter === "待签收") {
      if (isTransferredOutByMe(data, item)) return false;
      return item.status === "待签收";
    }
    if (filter === "处理中") return ["核查中", "处理中", "待复核"].includes(item.status || "");
    if (filter === "已办结") return item.status === "已办结";
    return true;
  });
}

export function queryAlerts(rows: AlertItem[], query: AlertQuery, data: SafetyData | null): AlertItem[] {
  const idQ = query.id.trim().toLowerCase();
  const typeQ = query.type.trim().toLowerCase();
  const placeQ = query.place.trim().toLowerCase();
  const assigneeQ = query.assignee.trim().toLowerCase();
  return rows.filter((item) => {
    if (idQ && !(item.id || "").toLowerCase().includes(idQ)) return false;
    if (typeQ && !(item.type || "").toLowerCase().includes(typeQ)) return false;
    if (placeQ && !`${item.place || ""} ${item.plant || ""}`.toLowerCase().includes(placeQ)) return false;
    if (assigneeQ && !alertAssignee(item).toLowerCase().includes(assigneeQ)) return false;
    void data;
    return true;
  });
}

export function alertLinkedEvents(data: SafetyData | null, item: AlertItem): SafetyEvent[] {
  return eventsForAlert(data, item);
}

export function alertLinkedWorkOrders(data: SafetyData | null, item: AlertItem): WorkOrder[] {
  return workOrdersForAlert(data, item);
}

export function nearbyCameras(data: SafetyData | null, item: AlertItem): CameraItem[] {
  const x = item.x ?? 0;
  const y = item.y ?? 0;
  return (data?.cameras || [])
    .filter((cam) => cam.x != null && cam.y != null && cam.id !== item.camera)
    .slice()
    .sort((a, b) => Math.hypot((a.x ?? 0) - x, (a.y ?? 0) - y) - Math.hypot((b.x ?? 0) - x, (b.y ?? 0) - y))
    .slice(0, 4);
}

export interface TransferOption {
  value: string;
  label: string;
}

export function transferOptions(data: SafetyData | null): TransferOption[] {
  const seen = new Set<string>();
  const rows: TransferOption[] = [];
  const add = (value: string, label = value) => {
    if (seen.has(value)) return;
    seen.add(value);
    rows.push({ value, label });
  };
  (data?.orgs || []).forEach((name) => add(name));
  ["选矿现场值班", "湿法现场值班", "尾矿现场值班"].forEach((name) => add(name));
  (data?.people || []).forEach((person) => {
    const id = String(person.id ?? "");
    const name = String(person.name ?? "");
    const job = String(person.job ?? "");
    add(`person:${id}`, `${name}（${job}）`);
  });
  return rows;
}

export function manualAlertTypeOptions(data: SafetyData | null): string[] {
  const names = new Set<string>(["现场隐患"]);
  (data?.eventTypes || []).forEach((et) => {
    if (et.source !== "定位") names.add(et.name);
  });
  (data?.aiAlgos || []).forEach((algo) => {
    if (algo.eventName) names.add(String(algo.eventName));
  });
  (data?.alerts || []).forEach((row) => {
    if (row.type) names.add(row.type);
  });
  return [...names].sort();
}

export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function pushLog(data: SafetyData | null, item: AlertItem, status: string, note: string): void {
  item.status = status;
  const timeline = Array.isArray(item.timeline) ? item.timeline : [];
  timeline.push({ status, time: nowTime(), actor: data?.operator?.name || "值班员", note });
  item.timeline = timeline;
}

export function alertDisposeSectionTitle(status?: string): string {
  if (status === "待签收") return "签收说明";
  if (status === "待复核") return "复核关闭";
  if (status === "处理中") return "现场处置";
  if (status === "核查中") return "核查处置";
  return "办理说明";
}

export function alertActionRequiresNote(act: string): boolean {
  return ["check", "false", "sim-field", "close", "back"].includes(act);
}

export function readAlertAttachmentFiles(files: FileList | File[] | null): Promise<AlertDisposeAttachment[]> {
  const list = files ? [...files] : [];
  if (!list.length) return Promise.resolve([]);
  return Promise.all(list.map((file) => new Promise<AlertDisposeAttachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      mime: file.type || "application/octet-stream",
      dataUrl: String(reader.result || ""),
    });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  })));
}

function mergeAlertAttachments(
  data: SafetyData | null,
  target: AlertItem,
  incoming: AlertDisposeAttachment[],
): void {
  if (!incoming.length) return;
  const actor = data?.operator?.name || "值班员";
  const stamped = incoming.map((row) => ({
    ...row,
    time: row.time || nowTime(),
    actor: row.actor || actor,
  }));
  target.attachments = [...(target.attachments || []), ...stamped];
}

function noteWithAttachments(note: string, attachments: AlertDisposeAttachment[]): string {
  if (!attachments.length) return note;
  const names = attachments.map((row) => row.name).join("、");
  return `${note}；附件 ${names}`;
}

function syncKpis(data: SafetyData | null): void {
  if (!data) return;
  data.kpis = data.kpis || {};
  data.kpis.openAlerts = openAlertCount(data);
}

function fieldContact(plant?: string): string {
  const map: Record<string, string> = {
    选矿分厂: "选矿现场值班",
    湿法分厂: "湿法现场值班",
    尾矿库作业区: "尾矿现场值班",
  };
  return map[plant ?? ""] || "当班现场值班";
}

export interface AlertActionButton {
  act: string;
  label: string;
}

export function alertHeadActions(data: SafetyData | null, item: AlertItem): {
  transferred: boolean;
  primary: AlertActionButton[];
  more: AlertActionButton[];
} {
  if (isTransferredOutByMe(data, item)) return { transferred: true, primary: [], more: [] };
  if (item.status === "已办结") return { transferred: false, primary: [], more: [] };
  const primary: AlertActionButton[] = [];
  const more: AlertActionButton[] = [];
  if (item.status === "待签收") primary.push({ act: "ack", label: "立即签收" });
  if (item.status === "核查中") {
    primary.push({ act: "check", label: "进入处理" });
    more.push({ act: "false", label: "误报关闭" });
  }
  if (item.status === "处理中") primary.push({ act: "sim-field", label: "处理完成" });
  if (item.status === "待复核") {
    primary.push({ act: "close", label: "复核关闭" });
    more.push({ act: "back", label: "退回补充" });
  }
  more.push({ act: "up", label: "升级" });
  if (item.status !== "待签收" && item.status !== "待复核") more.push({ act: "back", label: "退回" });
  return { transferred: false, primary, more };
}

/** 除「转派 / 升级」外的操作，直接就地变更告警对象 */
export function applyAlertAction(
  data: SafetyData | null,
  item: AlertItem,
  act: string,
  note: string,
  attachments: AlertDisposeAttachment[] = [],
): void {
  if (!data) return;
  if (alertActionRequiresNote(act) && !note.trim()) return;
  const target = (data.alerts || []).find((row) => row.id === item.id);
  if (!target) return;
  mergeAlertAttachments(data, target, attachments);
  const body = noteWithAttachments(note, attachments);
  if (act === "ack") {
    target.lastAction = "签收";
    const ackNote = body || "值班签收";
    const timeline = Array.isArray(target.timeline) ? target.timeline : [];
    timeline.push({ status: "签收", time: nowTime(), actor: data.operator?.name || "值班员", note: ackNote });
    target.timeline = timeline;
    pushLog(data, target, "核查中", "进入核查");
  } else if (act === "check") {
    target.lastAction = "派现场";
    pushLog(data, target, "处理中", body);
  } else if (act === "false") {
    target.lastAction = "误报关闭";
    pushLog(data, target, "已办结", body);
  } else if (act === "sim-field") {
    const contact = fieldContact(target.plant);
    const arrived = nowTime();
    const detail = `已监护；风险已消除；模拟平板提交；${body}`;
    target.arrivedAt = arrived;
    target.status = "待复核";
    const timeline = Array.isArray(target.timeline) ? target.timeline : [];
    timeline.push({ status: "待复核", time: nowTime(), actor: contact, note: `到场 ${arrived}。${detail}` });
    target.timeline = timeline;
  } else if (act === "close") {
    target.lastAction = "复核关闭";
    pushLog(data, target, "已办结", body);
  } else if (act === "back") {
    const index = Math.max(0, ALERT_FLOW.indexOf((target.status || "") as typeof ALERT_FLOW[number]) - 1);
    target.lastAction = "退回";
    pushLog(data, target, ALERT_FLOW[index], body);
  }
  syncKpis(data);
}

export function applyTransfer(
  data: SafetyData | null,
  item: AlertItem,
  to: string,
  label: string,
  note: string,
): void {
  if (!data) return;
  const target = (data.alerts || []).find((row) => row.id === item.id);
  if (!target) return;
  const body = note.trim() || `转派给${label}`;
  pushLog(data, target, target.status || "待签收", body);
  target.assignee = label;
  target.lastAction = "转派";
  target.lastTransferActor = data.operator?.name || "";
  target.lastTransferAt = nowTime();
  syncKpis(data);
}

export function applyUpgrade(
  data: SafetyData | null,
  item: AlertItem,
  level: number,
  note: string,
): void {
  if (!data) return;
  const target = (data.alerts || []).find((row) => row.id === item.id);
  if (!target) return;
  target.level = level;
  const body = note.trim() || `升级为${LEVEL_NAME[level] || level}`;
  pushLog(data, target, target.status || "待签收", body);
  syncKpis(data);
}

export interface ManualAlertForm {
  type: string;
  level: number;
  plant: string;
  place: string;
  summary: string;
  zoneId: string;
  camera: string;
  assignee: string;
}

export function emptyManualAlertForm(data: SafetyData | null): ManualAlertForm {
  const plants = (data?.plants || []).filter((p) => p.id !== "all");
  const hydro = plants.find((p) => p.name === "湿法分厂") || plants[0];
  return {
    type: manualAlertTypeOptions(data)[0] || "现场隐患",
    level: 3,
    plant: hydro?.id || "",
    place: "",
    summary: "",
    zoneId: "",
    camera: "",
    assignee: "",
  };
}

/** 与 app.js openManualAlertDialog 的确认逻辑一致，返回新告警 id */
export function createManualAlert(data: SafetyData | null, form: ManualAlertForm): string {
  if (!data) return "";
  const plantLabel = (data.plants || []).find((p) => p.id === form.plant)?.name || form.plant;
  const zone = form.zoneId ? (data.zones || []).find((z) => z.id === form.zoneId) : undefined;
  const day = new Date();
  const stamp = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, "0")}${String(day.getDate()).padStart(2, "0")}`;
  const seq = String((data.alerts || []).length + 1).padStart(3, "0");
  const alertId = `EVT-${stamp}-${seq}`;
  const seId = `SE-${stamp}-${seq}`;
  const t = nowTime();
  const rule = (data.rules || []).find((row) => row.type === form.type) || null;
  const org = rule?.org as string | undefined || defaultPlantAssignee(plantLabel);
  const assigneeLabel = form.assignee
    ? transferOptions(data).find((o) => o.value === form.assignee)?.label || form.assignee
    : "";
  const alert: AlertItem = {
    id: alertId,
    level: form.level,
    type: form.type,
    place: form.place,
    plant: plantLabel,
    status: "待签收",
    time: t,
    wait: "00:00",
    timeout: false,
    person: data.operator?.name || "值班登记",
    camera: form.camera || "",
    x: zone?.x,
    y: zone?.y,
    org,
    role: (rule?.role as string | undefined) || "当班值班员",
    notify: (rule?.notify as string | undefined) || "待办",
    rule: rule ? `${rule.id} ${rule.name}` : "人工登记",
    assignee: assigneeLabel || org,
    eventIds: [seId],
    timeline: [
      {
        status: "正式告警",
        time: t,
        actor: data.operator?.name || "值班登记",
        note: [form.summary || form.type, assigneeLabel ? `指定责任人：${assigneeLabel}` : ""]
          .filter(Boolean)
          .join("；"),
      },
    ],
  };
  if (form.assignee) {
    alert.assigneePerson = (data.people || []).find((p) => `person:${String(p.id ?? "")}` === form.assignee)?.name as string || "";
  }
  data.events = data.events || [];
  data.events.unshift({
    id: seId,
    source: "人工上报",
    sourceEventId: `RPT-${stamp}-${seq}`,
    type: form.type,
    level: form.level,
    status: "已升告警",
    time: t,
    plant: plantLabel,
    place: form.place,
    zoneId: form.zoneId || "",
    x: zone?.x,
    y: zone?.y,
    camera: form.camera || "",
    alertId,
    note: form.summary || form.place,
    reporterName: data.operator?.name,
    payload: { description: form.summary || form.place, category: "现场隐患" },
  } as SafetyEvent);
  data.alerts = data.alerts || [];
  data.alerts.unshift(alert);
  syncKpis(data);
  return alertId;
}

export function cameraLabel(data: SafetyData | null, id?: string): string {
  return cameraName(data, id) || "—";
}
