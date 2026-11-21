/**
 * 识别复核（t3/review）业务口径：从 app.js 的 reviewQueueEvents /
 * reviewEvidenceItems / reviewEventWorkOrderId / aiButtons / bindAiActions 平移。
 * 复核台（desk=true）只在总览大屏里使用，这里保持主页面 desk=false 的 DOM 与交互。
 */
import { LEVEL_NAME, allEvents } from "@/lib/analysis";
import { defaultPlantAssignee, nowTime, openAlertCount } from "@/lib/alerts";
import { aiAlgos } from "@/lib/configCenter";
import { sceneStillSrc, type EvidenceSpec } from "@/lib/evidence";
import type { AlertItem, SafetyData, SafetyEvent, WorkOrder, WorkType } from "@/types/safety";

export const REVIEW_STATUS_FILTERS = ["待办", "全部", "真警", "误报"] as const;
export const FALSE_REASONS = ["遮挡", "光照", "目标误识别", "维护作业"] as const;
export const REVIEW_DESK_SHOT_PAGE = 3;

const WORK_ACTIVE = ["已签发", "作业中", "待销项"];

export interface ReviewQuery {
  id: string;
  type: string;
  place: string;
  cam: string;
}

export const EMPTY_REVIEW_QUERY: ReviewQuery = { id: "", type: "", place: "", cam: "" };

/** app.js reviewQueueEvents：视频 AI + 待裁决的定位事件，排除已抑制 */
export function reviewQueueEvents(data: SafetyData | null): SafetyEvent[] {
  return allEvents(data).filter((item) => {
    if (item.status === "已抑制") return false;
    if (item.source === "视频AI" || item.confidence != null) return true;
    return item.source === "定位" && ["待复核", "真警", "误报"].includes(item.status || "");
  });
}

export function reviewRows(data: SafetyData | null, filter: string, query: ReviewQuery): SafetyEvent[] {
  return reviewQueueEvents(data)
    .filter((item) => {
      if (filter === "待办") return item.status === "待复核";
      if (filter === "真警") return item.status === "真警";
      if (filter === "误报") return item.status === "误报";
      return true;
    })
    .sort((a, b) => Number(a.level) - Number(b.level))
    .filter((row) => {
      if (query.id.trim() && !String(row.id).includes(query.id.trim())) return false;
      if (query.type.trim() && !String(row.type || "").includes(query.type.trim())) return false;
      if (query.place.trim()) {
        const blob = [row.place, row.plant].filter(Boolean).join(" ");
        if (!blob.includes(query.place.trim())) return false;
      }
      if (query.cam.trim()) {
        const cam = (data?.cameras || []).find((c) => c.id === row.camera);
        const blob = [row.camera, cam?.name, cam?.code].filter(Boolean).join(" ");
        if (!blob.includes(query.cam.trim())) return false;
      }
      return true;
    });
}

export function reviewHintOptions(data: SafetyData | null) {
  const queue = reviewQueueEvents(data);
  return {
    types: [...new Set([
      ...aiAlgos(data).map((row) => row.eventName || "").filter(Boolean),
      ...queue.map((row) => row.type || "").filter(Boolean),
    ])],
    places: [...new Set(queue.flatMap((row) => [row.place || "", row.plant || ""].filter(Boolean)))],
    cams: [...new Set(queue.map((row) => row.camera || "").filter(Boolean))],
  };
}

/** app.js aiAlgoLabel */
export function reviewAiAlgoLabel(data: SafetyData | null, ev: SafetyEvent | null): string {
  const algos = aiAlgos(data);
  const algo = (ev?.algo ? algos.find((row) => row.code === ev.algo || row.id === ev.algo) : undefined)
    || algos.find((row) => row.eventName === ev?.type || row.eventTypeId === (ev?.typeCode as string | undefined))
    || null;
  if (algo) return `${algo.name} · ${algo.code}`;
  return String(ev?.algo || "视频AI");
}

