/**
 * 安全分析页（t6/stats、t6/heatmap）的纯计算层。
 * 逐条对应 app.js 中 renderEventStats / renderHeatAnalysis 依赖的分析函数，
 * 输入改为 React 侧的 SafetyData，不再读全局 data。
 */
import type {
  AlertItem,
  AnalysisData,
  Hotspot,
  SafetyData,
  SafetyEvent,
  SafetyZone,
  WorkOrder,
} from "@/types/safety";

export const LEVEL_NAME: Record<number, string> = { 1: "一级", 2: "二级", 3: "三级", 4: "四级" };
export const LEVEL_ORDER = ["一级", "二级", "三级", "四级"];
export const HOUR_ORDER = ["00–06", "06–12", "12–18", "18–24", "未知"];

export interface PeriodOption {
  value: string;
  label: string;
  days?: number;
  ytd?: boolean;
}

export const STATS_PERIOD_OPTIONS: PeriodOption[] = [
  { value: "7d", label: "近7天", days: 7 },
  { value: "30d", label: "近30天", days: 30 },
  { value: "90d", label: "近90天", days: 90 },
  { value: "ytd", label: "本年度", ytd: true },
];

export interface CountRow {
  name: string;
  count: number;
}

export interface ReviewStats {
  total: number;
  trueHit: number;
  falseHit: number;
  hold: number;
  suppressed: number;
}

export interface StatsSnapshot {
  events: SafetyEvent[];
  alerts: AlertItem[];
  escalated: number;
  review: ReviewStats;
  openAlerts: number;
  closed: number;
  major: number;
  typeLabels: string[];
  typesEv: CountRow[];
  typesAl: CountRow[];
  areaLabels: string[];
  areasEv: CountRow[];
  areasAl: CountRow[];
  levelsEv: CountRow[];
  levelsAl: CountRow[];
  plants: Array<{ name: string; events: number; alerts: number }>;
  hourLabels: string[];
  hoursEv: CountRow[];
  hoursAl: CountRow[];
  monthLabels: string[];
  monthEv: number[];
  monthAl: number[];
  handleStatuses: CountRow[];
}

export function allEvents(data: SafetyData | null): SafetyEvent[] {
  return data?.events ?? data?.aiEvents ?? [];
}

export function videoEvents(data: SafetyData | null): SafetyEvent[] {
  return allEvents(data).filter((item) => item.source === "视频AI" || item.confidence != null);
}

export function statsPlantLabel(data: SafetyData | null, plantId: string): string | null {
  if (!plantId || plantId === "all") return null;
  return data?.plants?.find((p) => p.id === plantId)?.name ?? null;
}

export function statsPeriodLabel(periodKey: string): string {
  return STATS_PERIOD_OPTIONS.find((item) => item.value === periodKey)?.label ?? periodKey ?? "—";
}

/** app.js 使用固定的业务参考日，保证原型数据与当前系统时间无关 */
function analysisReferenceDate(): Date {
  return new Date(2026, 10, 10);
}

