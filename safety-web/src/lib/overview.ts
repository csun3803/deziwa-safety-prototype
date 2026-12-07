/**
 * t1/overview 数据口径层：从 app.js 中 renderOverview / drawMap / linkageCamsFor /
 * renderScenePanel / runTrackSearch / setOverviewHashWithTrack 平移为纯函数。
 * 只产出结构化数据，DOM 由 src/components/overview/* 用 JSX 渲染。
 */
import { allEvents, LEVEL_NAME } from "@/lib/analysis";
import {
  alertDispatchLine,
  eventById,
  eventsForAlert,
  workOrderTypeLabel,
} from "@/lib/archive";
import {
  alertDisplayStatus,
  alertHeldDuration,
  statusCapsuleTone,
} from "@/lib/alerts";
import { plantLabel, linkageCamMetaLine, nearbyCams } from "@/lib/evidence";
import { RISK_LVL } from "@/lib/configCenter";
import { publicUrl } from "@/lib/publicUrl";
import type {
  AlertItem,
  CameraItem,
  Employee,
  PersonTrack,
  SafetyData,
  SafetyEvent,
  SafetyZone,
  TrackPoint,
} from "@/types/safety";

export const SCENE_MAP_W = 576;
export const SCENE_MAP_H = 655;
export const SCENE_AERIAL = publicUrl("/assets/deziwa-aerial.png?v=4");
export const SCENE_MAP_NUDGE = { x: 0, y: 0 };
export const PLANT_CAM_PAGE_SIZE = 12;
export const WORK_ACTIVE = ["已签发", "作业中", "待销项"];
export const EMPTY_PREFIX = "__notfound__:";

export const LAYER_BTNS = [
  { id: "people", name: "人员" },
  { id: "zones", name: "围栏/风险区" },
  { id: "alerts", name: "告警落点" },
  { id: "cameras", name: "摄像头" },
  { id: "fov", name: "可视域" },
] as const;

export interface OverviewLayers {
  people: boolean;
  zones: boolean;
  alerts: boolean;
  cameras: boolean;
  fov: boolean;
  track: boolean;
}

export interface TrackSearchState {
  date: string;
  from: string;
  to: string;
  zoneIds: string[];
  personId: string;
  searched: boolean;
}

export interface TrackReplayState {
  active: boolean;
  personId: string | null;
  trackId: string | null;
  tIndex: number;
  playing: boolean;
  alertId: string;
}

export interface OverviewState {
  plant: string;
  cascadeOpen: boolean;
  cascadePlant: string;
  /** 空串表示未选中；EMPTY_PREFIX + 关键字表示「未找到」占位 */
  selectedId: string;
  panelExpanded: boolean;
  detailTab: "info" | "watch" | "calib";
  layers: OverviewLayers;
  fovFocusId: string | null;
  fovShowAll: boolean;
  linkageFocusCamId: string | null;
  linkageSplitCamIds: string[] | null;
  trackMode: boolean;
  trackSearch: TrackSearchState;
  trackSearchCollapsed: boolean;
  trackReplay: TrackReplayState;
  rosterFilter: "all" | "abnormal";
}

export interface SceneItem {
  id: string;
  name?: string;
  type?: string;
  level?: number;
  place?: string;
  plant?: string;
  zone?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  online?: boolean;
  job?: string;
  empty?: boolean;
  query?: string;
  mapLabel?: string;
  risk?: string;
  fence?: string;
  hours?: string;
  status?: string;
  camera?: string;
  code?: string;
  [key: string]: unknown;
}

export interface ScenePerson extends SceneItem {
  id: string;
  name: string;
  empCode?: string;
  team?: string;
  org?: string;
  dept?: string;
  mobile?: string;
  tagId?: string;
  locMode?: string;
  tagStatus?: string;
  tagBattery?: string;
  tagHeartbeat?: string;
  employeeId?: string;
}

export function defaultTrackSearch(): TrackSearchState {
  return { date: "2026-11-04", from: "08:00", to: "20:00", zoneIds: [], personId: "", searched: false };
}

export function defaultReplay(): TrackReplayState {
  return { active: false, personId: null, trackId: null, tIndex: 0, playing: false, alertId: "" };
}

export function defaultOverviewState(): OverviewState {
  return {
    plant: "all",
    cascadeOpen: false,
    cascadePlant: "",
    selectedId: "",
    panelExpanded: true,
    detailTab: "info",
    layers: { people: true, zones: true, cameras: true, alerts: true, track: false, fov: false },
    fovFocusId: null,
    fovShowAll: false,
    linkageFocusCamId: null,
    linkageSplitCamIds: null,
    trackMode: false,
    trackSearch: defaultTrackSearch(),
    trackSearchCollapsed: false,
    trackReplay: defaultReplay(),
    rosterFilter: "all",
  };
}

/* ------------------------------------------------------------------ *
 * 基础口径：分厂 / 人员 / 区域
 * ------------------------------------------------------------------ */

export function resolvePlantId(data: SafetyData | null, ref?: string): string {
  if (!ref || ref === "all") return "all";
  const rows = (data?.plants || []).filter((p) => p.id !== "all");
  if (rows.some((p) => p.id === ref)) return ref;
  return rows.find((p) => p.name === ref)?.id ?? ref;
}

