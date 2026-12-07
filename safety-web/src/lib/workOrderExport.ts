import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import permitPdfCaptureCss from "@/styles/permit-pdf-capture.css?inline";
import {
  firstPersonByRole,
  peopleByRole,
  workLevelLabel,
  workOrderPlace,
  workTypeById,
  workTypeName,
} from "@/lib/archive";
import { csvDownload } from "@/lib/analysis";
import {
  lookupWorkCert,
  workExtras,
  workTimelineApprovalRows,
  type ApprovalRow,
} from "@/lib/workOrders";
import type { SafetyData, WorkMeasure, WorkOrder } from "@/types/safety";

export const WORK_ORDER_PDF_BATCH_LIMIT = 50;
export const WORK_ORDER_CSV_PREVIEW_LIMIT = 40;
export const WORK_ORDER_CSV_HEADERS = [
  "编号", "类型", "等级", "状态", "分厂", "区域", "内容", "开始", "结束", "申请单位", "申请人", "作业人", "动火人",
] as const;

export type WorkOrderExportFormat = "csv" | "pdf";

function exportDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function workOrderCsvFileName(): string {
  return `作业工单清单-${exportDateStamp()}.csv`;
}

export function workOrderPdfExportFileName(rows: WorkOrder[]): string {
  if (rows.length === 1) return `${workOrderPdfFileBase(rows[0])}.pdf`;
  return `作业工单卷宗-${exportDateStamp()}.zip`;
}

function cellText(value: unknown): string {
  const text = String(value ?? "").trim();
  return text;
}

function workOrderCsvCells(data: SafetyData | null, row: WorkOrder): string[] {
  return [
    cellText(row.id),
    cellText(workTypeName(data, row.typeId)),
    cellText(workLevelLabel(row.level)),
    cellText(row.status),
    cellText(row.plant),
    cellText(workOrderPlace(data, row)),
    cellText(row.content),
    cellText(row.start),
    cellText(row.end),
    cellText(row.applyOrg),
    cellText(row.applicant),
    peopleByRole(row, "作业人").join("、"),
    peopleByRole(row, "动火人").join("、"),
  ];
}

export function workOrderPdfWatermark(status?: string): string | null {
  if (!status || status === "已归档") return null;
  if (status === "草稿") return "草稿";
  return "过程稿，以系统最新状态为准";
}

export function workOrderPdfFileBase(order: WorkOrder): string {
  return `作业工单-${order.id}`;
}

/** 在隔离 iframe 内挂载票面（避免 html2canvas 解析全局 oklch 样式） */
export function acquireWorkOrderPdfCaptureMount(): { mount: HTMLElement; destroy: () => void } {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "作业工单 PDF 导出");
  iframe.style.cssText = "position:fixed;left:-12000px;top:0;width:900px;height:1600px;border:0;visibility:hidden;";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    throw new Error("无法创建 PDF 导出环境");
  }

  doc.open();
  doc.write(
    `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8" /><style>${permitPdfCaptureCss}</style></head><body></body></html>`,
  );
  doc.close();

  const mount = doc.createElement("div");
  doc.body.appendChild(mount);

  return {
    mount,
    destroy: () => iframe.remove(),
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function exportWorkOrdersListCsv(data: SafetyData | null, rows: WorkOrder[]): void {
  csvDownload(
    workOrderCsvFileName(),
    [...WORK_ORDER_CSV_HEADERS],
    rows.map((row) => workOrderCsvCells(data, row)),
  );
}

/** 将已挂载的卷宗 DOM（.work-order-pdf-doc）转为 PDF Blob（html2canvas 直出，避免 jsPDF.html 动态加载失败） */
export async function workOrderPdfBlobFromElement(root: HTMLElement): Promise<Blob> {
  await document.fonts?.ready;
  const ownerWin = root.ownerDocument.defaultView;
  const canvas = await html2canvas(root, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: "#ffffff",
    scrollX: 0,
    scrollY: 0,
    windowWidth: root.scrollWidth || 800,
    ...(ownerWin ? { window: ownerWin } : {}),
  });

  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const margin = 8;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const printableWidth = pageWidth - margin * 2;
  const printableHeight = pageHeight - margin * 2;

  const pxPerMm = canvas.width / printableWidth;
  const pageSlicePx = Math.max(1, Math.floor(printableHeight * pxPerMm));

  const pageCanvas = document.createElement("canvas");
  const pageCtx = pageCanvas.getContext("2d");
  if (!pageCtx) throw new Error("无法创建导出画布");

  let offsetY = 0;
  let pageIndex = 0;
  while (offsetY < canvas.height) {
    const sliceHeight = Math.min(pageSlicePx, canvas.height - offsetY);
    pageCanvas.width = canvas.width;
    pageCanvas.height = sliceHeight;
    pageCtx.fillStyle = "#ffffff";
    pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    pageCtx.drawImage(canvas, 0, offsetY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);

    const imgHeightMm = sliceHeight / pxPerMm;
    const imgData = pageCanvas.toDataURL("image/jpeg", 0.92);
    if (pageIndex > 0) doc.addPage();
    doc.addImage(imgData, "JPEG", margin, margin, printableWidth, imgHeightMm);

    offsetY += sliceHeight;
    pageIndex += 1;
  }

  return doc.output("blob");
}

