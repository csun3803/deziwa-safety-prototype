import { useEffect, useState } from "react";
import {
  commitSafetyData,
  ensureSafetyData,
  getSafetyData,
  subscribeSafetyData,
} from "@/data/runtime";
import type { SafetyData } from "@/types/safety";

export interface SafetyDataApi {
  /** 实时业务数据；加载完成前为 null */
  data: SafetyData | null;
  ready: boolean;
  /** 提交变更，自动持久化并触发所有订阅组件重渲染 */
  commit: (mutator: (data: SafetyData) => void) => void;
}

/** React 侧读取业务数据的统一入口 */
export function useSafetyData(): SafetyDataApi {
  const [, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeSafetyData(() => {
      if (active) setVersion((value) => value + 1);
    });
    void ensureSafetyData().catch(() => {
      /* 加载失败时保留空数据，页面仍可渲染 */
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const data = getSafetyData();
  return { data, ready: data !== null, commit: commitSafetyData };
}
