import type { ReactNode } from "react";
import type { SafetyData, WorkMeasure, WorkOrder } from "@/types/safety";
import {
  measureDisplayName,
  measureMark,
  permitGasSlotTriplet,
  permitHotWorkers,
  permitMeasures,
  workOrderPdfMeta,
  type WorkPermitKind,
} from "@/lib/workOrderExport";

interface Props {
  data: SafetyData | null;
  order: WorkOrder;
}

/** 工单许可证 PDF / 导出预览（动火、高处与纸质票面结构对齐） */
export function WorkOrderPdfDocument({ data, order }: Props) {
  const meta = workOrderPdfMeta(data, order);
  const measures = permitMeasures(data, order);

  return (
    <article className={`work-order-pdf-doc permit-sheet permit-sheet--${meta.kind}`}>
      {meta.watermark ? (
        <div className="work-order-pdf-watermark" aria-hidden="true">{meta.watermark}</div>
      ) : null}
      <header className="permit-sheet-head">
        <span className="permit-sheet-attach">{meta.attachment}：</span>
        <h1>{meta.title}</h1>
        <span className="permit-sheet-no">编号：{order.id}</span>
      </header>
      {meta.kind === "hot" ? (
        <HotPermitTable data={data} order={order} measures={measures} />
      ) : (
        <HeightPermitTable data={data} order={order} measures={measures} />
      )}
    </article>
  );
}

function HotPermitTable({
  data, order, measures,
}: {
  data: SafetyData | null;
  order: WorkOrder;
  measures: WorkMeasure[];
}) {
  const meta = workOrderPdfMeta(data, order);
  const gasTriplet = permitGasSlotTriplet(order);
  const hotWorkers = permitHotWorkers(data, order);
  const gasHint = String(meta.extras.gasHint || "作业前 30 min 内，应对动火现场进行气体采样分析，分析合格后方可进入；作业中应根据现场情况适时监测。");
  const gasStd = order.gasStandard || String(meta.extras.gasStandard || "可燃气体浓度 <20%LEL");

  return (
    <>
      <InfoTable gasGrid>
        <PairRow k1="申请单位" v1={order.applyOrg} k2="申请人" v2={order.applicant} />
        <SpanRow label="动火设施/部位" value={order.hotSpot} />
        <SpanRow label="作业内容" value={order.content} />
        <SpanRow label="动火作业实施时间" value={meta.timeRange} />
        <PairRow k1="动火作业负责人" v1={meta.supervisor} k2="作业人" v2={meta.workers} />
        <GasAnalysisTripletRows slots={gasTriplet} />
        <tr>
          <td colSpan={4} className="permit-note">
            <div>检测要求：{gasHint}</div>
            <div>合格标准：{gasStd}</div>
          </td>
        </tr>
        {hotWorkers.map((row, idx) => (
          <tr key={`${row.name}-${idx}`}>
            <th>动火人</th>
            <td>{row.name}</td>
            <th>{row.cert || "特种作业资格证"}</th>
            <td>{row.certNo}</td>
          </tr>
        ))}
        <SpanRow label="风险辨识结果" value={riskText(meta.risks, meta.riskNote)} />
      </InfoTable>
      <MeasureTable kind="hot" measures={measures} />
      <InfoTable>
        <PairRow k1="安全交底人" v1={meta.briefBy} k2="属地、专业监护人" v2={meta.guardian} />
        <SpanRow label="接受交底人" value={meta.briefedTo} />
        <SignRow cells={meta.approvals} />
        <PairRow k1="完工验收时间" v1={order.acceptedAt || order.closedAt || ""} k2="验收人" v2={order.acceptor || ""} />
      </InfoTable>
    </>
  );
}

function HeightPermitTable({
  data, order, measures,
}: {
  data: SafetyData | null;
  order: WorkOrder;
  measures: WorkMeasure[];
}) {
  const meta = workOrderPdfMeta(data, order);
  return (
    <>
      <InfoTable>
        <PairRow k1="申请单位" v1={order.applyOrg} k2="申请人" v2={order.applicant} />
        <PairRow k1="作业地点" v1={meta.placeText} k2="作业高度" v2={order.height} />
        <SpanRow label="作业内容" value={order.content} />
        <SpanRow label="作业实施时间" value={meta.timeRange} />
        <PairRow k1="作业负责人" v1={meta.supervisor} k2="作业人" v2={meta.workers} />
        <SpanRow label="风险辨识结果" value={riskText(meta.risks, meta.riskNote)} />
      </InfoTable>
      <MeasureTable kind="height" measures={measures} />
      <InfoTable>
        <PairRow k1="安全交底人" v1={meta.briefBy} k2="监护人" v2={meta.guardian} />
        <SpanRow label="接受交底人" value={meta.briefedTo} />
        <SignRow cells={meta.approvals} />
        <PairRow k1="完工验收时间" v1={order.acceptedAt || order.closedAt || ""} k2="验收人" v2={order.acceptor || ""} />
      </InfoTable>
    </>
  );
}