/** app.js reviewEvidenceItems：固定 4 张（关键帧 / 前后片段 / 特写帧 / 完整片段） */
export function reviewEvidenceItems(data: SafetyData | null, item: SafetyEvent): EvidenceSpec[] {
  const cam = (data?.cameras || []).find((c) => c.id === item.camera) ?? null;
  // app.js: cam ? (cam.mapLabel || cam.name) : cameraName(item.camera)
  // cameraName(id) = cameras.find(...).name || id || "—"；此处 cam 为空，等价于 id || "—"
  const label = cam ? String(cam.mapLabel || cam.name) : (item.camera || "—");
  const algo = reviewAiAlgoLabel(data, item);
  const conf = item.confidence != null ? `置信度 ${item.confidence}%` : "";
  const t = item.time || "";
  const rows: Array<Omit<EvidenceSpec, "src" | "pos">> = [
    { kind: "image", badge: "抓拍图片", title: item.type || "", cap: `${t} · 关键帧`, meta: [label, algo, conf].filter(Boolean).join(" · ") },
    { kind: "video", badge: "抓拍视频", title: item.type || "", cap: `${t} · 前后 6s`, meta: [label, "触发前后各 3 秒"].filter(Boolean).join(" · ") },
    { kind: "image", badge: "抓拍图片", title: item.type || "", cap: `${t} · 特写帧`, meta: [label, "二次抓拍"].filter(Boolean).join(" · ") },
    { kind: "video", badge: "抓拍视频", title: item.type || "", cap: `${t} · 完整片段`, meta: [label, "约 15 秒"].filter(Boolean).join(" · ") },
  ];
  return rows.map((row, i) => {
    const still = sceneStillSrc({
      cam,
      type: item.type,
      place: item.place,
      seed: item.id,
      variant: `${row.kind}-${i}`,
    });
    return { ...row, src: still.src, pos: still.pos };
  });
}

/* --------- 有效工单关联（app.js matchingSuppressWorkOrders） --------- */

function workClock(data: SafetyData | null): string {
  return String(data?.workClock || "2026-11-06 10:30");
}

