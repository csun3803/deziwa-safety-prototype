import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { MonitorUnit } from "@/components/common/MonitorUnit";
import { LEVEL_NAME } from "@/lib/analysis";
import {
  alertProfileRows,
  isSceneFieldNum,
  linkageCamsFor,
  linkageNearbyCams,
  personLocAbnormal,
  personProfileRows,
  plantSituation,
  sceneFloatPanelLabel,
  sceneKind,
  selectedItem,
  zoneSituation,
  type OverviewState,
  type ProfileRow,
  type SceneItem,
  type ScenePerson,
} from "@/lib/overview";
import type { AlertItem, CameraItem, PersonTrack, SafetyData, SafetyZone } from "@/types/safety";
import type { DragPos } from "./SceneMap";
import { TrackHistoryPanel } from "./TrackHistoryPanel";

export interface ScenePanelCallbacks {
  onTogglePanel: () => void;
  onTab: (tab: "info" | "watch" | "calib") => void;
  onPick: (id: string) => void;
  onClosePanel: () => void;
  onOverviewUp: () => void;
  onTrackHistory: (personId: string) => void;
  onKpi: (action: string) => void;
  onCamZoom: (camId: string) => void;
  onCalibSave: () => void;
  onCalibField: (patch: { heading?: number; pitch?: number; fov?: number; calib?: string }) => void;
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

interface Props extends ScenePanelCallbacks {
  data: SafetyData | null;
  state: OverviewState;
  dragPos: DragPos | null;
  trackResults: PersonTrack[];
}

const KPI_ATTRS: Record<string, string> = {
  "plant-alerts": "data-open-plant-alerts",
  "plant-roster": "data-open-plant-roster",
  "plant-cameras": "data-open-plant-cameras",
  focus: "data-open-plant-focus-zones",
  "zone-alerts": "data-open-zone-alerts",
  "zone-roster": "data-open-zone-roster",
  "zone-cameras": "data-open-zone-cameras",
  tickets: "data-open-zone-tickets",
};

/** app.js sceneCamZoomHtml 的 React 版 */
export function SceneCamZoom({
  cam,
  layout = "tile",
  active = false,
  onZoom,
}: {
  cam: CameraItem;
  layout?: "tile" | "feed";
  active?: boolean;
  onZoom: (id: string) => void;
}) {
  const isFeed = layout === "feed";
  const base = isFeed ? "scene-cam-zoom scene-cam-zoom--feed" : "linkage-tile scene-cam-zoom zone-console-cam";
  const cls = `${base}${active ? " is-on" : ""}`;
  return (
    <button type="button" className={cls} data-scene-cam-zoom={cam.id} title="放大查看"
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); onZoom(cam.id); }}>
      <MonitorUnit cam={cam} active={active} layout={layout} />
    </button>
  );
}