export async function downloadWorkOrderPdfFromElement(order: WorkOrder, root: HTMLElement): Promise<void> {
  const blob = await workOrderPdfBlobFromElement(root);
  triggerBlobDownload(blob, `${workOrderPdfFileBase(order)}.pdf`);
}

export interface WorkOrderCsvPreview {
  headers: readonly string[];
  rows: string[][];
  shown: number;
  total: number;
  truncated: boolean;
  filename: string;
}

/** CSV 清单预览：与导出列一致，最多 40 条 */
export function workOrderCsvPreview(data: SafetyData | null, rows: WorkOrder[]): WorkOrderCsvPreview {
  const shownRows = rows.slice(0, WORK_ORDER_CSV_PREVIEW_LIMIT);
  return {
    headers: WORK_ORDER_CSV_HEADERS,
    rows: shownRows.map((row) => workOrderCsvCells(data, row).map((cell) => cell || "—")),
    shown: shownRows.length,
    total: rows.length,
    truncated: rows.length > WORK_ORDER_CSV_PREVIEW_LIMIT,
    filename: workOrderCsvFileName(),
  };
}

export type WorkPermitKind = "hot" | "height";

export interface DateParts {
  y: string;
  mo: string;
  d: string;
  h: string;
  mi: string;
}

export function workPermitKind(data: SafetyData | null, order: WorkOrder): WorkPermitKind {
  const type = workTypeById(data, order.typeId);
  const extras = workExtras(type);
  const hay = `${type?.id || ""} ${type?.name || ""} ${type?.code || ""}`;
  if (extras.hotWorker || /hot|动火/i.test(hay)) return "hot";
  return "height";
}

export function workPermitTitle(data: SafetyData | null, order: WorkOrder): string {
  const kind = workPermitKind(data, order);
  const lv = workLevelLabel(order.level) || (kind === "hot" ? "一级" : "二级");
  return kind === "hot" ? `动火作业安全许可证（${lv}）` : `高处作业安全许可证（${lv}）`;
}

export function workPermitAttachmentLabel(kind: WorkPermitKind): string {
  return kind === "hot" ? "附件 1" : "附件 3";
}

export function parseWorkDateParts(raw?: string): DateParts {
  const empty: DateParts = { y: "", mo: "", d: "", h: "", mi: "" };
  const s = String(raw || "").trim();
  if (!s) return empty;
  const m = s.match(/(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})[日T\s]*(\d{1,2})?[:：时]?\s*(\d{1,2})?/);
  if (!m) return empty;
  return {
    y: m[1],
    mo: String(Number(m[2])),
    d: String(Number(m[3])),
    h: m[4] != null ? String(Number(m[4])) : "",
    mi: m[5] != null ? String(Number(m[5])).padStart(2, "0") : "",
  };
}

export function formatPermitTimeRange(start?: string, end?: string, maxHours?: number): string {
  const a = parseWorkDateParts(start);
  const b = parseWorkDateParts(end);
  if (!a.y && !a.mo && !b.y && !b.mo) return "";
  const left = `自 ${a.y} 年 ${a.mo} 月 ${a.d} 日 ${a.h} 时 ${a.mi} 分`;
  const right = `至 ${b.y || a.y} 年 ${b.mo} 月 ${b.d} 日 ${b.h} 时 ${b.mi} 分`;
  const cap = maxHours ? `（不超过 ${maxHours}h）` : "";
  return `${left} ${right}${cap}`;
}

export function formatPermitClock(raw?: string): string {
  const p = parseWorkDateParts(raw);
  if (!p.mo && !p.d) return "";
  return `${p.mo} 月 ${p.d} 日 ${p.h} 时 ${p.mi} 分`;
}

export function measureMark(row: WorkMeasure, kind: WorkPermitKind): string {
  const result = row.result || (row.done === true ? "是" : row.done === false ? "否" : "");
  if (kind === "hot") {
    if (result === "是") return "✓";
    if (result === "否") return "×";
    if (result === "不适用") return "/";
  }
  return result;
}

export function measureDisplayName(row: WorkMeasure): string {
  const fills = Object.entries(row.fills || {}).filter(([, value]) => String(value || "").trim());
  if (!fills.length) return row.name;
  const text = fills
    .map(([key, value]) => (key === "说明" ? String(value) : `${key}${value}`))
    .join("，");
  return `${row.name}（${text}）`;
}

export function padTo<T>(rows: T[], min: number, factory: () => T): T[] {
  if (rows.length >= min) return rows;
  return [...rows, ...Array.from({ length: min - rows.length }, factory)];
}