export function plantName(data: SafetyData | null, id?: string): string {
  return plantLabel(data, id);
}

function employeeForPerson(data: SafetyData | null, person: ScenePerson): Employee | null {
  if (!person) return null;
  if (person.employeeId) return (data?.employees || []).find((row) => row.id === person.employeeId) ?? null;
  if (person.name) return (data?.employees || []).find((row) => row.name === person.name) ?? null;
  return null;
}

/** 与 app.js hydratePerson 同口径，但不修改原始 data（React 侧保持只读） */
export function hydratePerson(data: SafetyData | null, person: ScenePerson): ScenePerson {
  if (!person) return person;
  const emp = employeeForPerson(data, person);
  if (!emp) return person;
  return {
    ...person,
    employeeId: emp.id,
    name: emp.name,
    empCode: emp.code || person.empCode || "",
    job: emp.job || person.job || "",
    org: emp.org || person.org || "",
    team: emp.team || person.team || "",
    dept: emp.team || person.dept || "",
    mobile: emp.mobile || person.mobile || "",
    tagId: emp.tagId || person.tagId || "",
    locMode: emp.locMode || person.locMode || "",
    tagStatus: emp.tagStatus || person.tagStatus || "",
    tagBattery: emp.tagBattery || "",
    tagHeartbeat: emp.tagHeartbeat || "",
  };
}

export function personById(data: SafetyData | null, id?: string): ScenePerson | null {
  if (!id) return null;
  const row = (data?.people || []).find((item) => item.id === id);
  return row ? hydratePerson(data, row as unknown as ScenePerson) : null;
}

export function personLocAbnormal(person: ScenePerson | null): boolean {
  return (person?.status || "正常") !== "正常";
}

export function allPeople(data: SafetyData | null): ScenePerson[] {
  return (data?.people || []).map((row) => hydratePerson(data, row as unknown as ScenePerson));
}

export function personZoneName(data: SafetyData | null, person: ScenePerson): string {
  return (data?.zones || []).find((z) => z.id === person.zone)?.name
    || (data?.zones || []).find((z) => z.id === person.zone)?.mapLabel
    || "—";
}

export function filteredZones(data: SafetyData | null, plant: string): SafetyZone[] {
  const plantId = resolvePlantId(data, plant);
  return (data?.zones || []).filter((zone) => plantId === "all" || zone.plant === plantId);
}

export function isFocusZone(zone: SafetyZone): boolean {
  return !!zone && (zone.fence === "电子围栏" || zone.risk === "高" || zone.risk === "重大");
}

export function zoneForSceneItem(data: SafetyData | null, item: SceneItem | null): SafetyZone | null {
  if (!item || item.empty) return null;
  if ((data?.zones || []).some((row) => row.id === item.id)) return item as unknown as SafetyZone;
  if (item.zone) return (data?.zones || []).find((row) => row.id === item.zone) ?? null;
  if (item.place) {
    return (data?.zones || []).find((row) => row.name === item.place || row.mapLabel === item.place) ?? null;
  }
  return null;
}

export function inCurrentPlant(data: SafetyData | null, plant: string, item: SceneItem | null): boolean {
  if (plant === "all") return true;
  if (!item) return false;
  const plantId = resolvePlantId(data, plant);
  const itemPlant = item.plant ? resolvePlantId(data, item.plant) : "";
  if (itemPlant === plantId || item.plant === plantName(data, plantId)) return true;
  const z = zoneForSceneItem(data, item);
  return !!(z && z.plant === plantId);
}

export function peopleInCurrentPlant(data: SafetyData | null, plant: string): ScenePerson[] {
  return allPeople(data).filter((p) => inCurrentPlant(data, plant, p));
}

export function isOpenAlert(item: AlertItem): boolean {
  return item.status !== "已办结" && !item.workSuppressed;
}

export function alertsForZone(data: SafetyData | null, zone: SafetyZone | null): AlertItem[] {
  if (!zone) return [];
  return (data?.alerts || []).filter((row) => {
    if (row.status === "已办结") return false;
    if (row.place === zone.name || (zone.mapLabel && row.place === zone.mapLabel)) return true;
    if (row.x == null || zone.x == null) return false;
    return row.x >= zone.x && row.x <= zone.x + (zone.w ?? 0)
      && (row.y ?? 0) >= (zone.y ?? 0)
      && (row.y ?? 0) <= (zone.y ?? 0) + (zone.h ?? 0);
  });
}

export function peopleForZone(data: SafetyData | null, zone: SafetyZone | null): ScenePerson[] {
  if (!zone) return [];
  return allPeople(data).filter((p) => p.zone === zone.id);
}

export function validWorkOrdersForZone(data: SafetyData | null, zoneId: string) {
  return (data?.workOrders || []).filter((row) => (
    WORK_ACTIVE.includes(row.status || "") && (row.zoneIds || []).includes(zoneId)
  ));
}

/* ------------------------------------------------------------------ *
 * 场景对象 / 查找 / 视频联动
 * ------------------------------------------------------------------ */

