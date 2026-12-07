import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Modal } from "@/components/common/Modal";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { DetailTabs, type DetailTab } from "@/components/common/DetailTabs";
import { ProcessTimeline } from "@/components/common/ProcessTimeline";
import { workPersonCertSuffix, workTimelineSteps, workExtras } from "@/lib/workOrders";
import { LEVEL_NAME, workOrdersForAlert } from "@/lib/analysis";
import { alertAssignee } from "@/lib/alerts";
import { alertEvidenceItems, type EvidenceSpec } from "@/lib/evidence";
import { reviewEventWorkOrderId } from "@/lib/review";
import {
  alertDispatchLine,
  alertForEvent,
  cameraName,
  eventHistoryTimeline,
  eventSourceLabel,
  eventsForAlert,
  firstPersonByRole,
  inferLocTrigger,
  isLocSpaceEvent,
  peopleByRole,
  ruleLineForEvent,
  workLevelLabel,
  workOrderPlace,
  workTypeById,
  workTypeName,
} from "@/lib/archive";
import type { AlertItem, SafetyData, SafetyEvent, TimelineEntry, WorkOrder } from "@/types/safety";

/**
 * app.js renderAlertEvidenceBlock / alertEvidenceLightboxHtml 的 React 版。
 * 证据按关联事件动态生成，带场景静帧背景；档案页传 archiveOnly，告警中心传 framed={false}。
 */
