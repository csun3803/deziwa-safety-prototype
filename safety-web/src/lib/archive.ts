/**
 * 安全档案页（告警中心 / 识别复核 / 作业管理 的档案视图）的纯逻辑层。
 * 对应 app.js 中 archive* / showHistoryEventDetail / showWorkArchiveDetail 依赖的辅助函数。
 */
import { LEVEL_NAME, allEvents, csvDownload } from "./analysis";
import type { AlertItem, SafetyData, SafetyEvent, TimelineEntry, WorkOrder, WorkType } from "@/types/safety";

const LOC_SOURCE = "定位";
const FENCE_SOURCE = "电子围栏";
export const WORK_LEVEL_NAME: Record<number, string> = { 0: "特级", 1: "一级", 2: "二级", 3: "三级" };

export type ArchiveFilters = Record<string, string>;

export const EVENT_FILTER_DEFAULTS: ArchiveFilters = {
  fId: "", fSource: "", fType: "", fPlant: "", fLevel: "", fPlace: "", fPerson: "", fStatus: "全部", fCam: "", fAlert: "", fTime: "",
};
export const ALERT_FILTER_DEFAULTS: ArchiveFilters = {
  fId: "", fType: "", fPlant: "", fPlace: "", fPerson: "", fAssignee: "", fStatus: "已办结", fLevel: "", fEvent: "", fTime: "",
};
export const WORK_FILTER_DEFAULTS: ArchiveFilters = {
  fKeyword: "", fType: "", fPlant: "", fPlace: "", fPerson: "", fHot: "", fLevel: "", fApplicant: "", fTime: "", fStatus: "已归档",
};

export function archiveFieldIncludes(hay: unknown, needle: string): boolean {
  if (!needle) return true;
  return String(hay ?? "").includes(needle);
}

export function archiveLevelMatch(item: { level?: number }, needle: string): boolean {
  if (!needle) return true;
  const lv = (item.level && LEVEL_NAME[item.level]) || "";
  return archiveFieldIncludes(item.level, needle) || archiveFieldIncludes(lv, needle);
}

export function archiveExtraFiltersOn(filters: ArchiveFilters, keys: string[], defaults: ArchiveFilters): boolean {
  return keys.some((key) => {
    if (key === "fStatus") return String(filters[key] ?? "") !== String(defaults[key] ?? "全部");
    return String(filters[key] ?? "").trim() !== "";
  });
}

export function archiveFiltersActive(filters: ArchiveFilters, defaults: ArchiveFilters, selectKeys: string[] = []): boolean {
  return Object.keys(defaults).some((key) => {
    const cur = String(filters[key] ?? defaults[key] ?? "");
    const base = String(defaults[key] ?? "");
    return selectKeys.includes(key) ? cur !== base : cur.trim() !== "";
  });
}

export function isLocSpaceEvent(ev: SafetyEvent): boolean {
  return ev.source === LOC_SOURCE || ev.source === FENCE_SOURCE;
}

export function inferLocTrigger(ev: SafetyEvent): string {
  if (ev.locTrigger) return ev.locTrigger;
  const payload = ev.payload ?? {};
  if (payload.fence_id || String(ev.deviceId ?? "").startsWith("FENCE") || String(ev.sourceEventId ?? "").startsWith("FENCE-")) {
    return "围栏边界";
  }
  if (payload.tag_id || String(ev.deviceId ?? "").startsWith("TAG") || String(ev.sourceEventId ?? "").startsWith("LOC-")
    || String(ev.coordPrecision ?? "").includes("人员")) {
    return "人员定位";
  }
  if (ev.source === FENCE_SOURCE) return "围栏边界";
  return "人员定位";
}

export function eventSourceLabel(ev: SafetyEvent): string {
  return isLocSpaceEvent(ev) ? LOC_SOURCE : ev.source || "—";
}

export function historyArchiveEvents(data: SafetyData | null): SafetyEvent[] {
  return allEvents(data).filter((row) => !row.mergedIntoId);
}

export function alertBaseRows(data: SafetyData | null): AlertItem[] {
  return (data?.alerts ?? []).filter((row) => !row.workSuppressed);
}

export function workArchiveBaseRows(data: SafetyData | null): WorkOrder[] {
  return data?.workOrders ?? [];
}

export function workArchiveTimeText(item: WorkOrder): string {
  return item.closedAt || item.acceptedAt || item.end || item.start || "";
}

export function workTypeById(data: SafetyData | null, id?: string): WorkType | null {
  return (data?.workTypes ?? []).find((row) => row.id === id) ?? null;
}

export function workTypeName(data: SafetyData | null, id?: string): string {
  return workTypeById(data, id)?.name || id || "—";
}

export function workLevelLabel(level?: number | string): string {
  if (level == null) return "";
  return WORK_LEVEL_NAME[Number(level)] || "";
}

export function workOrderTypeLabel(data: SafetyData | null, order: WorkOrder): string {
  const name = workTypeName(data, order.typeId);
  const lv = workLevelLabel(order.level);
  return lv ? `${name}${lv}` : name;
}

export function workOrderPlace(data: SafetyData | null, order: WorkOrder): string {
  const names = (order.zoneIds ?? [])
    .map((id) => (data?.zones ?? []).find((z) => z.id === id)?.name)
    .filter(Boolean);
  return names.join("、") || order.place || "—";
}

export function peopleByRole(order: WorkOrder, role: string): string[] {
  return (order.people ?? []).filter((row) => row.roleOnTicket === role).map((row) => row.name).filter(Boolean);
}

