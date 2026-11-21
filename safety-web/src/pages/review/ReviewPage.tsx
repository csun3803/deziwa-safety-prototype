import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { useSafetyData } from "@/hooks/useSafetyData";
import { LEVEL_NAME } from "@/lib/analysis";
import {
  EMPTY_REVIEW_QUERY,
  FALSE_REASONS,
  REVIEW_STATUS_FILTERS,
  applyReviewVerdict,
  reviewEventSourceLabel,
  reviewEventWorkOrderId,
  reviewEvidenceItems,
  reviewHintOptions,
  reviewLocSubjectLine,
  reviewQueueEvents,
  reviewRows,
  type ReviewQuery,
} from "@/lib/review";
import { WorkbenchSwitch, isArchiveView } from "@/components/common/WorkbenchSwitch";
import { EventsPage } from "@/pages/events/EventsPage";
import type { PageProps } from "@/pages/registry";
import type { SafetyEvent } from "@/types/safety";

/**
 * t3/review 识别复核 —— 对应 app.js renderAiQueue(desk=false) + aiButtons +
 * bindAiActions。筛选、队列、抓拍切换、复核裁决全部改为 React state + commit。
 */
export function ReviewPage(props: PageProps) {
  const archive = isArchiveView(props.search);
  const switcher = (
    <WorkbenchSwitch tab="t3" page="review" search={props.search} current={archive ? "archive" : "desk"} />
  );
  if (archive) {
    return (
      <main className="main" id="main">
        <EventsPage {...props} leading={switcher} />
      </main>
    );
  }
  return <ReviewWorkbench {...props} switcher={switcher} />;
}