export function EvidenceGrid({
  data = null,
  item,
  event,
  archiveOnly = false,
  framed = true,
}: {
  data?: SafetyData | null;
  item: AlertItem;
  event?: SafetyEvent | null;
  archiveOnly?: boolean;
  framed?: boolean;
}) {
  const [lightbox, setLightbox] = useState<EvidenceSpec | null>(null);
  void event; // 保留旧调用签名；证据以 item + data 中的关联事件为准
  const specs = alertEvidenceItems(data, item, { archiveOnly });
  const grid = specs.length ? (
    <div className="alert-evidence-grid">
      {specs.map((spec, idx) => (
        <button
          key={`${spec.title}-${spec.cap}-${idx}`}
          type="button"
          className={`alert-evidence-thumb alert-evidence-thumb--${spec.kind}`}
          data-alert-evidence=""
          data-kind={spec.kind}
          data-title={spec.title}
          data-cap={spec.cap}
          data-meta={spec.meta}
          data-src={spec.src}
          data-pos={spec.pos}
          aria-label={spec.title || spec.badge}
          onClick={() => setLightbox(spec)}
        >
          <span
            className={`alert-evidence-thumb-media${spec.src ? " has-scene" : ""}`}
            aria-hidden="true"
            style={spec.src ? { backgroundImage: `url('${spec.src}')`, backgroundPosition: spec.pos } : undefined}
          >
            {spec.kind === "video" ? <span className="alert-evidence-play">▶</span> : null}
          </span>
          <span className="alert-evidence-thumb-badge">{spec.badge}</span>
          <span className="alert-evidence-thumb-cap">{spec.cap}</span>
          <span className="alert-evidence-thumb-meta">{spec.meta || "—"}</span>
        </button>
      ))}
    </div>
  ) : <p className="meta">暂无抓拍图片或视频。</p>;

  return (
    <>
      {framed ? <div className="white-card flush archive-detail-card">{grid}</div> : grid}
      {lightbox ? (
        <Modal title={`证据 · ${lightbox.title}`} okLabel="关闭" wide onClose={() => setLightbox(null)}>
          <div className={`alert-evidence-lightbox alert-evidence-lightbox--${lightbox.kind}`}>
            <div
              className={`alert-evidence-stage${lightbox.kind === "image" ? " alert-evidence-stage--still" : ""}${lightbox.src ? " has-scene" : ""}`}
              role="img"
              aria-label={lightbox.badge}
              style={lightbox.src ? { backgroundImage: `url('${lightbox.src}')`, backgroundPosition: lightbox.pos } : undefined}
            >
              {lightbox.kind === "video" ? <span className="alert-evidence-play alert-evidence-play--lg" aria-hidden="true">▶</span> : null}
            </div>
            <p className="alert-evidence-lightbox-title"><strong>{lightbox.title}</strong></p>
            <p className="meta">{lightbox.cap}</p>
            {lightbox.meta ? <p className="meta">{lightbox.meta}</p> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}

function Timeline({ rows, reverse = false }: { rows: TimelineEntry[]; reverse?: boolean }) {
  const list = reverse ? [...rows].reverse() : rows;
  return (
    <div className="white-card flush archive-detail-card">
      <ol className="log">
        {list.length ? list.map((row, idx) => (
          <li key={`${row.time}-${idx}`}>
            <b>{row.time}</b> {row.status} · {row.actor}<span>{row.note || ""}</span>
          </li>
        )) : <li className="meta">无时间线记录</li>}
      </ol>
    </div>
  );
}

function ArchiveLink({ tab, page, id, children }: { tab: string; page: string; id: string; children: ReactNode }) {
  return <Link className="text-link" to="/$tab/$page" params={{ tab, page }} search={{ id, view: "archive" }}>{children}</Link>;
}

export function EventArchiveDetail({ data, event }: { data: SafetyData | null; event: SafetyEvent }) {
  const alert = alertForEvent(data, event);
  const timeline = eventHistoryTimeline(data, event);
  const source = `${eventSourceLabel(event)}${isLocSpaceEvent(event) ? ` · ${inferLocTrigger(event)}` : ""}`;
  const place = [event.plant, event.place].filter(Boolean).join(" · ") || "—";
  const workOrderId = reviewEventWorkOrderId(data, event);
  const linkedOrders = alert ? workOrdersForAlert(data, alert) : [];

  const detail = (
    <div className="white-card flush archive-detail-card">
      <AlertFacts>
        <Fact label="事件编号">{event.id}{event.sourceEventId ? <span className="meta">（源 {event.sourceEventId}）</span> : null}</Fact>
        <Fact label="来源">{source}</Fact>
        <Fact label="类型">{event.type || "—"}</Fact>
        <Fact label="等级"><span className={`lvl lvl-${event.level}`}>{(event.level && LEVEL_NAME[event.level]) || "—"}</span></Fact>
        <Fact label="状态">{event.status || "—"}</Fact>
        <Fact label="分厂 · 区域">{place}</Fact>
        <Fact label="对象">{event.person || "—"}</Fact>
        <Fact label="关联工单">
          {workOrderId
            ? <ArchiveLink tab="t5" page="tickets" id={workOrderId}>{workOrderId}</ArchiveLink>
            : "—"}
        </Fact>
        <Fact label="正式告警">
          {event.alertId
            ? <ArchiveLink tab="t2" page="alerts" id={event.alertId}>{event.alertId}</ArchiveLink>
            : <span className="meta">未生成</span>}
        </Fact>
        <Fact label="规则">{ruleLineForEvent(data, event)}</Fact>
        <Fact label="升级策略">{event.entryPath || "—"}</Fact>
        {event.confidence != null ? <Fact label="置信度">{event.confidence}%</Fact> : null}
        {event.coordPrecision || event.precision ? <Fact label="落点精度">{event.coordPrecision || event.precision}</Fact> : null}
        <Fact label="摄像头">{cameraName(data, event.camera) || "—"}</Fact>
      </AlertFacts>
      {alert ? (
        <>
          <dl className="kv">
            <dt>正式告警</dt><dd>{alert.id} · {alert.status}</dd>
            <dt>派发</dt><dd>{alertDispatchLine(alert)}</dd>
          </dl>
          {linkedOrders.length ? (
            <div className="alert-related">
              <h4 className="alert-related-title">作业工单</h4>
              <ul className="alert-related-list">
                {linkedOrders.map((row) => (
                  <li key={row.id}>
                    <div className="alert-related-head">
                      {row.status === "已归档"
                        ? <ArchiveLink tab="t5" page="tickets" id={row.id}>{row.id}</ArchiveLink>
                        : row.id}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );

  const evidenceItem: AlertItem = alert ?? {
    id: event.id,
    camera: event.camera,
    time: event.time,
    type: event.type,
    place: event.place,
    person: event.person,
  };

  const tabs: DetailTab[] = [
    { key: "detail", label: "详情", content: detail },
    { key: "video", label: "视频与证据", content: <EvidenceGrid data={data} item={evidenceItem} event={event} archiveOnly /> },
    { key: "timeline", label: "时间线", count: timeline.length, content: <Timeline rows={timeline} /> },
  ];
  return <DetailTabs tabs={tabs} />;
}

export function AlertArchiveDetail({ data, alert }: { data: SafetyData | null; alert: AlertItem }) {
  const ev = eventsForAlert(data, alert)[0];
  const timeline = alert.timeline ?? [];
  const place = [alert.plant, alert.place].filter(Boolean).join(" · ") || "—";
  const orders = workOrdersForAlert(data, alert);
  const wantPermit = alert.type === "非法闯入" || (alert.rule ?? "").includes("作业票");

  const detail = (
    <div className="white-card flush archive-detail-card">
      <AlertFacts>
        <Fact label="告警编号">{alert.id}</Fact>
        <Fact label="类型">{alert.type || "—"}</Fact>
        <Fact label="等级"><span className={`lvl lvl-${alert.level}`}>{(alert.level && LEVEL_NAME[alert.level]) || "—"}</span></Fact>
        <Fact label="办理状态">{alert.status || "—"}</Fact>
        <Fact label="分厂 · 区域">{place}</Fact>
        <Fact label="对象">{alert.person || "—"}</Fact>
        <Fact label="责任人">{alertAssignee(alert)}</Fact>
        <Fact label="规则">{alert.rule || "—"}</Fact>
        <Fact label="派发">{alertDispatchLine(alert)}</Fact>
        <Fact label="摄像头">{cameraName(data, alert.camera) || "—"}</Fact>
        <Fact label="关联事件">
          {ev ? <ArchiveLink tab="t3" page="review" id={ev.id}>{ev.id}</ArchiveLink> : "—"}
        </Fact>
        <Fact label="作业工单">
          {orders.length
            ? orders.map((row, idx) => (
              <span key={row.id}>
                {idx ? "；" : ""}
                {row.status === "已归档"
                  ? <ArchiveLink tab="t5" page="tickets" id={row.id}>{row.id}</ArchiveLink>
                  : row.id}
              </span>
            ))
            : wantPermit ? <span className="meta">无有效作业票</span> : "—"}
        </Fact>
      </AlertFacts>
    </div>
  );

  const tabs: DetailTab[] = [
    { key: "detail", label: "详情", content: detail },
    { key: "video", label: "视频与证据", content: <EvidenceGrid data={data} item={alert} event={ev} archiveOnly /> },
    { key: "timeline", label: "时间线", count: timeline.length, content: <Timeline rows={timeline} /> },
  ];
  return <DetailTabs tabs={tabs} />;
}

export function WorkArchiveDetail({ data, order }: { data: SafetyData | null; order: WorkOrder }) {
  const type = workTypeById(data, order.typeId);
  const extras = workExtras(type);
  const measures = order.measures ?? [];
  const place = workOrderPlace(data, order);
  const placeText = order.plant && place !== "—" ? `${order.plant} · ${place}` : order.plant || place || "";
  const timeText = [order.start, order.end].filter(Boolean).join(" — ");
  const acceptText = order.acceptedAt ? `${order.acceptedAt}${order.acceptor ? ` · ${order.acceptor}` : ""}` : "";
  const supervisor = firstPersonByRole(order, "作业负责人");
  const workers = peopleByRole(order, "作业人").join("、");
  const hotWorkers = peopleByRole(order, "动火人")
    .map((name) => `${name}${workPersonCertSuffix(data, name, ["特种作业资格证", "动火作业证"])}`)
    .join("、");
  const timelineSteps = workTimelineSteps(data, order);
  const gasChecks = order.gasChecks ?? [];

  const info = (
    <div className="white-card flush archive-detail-card">
      <AlertFacts>
        <Fact label="作业类型">{workTypeName(data, order.typeId)}</Fact>
        <Fact label="作业等级">{workLevelLabel(order.level) || "—"}</Fact>
        <Fact label="状态">{order.status || "—"}</Fact>
        <Fact label="作业区域">{placeText || "—"}</Fact>
        <Fact label="申请单位">{order.applyOrg || "—"}</Fact>
        <Fact label="申请人">{order.applicant || "—"}</Fact>
        <Fact label="作业时间">{timeText || "—"}</Fact>
        <Fact label="作业负责人">{supervisor || order.applicant || "—"}</Fact>
        <Fact label="作业人">{workers || "—"}</Fact>
        {hotWorkers ? <Fact label="动火人" wide>{hotWorkers}</Fact> : null}
        {extras.hotWorker || order.hotSpot ? <Fact label="动火设施/部位" wide>{order.hotSpot || "—"}</Fact> : null}
        {extras.heightRequired || order.height ? <Fact label="作业高度">{order.height || "—"}</Fact> : null}
        {acceptText ? <Fact label="完工验收">{acceptText}</Fact> : null}
        <Fact label="作业内容" wide>{order.content || "—"}</Fact>
      </AlertFacts>
    </div>
  );

  const safety = (
    <>
      <div className="white-card flush archive-detail-card">
        <h3>风险辨识</h3>
        {(order.risks ?? []).length
          ? <><p>{(order.risks ?? []).join("、")}</p>{order.riskNote ? <p className="meta">{order.riskNote}</p> : null}</>
          : <p className="meta">—</p>}
      </div>
      <div className="white-card flush archive-detail-card">
        <h3>安全措施</h3>
        <div className="table-wrap">
          <table className="work-measure-grid">
            <thead><tr><th>序号</th><th>安全措施</th><th>是/否</th><th>确认人</th></tr></thead>
            <tbody>
              {measures.length ? measures.map((row, idx) => (
                <tr key={`${row.name}-${idx}`}>
                  <td>{idx + 1}</td><td>{row.name}</td>
                  <td>{row.result || (row.done === true ? "是" : row.done === false ? "否" : "—")}</td>
                  <td>{row.confirmer || "—"}</td>
                </tr>
              )) : <tr><td colSpan={4} className="meta">—</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {extras.gas || gasChecks.length ? (
        <div className="white-card flush archive-detail-card">
          <h3>气体分析</h3>
          <p className="meta">{order.gasStandard || (extras.gasStandard as string) || "—"}</p>
          <div className="table-wrap">
            <table className="work-gas-grid">
              <thead><tr><th>分析时间</th><th>%LEL</th><th>采样人</th></tr></thead>
              <tbody>
                {gasChecks.map((row, idx) => (
                  <tr key={idx}>
                    <td>{String(row.time ?? "—")}</td>
                    <td>{String(row.value ?? row.lel ?? "—")}</td>
                    <td>{String(row.sampler ?? row.person ?? "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="white-card flush archive-detail-card">
        <h3>安全交底</h3>
        <AlertFacts>
          <Fact label="交底人">{order.briefBy || "—"}</Fact>
          <Fact label="监护人">{order.guardian || "—"}</Fact>
          <Fact label="接受交底人" wide>{order.briefedTo || peopleByRole(order, "接受交底人").join("、") || "—"}</Fact>
        </AlertFacts>
      </div>
    </>
  );

  const records = (
    <div className="white-card flush archive-detail-card">
      <ProcessTimeline
        rows={timelineSteps.map((row) => ({
          time: row.time,
          title: row.name,
          detail: [row.actor, row.note].filter(Boolean).join(" · "),
          state: row.state,
        }))}
        empty="暂无流转阶段。"
      />
    </div>
  );

  const tabs: DetailTab[] = [
    { key: "detail", label: "基本信息", content: info },
    { key: "safety", label: "风险措施", content: safety },
    { key: "log", label: "时间线", count: timelineSteps.length, content: records },
  ];
  return <DetailTabs tabs={tabs} extraClass="work-archive-detail" />;
}
