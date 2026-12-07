/**
 * 告警「视频与证据」数据口径：从 app.js 的 sceneStillSrc / alertEvidenceSpec /
 * alertEvidenceItems / renderMonitor 平移。原版证据不是固定占位卡，而是按关联事件
 * 生成一组带场景静帧的抓拍（主证据 / 关键帧 / 前后片段 / 关联通道）。
 */
import { allEvents } from "@/lib/analysis";
import { cameraName, inferLocTrigger } from "@/lib/archive";
import { publicUrl } from "@/lib/publicUrl";
import type { AiAlgo, AlertDisposeAttachment, CameraItem, SafetyData, SafetyEvent, AlertItem } from "@/types/safety";

const SCENE_STILLS_RAW: Record<string, string> = {
  sx: "/assets/scenes/scene-sx.jpg",
  crush: "/assets/scenes/scene-crush.jpg",
  tail: "/assets/scenes/scene-tail.jpg",
  sub: "/assets/scenes/scene-sub.jpg",
  wh: "/assets/scenes/scene-wh.jpg",
  fence: "/assets/scenes/scene-fence.jpg",
  helmet: "/assets/scenes/scene-helmet.jpg",
  fire: "/assets/scenes/scene-fire.jpg",
  ppe: "/assets/scenes/scene-ppe.jpg",
  leach: "/assets/scenes/scene-leach.jpg",
  road: "/assets/scenes/scene-road.jpg",
};

const SCENE_STILLS: Record<string, string> = Object.fromEntries(
  Object.entries(SCENE_STILLS_RAW).map(([key, path]) => [key, publicUrl(path)]),
);

const STILL_POSITIONS = ["center", "28% 42%", "72% 48%", "46% 68%", "58% 32%"];

export interface EvidenceStill {
  src: string;
  pos: string;
  key: string;
}

export interface EvidenceSpec {
  kind: "video" | "image";
  title: string;
  cap: string;
  meta: string;
  badge: string;
  src: string;
  pos: string;
}

interface EvidenceOptions {
  kind?: "video" | "image";
  badge?: string;
  capLabel?: string;
  metaExtra?: string;
  titleSuffix?: string;
  variant?: string;
}

function hashText(text: unknown): number {
  let h = 0;
  String(text ?? "").split("").forEach((ch) => {
    h = (h * 31 + ch.charCodeAt(0)) | 0;
  });
  return Math.abs(h);
}

function sceneStillFromType(type: unknown): string {
  const s = String(type || "");
  if (/安全帽/.test(s)) return "helmet";
  if (/劳保/.test(s)) return "ppe";
  if (/烟火|明火|烟雾/.test(s)) return "fire";
  if (/入侵|闯入/.test(s)) return "fence";
  return "";
}

function sceneStillFromPlace(text: unknown): string {
  const s = String(text || "");
  if (/萃取|电积|洗涤|反萃|CCD/.test(s)) return "sx";
  if (/磨矿|破碎|筛分/.test(s)) return "crush";
  if (/高位水池|尾矿|坝/.test(s)) return "tail";
  if (/总降|变电|柴油|配电/.test(s)) return "sub";
  if (/仓库/.test(s)) return "wh";
  if (/浸出/.test(s)) return "leach";
  if (/围栏|大门/.test(s)) return "fence";
  return "";
}

export function sceneStillSrc(opts: {
  cam?: CameraItem | null;
  type?: unknown;
  place?: unknown;
  seed?: string;
  variant?: string;
} = {}): EvidenceStill {
  const { cam, type, place, seed, variant } = opts;
  const key = sceneStillFromType(type)
    || sceneStillFromPlace(place)
    || sceneStillFromPlace([cam?.area, cam?.name, cam?.zone].filter(Boolean).join(" "))
    || "road";
  const h = hashText(`${seed || cam?.id || key}:${variant || ""}`);
  return {
    src: SCENE_STILLS[key] || SCENE_STILLS.road,
    pos: STILL_POSITIONS[h % STILL_POSITIONS.length],
    key,
  };
}

/** 与 app.js plantName 一致 */
export function plantLabel(data: SafetyData | null, id?: string): string {
  return (data?.plants || []).find((row) => row.id === id)?.name || id || "—";
}

