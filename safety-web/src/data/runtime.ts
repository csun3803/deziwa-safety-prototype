import { applyLive, hasLive, resetLive, saveLive, subscribeLive, type LiveMessage } from "@/data/store";
import type { AlertItem, SafetyData } from "@/types/safety";

/**
 * 业务数据的唯一运行时入口。
 *
 * 取代原来的 window.__SafetyLegacy：加载种子 → 合并 live 覆盖 → 跑数据迁移管线，
 * 对外提供读取、提交、订阅三件事。提交仍是「原地修改 + 通知」，因为 20 个页面
 * 的历史写法都依赖这个语义；后续换 React Query 时可在此处加不可变快照。
 */

/** 种子数据目录，跟随部署前缀（根目录部署时为 `/data`） */
const DATA_ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/data`;

let data: SafetyData | null = null;
let readyPromise: Promise<SafetyData> | null = null;
let unsubscribeLive: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

async function fetchJson<T>(path: string): Promise<T> {
  const url = typeof location !== "undefined" ? new URL(path, location.origin).toString() : path;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`加载 ${path} 失败：HTTP ${response.status}`);
  return (await response.json()) as T;
}

function isOpenAlert(item: AlertItem) {
  return Boolean(item) && item.status !== "已办结" && !item.workSuppressed;
}

function countOpenAlerts(source: SafetyData) {
  return (source.alerts || []).filter(isOpenAlert).length;
}

/** 与遗留 boot() 完全一致的三个数据源与合并顺序 */
async function loadSeed(): Promise<SafetyData> {
  const seed = await fetchJson<SafetyData>(`${DATA_ROOT}/safety.json?v=41`);
  try {
    const zones = await fetchJson<SafetyData["zones"]>(`${DATA_ROOT}/deziwa-map-zones.json`);
    if (Array.isArray(zones) && zones.length) seed.zones = zones;
  } catch {
    /* 无 map 文件时沿用 safety.json 内 zones */
  }
  try {
    const bundle = await fetchJson<{
      cameras?: SafetyData["cameras"];
      cameraAreas?: string[];
      meta?: Record<string, unknown>;
      analysisPatch?: { areas?: unknown; hotspots?: unknown };
    }>(`${DATA_ROOT}/cameras.json?v=5`);
    if (Array.isArray(bundle.cameras) && bundle.cameras.length) {
      seed.cameras = bundle.cameras;
      seed.cameraAreas = bundle.cameraAreas || [];
      seed.cameraMeta = bundle.meta || {};
      if (bundle.analysisPatch && seed.analysis) {
        if (bundle.analysisPatch.areas) seed.analysis.areas = bundle.analysisPatch.areas as never;
        if (bundle.analysisPatch.hotspots) seed.analysis.hotspots = bundle.analysisPatch.hotspots as never;
      }
    }
  } catch {
    /* 保留 seed 内 cameras */
  }
  return seed;
}

async function handleLiveMessage(message: LiveMessage) {
  if (!data) return;
  if (message.reset) {
    // 其它标签页点了「重置演示」：回到种子数据，最省事且不会残留半套状态
    location.reload();
    return;
  }
  if (!hasLive()) {
    location.reload();
    return;
  }
  const { bootstrapSafetyData } = await import("@/data/bootstrap");
  if (!data) return;
  applyLive(data);
  bootstrapSafetyData(data);
  data.kpis = { ...(data.kpis || {}), openAlerts: countOpenAlerts(data) };
  emit();
}

/** 保证数据只加载一次；组件可安全重复调用 */
export function ensureSafetyData(): Promise<SafetyData> {
  if (!readyPromise) {
    readyPromise = (async () => {
      // 数据清洗管线单独成块，避免把 1.3k 行迁移逻辑塞进首包
      const { bootstrapSafetyData } = await import("@/data/bootstrap");
      const seed = await loadSeed();
      applyLive(seed);
      const booted = bootstrapSafetyData(seed);
      booted.kpis = { ...(booted.kpis || {}), openAlerts: countOpenAlerts(booted) };
      data = booted;
      unsubscribeLive = subscribeLive((message) => {
        void handleLiveMessage(message).catch((error) => console.error("[safety-data]", error));
      });
      emit();
      return booted;
    })().catch((error) => {
      readyPromise = null;
      console.error("[safety-data]", error);
      throw error;
    });
  }
  return readyPromise;
}

export function getSafetyData(): SafetyData | null {
  return data;
}

/** 原地修改业务数据：持久化 live 覆盖并通知所有订阅者 */
export function commitSafetyData(mutator: (data: SafetyData) => void): void {
  if (!data) return;
  mutator(data);
  saveLive(data);
  emit();
}

/** 重置演示数据：清掉 live 覆盖层并整页重载 */
export function resetSafetyData(): void {
  resetLive();
  unsubscribeLive?.();
  unsubscribeLive = null;
  location.reload();
}

export function subscribeSafetyData(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