function ProfileTable({ rows }: { rows: ProfileRow[] }) {
  return (
    <div className="field-table">
      {rows.filter((row) => row.value != null && row.value !== "").map((row, index) => (
        <div className="field-row" key={`${row.label}-${index}`}>
          <span className="field-label">{row.label}</span>
          <span className={`field-value${isSceneFieldNum(row.label, row.value) ? " num" : ""}`}>
            {row.capsule ? <span className={`capsule capsule-${row.capsule}`}>{row.value}</span> : row.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function SceneBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grad-border scene-block">
      <h3 className="field-group-title">{title}</h3>
      {children}
    </section>
  );
}

/** 叠在三维场景顶部的态势指标条，选区域只切换这组数字 */
export function SceneKpiStrip({
  data, state, onKpi,
}: {
  data: SafetyData | null;
  state: OverviewState;
  onKpi: (action: string) => void;
}) {
  if (state.trackMode) return null;
  const item = selectedItem(data, state);
  const zone = item && !item.empty && sceneKind(data, item) === "zone"
    ? item as unknown as SafetyZone
    : null;
  const kpi = zone ? zoneSituation(data, zone, state.linkageFocusCamId) : plantSituation(data, state.plant);
  const chip = (label: string, value: ReactNode, action: string) => (
    <button type="button" className="scene-kpi-chip" key={action}
      {...{ [KPI_ATTRS[action] || "data-open-kpi"]: "" }}
      onClick={(event) => { event.stopPropagation(); onKpi(action); }}>
      <span>{label}</span>
      <strong className="num">{value}</strong>
    </button>
  );
  return (
    <div className="scene-kpi-strip" aria-label="态势指标">
      {chip("告警", kpi.alertCount, kpi.actions.alert)}
      {chip("在区人员", (
        <>
          {kpi.peopleCount}
          <em>{kpi.abnormalCount ? `${kpi.abnormalCount}人异常` : "状态正常"}</em>
        </>
      ), kpi.actions.roster)}
      {chip("摄像头", kpi.cameraCount, kpi.actions.camera)}
      {kpi.fourth ? chip(kpi.fourth.label, kpi.fourth.count, kpi.fourth.action) : null}
    </div>
  );
}

function PanelChrome({
  title, sub, badge, body, bodyClass, actions, onFold,
}: {
  title: ReactNode;
  sub?: string;
  badge?: ReactNode;
  body?: ReactNode;
  bodyClass?: string;
  actions?: ReactNode;
  onFold: () => void;
}) {
  return (
    <>
      <header className="scene-panel-head hairline-b">
        <div className="scene-panel-title-row">
          <strong>{title}</strong>
          <div className="scene-panel-head-actions">
            {badge}
            <button type="button" className="scene-panel-fold" data-toggle-scene-panel
              aria-label="收起面板" onClick={(event) => { event.stopPropagation(); onFold(); }}>收起</button>
          </div>
        </div>
        {sub ? <p className="scene-panel-hero">{sub}</p> : null}
      </header>
      {body ? <div className={`scene-panel-body${bodyClass ? ` ${bodyClass}` : ""}`}>{body}</div> : null}
      {actions ? <footer className="scene-panel-foot hairline-t">{actions}</footer> : null}
    </>
  );
}

function LinkagePanel({ data, state, item, onCamZoom }: {
  data: SafetyData | null;
  state: OverviewState;
  item: SceneItem;
  onCamZoom: (id: string) => void;
}) {
  const pack = linkageCamsFor(data, item, state.linkageFocusCamId);
  if (!pack.primary && !pack.grid.length) {
    return <p className="meta">暂无关联视频。请确认告警/区域已标定，且附近有在线摄像头。</p>;
  }
  const primary = (pack.primary || pack.grid[0]) as CameraItem;
  const nearCams = linkageNearbyCams(pack, primary);
  const activeNear = state.linkageFocusCamId || primary?.id;
  return (
    <section className="linkage-video-panel" data-linkage-context={item.id}>
      <h3 className="field-group-title">实时画面</h3>
      <SceneCamZoom cam={primary} layout="feed" active onZoom={onCamZoom} />
      {nearCams.length ? (
        <>
          <h3 className="field-group-title">周边视频</h3>
          <div className="zone-console-video video-grid linkage-near-grid">
            {nearCams.map((cam) => (
              <SceneCamZoom key={cam.id} cam={cam} layout="tile" active={cam.id === activeNear} onZoom={onCamZoom} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function PanelTabs({ state, kind, onTab }: {
  state: OverviewState;
  kind: string;
  onTab: (tab: "info" | "watch" | "calib") => void;
}) {
  const tabs: Array<{ id: "info" | "watch" | "calib"; label: string }> = [{ id: "info", label: "基本信息" }];
  if (["alert", "camera"].includes(kind)) tabs.push({ id: "watch", label: "关联视频" });
  if (tabs.length < 2) return null;
  const active = tabs.some((t) => t.id === state.detailTab) ? state.detailTab : "info";
  return (
    <div className="scene-panel-tabs alert-panel-switch">
      {tabs.map((tab) => (
        <button type="button" key={tab.id}
          className={`btn btn-sm scene-panel-tab${active === tab.id ? " is-on" : ""}`}
          data-scene-tab={tab.id}
          onClick={() => onTab(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** app.js sceneFloatPanelShell + renderScenePanel 的 React 版 */
export function SceneFloatPanel(props: Props) {
  const { data, state, onTogglePanel, onTab, onClosePanel, onTrackHistory, onCamZoom } = props;
  const item = selectedItem(data, state);

  if (state.trackMode) {
    return (
      <TrackHistoryPanel data={data} state={state} trackResults={props.trackResults}
        onTrackSearchChange={props.onTrackSearchChange}
        onTrackSearchRun={props.onTrackSearchRun}
        onTrackSearchReset={props.onTrackSearchReset}
        onTrackSearchToggle={props.onTrackSearchToggle}
        onTrackReplayRow={props.onTrackReplayRow}
        onTrackPlay={props.onTrackPlay}
        onTrackStep={props.onTrackStep}
        onTrackScrub={props.onTrackScrub}
        onTrackExit={props.onTrackExit} />
    );
  }

  const kind = item && !item.empty ? sceneKind(data, item) : "";
  const objectPanel = !!item && (item.empty || ["alert", "person"].includes(kind));
  if (!objectPanel) return null;

  const label = sceneFloatPanelLabel(data, state);
  if (!state.panelExpanded) {
    return (
      <aside className="scene-float-panel is-collapsed" id="object-card" aria-label="对象详情" aria-expanded="false">
        <button type="button" className="scene-float-peek glass-card" data-toggle-scene-panel
          aria-label="展开信息面板" onClick={(event) => { event.stopPropagation(); onTogglePanel(); }}>
          <span className="scene-float-peek-kicker">信息</span>
          <span className="scene-float-peek-title">{label}</span>
          <span className="scene-float-peek-icon" aria-hidden="true">‹</span>
        </button>
      </aside>
    );
  }

  const chromeProps = { onFold: onTogglePanel };
  let chrome: ReactNode;

  if (item.empty) {
    chrome = (
      <PanelChrome {...chromeProps} title="未找到" sub={item.query || ""}
        actions={<button type="button" className="btn" data-close-panel onClick={onClosePanel}>返回概览</button>} />
    );
  } else if (kind === "alert") {
    chrome = (
      <PanelChrome {...chromeProps} title="告警信息" sub={`${item.type} · ${item.id}`}
        badge={<span className={`lvl lvl-${item.level}`}>{LEVEL_NAME[item.level ?? 0]}</span>}
        body={<>
          <PanelTabs state={state} kind={kind} onTab={onTab} />
          {state.detailTab === "watch"
            ? <LinkagePanel data={data} state={state} item={item} onCamZoom={onCamZoom} />
            : <SceneBlock title="基本信息"><ProfileTable rows={alertProfileRows(data, item as AlertItem)} /></SceneBlock>}
        </>}
        actions={<Link className="btn btn-primary" to="/$tab/$page"
          params={{ tab: "t2", page: "alerts" }} search={{ id: item.id }}>处理告警</Link>} />
    );
  } else if (kind === "person") {
    const person = item as ScenePerson;
    const abnormal = personLocAbnormal(person);
    chrome = (
      <PanelChrome {...chromeProps} title="人员信息" sub={`${item.name} · ${item.job || ""}`}
        badge={<span className="status-lamp"><i className={abnormal ? "off" : "ok"} />{item.status || "在岗"}</span>}
        body={<SceneBlock title="基本信息"><ProfileTable rows={personProfileRows(data, person)} /></SceneBlock>}
        actions={<button type="button" className="btn btn-primary" data-person-track-history
          data-person-id={item.id} onClick={(event) => { event.stopPropagation(); onTrackHistory(item.id); }}>
          历史轨迹
        </button>} />
    );
  } else {
    return null;
  }

  return (
    <aside className="scene-float-panel is-expanded glass-card glass-glow animate-rise"
      id="object-card" aria-label="对象详情" aria-expanded="true">
      {chrome}
    </aside>
  );
}
