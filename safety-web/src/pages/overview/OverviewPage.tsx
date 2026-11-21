import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SceneMap, type DragPos } from "@/components/overview/SceneMap";
import { SceneFloatPanel, SceneKpiStrip } from "@/components/overview/ScenePanel";
import { OverviewDialogs, type OverviewDialogState } from "@/components/overview/OverviewDialogs";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  EMPTY_PREFIX,
  LAYER_BTNS,
  defaultOverviewState,
  defaultReplay,
  defaultTrackSearch,
  isFocusZone,
  locateObject,
  lookup,
  regionCascadePathText,
  runTrackSearch,
  sceneKind,
  selectedItem,
  stateFromSearch,
  stateToSearch,
  trackForReplay,
  trackReplayState,
  zoneForSceneItem,
  type OverviewState,
} from "@/lib/overview";
import type { PageProps } from "@/pages/registry";
import type { SafetyZone } from "@/types/safety";

function searchKey(q: Record<string, string>): string {
  return Object.keys(q).sort().map((k) => `${k}=${encodeURIComponent(q[k])}`).join("&");
}

/**
 * t1/overview 安全综合监控 —— 对应 app.js renderOverview 全家桶。
 * 区域级联 / 图层 / SVG 场景 / 对象面板 / 联动视频 / 三维标定 / 轨迹模式
 * 全部由 React state 驱动，遗留引擎只提供业务数据。
 */