function parseAnalysisDateTime(timeStr: unknown): Date | null {
  if (!timeStr) return null;
  const raw = String(timeStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const d = new Date(raw.replace(" ", "T"));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const ref = analysisReferenceDate();
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const parts = raw.split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isFinite(h)) d.setHours(h, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
}

function rowInStatsPeriod(row: { time?: string }, periodKey?: string): boolean {
  if (!periodKey || periodKey === "all") return true;
  const opt = STATS_PERIOD_OPTIONS.find((item) => item.value === periodKey) ?? STATS_PERIOD_OPTIONS[1];
  const when = parseAnalysisDateTime(row.time);
  if (!when) return true;
  const ref = analysisReferenceDate();
  if (opt.ytd) return when.getFullYear() === ref.getFullYear();
  const start = new Date(ref);
  start.setDate(start.getDate() - (opt.days ?? 30));
  start.setHours(0, 0, 0, 0);
  const end = new Date(ref);
  end.setHours(23, 59, 59, 999);
  return when >= start && when <= end;
}

export function eventsForAnalysis(data: SafetyData | null, plantId: string, periodKey?: string): SafetyEvent[] {
  const plantName = statsPlantLabel(data, plantId);
  return allEvents(data).filter((row) => {
    if (row.mergedIntoId) return false;
    if (plantName && row.plant !== plantName) return false;
    if (!rowInStatsPeriod(row, periodKey)) return false;
    return true;
  });
}

export function alertsForAnalysis(data: SafetyData | null, plantId: string, periodKey?: string): AlertItem[] {
  const plantName = statsPlantLabel(data, plantId);
  return (data?.alerts ?? []).filter((row) => {
    if (plantName && row.plant !== plantName) return false;
    if (!rowInStatsPeriod(row, periodKey)) return false;
    return true;
  });
}

export function countByField<T>(rows: T[], pick: (row: T) => unknown): CountRow[] {
  const map = new Map<string, number>();
  rows.forEach((row) => {
    const key = String(pick(row) || "未分类");
    map.set(key, (map.get(key) ?? 0) + 1);
  });
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function levelBucketName(level?: number): string {
  return (level && LEVEL_NAME[level]) || `等级${level || "—"}`;
}

export function hourBucket(timeStr?: string): string {
  if (!timeStr) return "未知";
  const h = parseInt(String(timeStr).split(":")[0], 10);
  if (Number.isNaN(h)) return "未知";
  if (h < 6) return "00–06";
  if (h < 12) return "06–12";
  if (h < 18) return "12–18";
  return "18–24";
}

export function reviewStatsForPlant(data: SafetyData | null, plantId: string, periodKey?: string): ReviewStats {
  const plantName = statsPlantLabel(data, plantId);
  const rows = videoEvents(data).filter((row) => {
    if (row.mergedIntoId) return false;
    if (plantName && row.plant !== plantName) return false;
    if (!rowInStatsPeriod(row, periodKey)) return false;
    return true;
  });
  return {
    total: rows.length,
    trueHit: rows.filter((r) => r.status === "真警").length,
    falseHit: rows.filter((r) => r.status === "误报").length,
    hold: rows.filter((r) => r.status === "待复核").length,
    suppressed: rows.filter((r) => r.status === "已抑制").length,
  };
}

export function monthSeriesFromTotals(monthRows: Array<{ name: string; count: number }> | undefined, total: number): number[] {
  const weights = (monthRows ?? []).map((row) => row.count);
  const sum = weights.reduce((a, n) => a + n, 0) || 1;
  return weights.map((w) => Math.max(0, Math.round((total * w) / sum)));
}

export function buildStatsSnapshot(data: SafetyData | null, plantId: string, periodKey: string): StatsSnapshot {
  const analysis: AnalysisData = data?.analysis ?? {};
  const events = eventsForAnalysis(data, plantId, periodKey);
  const alerts = alertsForAnalysis(data, plantId, periodKey);
  const escalated = events.filter((row) => row.alertId).length;
  const review = reviewStatsForPlant(data, plantId, periodKey);
  const openAlerts = alerts.filter((row) => row.status !== "已办结").length;
  const closed = alerts.filter((row) => row.status === "已办结").length;
  const major = alerts.filter((row) => (row.level ?? 9) <= 2).length;
  const typesEv = countByField(events, (row) => row.type).slice(0, 6);
  const typesAl = countByField(alerts, (row) => row.type).slice(0, 6);
  const typeLabels = [...new Set([...typesEv, ...typesAl].map((row) => row.name))].slice(0, 6);
  const areasEv = countByField(events, (row) => row.place || row.plant).slice(0, 8);
  const areasAl = countByField(alerts, (row) => row.place).slice(0, 8);
  const areaLabels = [...new Set([...areasEv, ...areasAl].map((row) => row.name))].slice(0, 8);
  const levelsEv = countByField(events, (row) => levelBucketName(row.level));
  const levelsAl = countByField(alerts, (row) => levelBucketName(row.level));
  const plants = (data?.plants ?? []).filter((p) => p.id !== "all").map((p) => ({
    name: p.name,
    events: eventsForAnalysis(data, p.id, periodKey).length,
    alerts: alertsForAnalysis(data, p.id, periodKey).length,
  }));
  const hoursEv = countByField(events, (row) => hourBucket(row.time));
  const hoursAl = countByField(alerts, (row) => hourBucket(row.time));
  const hourLabels = HOUR_ORDER.filter((name) => hoursEv.some((r) => r.name === name) || hoursAl.some((r) => r.name === name));
  const monthLabels = (analysis.months ?? []).map((row) => row.name);
  return {
    events,
    alerts,
    escalated,
    review,
    openAlerts,
    closed,
    major,
    typeLabels,
    typesEv,
    typesAl,
    areaLabels,
    areasEv,
    areasAl,
    levelsEv,
    levelsAl,
    plants,
    hourLabels,
    hoursEv,
    hoursAl,
    monthLabels,
    monthEv: monthSeriesFromTotals(analysis.months, events.length),
    monthAl: monthSeriesFromTotals(analysis.months, alerts.length),
    handleStatuses: countByField(alerts, (row) => row.status),
  };
}

export function ratesOf(s: StatsSnapshot): { escalRate: number; falseRate: number; majorShare: number } {
  return {
    escalRate: s.events.length ? Math.round((s.escalated / s.events.length) * 100) : 0,
    falseRate: s.review.total ? Math.round((s.review.falseHit / s.review.total) * 100) : 0,
    majorShare: s.alerts.length ? Math.round((s.major / s.alerts.length) * 100) : 0,
  };
}

export const lookupCount = (rows: CountRow[], name: string): number =>
  rows.find((row) => row.name === name)?.count ?? 0;

/** 热力图：按 36px 网格聚合事件落点 */
export function heatBucketsFromEvents(events: SafetyEvent[], grid = 36): Array<{ x: number; y: number; count: number }> {
  const map = new Map<string, number>();
  events.forEach((ev) => {
    if (ev.x == null || ev.y == null) return;
    const kx = Math.round(ev.x / grid) * grid;
    const ky = Math.round(ev.y / grid) * grid;
    const key = `${kx},${ky}`;
    map.set(key, (map.get(key) ?? 0) + 1);
  });
  return [...map.entries()]
    .map(([key, count]) => {
      const [x, y] = key.split(",").map(Number);
      return { x, y, count };
    })
    .sort((a, b) => b.count - a.count);
}

export interface RepeatGroup {
  type?: string;
  place?: string;
  count: number;
  sample: string;
}

export function repeatEventGroups(events: SafetyEvent[]): RepeatGroup[] {
  const map = new Map<string, RepeatGroup>();
  events.forEach((ev) => {
    const key = `${ev.type || "—"}@@${ev.place || ev.plant || "—"}`;
    if (!map.has(key)) {
      map.set(key, { type: ev.type, place: ev.place || ev.plant, count: 0, sample: ev.id });
    }
    const row = map.get(key)!;
    row.count += 1;
  });
  return [...map.values()].filter((row) => row.count > 1).sort((a, b) => b.count - a.count);
}

export function hotspotsForPlant(data: SafetyData | null, plantId: string): Hotspot[] {
  const plantName = statsPlantLabel(data, plantId);
  const all = data?.analysis?.hotspots ?? [];
  const zones: SafetyZone[] = data?.zones ?? [];
  const rows = all.filter((row) => {
    if (!plantName) return true;
    const zone = zones.find((z) => z.id === row.zone);
    if (zone?.plant === plantName) return true;
    const area = row.area ?? "";
    return area.includes(plantName.replace("分厂", "")) || area.includes(plantName);
  });
  return rows.length ? rows : all.slice(0, 6);
}

export function workOrdersForAlert(data: SafetyData | null, alert: AlertItem): WorkOrder[] {
  const place = alert.place ?? "";
  const zone = (data?.zones ?? []).find((z) => z.name === place || z.mapLabel === place);
  if (!zone) return [];
  const active = ["已签发", "作业中", "待销项"];
  const rows = (data?.workOrders ?? []).filter((row) => (row.zoneIds ?? []).includes(zone.id));
  const isActive = (row: WorkOrder) => active.includes(row.status ?? "");
  const workName = (id?: string) => data?.workTypes?.find((t) => t.id === id)?.name ?? "";
  if (alert.type === "烟火" || alert.type === "明火") {
    const hot = rows.filter((row) => workName(row.typeId) === "动火");
    const running = hot.filter(isActive);
    return running.length ? running : hot;
  }
  return rows.filter(isActive);
}

/** CSV 通用下载（含 BOM，与 app.js csvDownload 一致） */
export function csvDownload(filename: string, headers: string[], bodyRows: Array<Array<unknown>>): void {
  const lines = [headers.join(",")];
  bodyRows.forEach((cells) => {
    lines.push(cells.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
  });
  const blob = new Blob([`\ufeff${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function exportStatsReport(
  data: SafetyData | null,
  plantId: string,
  periodKey: string,
  s: StatsSnapshot,
): void {
  const plantLabel = plantId === "all" ? "全厂" : statsPlantLabel(data, plantId) || plantId;
  const periodLabel = statsPeriodLabel(periodKey);
  const { escalRate, falseRate, majorShare } = ratesOf(s);
  const summary = data?.analysis?.summary;
  const lines: string[] = [];
  const push = (...cells: unknown[]) => lines.push(cells.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
  const breakdown = (title: string, ev: CountRow[], al: CountRow[]) => {
    lines.push("");
    push(title, "事件", "正式告警");
    [...new Set([...ev, ...al].map((row) => row.name))].forEach((name) => {
      push(name, lookupCount(ev, name), lookupCount(al, name));
    });
  };

  push("安全统计报表");
  push("统计周期", periodLabel);
  push("分厂范围", plantLabel);
  push("导出时间", new Date().toISOString().slice(0, 19).replace("T", " "));
  lines.push("");
  push("汇总指标", "数值", "说明");
  push("事件数", s.events.length, "含误报/抑制/未升告警");
  push("正式告警", s.alerts.length, "本周期内");
  push("升告警", s.escalated, `升告警率 ${escalRate}%`);
  push("未办结告警", s.openAlerts, "");
  push("已办结告警", s.closed, "");
  push("一二级告警", s.major, `占比 ${majorShare}%`);
  push("平均处置时长(min)", summary?.avgHandleMin ?? "—", "签收至办结");
  push("视频AI复核", s.review.total, `误报率 ${falseRate}%`);

  breakdown("类型结构", s.typesEv, s.typesAl);
  breakdown("区域排行", s.areasEv, s.areasAl);
  breakdown("等级结构", s.levelsEv, s.levelsAl);

  lines.push("");
  push("复核结论（视频/AI）", "条数");
  push("真警", s.review.trueHit);
  push("误报", s.review.falseHit);
  push("待复核", s.review.hold);
  push("已抑制", s.review.suppressed);

  lines.push("");
  push("告警处置状态", "条数");
  s.handleStatuses.forEach((row) => push(row.name, row.count));

  if (plantId === "all" && s.plants.length) {
    lines.push("");
    push("分厂对比", "事件", "正式告警");
    s.plants.forEach((row) => push(row.name, row.events, row.alerts));
  }

  lines.push("");
  push("发生时段", "事件", "正式告警");
  s.hourLabels.forEach((name) => push(name, lookupCount(s.hoursEv, name), lookupCount(s.hoursAl, name)));

  lines.push("");
  push("事件明细");
  push("编号", "类型", "来源", "分厂", "区域", "等级", "状态", "时间", "正式告警");
  s.events.forEach((row) => push(row.id, row.type, row.source, row.plant, row.place,
    levelBucketName(row.level), row.status, row.time, row.alertId));

  lines.push("");
  push("正式告警明细");
  push("编号", "类型", "等级", "分厂", "区域", "对象", "状态", "时间");
  s.alerts.forEach((row) => push(row.id, row.type, levelBucketName(row.level), row.plant,
    row.place, row.person, row.status, row.time));

  const blob = new Blob([`\ufeff${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `安全统计报表-${plantLabel}-${periodLabel}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
