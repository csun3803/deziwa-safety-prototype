import {
  allPeople,
  filteredZones,
  personById,
  trackReplayPanelData,
  trackReplayState,
  trackSummaryWindow,
  type OverviewState,
} from "@/lib/overview";
import { TagMultiSelect } from "@/components/common/TagMultiSelect";
import type { PersonTrack, SafetyData } from "@/types/safety";

interface Props {
  data: SafetyData | null;
  state: OverviewState;
  trackResults: PersonTrack[];
  onTrackSearchChange: (patch: Record<string, unknown>) => void;
  onTrackSearchRun: () => void;
  onTrackSearchReset: () => void;
  onTrackSearchToggle: () => void;
  onTrackReplayRow: (personId: string, trackId: string) => void;
  onTrackPlay: () => void;
  onTrackStep: (delta: number) => void;
  onTrackScrub: (idx: number) => void;
  onTrackExit: () => void;
}

function ReplayPanel({ panel, onPlay, onStep, onScrub, onExit }: {
  panel: NonNullable<ReturnType<typeof trackReplayPanelData>>;
  onPlay: () => void;
  onStep: (delta: number) => void;
  onScrub: (idx: number) => void;
  onExit: () => void;
}) {
  const { idx, total } = panel;
  return (
    <section className="track-replay-panel" role="region" aria-label="轨迹回放">
      <div className="track-replay-title-row">
        <div className="track-replay-heading">
          <h3 className="field-group-title">当前回放</h3>
          <p className="meta track-replay-summary">{panel.personName} · {panel.trackLabel}</p>
        </div>
        <button type="button" className="btn btn-sm track-replay-exit" data-track-exit onClick={onExit}>结束</button>
      </div>
      <div className="track-replay-row track-replay-controls">
        <button type="button" className="btn-ghost-sm track-replay-play" data-track-play onClick={onPlay}>
          {panel.playing ? "暂停" : "播放"}
        </button>
        <button type="button" className="btn-ghost-sm" data-track-step="-1" disabled={idx <= 0}
          title="上一帧" onClick={() => onStep(-1)}>◀</button>
        <input type="range" className="track-replay-scrub" min={0} max={Math.max(0, total - 1)}
          value={idx} data-track-scrub aria-label="时间位置"
          onChange={(event) => onScrub(Number(event.currentTarget.value) || 0)} />
        <button type="button" className="btn-ghost-sm" data-track-step="1" disabled={idx >= total - 1}
          title="下一帧" onClick={() => onStep(1)}>▶</button>
      </div>
      <div className="track-replay-meta-row">
        <p className="meta track-replay-meta">{panel.label}</p>
        <span className="meta num">{idx + 1}/{total}</span>
      </div>
    </section>
  );
}