function workStampFromRecord(data: SafetyData | null, row: SafetyEvent): string {
  const m = String(row?.id || "").match(/(\d{8})/);
  if (m) {
    const d = m[1];
    const t = row.time && String(row.time).includes(":") ? String(row.time).slice(-5) : "12:00";
    return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} ${t}`;
  }
  return workClock(data);
}

function workInWindow(order: WorkOrder, at: string): boolean {
  const t = Date.parse(String(at || workClock(null)).replace(" ", "T"));
  const a = Date.parse(String(order.start || "").replace(" ", "T"));
  const b = Date.parse(String(order.end || "").replace(" ", "T"));
  if (!Number.isFinite(t) || !Number.isFinite(a) || !Number.isFinite(b)) return WORK_ACTIVE.includes(order.status || "");
  return t >= a && t <= b;
}

function workEventTypeNames(name: string): string[] {
  return name === "明火" || name === "烟火" ? ["明火", "烟火"] : [name];
}

function workTypeSuppresses(type: WorkType | null, eventType: string): boolean {
  const list = type?.suppressEventTypes || [];
  const names = workEventTypeNames(eventType);
  return list.some((item) => names.includes(item) || workEventTypeNames(item).includes(eventType));
}

function personNameFromEventField(person?: string): string {
  return person ? String(person).split(/[\/／]/)[0].trim() : "";
}

function matchingSuppressWorkOrders(data: SafetyData | null, item: SafetyEvent): WorkOrder[] {
  const when = workStampFromRecord(data, item);
  const zone = (data?.zones || []).find((z) => z.name === item.place || z.mapLabel === item.place) || null;
  if (!zone || !item.type) return [];
  return (data?.workOrders || []).filter((order) => {
    if (!WORK_ACTIVE.includes(order.status || "")) return false;
    if (!(order.zoneIds || []).includes(zone.id)) return false;
    if (!workInWindow(order, when)) return false;
    const type = (data?.workTypes || []).find((row) => row.id === order.typeId) || null;
    if (!workTypeSuppresses(type, item.type!)) return false;
    if ((item.type === "非法闯入" || item.type === "区域入侵") && item.person
      && !(order.people || []).some((row) => row.name === personNameFromEventField(item.person))) return false;
    return true;
  });
}

/** app.js reviewEventWorkOrderId */
export function reviewEventWorkOrderId(data: SafetyData | null, item: SafetyEvent): string {
  if (!item) return "";
  if (item.workOrderId) return item.workOrderId;
  return matchingSuppressWorkOrders(data, item)[0]?.id || "";
}

/** app.js reviewEventSourceLabel */
export function reviewEventSourceLabel(item: SafetyEvent): string {
  if (!item) return "—";
  if (item.source === "定位") {
    const trigger = item.locTrigger || "";
    if (trigger.includes("围栏")) return "定位 · 围栏";
    if (trigger.includes("人员")) return "定位 · 人员";
    return trigger ? `定位 · ${trigger}` : "定位";
  }
  if (item.source) return item.source;
  return item.confidence != null ? "视频AI" : "—";
}

/** app.js reviewLocSubjectLine */
export function reviewLocSubjectLine(item: SafetyEvent): string {
  if (item?.source !== "定位") return "";
  return [item.person, item.deviceId].filter(Boolean).join(" · ") || "—";
}

/* --------- 复核裁决写入 --------- */

function pushLog(data: SafetyData, item: AlertItem, status: string, note: string): void {
  item.status = status;
  item.timeline = item.timeline || [];
  item.timeline.push({ status, time: nowTime(), actor: data.operator?.name || "", note });
}

/**
 * 与 app.js bindAiActions / applyAiFalse 等价：
 * 真警时生成正式告警并回挂事件；误报时关闭已挂告警。
 */
export function applyReviewVerdict(
  data: SafetyData,
  target: SafetyEvent,
  verdict: "true" | "false",
  reason = "",
  note = "",
): void {
  const ev = (data.events || []).find((row) => row.id === target.id) || target;
  const operator = data.operator?.name || "";
  if (verdict === "false") {
    ev.status = "误报";
    ev.reason = reason;
    ev.reviewer = operator;
    ev.note = note || "";
    if (ev.alertId) {
      const linked = (data.alerts || []).find((row) => row.id === ev.alertId);
      if (linked && linked.status !== "已办结") pushLog(data, linked, "已办结", `AI误报关闭：${reason}`);
    }
  } else {
    ev.status = "真警";
    ev.reviewer = operator;
    ev.note = note || "复核确认真警";
    if (!ev.alertId) {
      const fresh: AlertItem = {
        id: `EVT-${ev.id.replace("AI-", "")}`,
        level: ev.level,
        type: ev.type,
        place: ev.place,
        plant: ev.plant,
        status: "待签收",
        time: nowTime(),
        wait: "00:00",
        person: "AI识别对象",
        rule: `由 ${ev.id} 转入`,
        camera: ev.camera,
        x: ev.x,
        y: ev.y,
        assignee: defaultPlantAssignee(ev.plant),
        timeline: [
          { status: "AI识别", time: ev.time || "", actor: "视频平台", note: `置信度 ${ev.confidence}%` },
          { status: "正式告警", time: nowTime(), actor: operator, note: "复核真警后自动派发当班岗位" },
        ],
      };
      (data.alerts || []).unshift(fresh);
      fresh.eventIds = [ev.id];
      ev.alertId = fresh.id;
    }
  }
  if (data.kpis) data.kpis.openAlerts = openAlertCount(data);
}

export function reviewLevelName(level?: number): string {
  return LEVEL_NAME[level ?? 0] || `等级${level || "—"}`;
}