export function OverviewPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const navigate = useNavigate();
  const [state, setState] = useState<OverviewState>(defaultOverviewState);
  const [dragPos, setDragPos] = useState<DragPos | null>(null);
  const [dialog, setDialog] = useState<OverviewDialogState | null>(null);
  const lastKey = useRef<string>("");

  const urlKey = useMemo(() => searchKey(search), [search]);

  // 外部深链（含告警/人员/工单页跳转）→ 还原页面状态
  useEffect(() => {
    if (!ready || !data) return;
    if (urlKey === lastKey.current) return;
    lastKey.current = urlKey;
    setState((prev) => stateFromSearch(prev, search, data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, ready]);

  // 页面状态 → URL，保持与遗留 hash 深链参数一致
  useEffect(() => {
    if (!ready || !data) return;
    const next = stateToSearch(data, state);
    const key = searchKey(next);
    if (key === lastKey.current) return;
    lastKey.current = key;
    navigate({
      to: "/$tab/$page",
      params: { tab: "t1", page: "overview" },
      search: next,
      replace: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, ready]);

  // 区域级联：点击空白处收起
  useEffect(() => {
    if (!state.cascadeOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if ((event.target as Element).closest("#region-cascade")) return;
      setState((prev) => ({ ...prev, cascadeOpen: false }));
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [state.cascadeOpen]);

  // 轨迹播放：每 900ms 前进一帧
  useEffect(() => {
    if (!state.trackReplay.playing || !data) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        const snap = trackReplayState(data, prev.trackReplay);
        if (!snap || snap.idx >= snap.tr.points.length - 1) {
          return { ...prev, trackReplay: { ...prev.trackReplay, playing: false } };
        }
        return { ...prev, trackReplay: { ...prev.trackReplay, tIndex: snap.idx + 1 } };
      });
    }, 900);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.trackReplay.playing, ready]);

  const trackResults = useMemo(
    () => runTrackSearch(data, state.plant, state.trackSearch),
    [data, state.plant, state.trackSearch],
  );

  function patch(fn: (prev: OverviewState) => OverviewState) {
    setState(fn);
  }

  function applySceneSelection(id: string) {
    const hit = lookup(data, id);
    const isCam = !!hit && !hit.empty && (data?.cameras || []).some((cam) => cam.id === hit.id);
    if (isCam) {
      patch((prev) => ({
        ...prev,
        selectedId: hit!.id,
        linkageFocusCamId: hit!.id,
        panelExpanded: false,
        detailTab: "info",
        fovFocusId: hit!.id,
        fovShowAll: false,
        layers: { ...prev.layers, cameras: true, fov: true },
      }));
      setDialog({ kind: "channel", camId: hit!.id });
      return;
    }
    setDialog(null);
    patch((prev) => {
      const next: OverviewState = {
        ...prev,
        selectedId: hit && !hit.empty ? hit.id : "",
        linkageFocusCamId: null,
        panelExpanded: true,
        detailTab: "info",
        fovFocusId: null,
        fovShowAll: false,
        layers: { ...prev.layers, cameras: true, fov: false },
      };
      const kind = hit && !hit.empty ? sceneKind(data, hit) : "";
      if (kind === "zone") {
        const z = (data?.zones || []).find((row) => row.id === hit!.id);
        if (z?.plant) { next.plant = z.plant; next.cascadePlant = z.plant; }
        next.panelExpanded = false;
      } else {
        next.panelExpanded = !!(hit && !hit.empty);
      }
      return next;
    });
  }

  function clearSelection() {
    patch((prev) => ({
      ...prev,
      selectedId: "",
      linkageFocusCamId: null,
      fovFocusId: null,
      fovShowAll: false,
      cascadeOpen: false,
      layers: { ...prev.layers, fov: false },
    }));
  }

  function toggleLayer(id: string) {
    patch((prev) => {
      if (id === "fov" && !prev.layers.cameras) return prev;
      const layers = { ...prev.layers, [id]: !prev.layers[id as keyof typeof prev.layers] };
      if (id === "cameras" && !layers.cameras) layers.fov = false;
      return {
        ...prev,
        layers,
        fovShowAll: id === "fov" ? layers.fov : prev.fovShowAll,
        fovFocusId: id === "cameras" && !layers.cameras ? null : id === "fov" ? null : prev.fovFocusId,
      };
    });
  }

  function openKpi(action: string) {
    patch((prev) => {
      const layers = { ...prev.layers };
      if (["plant-roster", "zone-roster"].includes(action)) layers.people = true;
      if (["plant-alerts", "zone-alerts"].includes(action)) layers.alerts = true;
      if (["plant-cameras", "zone-cameras"].includes(action)) layers.cameras = true;
      if (action === "focus") layers.zones = true;
      return { ...prev, layers, rosterFilter: action === "zone-roster" ? "all" : prev.rosterFilter };
    });
    setDialog({ kind: action as OverviewDialogState["kind"] });
  }

  function enterTrackMode(prev: OverviewState): OverviewState {
    return {
      ...prev,
      trackMode: true,
      layers: { ...prev.layers, zones: true, track: false },
      trackSearch: { ...prev.trackSearch, searched: true },
    };
  }

  function handleCalibField(field: { heading?: number; pitch?: number; fov?: number; calib?: string }) {
    if (!state.selectedId || !data) return;
    commit((next) => {
      const cam = (next.cameras || []).find((row) => row.id === state.selectedId);
      if (!cam) return;
      if (field.heading !== undefined) cam.heading = field.heading;
      if (field.pitch !== undefined) cam.pitch = field.pitch;
      if (field.fov !== undefined) cam.fov = field.fov;
      if (field.calib !== undefined) cam.calib = field.calib;
      if ((cam.calib || "") === "未标定" && cam.x != null) cam.calib = "标定中";
    });
  }

  function handleCalibSave() {
    if (!state.selectedId || !data) return;
    commit((next) => {
      const cam = (next.cameras || []).find((row) => row.id === state.selectedId);
      if (!cam) return;
      if (dragPos && dragPos.camId === cam.id) {
        cam.x = dragPos.x;
        cam.y = dragPos.y;
      }
      if (cam.x != null && cam.y != null && cam.calib === "标定中") cam.calib = "已标定";
    });
    setDragPos(null);
  }

  function handleDragEnd(pos: DragPos) {
    commit((next) => {
      const cam = (next.cameras || []).find((row) => row.id === pos.camId);
      if (!cam) return;
      cam.x = pos.x;
      cam.y = pos.y;
      if ((cam.calib || "未标定") === "未标定") cam.calib = "标定中";
    });
    setDragPos(null);
  }

  function handleTrackHistory(personId: string) {
    patch((prev) => enterTrackMode({
      ...prev,
      trackReplay: defaultReplay(),
      selectedId: personId,
      trackSearch: { ...prev.trackSearch, personId, searched: true },
      trackSearchCollapsed: false,
      layers: { ...prev.layers, track: false },
    }));
  }

  function handleTrackToggle() {
    patch((prev) => {
      if (!prev.trackMode) {
        return enterTrackMode({
          ...prev,
          trackReplay: defaultReplay(),
          layers: { ...prev.layers, track: false },
        });
      }
      return {
        ...prev,
        trackMode: false,
        trackReplay: defaultReplay(),
        layers: { ...prev.layers, track: false },
      };
    });
  }

  function handleTrackReplayRow(personId: string, trackId: string) {
    const tr = trackForReplay(data, personId, trackId);
    if (!tr || !(tr.points || []).length) return;
    patch((prev) => ({
      ...prev,
      selectedId: personId,
      trackReplay: {
        active: true,
        personId,
        trackId: tr.id,
        tIndex: 0,
        playing: false,
        alertId: prev.trackReplay.alertId,
      },
      layers: { ...prev.layers, track: true },
    }));
  }

  function handleTrackExit() {
    patch((prev) => ({
      ...prev,
      trackReplay: defaultReplay(),
      selectedId: "",
      layers: { ...prev.layers, track: false },
    }));
  }

  const colPlant = state.cascadePlant || (state.plant !== "all" ? state.plant : "");
  const plants = (data?.plants || []).filter((row) => row.id !== "all");
  const zones = colPlant ? (data?.zones || []).filter((row) => row.plant === colPlant) : [];
  const selZone = zoneForSceneItem(data, selectedItem(data, state));
  const pathText = regionCascadePathText(data, state);

  if (!ready || !data) {
    return <main className="main" id="main"><p className="meta">数据加载中…</p></main>;
  }

  return (
    <main className="main" id="main">
      <div className="scene-bar">
        <div className={`region-cascade${state.cascadeOpen ? " is-open" : ""}`} id="region-cascade">
          <span className="region-cascade-label">区域</span>
          <button type="button" className="field region-cascade-btn" data-cascade-toggle
            aria-expanded={state.cascadeOpen} aria-haspopup="listbox"
            onClick={(event) => { event.stopPropagation(); patch((prev) => ({ ...prev, cascadeOpen: !prev.cascadeOpen })); }}>
            {pathText}
          </button>
          <div className="region-cascade-panel" hidden={!state.cascadeOpen}>
            <div className="region-cascade-col">
              <button type="button"
                className={`region-cascade-item${state.plant === "all" && !selZone ? " is-on" : ""}`}
                data-cascade-all
                onClick={() => patch((prev) => ({
                  ...prev, plant: "all", cascadePlant: "", cascadeOpen: false, selectedId: "",
                  fovFocusId: null, fovShowAll: false, layers: { ...prev.layers, fov: false },
                }))}>全厂</button>
            </div>
            <div className="region-cascade-col">
              {plants.map((row) => (
                <button type="button" key={row.id}
                  className={`region-cascade-item${colPlant === row.id ? " is-on" : ""}`}
                  data-cascade-plant={row.id}
                  onClick={() => patch((prev) => {
                    const z = zoneForSceneItem(data, selectedItem(data, prev));
                    const clear = z && z.plant !== row.id;
                    return {
                      ...prev,
                      plant: row.id,
                      cascadePlant: row.id,
                      cascadeOpen: true,
                      selectedId: clear ? "" : prev.selectedId,
                      fovFocusId: clear ? null : prev.fovFocusId,
                      fovShowAll: clear ? false : prev.fovShowAll,
                      layers: clear ? { ...prev.layers, fov: false } : prev.layers,
                    };
                  })}>{row.name}</button>
              ))}
            </div>
            <div className="region-cascade-col">
              {colPlant ? (
                <>
                  <button type="button"
                    className={`region-cascade-item${!selZone && state.plant === colPlant ? " is-on" : ""}`}
                    data-cascade-plant-only={colPlant}
                    onClick={() => patch((prev) => ({
                      ...prev, plant: colPlant, cascadePlant: colPlant, cascadeOpen: false, selectedId: "",
                      fovFocusId: null, fovShowAll: false, layers: { ...prev.layers, fov: false },
                    }))}>全部区域</button>
                  {zones.map((row) => (
                    <button type="button" key={row.id}
                      className={`region-cascade-item${selZone?.id === row.id ? " is-on" : ""}`}
                      data-cascade-zone={row.id}
                      onClick={() => {
                        const zone = (data?.zones || []).find((z) => z.id === row.id) as SafetyZone | undefined;
                        patch((prev) => ({
                          ...prev,
                          plant: zone?.plant || prev.plant,
                          cascadePlant: zone?.plant || prev.plant,
                          cascadeOpen: false,
                        }));
                        applySceneSelection(row.id);
                      }}>
                      {row.mapLabel || row.name}{isFocusZone(row) ? <em>重点</em> : null}
                    </button>
                  ))}
                </>
              ) : <p className="meta">先选分厂</p>}
            </div>
          </div>
        </div>
        <input id="search-box" className="field search" type="search"
          placeholder="搜索人员、工号、定位卡、区域、告警"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || state.trackMode) return;
            const q = event.currentTarget.value.trim();
            if (!q) return;
            const hitId = locateObject(data, state.plant, q);
            if (!hitId) return;
            if (hitId.startsWith(EMPTY_PREFIX)) patch((prev) => ({ ...prev, selectedId: hitId, panelExpanded: true }));
            else applySceneSelection(hitId);
          }} />
        <div className="scene-bar-end">
          <button type="button" className={`track-mode-toggle btn btn-primary${state.trackMode ? " is-on" : ""}`}
            data-toggle-track-mode aria-pressed={state.trackMode} onClick={handleTrackToggle}>
            {state.trackMode ? "退出轨迹模式" : "历史轨迹"}
          </button>
        </div>
      </div>

      <div id="scene" className="scene overview-page">
        <div className="overview-layout">
          <section className="overview-scene">
            <div className={`canvas-wrap canvas-bg${state.trackMode ? " is-track-mode" : ""}`} id="map">
              <SceneMap data={data} state={state} dragPos={dragPos}
                onPick={applySceneSelection} onClearPick={clearSelection}
                onDragChange={setDragPos} onDragEnd={handleDragEnd} />
              <div className="mode-switch glass-card">Deziwa 厂区 · 俯视图卫图</div>
              <SceneKpiStrip data={data} state={state} onKpi={openKpi} />
              {state.trackMode ? <div className="track-mode-map-blocker" aria-hidden="true" /> : null}
              <div className="layer-dock" role="group" aria-label="场景图层">
                {LAYER_BTNS.map((item) => {
                  const fovLocked = item.id === "fov" && !state.layers.cameras;
                  return (
                    <button type="button" key={item.id}
                      className={`layer-btn${state.layers[item.id] ? " is-on" : ""}${fovLocked ? " is-disabled" : ""}`}
                      data-layer={item.id} disabled={fovLocked}
                      title={fovLocked ? "请先开启摄像头图层" : ""}
                      onClick={() => toggleLayer(item.id)}>{item.name}</button>
                  );
                })}
              </div>
              <SceneFloatPanel
                data={data} state={state} dragPos={dragPos} trackResults={trackResults}
                onTogglePanel={() => patch((prev) => ({ ...prev, panelExpanded: !prev.panelExpanded }))}
                onTab={(tab) => patch((prev) => ({ ...prev, detailTab: tab }))}
                onPick={applySceneSelection}
                onClosePanel={clearSelection}
                onOverviewUp={() => patch((prev) => {
                  const z = zoneForSceneItem(data, selectedItem(data, prev));
                  if (z) {
                    return {
                      ...prev, selectedId: "", fovFocusId: null, fovShowAll: false,
                      plant: z.plant || prev.plant, cascadePlant: z.plant || prev.plant,
                      layers: { ...prev.layers, fov: false },
                    };
                  }
                  if (prev.plant !== "all") return { ...prev, plant: "all", cascadePlant: "", selectedId: "" };
                  return prev;
                })}
                onTrackHistory={handleTrackHistory}
                onKpi={openKpi}
                onCamZoom={(camId) => setDialog({ kind: "channel", camId })}
                onCalibSave={handleCalibSave}
                onCalibField={handleCalibField}
                onTrackSearchChange={(fields) => patch((prev) => ({
                  ...prev,
                  trackSearch: { ...prev.trackSearch, ...fields } as OverviewState["trackSearch"],
                }))}
                onTrackSearchRun={() => patch((prev) => ({
                  ...prev, trackSearch: { ...prev.trackSearch, searched: true },
                }))}
                onTrackSearchReset={() => patch((prev) => ({
                  ...prev, trackSearch: defaultTrackSearch(),
                }))}
                onTrackSearchToggle={() => patch((prev) => ({ ...prev, trackSearchCollapsed: !prev.trackSearchCollapsed }))}
                onTrackReplayRow={handleTrackReplayRow}
                onTrackPlay={() => patch((prev) => ({
                  ...prev, trackReplay: { ...prev.trackReplay, playing: !prev.trackReplay.playing },
                }))}
                onTrackStep={(delta) => patch((prev) => {
                  const snap = trackReplayState(data, prev.trackReplay);
                  if (!snap) return prev;
                  return {
                    ...prev,
                    trackReplay: {
                      ...prev.trackReplay,
                      tIndex: Math.max(0, Math.min(snap.tr.points.length - 1, snap.idx + delta)),
                    },
                  };
                })}
                onTrackScrub={(idx) => patch((prev) => {
                  const snap = trackReplayState(data, prev.trackReplay);
                  if (!snap) return prev;
                  return {
                    ...prev,
                    trackReplay: {
                      ...prev.trackReplay,
                      tIndex: Math.max(0, Math.min(snap.tr.points.length - 1, idx)),
                    },
                  };
                })}
                onTrackExit={handleTrackExit} />
            </div>
          </section>
        </div>
      </div>

      <OverviewDialogs data={data} state={state} dialog={dialog}
        onClose={() => setDialog(null)}
        onPick={applySceneSelection}
        onCamZoom={(camId) => setDialog({ kind: "channel", camId })}
        onGotoSceneCam={(camId) => applySceneSelection(camId)}
        onSplitApply={(ids) => patch((prev) => ({ ...prev, linkageSplitCamIds: ids }))}
        onSplitFocus={(camId) => patch((prev) => ({ ...prev, linkageFocusCamId: camId }))}
        onRosterFilter={(filter) => patch((prev) => ({ ...prev, rosterFilter: filter }))} />
    </main>
  );
}
