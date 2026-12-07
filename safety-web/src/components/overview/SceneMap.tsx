import { useRef } from "react";
import {
  SCENE_AERIAL,
  SCENE_MAP_H,
  SCENE_MAP_NUDGE,
  SCENE_MAP_W,
  alertMapPlaque,
  allPeople,
  cameraMapPlaque,
  camerasForSceneDisplay,
  fovShapes,
  fovCams,
  inCurrentPlant,
  isOpenAlert,
  mapZones,
  personMapPlaque,
  zoneMapPlaque,
  personLocAbnormal,
  personPositionForMap,
  replaySvgData,
  sceneKind,
  selectedItem,
  trackReplayState,
  type OverviewState,
  type SceneItem,
} from "@/lib/overview";
import type { SafetyData } from "@/types/safety";

export interface DragPos {
  camId: string;
  x: number;
  y: number;
}

interface Props {
  data: SafetyData | null;
  state: OverviewState;
  dragPos: DragPos | null;
  onPick: (id: string) => void;
  onClearPick: () => void;
  onDragChange: (pos: DragPos | null) => void;
  onDragEnd: (pos: DragPos) => void;
}

function MapPlaque({ x, y, text }: { x: number; y: number; text: string }) {
  if (!text) return null;
  const fontSize = 10;
  const padX = 3.5;
  const h = 13;
  const w = Math.min(168, Math.max(22, text.length * fontSize + padX * 2));
  return (
    <g className="scene-plaque" pointerEvents="none">
      <rect x={x} y={y - 10} width={w} height={h} rx="2"
        fill="rgba(15,23,42,0.82)" stroke="rgba(248,250,252,0.22)" strokeWidth="0.4" />
      <text x={x + padX} y={y} fontSize={fontSize} fill="#f8fafc">{text}</text>
    </g>
  );
}