/** 与 app.js linkageCamMetaLine 一致 */
export function linkageCamMetaLine(data: SafetyData | null, cam: CameraItem): string {
  const st = cam.online ? "在线" : "离线";
  return `${cam.code || cam.id} · ${cam.area || "—"} · ${plantLabel(data, cam.plant)} · ${st}`;
}

function aiAlgoLabel(data: SafetyData | null, ev: SafetyEvent | null): string {
  const algos: AiAlgo[] = data?.aiAlgos || [];
  const algoCode = ev?.algo as string | undefined;
  const algo = (algoCode ? algos.find((row) => row.code === algoCode || row.id === algoCode) : undefined)
    || algos.find((row) => row.eventName === ev?.type || row.eventTypeId === (ev?.typeCode as string | undefined));
  if (algo) return `${algo.name} · ${algo.code}`;
  return algoCode || "视频AI";
}

function isLocSpaceEvent(ev: SafetyEvent | null): boolean {
  return ev?.source === "定位" || ev?.source === "电子围栏";
}

function allEventsForAlert(data: SafetyData | null, item: AlertItem): SafetyEvent[] {
  if (!item) return [];
  const events = allEvents(data);
  const seen = new Set<string>();
  const rows: SafetyEvent[] = [];
  const add = (ev?: SafetyEvent | null) => {
    if (!ev || ev.mergedIntoId || seen.has(ev.id)) return;
    seen.add(ev.id);
    rows.push(ev);
  };
  (item.eventIds || []).forEach((id) => add(events.find((row) => row.id === id)));
  events.forEach((ev) => {
    if (ev.alertId === item.id) add(ev);
  });
  return rows;
}

function alertEvidenceIsVideo(item: AlertItem, ev: SafetyEvent | null): boolean {
  if (ev && (ev.source === "视频AI" || ev.confidence != null)) return true;
  if (ev?.source === "人工上报" && (item.camera || ev.camera)) return true;
  return !!(item.camera);
}

function alertEvidenceCaption(data: SafetyData | null, item: AlertItem, ev: SafetyEvent | null, cam: CameraItem | null) {
  const isVideo = alertEvidenceIsVideo(item, ev);
  const capTime = ev?.time || item.time || "";
  const title = ev?.type || item.type || "告警";
  let meta = "";
  if (isVideo) {
    meta = [
      cam?.name || cameraName(data, item.camera || ev?.camera) || "—",
      ev?.confidence != null ? `置信度 ${ev.confidence}%` : "",
      ev ? aiAlgoLabel(data, ev) : "",
    ].filter(Boolean).join(" · ");
  } else if (ev?.source === "人工上报") {
    meta = ev.note || String(ev.payload?.description ?? "") || "现场上报";
  } else if (isLocSpaceEvent(ev)) {
    meta = `${inferLocTrigger(ev!)} · ${ev?.note || "空间触发"}`;
  } else {
    meta = item.person ? `对象 ${item.person}` : "定位 / 规则触发";
  }
  return { isVideo, capTime, title, meta };
}

function alertEvidenceSpec(
  data: SafetyData | null,
  item: AlertItem,
  ev: SafetyEvent | null,
  cam: CameraItem | null,
  opts: EvidenceOptions = {},
): EvidenceSpec {
  const { isVideo, capTime, title, meta } = alertEvidenceCaption(data, item, ev, cam);
  const kind = opts.kind || (isVideo ? "video" : "image");
  const badge = opts.badge || (kind === "video" ? "抓拍视频" : "抓拍图片");
  const capLabel = opts.capLabel || `${capTime} · ${opts.titleSuffix ? `${title} · ${opts.titleSuffix}` : title}`;
  const metaLine = opts.metaExtra ? [meta, opts.metaExtra].filter(Boolean).join(" · ") : meta;
  const still = sceneStillSrc({
    cam,
    type: ev?.type || item?.type,
    place: ev?.place || item?.place,
    seed: `${item?.id || ""}-${ev?.id || ""}-${opts.titleSuffix || kind}`,
    variant: opts.variant || kind,
  });
  return {
    kind,
    title: opts.titleSuffix ? `${title} · ${opts.titleSuffix}` : title,
    cap: capLabel,
    meta: metaLine,
    badge,
    src: still.src,
    pos: still.pos,
  };
}