export const firstPersonByRole = (order: WorkOrder, role: string): string => peopleByRole(order, role)[0] || "";

export function eventById(data: SafetyData | null, id: string): SafetyEvent | null {
  return allEvents(data).find((item) => item.id === id) ?? null;
}

export function eventsForAlert(data: SafetyData | null, alert: AlertItem): SafetyEvent[] {
  const listed = (alert.eventIds ?? []).map((id) => eventById(data, id)).filter((row): row is SafetyEvent => row != null);
  if (listed.length) return listed.slice(0, 1);
  const hit = allEvents(data).find((item) => item.alertId === alert.id && !item.mergedIntoId);
  return hit ? [hit] : [];
}

export function alertForEvent(data: SafetyData | null, ev: SafetyEvent): AlertItem | null {
  if (!ev.alertId) return null;
  return (data?.alerts ?? []).find((row) => row.id === ev.alertId) ?? null;
}

export function ruleLineForEvent(data: SafetyData | null, ev: SafetyEvent): string {
  const rule = (data?.rules ?? []).find((r) => r.id === ev.ruleId)
    ?? (data?.rules ?? []).find((r) => r.type === ev.type);
  return rule ? `${rule.id} · ${rule.name}` : ev.ruleId || "—";
}

export function cameraName(data: SafetyData | null, id?: string): string {
  if (!id) return "";
  const cam = (data?.cameras ?? []).find((row) => row.id === id);
  return (cam?.name as string) || id;
}

export function alertDispatchLine(alert: AlertItem): string {
  return [alert.org || alert.assignee, alert.role, alert.assigneePerson].filter(Boolean).join(" · ");
}

export function eventHistoryTimeline(data: SafetyData | null, ev: SafetyEvent): TimelineEntry[] {
  const rows: TimelineEntry[] = [];
  const actor = ev.reporterName || ev.source || "系统";
  rows.push({
    time: ev.time || "—",
    status: "原始事件",
    actor,
    note: ev.note || `${ev.source || ""} ${ev.type || ""}`.trim(),
  });
  if (ev.entryPath) rows.push({ time: ev.time || "—", status: "规则判定", actor: "告警规则", note: ev.entryPath });
  if (ev.status === "误报") {
    rows.push({
      time: ev.time || "—", status: "误报", actor: ev.reviewer || "复核",
      note: [ev.reason, ev.note].filter(Boolean).join("；") || "标记误报，未保留正式告警",
    });
  } else if (ev.status === "真警") {
    rows.push({ time: ev.time || "—", status: "真警", actor: ev.reviewer || "复核", note: ev.note || "复核确认真警" });
  } else if (ev.status === "已抑制") {
    rows.push({ time: ev.time || "—", status: "已抑制", actor: "作业关联", note: ev.note || "作业票抑制，未升正式告警" });
  } else if (ev.status === "已升告警" && ev.alertId) {
    rows.push({ time: ev.time || "—", status: "已升告警", actor: "系统", note: `生成正式告警 ${ev.alertId}` });
  } else if (!ev.alertId && ev.note) {
    rows.push({ time: ev.time || "—", status: ev.status || "留痕", actor: ev.source || "系统", note: ev.note });
  }
  const alert = alertForEvent(data, ev);
  (alert?.timeline ?? []).forEach((row) => {
    rows.push({
      time: row.time,
      status: row.status,
      actor: row.actor,
      note: row.note ? `告警处置 · ${row.note}` : "告警处置留痕",
    });
  });
  return rows;
}

export function exportEventArchiveCsv(rows: SafetyEvent[], workOrderIdOf?: (row: SafetyEvent) => string): void {
  csvDownload(
    `事件档案-${new Date().toISOString().slice(0, 10)}.csv`,
    ["事件编号", "来源", "类型", "等级", "分厂", "区域", "对象", "状态", "关联工单", "正式告警", "发生时间"],
    rows.map((row) => [
      row.id, eventSourceLabel(row), row.type, (row.level && LEVEL_NAME[row.level]) || row.level,
      row.plant, row.place, row.person, row.status, workOrderIdOf?.(row) || row.workOrderId || "", row.alertId, row.time,
    ]),
  );
}

export function exportAlertArchiveCsv(
  data: SafetyData | null,
  rows: AlertItem[],
  assigneeOf?: (row: AlertItem) => string,
): void {
  csvDownload(
    `告警档案-${new Date().toISOString().slice(0, 10)}.csv`,
    ["告警编号", "类型", "等级", "分厂", "区域", "对象", "责任人", "状态", "关联事件", "发生时间"],
    rows.map((row) => [
      row.id, row.type, (row.level && LEVEL_NAME[row.level]) || row.level, row.plant, row.place,
      row.person, assigneeOf?.(row) || row.assignee || "", row.status, eventsForAlert(data, row)[0]?.id || "", row.time,
    ]),
  );
}

export function exportWorkOrdersCsv(data: SafetyData | null, rows: WorkOrder[]): void {
  csvDownload(
    `作业工单-${new Date().toISOString().slice(0, 10)}.csv`,
    ["编号", "类型", "等级", "状态", "分厂", "区域", "内容", "开始", "结束", "申请单位", "申请人", "作业人", "动火人"],
    rows.map((row) => [
      row.id, workTypeName(data, row.typeId), workLevelLabel(row.level), row.status, row.plant,
      workOrderPlace(data, row), row.content, row.start, row.end, row.applyOrg, row.applicant,
      peopleByRole(row, "作业人").join("、"), peopleByRole(row, "动火人").join("、"),
    ]),
  );
}