function markerShape(shape: string, x: number, y: number, fill: string, stroke: string) {
  if (shape === "cross") {
    const s = 5;
    return <path d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x - s} ${y + s} L${x + s} ${y - s}`}
      fill="none" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />;
  }
  if (shape === "triangle") {
    return <polygon points={`${x},${y - 6} ${x - 5},${y + 5} ${x + 5},${y + 5}`}
      fill={fill} stroke={stroke} strokeWidth="1" />;
  }
  return <circle cx={x} cy={y} r="4.5" fill={fill} stroke={stroke} strokeWidth="1" />;
}

/** app.js drawMap 的 JSX 版：卫图 + 区域/可视域/轨迹/摄像头/人员/告警落点 */
export function SceneMap({ data, state, dragPos, onPick, onClearPick, onDragChange, onDragEnd }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<string | null>(null);
  const lastDragPos = useRef<DragPos | null>(null);
  const didDrag = useRef(false);
  const selected = selectedItem(data, state);
  const snapshot = trackReplayState(data, state.trackReplay);
  const replay = replaySvgData(snapshot);
  const zones = mapZones(data, state);
  const cams = camerasForSceneDisplay(data, state).map((cam) => (
    dragPos && dragPos.camId === cam.id ? { ...cam, x: dragPos.x, y: dragPos.y } : cam
  ));
  const fov = fovShapes(fovCams(data, state).map((cam) => (
    dragPos && dragPos.camId === cam.id ? { ...cam, x: dragPos.x, y: dragPos.y } : cam
  )));
  const calibDragId = state.detailTab === "calib" && selected && !selected.empty && sceneKind(data, selected) === "camera"
    ? selected.id
    : null;

  function svgPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const sp = pt.matrixTransform(ctm.inverse());
    return { x: Math.round(sp.x * 10) / 10, y: Math.round(sp.y * 10) / 10 };
  }

  function setDrag(camId: string, pt: { x: number; y: number } | null) {
    if (!pt) return;
    const pos: DragPos = {
      camId,
      x: Math.max(0, Math.min(SCENE_MAP_W, pt.x)),
      y: Math.max(0, Math.min(SCENE_MAP_H, pt.y)),
    };
    lastDragPos.current = pos;
    didDrag.current = true;
    onDragChange(pos);
  }

  function handleMove(event: PointerEvent) {
    const camId = dragging.current;
    if (!camId) return;
    setDrag(camId, svgPoint(event.clientX, event.clientY));
  }

  function handleUp() {
    const camId = dragging.current;
    dragging.current = null;
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    const pos = lastDragPos.current;
    if (camId && pos && pos.camId === camId) onDragEnd(pos);
    lastDragPos.current = null;
  }

  function startDrag(event: React.PointerEvent<SVGGElement>, camId: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragging.current = camId;
    didDrag.current = false;
    setDrag(camId, svgPoint(event.clientX, event.clientY));
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  }

  return (
    <div
      className="scene-map-stage"
      onClick={(event) => {
        if (state.trackMode) return;
        if ((event.target as Element).closest("[data-pick]")) return;
        const kind = selected && !selected.empty ? sceneKind(data, selected) : "";
        if (kind && kind !== "zone" && selected) onClearPick();
      }}
    >
      <svg ref={svgRef} viewBox={`0 0 ${SCENE_MAP_W} ${SCENE_MAP_H}`} preserveAspectRatio="xMidYMid meet"
        role="img" aria-label="Deziwa 厂区俯视图卫图场景">
        <defs>
          <linearGradient id="scene-vignette" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(15,23,42,0)" />
            <stop offset="100%" stopColor="rgba(15,23,42,0.12)" />
          </linearGradient>
          <filter id="scene-label-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.15" stdDeviation="0.35" floodColor="#0f172a" floodOpacity="0.85" />
          </filter>
          <filter id="scene-marker-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="0.2" stdDeviation="0.45" floodColor="#0f172a" floodOpacity="0.7" />
          </filter>
        </defs>
        <image href={SCENE_AERIAL} x="0" y="0" width={SCENE_MAP_W} height={SCENE_MAP_H} />
        <rect width={SCENE_MAP_W} height={SCENE_MAP_H} fill="url(#scene-vignette)" pointerEvents="none" />
        <g className="scene-map-overlays"
          transform={SCENE_MAP_NUDGE.x || SCENE_MAP_NUDGE.y
            ? `translate(${SCENE_MAP_NUDGE.x} ${SCENE_MAP_NUDGE.y})`
            : undefined}>
          {fov.length ? (
            <g className="scene-fov">
              {fov.map((shape) => (
                <path key={shape.cam.id}
                  className={`scene-fov-wedge${shape.emphasize ? " is-focus" : ""}`}
                  data-cam-fov={shape.cam.id}
                  d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.strokeWidth} />
              ))}
            </g>
          ) : null}

          {state.layers.zones ? zones.map((row) => {
            const z = row.zone;
            const plaque = zoneMapPlaque({ ...row, risk: row.zone.risk });
            return (
              <g key={z.id} data-pick={z.id}
                className={`scene-zone${row.filterOn ? " is-track-filter" : ""}${row.hot ? " is-hot" : ""}`}
                onClick={(event) => { event.stopPropagation(); if (!state.trackMode) onPick(z.id); }}>
                <rect x={z.x ?? 0} y={z.y ?? 0} width={z.w ?? 0} height={z.h ?? 0}
                  fill={row.fill} stroke={row.stroke} strokeWidth={row.strokeWidth}
                  strokeDasharray={row.dash} rx="2" />
                <text x={(z.x ?? 0) + 3} y={(z.y ?? 0) + Math.min((z.h ?? 0) - 4, row.fontSize + 2)}
                  fontSize={row.fontSize} fill="#fff" filter="url(#scene-label-shadow)">
                  {plaque}
                </text>
              </g>
            );
          }) : null}

          {replay ? (
            <g className="track-replay-layer">
              {replay.lines.map((points, index) => (
                <polyline key={index} points={points} fill="none" stroke="#38bdf8" strokeWidth="2.5"
                  strokeDasharray="6 4" strokeLinecap="round" opacity="0.9" />
              ))}
              {replay.marks.map((mark) => (
                <g key={mark.idx} data-track-idx={mark.idx}
                  className={`track-point${mark.now ? " is-now" : ""}`} style={{ pointerEvents: "none" }}>
                  <title>{mark.title}</title>
                  {markerShape(mark.shape, mark.x, mark.y, mark.fill, mark.stroke)}
                  {mark.label ? (
                    <text x={mark.x + 8} y={mark.y - 6} fontSize="10" fill="#e2e8f0"
                      filter="url(#scene-label-shadow)">{mark.label}</text>
                  ) : null}
                </g>
              ))}
              {replay.head ? (
                <>
                  <circle cx={replay.head.x} cy={replay.head.y} r="7" fill="none" stroke="#f8fafc" strokeWidth="2" opacity="0.95" />
                  <circle cx={replay.head.x} cy={replay.head.y} r="3.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="1" />
                </>
              ) : null}
            </g>
          ) : null}

          {state.layers.cameras ? cams.map((cam) => {
            const isCalibTarget = calibDragId === cam.id;
            const stroke = cam._placeHolder ? "#38bdf8" : "#0f172a";
            const x = cam.x ?? 0;
            const y = cam.y ?? 0;
            return (
              <g key={cam.id} data-pick={cam.id} data-cam-drag={cam.id}
                className={`scene-cam${isCalibTarget ? " is-calib-target" : ""}`}
                filter="url(#scene-marker-glow)"
                onClick={(event) => {
                  event.stopPropagation();
                  if (!state.trackMode && !didDrag.current) onPick(cam.id);
                  didDrag.current = false;
                }}
                onPointerDown={(event) => { if (!state.trackMode && isCalibTarget) startDrag(event, cam.id); }}>
                <rect x={x - 4} y={y - 4} width="8" height="8" rx="1"
                  fill={cam.online ? "#e2e8f0" : "#94a3b8"} stroke={stroke}
                  strokeWidth={isCalibTarget ? 1.6 : 1}
                  strokeDasharray={cam._placeHolder ? "3 2" : undefined}
                  transform={`rotate(45 ${x} ${y})`} />
                {isCalibTarget ? (
                  <circle cx={x} cy={y} r="11" fill="none" stroke="#38bdf8" strokeWidth="1.2"
                    strokeDasharray="4 3" pointerEvents="none" />
                ) : null}
                <MapPlaque x={x + 8} y={y + 4} text={cameraMapPlaque(cam)} />
              </g>
            );
          }) : null}

          {state.layers.people ? allPeople(data)
            .filter((person) => inCurrentPlant(data, state.plant, person as SceneItem))
            .filter((person) => person.x != null && person.y != null)
            .map((person) => {
              const pos = personPositionForMap(person, snapshot);
              const cx = pos.x ?? person.x;
              const cy = pos.y ?? person.y;
              if (cx == null || cy == null) return null;
              return (
                <g key={person.id} data-pick={person.id} filter="url(#scene-marker-glow)"
                  onClick={(event) => { event.stopPropagation(); if (!state.trackMode) onPick(person.id); }}>
                  <circle cx={cx} cy={cy} r="5"
                    fill={personLocAbnormal(person) ? "#ef4444" : "#f8fafc"}
                    stroke="#0f172a" strokeWidth="1" />
                  <MapPlaque x={cx + 8} y={cy + 4} text={personMapPlaque(person)} />
                </g>
              );
            }) : null}

          {state.layers.alerts ? (data?.alerts || [])
            .filter((item) => inCurrentPlant(data, state.plant, item as unknown as SceneItem) && isOpenAlert(item))
            .map((item) => (
              <g key={item.id} data-pick={item.id} filter="url(#scene-marker-glow)"
                onClick={(event) => { event.stopPropagation(); if (!state.trackMode) onPick(item.id); }}>
                <polygon points={`${item.x},${(item.y ?? 0) - 10} ${(item.x ?? 0) - 7},${(item.y ?? 0) + 5} ${(item.x ?? 0) + 7},${(item.y ?? 0) + 5}`}
                  fill="#ef4444" stroke="#fecaca" strokeWidth="1" />
                <MapPlaque x={(item.x ?? 0) + 9} y={(item.y ?? 0) + 4} text={alertMapPlaque(item)} />
              </g>
            )) : null}
        </g>
      </svg>
    </div>
  );
}