export function sceneKind(data: SafetyData | null, item: SceneItem | null): "alert" | "person" | "camera" | "zone" {
  if (!item) return "zone";
  if ((data?.alerts || []).some((row) => row.id === item.id) && item.type) return "alert";
  if ((data?.people || []).some((row) => row.id === item.id)) return "person";
  if ((data?.cameras || []).some((row) => row.id === item.id)) return "camera";
  if ((data?.zones || []).some((row) => row.id === item.id)) return "zone";
  if (item.level && item.type) return "alert";
  if (item.online !== undefined) return "camera";
  if (item.job) return "person";
  return "zone";
}

export function lookup(data: SafetyData | null, id?: string): SceneItem | null {
  if (!id) return null;
  const hit =
    (data?.alerts || []).find((item) => item.id === id)
    || (data?.people || []).find((item) => item.id === id)
    || (data?.cameras || []).find((item) => item.id === id)
    || (data?.zones || []).find((item) => item.id === id)
    || eventById(data, id);
  return hit ? (hit as unknown as SceneItem) : null;
}

export function selectedItem(data: SafetyData | null, state: OverviewState): SceneItem | null {
  if (!state.selectedId) return null;
  if (state.selectedId.startsWith(EMPTY_PREFIX)) {
    return { id: "", empty: true, query: state.selectedId.slice(EMPTY_PREFIX.length) };
  }
  return lookup(data, state.selectedId);
}

export function locateObject(data: SafetyData | null, plant: string, query: string): string {
  if (!query) return "";
  const rows: SceneItem[] = [
    ...allPeople(data),
    ...(data?.cameras || []) as unknown as SceneItem[],
    ...(data?.alerts || []) as unknown as SceneItem[],
    ...(data?.zones || []) as unknown as SceneItem[],
  ];
  const hit = rows.find((item) => [
    item.name, item.id, (item as ScenePerson).empCode, (item as ScenePerson).tagId,
    (item as ScenePerson).job, (item as ScenePerson).team, item.type, item.place,
  ].filter(Boolean).some((value) => String(value).includes(query)));
  return hit ? hit.id : `${EMPTY_PREFIX}${query}`;
}

export function linkageAnchorXY(data: SafetyData | null, item: SceneItem | null): { x: number; y: number } | null {
  if (!item || item.empty) return null;
  const kind = sceneKind(data, item);
  if (["camera", "alert", "person"].includes(kind) && item.x != null) return { x: item.x, y: item.y ?? 0 };
  if (kind === "zone" && item.x != null) {
    return { x: item.x + (item.w || 0) / 2, y: (item.y ?? 0) + (item.h || 0) / 2 };
  }
  const zoneId = item.zone || (kind === "zone" ? item.id : null);
  if (zoneId) {
    const z = (data?.zones || []).find((row) => row.id === zoneId);
    if (z?.x != null) return { x: z.x + (z.w || 0) / 2, y: (z.y ?? 0) + (z.h || 0) / 2 };
  }
  return null;
}

export interface LinkagePack {
  primary: CameraItem | null;
  recommended: Array<{ cam: CameraItem; hint: string }>;
  grid: CameraItem[];
  anchor: { x: number; y: number } | null;
}

export function linkageCamsFor(data: SafetyData | null, item: SceneItem | null, focusCamId: string | null): LinkagePack {
  const kind = sceneKind(data, item);
  const anchor = linkageAnchorXY(data, item);
  let primary: CameraItem | null = null;
  if (kind === "camera") primary = item as unknown as CameraItem;
  else if (kind === "alert" && item?.camera) {
    primary = (data?.cameras || []).find((c) => c.id === item.camera) ?? null;
  }
  const focusId = focusCamId || primary?.id;
  if (focusId) primary = (data?.cameras || []).find((c) => c.id === focusId) ?? primary;

  const seen = new Set<string>();
  const recommended: Array<{ cam: CameraItem; hint: string }> = [];
  const addRec = (cam: CameraItem | null, hint?: string) => {
    if (!cam || seen.has(cam.id) || cam.id === primary?.id) return;
    seen.add(cam.id);
    const dist = anchor && cam.x != null
      ? Math.round(Math.hypot(cam.x - anchor.x, (cam.y ?? 0) - anchor.y))
      : null;
    recommended.push({ cam, hint: hint || (dist != null ? `距落点约 ${dist}m` : "邻近推荐") });
  };

  if (kind === "zone" && item) {
    (data?.cameras || []).filter((c) => c.zone === item.id && c.x != null).forEach((c) => addRec(c, "同区域"));
  }
  if (anchor) nearbyCams(data, anchor.x, anchor.y).forEach((c) => addRec(c));
  if (item?.zone && kind !== "zone") {
    (data?.cameras || []).filter((c) => c.zone === item.zone && c.x != null).slice(0, 2)
      .forEach((c) => addRec(c, "同区域"));
  }

  const grid: CameraItem[] = [];
  if (primary) grid.push(primary);
  recommended.forEach((row) => {
    if (grid.length >= 4) return;
    grid.push(row.cam);
  });
  if (!grid.length && recommended.length) grid.push(recommended[0].cam);

  return { primary, recommended: recommended.slice(0, 6), grid: grid.slice(0, 4), anchor };
}

