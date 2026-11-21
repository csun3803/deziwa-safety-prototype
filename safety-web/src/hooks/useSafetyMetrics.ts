import { useSafetyData } from "./useSafetyData";
import type { AlertItem, SafetyData, SafetyEvent } from "@/types/safety";

export interface SafetyMetrics {
  open: number;
  review: number;
}

const EMPTY: SafetyMetrics = { open: 0, review: 0 };

function isOpenAlert(item: AlertItem) {
  return item && item.status !== "已办结" && !item.workSuppressed;
}

function allEvents(data: SafetyData): SafetyEvent[] {
  return data.events || data.aiEvents || [];
}

function isLocReviewEvent(item: SafetyEvent) {
  return item?.source === "定位" && ["待复核", "真警", "误报"].includes(item.status || "");
}

/** 与 app.js 的 reviewQueueEvents 口径一致 */
function reviewQueueEvents(data: SafetyData): SafetyEvent[] {
  return allEvents(data).filter((item) => {
    if (item.status === "已抑制") return false;
    if (item.source === "视频AI" || item.confidence != null) return true;
    return isLocReviewEvent(item);
  });
}

/** 顶部角标数量由 React 直接从数据计算，不再等待 legacy 派发事件 */
export function useSafetyMetrics(): SafetyMetrics {
  const { data } = useSafetyData();
  if (!data) return EMPTY;
  return {
    open: (data.alerts || []).filter(isOpenAlert).length,
    review: reviewQueueEvents(data).filter((item) => item.status === "待复核").length,
  };
}