function ReviewWorkbench({ search, switcher }: PageProps & { switcher: ReactNode }) {
  const { data, commit } = useSafetyData();
  const [filter, setFilter] = useState("待办");
  const [draft, setDraft] = useState<ReviewQuery>(EMPTY_REVIEW_QUERY);
  const [query, setQuery] = useState<ReviewQuery>(EMPTY_REVIEW_QUERY);
  const [focus, setFocus] = useState(search.id ?? search.focus ?? "");
  const [shotIndex, setShotIndex] = useState(0);
  const [falseOpen, setFalseOpen] = useState(false);
  const [falseReason, setFalseReason] = useState("");
  const [falseNote, setFalseNote] = useState("");
  const [falseError, setFalseError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const rows = reviewRows(data, filter, query);
  const item: SafetyEvent | null = rows.find((row) => row.id === focus)
    || (focus ? reviewQueueEvents(data).find((row) => row.id === focus) || null : null)
    || rows[0]
    || null;
  const itemId = item?.id || "";

  useEffect(() => { setShotIndex(0); }, [itemId]);

  const hints = reviewHintOptions(data);
  const dirty = Object.values(query).some(Boolean) || Object.values(draft).some(Boolean);
  const specs = item ? reviewEvidenceItems(data, item) : [];
  const maxStart = Math.max(0, specs.length - 1);
  const safeIndex = Math.max(0, Math.min(shotIndex, maxStart));
  const shot = specs[safeIndex] || null;
  const workOrderId = item ? reviewEventWorkOrderId(data, item) : "";
  const verdict = item?.status === "真警" || item?.status === "误报";

  function setField(key: keyof ReviewQuery, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }
  function applySearch() { setQuery({ ...draft }); }
  function resetSearch() {
    setDraft(EMPTY_REVIEW_QUERY);
    setQuery(EMPTY_REVIEW_QUERY);
  }
  function onFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      applySearch();
    }
  }

  function closeFalse() {
    setFalseOpen(false);
    setFalseError("");
  }
  function submitFalse(): boolean {
    if (!falseReason) {
      setFalseError("请选择误报原因。");
      return false;
    }
    if (item) {
      commit((next) => applyReviewVerdict(next, item, "false", falseReason, falseNote.trim()));
      setFilter("误报");
      setFocus(item.id);
    }
    closeFalse();
    return true;
  }
  function applyTrue() {
    if (!item) return;
    commit((next) => applyReviewVerdict(next, item, "true"));
    setFilter("真警");
    setFocus(item.id);
  }

  let actions: ReactNode = null;
  if (item && verdict) {
    actions = item.alertId
      ? (
        <Link className="btn btn-primary" to="/$tab/$page" params={{ tab: "t2", page: "alerts" }} search={{ id: item.alertId }}>
          查看正式告警
        </Link>
      )
      : null;
  } else if (item?.status === "待复核") {
    actions = (
      <>
        <button type="button" className="btn btn-primary" data-ai-act="true" data-id={item.id} onClick={applyTrue}>真警，转正式告警</button>
        <button type="button" className="btn" data-ai-act="false" data-id={item.id} onClick={() => {
          setFalseReason("");
          setFalseNote("");
          setFalseError("");
          setFalseOpen(true);
        }}>误报</button>
      </>
    );
  }

  const facts: ReactNode[] = [];
  if (item) {
    facts.push(<Fact key="source" label="来源">{reviewEventSourceLabel(item)}</Fact>);
    facts.push(<Fact key="status" label="状态">{item.status || "—"}</Fact>);
    facts.push(<Fact key="time" label="时间"><span className="num">{item.time || "—"}</span></Fact>);
    facts.push(<Fact key="confidence" label="置信度">{item.confidence != null ? `${item.confidence}%` : "—"}</Fact>);
    if (item.source === "定位") {
      facts.push(<Fact key="loc" label="定位对象">{reviewLocSubjectLine(item)}</Fact>);
    }
    facts.push(
      <Fact key="work" label="关联工单">
        {workOrderId
          ? <Link className="text-link" to="/$tab/$page" params={{ tab: "t5", page: "tickets" }} search={{ id: workOrderId }}>{workOrderId}</Link>
          : "—"}
      </Fact>,
    );
    facts.push(<Fact key="id" label="识别编号">{`${item.id}${item.alertId ? `　已挂 ${item.alertId}` : ""}`}</Fact>);
    if (item.status === "误报") {
      facts.push(<Fact key="reason" label="误报原因">{item.reason || "—"}</Fact>);
      facts.push(<Fact key="reviewer" label="复核人">{item.reviewer || "—"}</Fact>);
      if (item.note) facts.push(<Fact key="note" label="说明" wide>{item.note}</Fact>);
    } else if (item.status === "真警") {
      facts.push(<Fact key="reviewer" label="复核人">{item.reviewer || "—"}</Fact>);
      if (item.note) facts.push(<Fact key="note" label="说明" wide>{item.note}</Fact>);
    }
  }

  return (
    <main className="main" id="main">
      <div className="filter-row alert-toolbar">
        <div className="workbench-switch-slot">{switcher}</div>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <label className="cam-field-label toolbar-status-filter">
          <span className="cam-field-label-name">状态</span>
          <select
            className="field alert-q-field"
            id="ai-status-filter"
            value={filter}
            onChange={(event) => setFilter(event.currentTarget.value || "待办")}
          >
            {REVIEW_STATUS_FILTERS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <span className="alert-toolbar-sep" aria-hidden="true" />
        <label className="cam-field-label"><span className="cam-field-label-name">编号</span>
          <input type="search" className="field alert-q-field" id="ai-q-id" value={draft.id} autoComplete="off"
            onChange={(e) => setField("id", e.currentTarget.value)} onKeyDown={onFieldKeyDown} />
        </label>
        <label className="cam-field-label"><span className="cam-field-label-name">类型</span>
          <input type="search" className="field alert-q-field" id="ai-q-type" value={draft.type} autoComplete="off" list="ai-type-hints"
            onChange={(e) => setField("type", e.currentTarget.value)} onKeyDown={onFieldKeyDown} />
        </label>
        <label className="cam-field-label"><span className="cam-field-label-name">区域</span>
          <input type="search" className="field alert-q-field" id="ai-q-place" value={draft.place} autoComplete="off" list="ai-place-hints"
            onChange={(e) => setField("place", e.currentTarget.value)} onKeyDown={onFieldKeyDown} />
        </label>
        <label className="cam-field-label"><span className="cam-field-label-name">摄像头</span>
          <input type="search" className="field alert-q-field" id="ai-q-cam" value={draft.cam} autoComplete="off" list="ai-cam-hints"
            onChange={(e) => setField("cam", e.currentTarget.value)} onKeyDown={onFieldKeyDown} />
        </label>
        <button type="button" className="btn btn-primary alert-q-submit" id="ai-q-search" onClick={applySearch}>查询</button>
        <button type="button" className="btn btn-ghost alert-q-reset" id="ai-q-reset" disabled={!dirty} onClick={resetSearch}>重置</button>
        <datalist id="ai-type-hints">{hints.types.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="ai-place-hints">{hints.places.map((name) => <option key={name} value={name} />)}</datalist>
        <datalist id="ai-cam-hints">{hints.cams.map((name) => <option key={name} value={name} />)}</datalist>
      </div>

      <div className="review-layout">
        <div className="review-column">
          <aside className="alert-list-panel">
            {rows.map((row) => {
              const woId = reviewEventWorkOrderId(data, row);
              return (
                <button
                  key={row.id}
                  type="button"
                  className={`alert-card${row.id === itemId ? " is-on" : ""}`}
                  data-ai={row.id}
                  onClick={() => setFocus(row.id)}
                >
                  <div className="row">
                    <strong>{row.id}</strong>
                    <span className={`lvl lvl-${row.level}`}>{LEVEL_NAME[row.level ?? 0] || "undefined"}</span>
                  </div>
                  <p>{row.type} · {row.place}</p>
                  <p className="meta">
                    {row.status} · 置信度 {String(row.confidence)}% · {row.time}{woId ? ` · ${woId}` : ""}
                  </p>
                </button>
              );
            })}
          </aside>
        </div>
        {item ? (
          <>
            <div className="review-column review-column--media">
              <section className="review-media-stage">
                <div className="review-media-frame">
                  {shot ? (
                    <div
                      className={`alert-evidence-thumb alert-evidence-thumb--${shot.kind} alert-evidence-thumb--static`}
                      aria-label={shot.badge}
                      data-kind={shot.kind}
                      data-title={shot.title}
                      data-cap={shot.cap}
                      data-meta={shot.meta}
                      data-src={shot.src}
                      data-pos={shot.pos}
                    >
                      <span
                        className={shot.src ? "alert-evidence-thumb-media has-scene" : "alert-evidence-thumb-media"}
                        aria-hidden="true"
                        style={shot.src ? { backgroundImage: `url('${shot.src}')`, backgroundPosition: shot.pos } : undefined}
                      >
                        {shot.kind === "video" ? <span className="alert-evidence-play">▶</span> : null}
                      </span>
                      <span className="alert-evidence-thumb-badge">{shot.badge}</span>
                      <span className="alert-evidence-thumb-cap">{shot.cap}</span>
                      <span className="alert-evidence-thumb-meta">{shot.meta || "—"}</span>
                    </div>
                  ) : (
                    <div className="monitor is-off review-media-live"><span>无抓拍</span><b>暂无照片或视频</b></div>
                  )}
                </div>
              </section>
              <div className="review-shot-switch" aria-label="切换抓拍">
                <button type="button" className="btn btn-sm" data-review-shot-step="-1" disabled={safeIndex <= 0}
                  onClick={() => setShotIndex(Math.max(0, safeIndex - 1))}>上一张</button>
                {specs.map((spec, i) => (
                  <button key={`${spec.cap}-${i}`} type="button" className={`chip${i === safeIndex ? " is-on" : ""}`}
                    data-review-shot={i} onClick={() => setShotIndex(i)}>{i + 1}</button>
                ))}
                <button type="button" className="btn btn-sm" data-review-shot-step="1" disabled={safeIndex >= specs.length - 1}
                  onClick={() => setShotIndex(Math.min(specs.length - 1, safeIndex + 1))}>下一张</button>
                <span className="meta">第 {specs.length ? safeIndex + 1 : 0} / {specs.length} 张</span>
              </div>
            </div>
            <aside className="review-judge">
              <div className="review-judge-body">
                <div className="white-card flush judge-card">
                  <h3>复核裁决</h3>
                  <div className="detail-head judge-detail-head">
                    <strong className="judge-title">{item.id} · {item.type}</strong>
                    <span className={`lvl lvl-${item.level} lvl-sm`}>{LEVEL_NAME[item.level ?? 0] || "undefined"}</span>
                  </div>
                  <div className="alert-facts review-judge-facts">{facts}</div>
                  {actions ? <div className={`alert-actions${verdict ? " is-verdict" : ""}`}>{actions}</div> : null}
                </div>
              </div>
            </aside>
          </>
        ) : <section className="review-empty" />}
      </div>

      {falseOpen ? (
        <Modal title="标记误报" onClose={closeFalse} onConfirm={submitFalse} error={falseError}>
          <label className="modal-field">误报原因
            <select id="ai-false-reason" className="field" value={falseReason}
              onChange={(e) => { setFalseReason(e.currentTarget.value); setFalseError(""); }}>
              <option value="">请选择</option>
              {FALSE_REASONS.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="modal-field">说明（可选）
            <textarea id="ai-false-note" className="field" rows={3} placeholder="补充描述"
              value={falseNote} onChange={(e) => setFalseNote(e.currentTarget.value)} />
          </label>
        </Modal>
      ) : null}
    </main>
  );
}