export function relatedVideos(data: SafetyData | null, item: SceneItem | null): CameraItem[] {
  const anchor = linkageAnchorXY(data, item);
  if (!anchor) return [];
  return nearbyCams(data, anchor.x, anchor.y).slice(0, 4);
}

export function linkageNearbyCams(pack: LinkagePack, primary: CameraItem | null): CameraItem[] {
  const seen = new Set<string>(primary?.id ? [primary.id] : []);
  const out: CameraItem[] = [];
  const add = (cam?: CameraItem | null) => {
    if (cam?.id && !seen.has(cam.id)) {
      seen.add(cam.id);
      out.push(cam);
    }
  };
  pack.recommended.forEach((row) => add(row.cam));
  pack.grid.forEach(add);
  return out;
}

export function zoneLinkageCameras(data: SafetyData | null, zone: SafetyZone, focusCamId: string | null): CameraItem[] {
  const pack = linkageCamsFor(data, zone as unknown as SceneItem, focusCamId);
  const out: CameraItem[] = [];
  const seen = new Set<string>();
  const add = (cam?: CameraItem | null) => {
    if (cam?.id && !seen.has(cam.id)) {
      seen.add(cam.id);
      out.push(cam);
    }
  };
  add(pack.primary);
  pack.grid.forEach(add);
  pack.recommended.forEach((row) => add(row.cam));
  if (!out.length) relatedVideos(data, zone as unknown as SceneItem).forEach(add);
  return out;
}

export function camerasForZone(data: SafetyData | null, zone: SafetyZone, focusCamId: string | null): CameraItem[] {
  const out = zoneLinkageCameras(data, zone, focusCamId).slice();
  const seen = new Set(out.map((cam) => cam.id));
  (data?.cameras || []).forEach((cam) => {
    if (cam.zone === zone.id && !seen.has(cam.id)) {
      seen.add(cam.id);
      out.push(cam);
    }
  });
  return out;
}

export function linkageCamById(data: SafetyData | null, camId?: string): CameraItem | null {
  return (data?.cameras || []).find((c) => c.id === camId) ?? null;
}

export function plantIdFromSceneItem(data: SafetyData | null, item: SceneItem | null): string | null {
  if (!item || item.empty) return null;
  const z = zoneForSceneItem(data, item);
  if (z?.plant) return z.plant;
  const id = item.plant ? resolvePlantId(data, item.plant) : null;
  if (id && id !== "all" && (data?.plants || []).some((p) => p.id === id)) return id;
  return null;
}

/* ------------------------------------------------------------------ *
 * 地图图层数据（app.js drawMap 的等价输入）
 * ------------------------------------------------------------------ */

export interface MapZone {
  zone: SafetyZone;
  label: string;
  count: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash: string;
  fontSize: number;
  filterOn: boolean;
  hot: boolean;
  isKey: boolean;
}

function joinPlaqueParts(...parts: Array<string | number | null | undefined>): string {
  return parts.map((part) => String(part ?? "").trim()).filter(Boolean).join(" · ");
}

/** 地图标牌：点位旁短文案，详情仍看右侧对象卡 */
export function personMapPlaque(person: { name?: string; id?: string; job?: string }): string {
  return joinPlaqueParts(person.name || person.id || "人员", person.job);
}

export function zoneMapPlaque(row: Pick<MapZone, "label" | "count"> & { risk?: string }): string {
  return joinPlaqueParts(row.label, row.risk, row.count ? `${row.count}人` : "");
}

export function cameraMapPlaque(cam: CameraItem): string {
  const mapped = typeof cam.mapLabel === "string" ? cam.mapLabel.trim() : "";
  const title = mapped || cam.name || cam.code || cam.id;
  return joinPlaqueParts(title, cam.online ? "在线" : "离线");
}

export function alertMapPlaque(alert: AlertItem): string {
  const level = alert.level != null ? LEVEL_NAME[alert.level] : "";
  return joinPlaqueParts(alert.type || alert.id, level);
}

export function mapZones(data: SafetyData | null, state: OverviewState): MapZone[] {
  return filteredZones(data, state.plant).map((zone) => {
    const count = (data?.people || []).filter((person) => person.zone === zone.id).length;
    const riskStroke = zone.risk === "重大" ? "#f87171" : zone.risk === "高" ? "#fb923c"
      : zone.risk === "低" ? "#94a3b8" : "#fbbf24";
    const label = zone.mapLabel || zone.name;
    const fontSize = Math.min(13, Math.max(8, (zone.w ?? 0) / 16));
    const filterOn = state.trackMode && state.trackSearch.zoneIds.includes(zone.id);
    const hot = state.selectedId === zone.id;
    const isKey = isFocusZone(zone);
    return {
      zone,
      label,
      count,
      fontSize,
      filterOn,
      hot,
      isKey,
      stroke: filterOn ? "#38bdf8" : riskStroke,
      strokeWidth: filterOn ? 2.4 : hot ? 2.2 : isKey ? 1.8 : 1.2,
      dash: filterOn || isKey ? "0" : "4 2",
      fill: filterOn ? "rgba(56,189,248,0.22)" : hot ? "rgba(248,113,113,0.22)"
        : isKey ? "rgba(220,38,38,0.16)" : "rgba(220,38,38,0.08)",
    };
  });
}