export function alertDisposeAttachmentSpecs(rows: AlertDisposeAttachment[]): EvidenceSpec[] {
  return rows.map((row) => {
    const image = (row.mime || "").startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(row.name);
    return {
      kind: image ? "image" : "video",
      title: row.name,
      cap: row.time ? `${row.time} · 上传材料` : "上传材料",
      meta: row.actor || "办理附件",
      badge: image ? "现场图片" : "附件材料",
      src: image ? row.dataUrl : "",
      pos: "center",
    };
  });
}

export function nearbyCams(data: SafetyData | null, x: number, y: number): Array<CameraItem & { dist: number }> {
  return (data?.cameras || [])
    .filter((cam) => cam.x != null && cam.y != null)
    .map((cam) => ({ ...cam, dist: Math.hypot((cam.x ?? 0) - x, (cam.y ?? 0) - y) }))
    .sort((a, b) => a.dist - b.dist);
}

/** app.js alertEvidenceItems 的等价实现；archiveOnly 用于档案页（不含关联通道抓拍） */
export function alertEvidenceItems(
  data: SafetyData | null,
  item: AlertItem,
  opts: { archiveOnly?: boolean } = {},
): EvidenceSpec[] {
  const out: EvidenceSpec[] = [];
  const seen = new Set<string>();
  const push = (spec: EvidenceSpec) => {
    const key = `${spec.kind}|${spec.cap}|${spec.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(spec);
  };
  const cameras = data?.cameras || [];
  const events = allEventsForAlert(data, item);
  events.forEach((ev) => {
    const cam = cameras.find((row) => row.id === (ev.camera || item.camera)) ?? null;
    const primary = alertEvidenceSpec(data, item, ev, cam);
    push(primary);
    if (primary.kind === "video") {
      push(alertEvidenceSpec(data, item, ev, cam, {
        kind: "image", titleSuffix: "关键帧", metaExtra: "告警触发帧", badge: "抓拍图片",
      }));
      push(alertEvidenceSpec(data, item, ev, cam, {
        kind: "video", titleSuffix: "前后片段", capLabel: `${ev.time || item.time} · 前后 6s`,
        metaExtra: "触发前后各 3 秒", badge: "抓拍视频",
      }));
    } else if (ev?.source === "人工上报") {
      push(alertEvidenceSpec(data, item, ev, cam, {
        kind: "image", titleSuffix: "现场图 2", metaExtra: "补充角度", badge: "抓拍图片",
      }));
    }
  });
  if (!out.length) {
    const cam = cameras.find((row) => row.id === item.camera) ?? null;
    if (item.camera) {
      push(alertEvidenceSpec(data, item, null, cam, {
        kind: "video", metaExtra: "关联通道录像", badge: "抓拍视频",
      }));
      push(alertEvidenceSpec(data, item, null, cam, {
        kind: "image", titleSuffix: "触发帧", metaExtra: "告警时刻留存", badge: "抓拍图片",
      }));
    } else {
      push(alertEvidenceSpec(data, item, events[0] || null, cam, {
        kind: "image", titleSuffix: "定位快照",
        metaExtra: item.person ? `对象 ${item.person}` : "围栏 / 规则触发", badge: "抓拍图片",
      }));
    }
  }
  if (!opts.archiveOnly) {
    const nearby = nearbyCams(data, item.x ?? 0, item.y ?? 0)
      .filter((cam) => cam.id !== item.camera)
      .slice(0, 2);
    nearby.forEach((cam, i) => {
      const still = sceneStillSrc({ cam, seed: `${item.id}-near-${cam.id}`, variant: String(i) });
      push({
        kind: i === 0 ? "image" : "video",
        title: "关联通道",
        cap: `${item.time} · ${String(cam.mapLabel ?? "") || cam.name}`,
        meta: `${cam.name} · 同期${i === 0 ? "抓拍" : "片段"}`,
        badge: i === 0 ? "抓拍图片" : "抓拍视频",
        src: still.src,
        pos: still.pos,
      });
    });
  }
  return out.slice(0, 4);
}