function InfoTable({ children, gasGrid = false }: { children: ReactNode; gasGrid?: boolean }) {
  return (
    <table className={`permit-sheet-table${gasGrid ? " permit-sheet-table--gas-grid" : ""}`}>
      <colgroup>
        {gasGrid ? (
          <>
            <col className="permit-col-label" />
            <col className="permit-col-gas" />
            <col className="permit-col-gas" />
            <col className="permit-col-gas" />
          </>
        ) : (
          <>
            <col className="permit-col-label" />
            <col className="permit-col-value" />
            <col className="permit-col-label" />
            <col className="permit-col-value" />
          </>
        )}
      </colgroup>
      <tbody>{children}</tbody>
    </table>
  );
}

function MeasureTable({
  kind, measures,
}: {
  kind: WorkPermitKind;
  measures: WorkMeasure[];
}) {
  return (
    <table className="permit-sheet-table permit-sheet-table--measures">
      <colgroup>
        <col style={{ width: "8%" }} />
        <col style={{ width: "62%" }} />
        <col style={{ width: "12%" }} />
        <col style={{ width: "18%" }} />
      </colgroup>
      <tbody>
        <MeasureHead />
        {measures.map((row, idx) => (
          <MeasureRow key={`${row.name}-${idx}`} index={idx + 1} row={row} kind={kind} />
        ))}
      </tbody>
    </table>
  );
}

function PairRow({ k1, v1, k2, v2 }: { k1: string; v1?: string | null; k2: string; v2?: string | null }) {
  return (
    <tr>
      <th>{k1}</th>
      <td>{v1 || ""}</td>
      <th>{k2}</th>
      <td>{v2 || ""}</td>
    </tr>
  );
}

function SpanRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <tr>
      <th>{label}</th>
      <td colSpan={3}>{value || ""}</td>
    </tr>
  );
}

function MeasureHead() {
  return (
    <tr className="permit-measure-head">
      <th>序号</th>
      <th>安全措施</th>
      <th>是/否</th>
      <th>确认人</th>
    </tr>
  );
}

function MeasureRow({ index, row, kind }: { index: number; row: WorkMeasure; kind: WorkPermitKind }) {
  return (
    <tr>
      <td className="permit-num">{index}</td>
      <td className="permit-measure-name">{measureDisplayName(row)}</td>
      <td className="permit-center">{measureMark(row, kind)}</td>
      <td>{row.confirmer || ""}</td>
    </tr>
  );
}

function SignRow({ cells }: { cells: ReturnType<typeof workOrderPdfMeta>["approvals"] }) {
  const four = [
    ...cells,
    ...Array.from({ length: Math.max(0, 4 - cells.length) }, () => ({
      step: "",
      opinion: "",
      actor: "",
      result: "",
    })),
  ].slice(0, 4);
  return (
    <tr>
      {four.map((cell, idx) => (
        <td key={`${cell.step}-${idx}`} className="permit-sign">
          <div className="permit-sign-label">{cell.step || "审批意见"}：</div>
          <div className="permit-sign-body">{cell.opinion || cell.result || ""}</div>
          <div className="permit-sign-name">签名：{cell.actor || ""}</div>
        </td>
      ))}
    </tr>
  );
}

function riskText(risks: string, note: string): string {
  return [risks, note].filter(Boolean).join("。");
}

function GasAnalysisTripletRows({
  slots,
}: {
  slots: [{ time: string; lel: string; sampler: string }, { time: string; lel: string; sampler: string }, { time: string; lel: string; sampler: string }];
}) {
  return (
    <>
      <tr className="permit-gas-row">
        <th>动火分析时间</th>
        {slots.map((slot, idx) => (
          <td key={`t-${idx}`} className="permit-gas-slot">{permitGasCellTime(slot.time)}</td>
        ))}
      </tr>
      <tr className="permit-gas-row">
        <th>分析结果（% L.E.L.）</th>
        {slots.map((slot, idx) => (
          <td key={`l-${idx}`} className="permit-gas-slot">{permitGasCellText(slot.lel)}</td>
        ))}
      </tr>
      <tr className="permit-gas-row">
        <th>采样人</th>
        {slots.map((slot, idx) => (
          <td key={`s-${idx}`} className="permit-gas-slot">{permitGasCellText(slot.sampler)}</td>
        ))}
      </tr>
    </>
  );
}

function permitGasCellText(value?: string): string {
  const text = String(value ?? "").trim();
  return text || "——";
}

function permitGasCellTime(raw?: string): string {
  const text = formatGasTime(raw);
  return text || "——";
}

function formatGasTime(raw?: string): string {
  if (!raw) return "";
  const m = String(raw).match(/(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})[日T\s]*(\d{1,2})?[:：时]?\s*(\d{1,2})?/);
  if (!m) return raw;
  const mo = String(Number(m[2]));
  const d = String(Number(m[3]));
  const h = m[4] != null ? String(Number(m[4])) : "";
  const mi = m[5] != null ? String(Number(m[5])).padStart(2, "0") : "";
  return `${mo} 月 ${d} 日 ${h} 时 ${mi} 分`;
}