export function camerasOnMap(data: SafetyData | null): CameraItem[] {
  return (data?.cameras || []).filter((cam) => cam.x != null && cam.y != null);
}

export function camerasForSceneDisplay(data: SafetyData | null, state: OverviewState): CameraItem[] {
  const list = camerasOnMap(data).filter((cam) => inCurrentPlant(data, state.plant, cam as unknown as SceneItem));
  if (!state.layers.cameras) return [];
  const selId = state.detailTab === "calib" && state.selectedId && sceneKind(data, lookup(data, state.selectedId)) === "camera"
    ? state.selectedId
    : null;
  if (selId && !list.some((c) => c.id === selId)) {
    const cam = (data?.cameras || []).find((c) => c.id === selId);
    if (cam && inCurrentPlant(data, state.plant, cam as unknown as SceneItem)) {
      return [...list, {
        ...cam,
        x: cam.x ?? Math.round(SCENE_MAP_W * 0.5),
        y: cam.y ?? Math.round(SCENE_MAP_H * 0.5),
        _placeHolder: cam.x == null || cam.y == null,
      }];
    }
  }
  return list;
}

export function fovCams(data: SafetyData | null, state: OverviewState): CameraItem[] {
  if (!state.layers.fov) return [];
  if (state.fovShowAll) return camerasOnMap(data).filter((cam) => inCurrentPlant(data, state.plant, cam as unknown as SceneItem));
  if (state.fovFocusId) return camerasOnMap(data).filter((cam) => cam.id === state.fovFocusId);
  return [];
}

export interface FovShape {
  cam: CameraItem;
  d: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  emphasize: boolean;
}

export function fovShapes(cams: CameraItem[]): FovShape[] {
  return cams.map((cam) => {
    const heading = Number(cam.heading) || 0;
    const rad = (heading * Math.PI) / 180;
    const reach = 58;
    const spread = ((Number(cam.fov) || 68) / 2) * (Math.PI / 180);
    const x = cam.x ?? 0;
    const y = cam.y ?? 0;
    const x1 = x + Math.cos(rad - spread) * reach;
    const y1 = y + Math.sin(rad - spread) * reach;
    const x2 = x + Math.cos(rad + spread) * reach;
    const y2 = y + Math.sin(rad + spread) * reach;
    return {
      cam,
      d: `M${x} ${y} L${x1} ${y1} L${x2} ${y2} Z`,
      fill: cam.online ? "rgba(34,197,94,0.28)" : "rgba(180,35,24,0.24)",
      stroke: cam.online ? "rgba(74,222,128,0.55)" : "rgba(248,113,113,0.5)",
      strokeWidth: cams.length === 1 ? 1.8 : 1,
      emphasize: cams.length === 1,
    };
  });
}

/* ------------------------------------------------------------------ *
 * 轨迹检索 / 回放
 * ------------------------------------------------------------------ */

export function personTracksCatalog(data: SafetyData | null, personId?: string): PersonTrack[] {
  const rows = data?.personTracks || [];
  return personId ? rows.filter((row) => row.personId === personId) : rows;
}

export function trackForReplay(data: SafetyData | null, personId?: string, trackId?: string): PersonTrack | null {
  const rows = personTracksCatalog(data, personId);
  if (!rows.length) return null;
  return (trackId ? rows.find((row) => row.id === trackId) : undefined) || rows[0];
}

export interface ReplaySnapshot {
  person: ScenePerson;
  tr: PersonTrack;
  idx: number;
}

export function trackReplayState(data: SafetyData | null, replay: TrackReplayState): ReplaySnapshot | null {
  if (!replay.active || !replay.personId || !data) return null;
  const person = personById(data, replay.personId);
  const tr = trackForReplay(data, replay.personId, replay.trackId || undefined);
  if (!person || !tr || !(tr.points || []).length) return null;
  return { person, tr, idx: Math.max(0, Math.min(replay.tIndex, tr.points.length - 1)) };
}

export function trackTimeInRange(t?: string, from?: string, to?: string): boolean {
  if (!t) return false;
  return String(t) >= String(from || "00:00") && String(t) <= String(to || "23:59");
}

export function pointInZone(x?: number, y?: number, zone?: SafetyZone): boolean {
  if (x == null || y == null || !zone || zone.x == null || zone.y == null) return false;
  return x >= zone.x && x <= zone.x + (zone.w ?? 0)
    && y >= zone.y && y <= zone.y + (zone.h ?? 0);
}

export function trackTouchesZones(data: SafetyData | null, tr: PersonTrack, zoneIds: string[]): boolean {
  if (!zoneIds?.length) return true;
  return (tr.points || []).some((p) => zoneIds.some((zid) => pointInZone(p.x, p.y, (data?.zones || []).find((row) => row.id === zid))));
}