/** app.js renderTrackHistoryPanel + trackReplayPanelHtml 的 React 版 */
export function TrackHistoryPanel({
  data, state, trackResults, onTrackSearchChange, onTrackSearchRun, onTrackSearchReset,
  onTrackSearchToggle, onTrackReplayRow, onTrackPlay, onTrackStep, onTrackScrub, onTrackExit,
}: Props) {
  const snapshot = trackReplayState(data, state.trackReplay);
  const panel = trackReplayPanelData(snapshot, state.trackReplay.playing);
  if (state.trackReplay.active && panel) {
    return (
      <aside className="scene-float-panel is-expanded is-track-fixed is-replay-only glass-card glass-glow"
        id="track-history-panel" aria-label="当前回放">
        <ReplayPanel panel={panel} onPlay={onTrackPlay} onStep={onTrackStep} onScrub={onTrackScrub} onExit={onTrackExit} />
      </aside>
    );
  }

  const zones = filteredZones(data, state.plant);
  const zoneOptions = zones.map((z) => ({ value: z.id, label: z.mapLabel || z.name }));
  const zonesHit = state.trackSearch.zoneIds.length
    ? state.trackSearch.zoneIds.map((id) => {
      const z = (data?.zones || []).find((row) => row.id === id);
      return z?.mapLabel || z?.name;
    }).filter(Boolean).join("、")
    : "全图范围";
  const results = state.trackSearch.searched ? trackResults : [];

  return (
    <aside className="scene-float-panel is-expanded is-track-fixed glass-card glass-glow"
      id="track-history-panel" aria-label="历史轨迹检索">
      <header className="scene-panel-head hairline-b track-history-head">
        <div className="scene-panel-title-row">
          <strong>历史轨迹</strong>
          <span className="track-mode-badge">轨迹模式</span>
        </div>
        <button type="button" className="track-search-toggle" data-track-search-toggle
          aria-expanded={!state.trackSearchCollapsed}
          aria-label={state.trackSearchCollapsed ? "展开查询" : "收起查询"}
          title={state.trackSearchCollapsed ? "展开查询" : "收起查询"}
          onClick={onTrackSearchToggle}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            {state.trackSearchCollapsed
              ? <path d="M4 6.5 8 10.5 12 6.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              : <path d="M4 9.5 8 5.5 12 9.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        </button>
      </header>
      <div className={`track-history-form-wrap track-search-body${state.trackSearchCollapsed ? " is-collapsed" : ""}`}>
        <div className="track-search-form">
          <label className="track-field">
            <span>日期</span>
            <input type="date" className="field" id="track-search-date" value={state.trackSearch.date}
              onChange={(event) => onTrackSearchChange({ date: event.currentTarget.value })} />
          </label>
          <div className="track-field-row">
            <label className="track-field">
              <span>起始</span>
              <input type="time" className="field" id="track-search-from" value={state.trackSearch.from}
                onChange={(event) => onTrackSearchChange({ from: event.currentTarget.value })} />
            </label>
            <label className="track-field">
              <span>截止</span>
              <input type="time" className="field" id="track-search-to" value={state.trackSearch.to}
                onChange={(event) => onTrackSearchChange({ to: event.currentTarget.value })} />
            </label>
          </div>
          <label className="track-field">
            <span>人员</span>
            <div id="track-person-select-host" className="track-zone-select-host track-person-select-host wo-people-select">
              <select className="field track-person-fallback" id="track-search-person-fallback"
                value={state.trackSearch.personId}
                onChange={(event) => onTrackSearchChange({ personId: event.currentTarget.value })}>
                <option value="">不限</option>
                {allPeople(data).map((p) => (
                  <option key={p.id} value={p.id}>{`${p.name} · ${p.job || ""} · ${p.tagId || "未发卡"}`}</option>
                ))}
              </select>
            </div>
          </label>
          <div className="track-field">
            <span className="track-field-label">经过区域</span>
            <TagMultiSelect id="track-zone-select-host" className="track-zone-select-host"
              value={state.trackSearch.zoneIds} options={zoneOptions}
              placeholder="全部区域（不限）" notFound="无匹配区域"
              onChange={(ids) => onTrackSearchChange({ zoneIds: ids })} />
          </div>
          <div className="track-search-actions">
            <button type="button" className="btn btn-primary" data-track-search-run onClick={onTrackSearchRun}>查询</button>
            <button type="button" className="btn" data-track-search-reset onClick={onTrackSearchReset}>重置</button>
          </div>
        </div>
      </div>
      <div className="track-history-results scene-panel-body">
        <h3 className="field-group-title">命中 {state.trackSearch.searched ? results.length : "—"} 段</h3>
        <div className="track-result-list">
          {results.map((tr) => {
            const playing = state.trackReplay.active && state.trackReplay.trackId === tr.id;
            return (
              <article key={tr.id}
                className={`track-result-card grad-border${playing ? " is-playing" : ""}`}
                data-track-result={tr.id}>
                <header className="track-result-head">
                  <strong>{personById(data, tr.personId)?.name || tr.personId}</strong>
                  <span className="meta num">{trackSummaryWindow(tr)}</span>
                </header>
                <p className="meta">{tr.label || "历史轨迹"} · {(tr.points || []).length} 点 · {zonesHit}</p>
                <div className="track-result-actions">
                  <button type="button" className="btn btn-primary btn-sm" data-track-replay-row={tr.personId}
                    data-track-row-id={tr.id} onClick={() => onTrackReplayRow(tr.personId, tr.id)}>回放此段</button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
