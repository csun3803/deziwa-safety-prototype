import type { SafetyData } from "@/types/safety";

/**
 * 本地演示数据的持久化层（原 public/js/store.js 的替代实现）。
 *
 * 语义与原型一致：只持久化可变的业务集合到 localStorage 的 live 覆盖层，
 * 其余字段永远以 public/data/*.json 种子为准；跨标签页用 BroadcastChannel + storage 事件同步。
 */

const LIVE_KEY = "dzw-safety-live";
const CHANNEL_NAME = "dzw-safety";

export interface LiveMessage {
  reset?: boolean;
  storage?: boolean;
  t?: number;
}

let channel: BroadcastChannel | null = null;

function readRaw(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(LIVE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function hasLive(): boolean {
  return readRaw() !== null;
}

/** 把 live 覆盖层合并进种子数据（字段白名单与原 store.js 完全一致） */
export function applyLive(seed: SafetyData): SafetyData {
  const live = readRaw();
  if (!live) return seed;
  const data = seed as unknown as Record<string, unknown>;
  const liveArray = (key: string) => Array.isArray(live[key]) ? (live[key] as unknown[]) : null;

  const events = liveArray("events");
  if (events) {
    data.events = events;
    const alerts = liveArray("alerts");
    if (alerts) data.alerts = alerts;
  }
  for (const key of ["workTypes", "workFlows", "workOrders", "workCerts", "workTrainings", "employees", "sysUsers"]) {
    const rows = liveArray(key);
    if (rows) data[key] = rows;
  }
  if (Array.isArray(data.events)) {
    data.aiEvents = data.events.filter(
      (row) => (row as Record<string, unknown>).source === "视频AI" || (row as Record<string, unknown>).confidence != null,
    );
  }
  return seed;
}

export function saveLive(data: SafetyData): void {
  const events = (data.events || []) as Array<Record<string, unknown>>;
  const payload = {
    alerts: data.alerts,
    events: data.events,
    workTypes: data.workTypes,
    workFlows: data.workFlows,
    workOrders: data.workOrders,
    workCerts: data.workCerts,
    workTrainings: data.workTrainings,
    employees: data.employees,
    sysUsers: data.sysUsers,
    aiEvents: events.filter((row) => row.source === "视频AI" || row.confidence != null),
    t: Date.now(),
  };
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify(payload));
  } catch {
    /* 隐私模式或配额不足时忽略，页面仍可用内存数据继续操作 */
  }
  try {
    channel?.postMessage({ t: payload.t });
  } catch {
    /* channel 已关闭 */
  }
}

export function resetLive(): void {
  try {
    localStorage.removeItem(LIVE_KEY);
  } catch {
    /* ignore */
  }
  try {
    channel?.postMessage({ reset: true });
  } catch {
    /* ignore */
  }
}

/** 订阅跨标签页变更；返回取消订阅函数 */
export function subscribeLive(listener: (message: LiveMessage) => void): () => void {
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => listener((event.data || {}) as LiveMessage);
  } catch {
    channel = null;
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== LIVE_KEY) return;
    listener(event.newValue ? { storage: true } : { reset: true });
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    try {
      channel?.close();
    } catch {
      /* ignore */
    }
    channel = null;
  };
}