export function trackSummaryWindow(tr: PersonTrack): string {
  const pts = (tr.points || []).filter((p) => p.t);
  if (!pts.length) return "—";
  const sorted = [...pts].sort((a, b) => String(a.t).localeCompare(String(b.t)));
  return `${sorted[0].t}–${sorted[sorted.length - 1].t}`;
}

export function runTrackSearch(data: SafetyData | null, plant: string, trackSearch: TrackSearchState): PersonTrack[] {
  return (data?.personTracks || []).filter((tr) => {
    if (trackSearch.personId && tr.personId !== trackSearch.personId) return false;
    const pts = tr.points || [];
    if (!pts.some((p) => trackTimeInRange(p.t, trackSearch.from, trackSearch.to))) return false;
    if (!trackTouchesZones(data, tr, trackSearch.zoneIds)) return false;
    const person = personById(data, tr.personId);
    if (plant !== "all" && person?.zone) {
      const z = (data?.zones || []).find((row) => row.id === person.zone);
      if (z?.plant && z.plant !== plant) return false;
    }
    return true;
  });
}

export interface ReplaySvg {
  lines: string[];
  marks: Array<{ idx: number; x: number; y: number; fill: string; stroke: string; shape: string; title: string; label: string; now: boolean }>;
  head: { x: number; y: number } | null;
}

export function replaySvgData(snapshot: ReplaySnapshot | null): ReplaySvg | null {
  if (!snapshot) return null;
  const { tr, idx } = snapshot;
  const pts: TrackPoint[] = tr.points || [];
  const drawn = pts.map((p) => ({ ...p, draw: !(p.gap || p.x == null || p.y == null) }));
  const segments: Array<Array<TrackPoint>> = [];
  let cur: Array<TrackPoint> = [];
  drawn.forEach((p) => {
    if (!p.draw) {
      if (cur.length) { segments.push(cur); cur = []; }
      return;
    }
    cur.push(p);
  });
  if (cur.length) segments.push(cur);
  const lines = segments.map((seg) => seg.map((p) => `${p.x},${p.y}`).join(" "));
  const marks = drawn.map((p, i) => {
    if (!p.label && !p.gap) return null;
    const fill = p.gap ? "#64748b" : p.kind === "warn" ? "#f97316" : "#38bdf8";
    return {
      idx: i,
      x: p.x ?? 0,
      y: p.y ?? 0,
      fill,
      stroke: "#0f172a",
      shape: p.shape || "circle",
      title: `${p.t || ""}${p.note ? ` ${p.note}` : ""}`,
      label: p.label || "",
      now: i === idx,
    };
  }).filter((row): row is NonNullable<typeof row> => row != null);
  const curPt = drawn[idx];
  const head = curPt && curPt.draw ? { x: curPt.x ?? 0, y: curPt.y ?? 0 } : null;
  return { lines, marks, head };
}

export function personPositionForMap(person: ScenePerson, snapshot: ReplaySnapshot | null): { x?: number; y?: number } {
  if (snapshot && snapshot.person.id === person.id) {
    const pt = snapshot.tr.points[snapshot.idx];
    if (pt && !pt.gap && pt.x != null) return { x: pt.x, y: pt.y };
  }
  return { x: person.x, y: person.y };
}

export function trackReplayPanelData(snapshot: ReplaySnapshot | null, playing: boolean) {
  if (!snapshot) return null;
  const { person, tr, idx } = snapshot;
  const pts = tr.points;
  const pt = pts[idx];
  const label = pt && !pt.gap ? `${pt.t || ""}${pt.note ? ` · ${pt.note}` : ""}` : "定位缺口";
  return {
    personName: person.name,
    trackLabel: tr.label || "历史轨迹",
    playing,
    label,
    idx,
    total: pts.length,
  };
}

/* ------------------------------------------------------------------ *
 * 面板字段 / 态势 KPI
 * ------------------------------------------------------------------ */

export interface ProfileRow {
  label: string;
  value: string;
  /** 非空时渲染成 capsule span（statusCapsule 等价） */
  capsule?: string;
}

function capsuleValue(status: string): ProfileRow {
  return { label: "", value: status, capsule: statusCapsuleTone(status) };
}

export function isSceneFieldNum(label: string, value: string): boolean {
  return /编码|时间|已到手|编号|IP|版本|角/.test(label)
    || /^(EVT-|SE-|cam-|R-|HZ-|SG-|TAG-|\d)/.test(String(value));
}

export function personProfileRows(data: SafetyData | null, person: ScenePerson): ProfileRow[] {
  const row = hydratePerson(data, person);
  const zoneName = personZoneName(data, row);
  const locLine = `${row.status || "—"} · ${zoneName}`;
  const beat = [row.tagHeartbeat, row.tagBattery ? `电量 ${row.tagBattery}` : ""].filter(Boolean).join(" · ");
  return [
    { label: "工号", value: row.empCode || "—" },
    { label: "姓名", value: row.name },
    { label: "岗位", value: row.job || "—" },
    { label: "班组", value: row.team || "—" },
    { label: "单位", value: row.org || "—" },
    { label: "定位卡", value: row.tagId || "未绑定" },
    { label: "制式", value: row.locMode || "—" },
    { label: "实时定位", value: locLine },
    { label: "心跳", value: beat || "—" },
    { label: "手机号", value: row.mobile || "—" },
  ];
}