export interface PermitGasSlot {
  time: string;
  lel: string;
  sampler: string;
}

/** 纸质动火许可证票面：一行 3 次气体分析 */
export const PERMIT_GAS_COLUMNS = 3;

function emptyPermitGasSlot(): PermitGasSlot {
  return { time: "", lel: "", sampler: "" };
}

export function permitGasSlots(order: WorkOrder): PermitGasSlot[] {
  const raw = (order.gasChecks || []).map((row) => ({
    time: String(row.time ?? ""),
    lel: String(row.value ?? row.lel ?? ""),
    sampler: String(row.sampler ?? row.person ?? ""),
  }));
  return padTo(raw.slice(0, PERMIT_GAS_COLUMNS), PERMIT_GAS_COLUMNS, emptyPermitGasSlot);
}

/** 票面气体分析三列（与纸质票一致） */
export function permitGasSlotTriplet(
  order: WorkOrder,
): [PermitGasSlot, PermitGasSlot, PermitGasSlot] {
  const slots = permitGasSlots(order);
  return [
    slots[0] ?? emptyPermitGasSlot(),
    slots[1] ?? emptyPermitGasSlot(),
    slots[2] ?? emptyPermitGasSlot(),
  ];
}

export interface PermitHotWorker {
  name: string;
  cert: string;
  certNo: string;
}

export function permitHotWorkers(data: SafetyData | null, order: WorkOrder): PermitHotWorker[] {
  return peopleByRole(order, "动火人").map((name) => {
    for (const cert of ["特种作业资格证", "动火作业证"]) {
      const found = lookupWorkCert(data, name, cert);
      if (found.certNo || found.qual === "合格") return { name, cert, certNo: found.certNo };
    }
    return { name, cert: "特种作业资格证", certNo: "" };
  });
}

const HOT_PERMIT_MEASURES = [
  "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件",
  "断开与动火设备相连接的所有管线，加盲板",
  "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离",
  "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业",
  "高处作业已采取防火花飞溅措施",
  "动火点周围易燃物已清除",
  "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接",
  "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m",
  "现场配备消防带、灭火器、铁锹、消防沙、灭火毯",
  "其他安全措施",
];

const HEIGHT_PERMIT_MEASURES = [
  "作业人员身体条件符合要求",
  "作业人员着装符合工作要求",
  "作业人员佩戴合格的安全帽",
  "作业人员佩戴安全带，安全带高挂低用",
  "作业人员携带有工具袋及安全绳",
  "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定",
  "垂直分层作业中间有隔离设施",
  "上下梯子、绳子符合安全规定",
  "承重梁、柱能承受作业过程最大负荷的要求",
  "作业现场四周已设置警戒",
  "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施",
  "禁止在石棉瓦等不承重的物件上行走或停留",
  "其他安全措施",
];

/** 票面措施用许可证模板行；工单已填的同名措施带入结果/确认人 */
export function permitMeasures(data: SafetyData | null, order: WorkOrder): WorkMeasure[] {
  const type = workTypeById(data, order.typeId);
  const kind = workPermitKind(data, order);
  const fallback = kind === "hot" ? HOT_PERMIT_MEASURES : HEIGHT_PERMIT_MEASURES;
  const fromType = (type?.measures || []).map((row) => (typeof row === "string" ? row : row.name)).filter(Boolean);
  const tpl = fromType.length >= fallback.length ? fromType : fallback;
  const byName = new Map((order.measures ?? []).map((row) => [row.name, row]));
  return tpl.map((name) => byName.get(name) || { name, result: "", confirmer: "" });
}

export function workOrderPdfMeta(data: SafetyData | null, order: WorkOrder) {
  const type = workTypeById(data, order.typeId);
  const extras = workExtras(type);
  const kind = workPermitKind(data, order);
  const place = workOrderPlace(data, order);
  const placeText = order.plant && place !== "—" ? `${order.plant} · ${place}` : order.plant || place || "";
  const maxHours = Number(extras.maxHours || type?.validityHours || 0) || undefined;
  return {
    type,
    extras,
    kind,
    title: workPermitTitle(data, order),
    attachment: workPermitAttachmentLabel(kind),
    placeText,
    timeRange: formatPermitTimeRange(order.start, order.end, kind === "hot" ? maxHours : undefined),
    supervisor: firstPersonByRole(order, "作业负责人") || order.applicant || "",
    workers: peopleByRole(order, "作业人").join("、"),
    guardian: firstPersonByRole(order, "监护人") || order.guardian || "",
    briefBy: order.briefBy || "",
    briefedTo: order.briefedTo || peopleByRole(order, "接受交底人").join("、") || "",
    risks: (order.risks ?? []).join("、"),
    riskNote: order.riskNote || "",
    approvals: workTimelineApprovalRows(data, order) as ApprovalRow[],
    watermark: workOrderPdfWatermark(order.status),
  };
}