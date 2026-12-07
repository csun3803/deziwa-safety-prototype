import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { Modal } from "@/components/common/Modal";
import { WorkOrderPdfDocument } from "@/components/work-order/WorkOrderPdfDocument";
import {
  WORK_ORDER_PDF_BATCH_LIMIT,
  type WorkOrderExportFormat,
  acquireWorkOrderPdfCaptureMount,
  downloadWorkOrderPdfFromElement,
  exportWorkOrdersListCsv,
  workOrderPdfBlobFromElement,
  workOrderPdfExportFileName,
  workOrderPdfFileBase,
  workPermitKind,
} from "@/lib/workOrderExport";
import JSZip from "jszip";
import type { SafetyData, WorkOrder } from "@/types/safety";

interface Props {
  data: SafetyData | null;
  rows: WorkOrder[];
  onClose: () => void;
  initialPreviewId?: string;
  initialFormat?: WorkOrderExportFormat;
}

function pickPreviewId(rows: WorkOrder[], preferred?: string): string {
  if (preferred && rows.some((row) => row.id === preferred)) return preferred;
  return rows[0]?.id || "";
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WorkOrderExportModal({
  data,
  rows,
  onClose,
  initialPreviewId,
  initialFormat = "csv",
}: Props) {
  const [format, setFormat] = useState<WorkOrderExportFormat>(initialFormat);
  const [previewId, setPreviewId] = useState(() => pickPreviewId(rows, initialPreviewId));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pdfZoomOpen, setPdfZoomOpen] = useState(false);
  const [exportError, setExportError] = useState("");

  const overLimit = format === "pdf" && rows.length > WORK_ORDER_PDF_BATCH_LIMIT;
  const canExport = rows.length > 0 && !overLimit && !busy;
  const previewOrder = rows.find((row) => row.id === previewId) ?? rows[0] ?? null;
  const pdfExportName = workOrderPdfExportFileName(rows);
  const showThumbs = format === "pdf" && rows.length > 0;

  useEffect(() => {
    setPreviewId((current) => pickPreviewId(rows, current));
  }, [rows]);

  useEffect(() => {
    setPdfZoomOpen(false);
    setExportError("");
  }, [previewId, format]);

  async function mountOrder(order: WorkOrder, host: HTMLElement): Promise<Root> {
    const root = createRoot(host);
    flushSync(() => {
      root.render(<WorkOrderPdfDocument data={data} order={order} />);
    });
    await document.fonts?.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    return root;
  }

  async function downloadPdfZip(orders: WorkOrder[]): Promise<void> {
    const zip = new JSZip();
    const { mount, destroy } = acquireWorkOrderPdfCaptureMount();
    try {
      for (let i = 0; i < orders.length; i += 1) {
        const order = orders[i];
        const root = await mountOrder(order, mount);
        const inner = mount.querySelector(".work-order-pdf-doc") as HTMLElement | null;
        if (inner) {
          const blob = await workOrderPdfBlobFromElement(inner);
          zip.file(`${workOrderPdfFileBase(order)}.pdf`, blob);
        }
        root.unmount();
        mount.replaceChildren();
        setProgress({ done: i + 1, total: orders.length });
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(zipBlob, `作业工单卷宗-${new Date().toISOString().slice(0, 10)}.zip`);
    } finally {
      destroy();
    }
  }

  async function runExport(): Promise<boolean> {
    if (!canExport) return false;
    setExportError("");
    if (format === "csv") {
      exportWorkOrdersListCsv(data, rows);
      return true;
    }
    if (!previewOrder) {
      setExportError("没有可导出的工单。");
      return false;
    }

    setBusy(true);
    setProgress(null);
    try {
      if (rows.length === 1) {
        const ok = await exportOrderPdfOffscreen(previewOrder);
        if (!ok) setExportError("许可证版面未就绪，请稍候再试。");
        return ok;
      }
      await downloadPdfZip(rows);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setExportError(msg || "PDF 生成失败，请改用 CSV 或缩小筛选后重试。");
      return false;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function exportOrderPdfOffscreen(order: WorkOrder): Promise<boolean> {
    const { mount, destroy } = acquireWorkOrderPdfCaptureMount();
    try {
      const root = await mountOrder(order, mount);
      const inner = mount.querySelector(".work-order-pdf-doc") as HTMLElement | null;
      if (!inner) return false;
      await downloadWorkOrderPdfFromElement(order, inner);
      root.unmount();
      return true;
    } finally {
      destroy();
    }
  }

  const okLabel = busy ? "生成中…" : format === "csv" ? "导出" : "导出 PDF";

  return (
    <>
    <Modal
      title="导出工单"
      okLabel={okLabel}
      wide={format === "pdf"}
      extraClass={`work-order-export-modal${format === "csv" ? " is-csv" : " is-pdf"}`}
      onClose={onClose}
      error={exportError}
      onConfirm={() => {
        if (!canExport) {
          if (!rows.length) setExportError("当前筛选没有可导出的工单。");
          else if (overLimit) setExportError("超过 PDF 批量上限，请缩小筛选或改用 CSV。");
          return false;
        }
        void runExport().then((ok) => { if (ok) onClose(); });
        return false;
      }}
    >
      <div className="work-order-export-form">
        <fieldset className="work-order-export-formats" disabled={busy}>
          <legend>格式</legend>
          <label className={`work-order-export-format${format === "csv" ? " is-on" : ""}`}>
            <input type="radio" name="wo-export-fmt" checked={format === "csv"} onChange={() => setFormat("csv")} />
            <span className="work-order-export-format-label">CSV</span>
          </label>
          <label className={`work-order-export-format${format === "pdf" ? " is-on" : ""}`}>
            <input type="radio" name="wo-export-fmt" checked={format === "pdf"} onChange={() => setFormat("pdf")} />
            <span className="work-order-export-format-label">PDF</span>
          </label>
        </fieldset>
        {overLimit ? (
          <p className="work-order-export-limit" role="alert">
            当前 {rows.length} 条超过 PDF 上限 {WORK_ORDER_PDF_BATCH_LIMIT}，请缩小筛选或改用 CSV。
          </p>
        ) : null}
        {progress ? <p className="meta">正在生成 PDF {progress.done} / {progress.total}…</p> : null}
      </div>

      {format === "csv" ? (
        <p className="meta">
          {rows.length ? `导出当前筛选 ${rows.length} 条为 CSV。` : "当前筛选没有工单。"}
        </p>
      ) : (
        <div className="work-order-export-pdf">
          <div className="work-order-export-meta-bar">
            <span>预览 {rows.length} 条</span>
            <span className="work-order-export-meta-file">{pdfExportName}</span>
          </div>
          <div className={`work-order-export-preview-layout${showThumbs ? " has-thumbs" : ""}`}>
          {showThumbs ? (
            <nav className="work-order-export-thumbs" aria-label="许可证缩略图">
              {rows.map((row) => (
                <PermitThumb
                  key={row.id}
                  data={data}
                  order={row}
                  selected={row.id === previewId}
                  disabled={busy}
                  onSelect={() => setPreviewId(row.id)}
                />
              ))}
            </nav>
          ) : null}
          {previewOrder ? (
            <PermitExportPreview
              data={data}
              order={previewOrder}
              disabled={busy}
              onZoom={() => setPdfZoomOpen(true)}
            />
          ) : (
            <div className="work-order-export-preview">
              <p className="meta">无可导出工单。</p>
            </div>
          )}
          </div>
        </div>
      )}
    </Modal>
    {pdfZoomOpen && previewOrder ? (
      <Modal
        title={`许可证预览 · ${previewOrder.id}`}
        okLabel="关闭"
        wide
        dismissOnly
        extraClass="work-order-export-zoom-modal"
        onClose={() => setPdfZoomOpen(false)}
      >
        <div className="work-order-export-preview-zoom-body">
          <WorkOrderPdfDocument data={data} order={previewOrder} />
        </div>
      </Modal>
    ) : null}
    </>
  );
}

function PermitExportPreview({
  data, order, disabled, onZoom,
}: {
  data: SafetyData | null;
  order: WorkOrder;
  disabled: boolean;
  onZoom: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const sheetHostRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0, viewportHeight: 0 });

  const remeasure = useCallback(() => {
    const viewport = viewportRef.current;
    const sheet = sheetHostRef.current?.querySelector(".work-order-pdf-doc") as HTMLElement | null;
    if (!viewport || !sheet) return;
    const padX = 16;
    const padY = 12;
    const maxH = Math.min(Math.floor(window.innerHeight * 0.52), 500);
    const vw = Math.max(viewport.clientWidth - padX, 160);
    const vh = Math.max(maxH - padY, 160);
    const sw = sheet.offsetWidth;
    const sh = sheet.scrollHeight;
    if (!sw || !sh) return;
    const scale = Math.min(vw / sw, vh / sh, 1);
    const fitted = Math.ceil(sh * scale);
    setFit({
      scale,
      height: fitted,
      viewportHeight: Math.min(fitted + padY, maxH),
    });
  }, []);

  useLayoutEffect(() => {
    remeasure();
    const id = requestAnimationFrame(() => requestAnimationFrame(remeasure));
    return () => cancelAnimationFrame(id);
  }, [order, remeasure]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const observer = new ResizeObserver(() => remeasure());
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [remeasure]);

  return (
    <div
      className="work-order-export-preview"
      ref={viewportRef}
      style={fit.viewportHeight ? { height: fit.viewportHeight } : undefined}
    >
      <button
        type="button"
        className="work-order-export-preview-zoom"
        title="放大查看"
        aria-label="放大查看"
        disabled={disabled}
        onClick={onZoom}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M15 3h6v6" />
          <path d="M9 21H3v-6" />
          <path d="M21 3l-7 7" />
          <path d="M3 21l7-7" />
        </svg>
      </button>
      <div className="work-order-export-preview-fit" style={fit.height ? { height: fit.height } : undefined}>
        <div
          ref={sheetHostRef}
          className="work-order-export-preview-scaler"
          style={{ transform: `scale(${fit.scale})` }}
        >
          <WorkOrderPdfDocument data={data} order={order} />
        </div>
      </div>
    </div>
  );
}

function PermitThumb({
  data, order, selected, disabled, onSelect,
}: {
  data: SafetyData | null;
  order: WorkOrder;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const kind = workPermitKind(data, order);
  const kindLabel = kind === "hot" ? "动火" : "高处";
  const applicant = order.applicant?.trim() || "—";
  return (
    <button
      type="button"
      className={`permit-thumb${selected ? " is-on" : ""}`}
      onClick={onSelect}
      disabled={disabled}
      aria-current={selected ? "true" : undefined}
    >
      <span className={`permit-thumb-paper permit-thumb-paper--${kind}`}>
        <span className="permit-thumb-kind">{kindLabel}</span>
        <span className="permit-thumb-id">{order.id}</span>
        <span className="permit-thumb-applicant">申请人 {applicant}</span>
        {order.status ? <span className="permit-thumb-status">{order.status}</span> : null}
      </span>
    </button>
  );
}