export function alertProfileRows(data: SafetyData | null, alert: AlertItem): ProfileRow[] {
  const linked = eventsForAlert(data, alert);
  const eventLine = linked.length ? linked.map((ev) => ev.id).join("；") : "—";
  const status = alertDisplayStatus(data, alert);
  return [
    { label: "告警编号", value: alert.id },
    { label: "类型", value: alert.type ?? "" },
    { label: "等级", value: String(LEVEL_NAME[alert.level ?? 0] || (alert.level ?? "")) },
    { label: "状态", value: status, capsule: statusCapsuleTone(status) },
    { label: "发生时间", value: alert.time ?? "" },
    { label: "分厂", value: alert.plant ?? "" },
    { label: "地点", value: alert.place ?? "" },
    { label: "对象", value: alert.person ?? "" },
    { label: "命中规则", value: alert.rule ?? "" },
    { label: "派发", value: alertDispatchLine(alert) },
    { label: "已到手", value: alertHeldDuration(alert) },
    { label: "关联事件", value: eventLine },
    { label: "最近动作", value: String(alert.lastAction ?? "") },
  ].filter((row) => row.value != null && row.value !== "");
}

export function cameraProfileRows(data: SafetyData | null, cam: CameraItem): ProfileRow[] {
  const zoneName = (data?.zones || []).find((z) => z.id === cam.zone)?.name || "";
  const openHere = (data?.alerts || []).filter((row) => row.camera === cam.id && isOpenAlert(row) && row.status === "待签收").length;
  const status = cam.online ? "在线" : "离线";
  const rows: ProfileRow[] = [
    { label: "通道编码", value: cam.code || cam.id },
    { label: "名称", value: cam.name },
    { label: "状态", value: status, capsule: capsuleValue(status).capsule },
    { label: "形态", value: cam.form || "" },
    { label: "IP", value: cam.ip || "" },
    { label: "监控分区", value: cam.area || "" },
    { label: "分厂", value: plantName(data, cam.plant) },
    { label: "关联区域", value: zoneName },
    { label: "协议 / 编码", value: [cam.protocol, cam.codec].filter(Boolean).join(" · ") },
    { label: "型号", value: cam.model || "" },
    { label: "NVR 通道", value: cam.nvrChannel != null ? String(cam.nvrChannel) : "" },
    { label: "台账同步", value: cam.sync || "" },
    { label: "未签收告警", value: openHere ? `${openHere} 条` : "无" },
    { label: "维护备注", value: cam.maintNote || "" },
  ];
  return rows.filter((row) => row.value != null && row.value !== "");
}

export interface SituationKpi {
  alertCount: number;
  peopleCount: number;
  abnormalCount: number;
  cameraCount: number;
  fourth?: { label: string; count: number; action: string };
  actions: { alert: string; roster: string; camera: string };
}

export function plantSituation(data: SafetyData | null, plant: string): SituationKpi {
  const openAlerts = (data?.alerts || []).filter((row) => isOpenAlert(row) && inCurrentPlant(data, plant, row as unknown as SceneItem));
  const cams = (data?.cameras || []).filter((cam) => inCurrentPlant(data, plant, cam as unknown as SceneItem));
  const people = peopleInCurrentPlant(data, plant);
  const keys = filteredZones(data, plant).filter(isFocusZone);
  return {
    alertCount: openAlerts.length,
    peopleCount: people.length,
    abnormalCount: people.filter(personLocAbnormal).length,
    cameraCount: cams.length,
    fourth: { label: "重点区域", count: keys.length, action: "focus" },
    actions: { alert: "plant-alerts", roster: "plant-roster", camera: "plant-cameras" },
  };
}

export function zoneSituation(data: SafetyData | null, zone: SafetyZone, focusCamId: string | null): SituationKpi {
  const openAlerts = alertsForZone(data, zone);
  const people = peopleForZone(data, zone);
  const cams = camerasForZone(data, zone, focusCamId);
  const tickets = validWorkOrdersForZone(data, zone.id);
  return {
    alertCount: openAlerts.length,
    peopleCount: people.length,
    abnormalCount: people.filter(personLocAbnormal).length,
    cameraCount: cams.length,
    fourth: { label: "作业工单", count: tickets.length, action: "tickets" },
    actions: { alert: "zone-alerts", roster: "zone-roster", camera: "zone-cameras" },
  };
}

export function sceneFloatPanelLabel(data: SafetyData | null, state: OverviewState): string {
  const item = selectedItem(data, state);
  if (!item) return state.plant === "all" ? "全厂概览" : `${plantName(data, state.plant)} · 概览`;
  if (item.empty) return "未找到";
  const kind = sceneKind(data, item);
  if (kind === "alert") return item.type || "告警";
  if (kind === "person" || kind === "camera") return item.name || "";
  return item.name || "区域详情";
}

export function regionCascadePathText(data: SafetyData | null, state: OverviewState): string {
  const z = zoneForSceneItem(data, selectedItem(data, state));
  if (z) return `${plantName(data, z.plant)} / ${z.mapLabel || z.name}`;
  if (state.plant !== "all") return plantName(data, state.plant);
  return "全厂";
}

export function unsignedAlerts(data: SafetyData | null, plant: string, zone?: SafetyZone | null): AlertItem[] {
  const rows = zone
    ? alertsForZone(data, zone)
    : (data?.alerts || []).filter((row) => isOpenAlert(row) && inCurrentPlant(data, plant, row as unknown as SceneItem));
  return rows.filter((row) => row.status === "待签收");
}

export function zoneWorkOrderRows(data: SafetyData | null, zoneId: string) {
  return validWorkOrdersForZone(data, zoneId).map((row) => ({
    id: row.id,
    type: workOrderTypeLabel(data, row) || "—",
    status: row.status || "—",
    people: (row.people || []).map((p) => p.name).filter(Boolean).join("、") || "—",
  }));
}

/* ------------------------------------------------------------------ *
 * URL search 与状态互转（对应 setOverviewHashWithTrack / parseRoute）
 * ------------------------------------------------------------------ */

export function stateToSearch(data: SafetyData | null, state: OverviewState): Record<string, string> {
  const q: Record<string, string> = {};
  const item = selectedItem(data, state);
  if (item && !item.empty && item.id) q.id = item.id;
  if (state.trackReplay.active) {
    q.track = "1";
    q.tp = String(state.trackReplay.tIndex || 0);
    if (state.trackReplay.alertId) q.alert = state.trackReplay.alertId;
    if (state.trackReplay.trackId) q.tid = state.trackReplay.trackId;
  }
  if (state.plant !== "all") q.plant = state.plant;
  if (state.detailTab === "watch" && item && !item.empty) q.watch = "1";
  if (state.trackMode && !state.trackReplay.active) q.history = "1";
  return q;
}

/** 外部 URL / hash 变化时把深链还原成页面状态；UI-only 状态（图层、折叠等）尽量保留 */
export function stateFromSearch(
  prev: OverviewState,
  search: Record<string, string>,
  data: SafetyData | null,
): OverviewState {
  const next: OverviewState = {
    ...prev,
    layers: { ...prev.layers },
    trackSearch: { ...prev.trackSearch, zoneIds: [...prev.trackSearch.zoneIds] },
    trackReplay: defaultReplay(),
    detailTab: prev.detailTab,
  };
  next.layers.track = false;

  const focusId = search.id || "";
  const person = personById(data, focusId);

  if (focusId && person && search.history === "1" && search.track !== "1") {
    next.selectedId = focusId;
    next.trackSearch = { ...next.trackSearch, personId: focusId, searched: true };
    next.trackMode = true;
    next.layers.zones = true;
    next.layers.track = false;
    next.trackSearchCollapsed = false;
  } else if (search.track === "1" && focusId && person) {
    const tr = trackForReplay(data, focusId, search.tid);
    if (tr) {
      const n = tr.points.length;
      const idx = search.tp ? Math.max(0, Math.min(Number(search.tp) || 0, n - 1)) : n - 1;
      next.trackReplay = {
        active: true,
        personId: focusId,
        trackId: tr.id,
        tIndex: idx,
        playing: prev.trackReplay.playing,
        alertId: search.alert || "",
      };
      next.layers.track = true;
      next.selectedId = focusId;
    }
    if (search.history === "1") {
      next.trackSearch = { ...next.trackSearch, personId: focusId, searched: true };
      next.trackMode = true;
      next.layers.zones = true;
      next.trackSearchCollapsed = false;
    }
  }

  if (search.plant && (data?.plants || []).some((row) => row.id === search.plant)) {
    next.plant = search.plant;
    if (!next.cascadePlant) next.cascadePlant = search.plant;
  }

  const focus = lookup(data, focusId) || (prev.selectedId && !prev.selectedId.startsWith(EMPTY_PREFIX)
    ? lookup(data, prev.selectedId)
    : null);
  if (focus && !focus.empty) next.selectedId = focus.id;

  if (search.watch === "1" && focus && !focus.empty) {
    next.detailTab = "watch";
    next.panelExpanded = true;
    next.layers.cameras = true;
    next.linkageFocusCamId = null;
    const pid = plantIdFromSceneItem(data, focus);
    if (pid) { next.plant = pid; next.cascadePlant = pid; }
  } else if (!search.watch && prev.detailTab !== "info" && focus && !focus.empty) {
    // 从其它页面带纯 id 进入时回到基本信息页签
    next.detailTab = "info";
  }

  if (next.trackReplay.active && next.trackReplay.personId && next.selectedId !== next.trackReplay.personId) {
    next.selectedId = next.trackReplay.personId;
  }

  const selected = selectedItem(data, next);
  if (selected && !selected.empty && sceneKind(data, selected) === "zone" && selected.plant) {
    next.plant = selected.plant;
    next.cascadePlant = selected.plant;
  }
  if (!next.layers.cameras && next.layers.fov) {
    next.layers.fov = false;
    next.fovShowAll = false;
    next.fovFocusId = null;
  }
  return next;
}
