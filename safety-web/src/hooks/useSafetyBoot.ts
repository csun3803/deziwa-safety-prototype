import { useEffect } from "react";
import { ensureSafetyData } from "@/data/runtime";

/** 在路由根挂载，保证业务数据只加载一次 */
export function useSafetyBoot() {
  useEffect(() => {
    void ensureSafetyData().catch(() => {
      /* 页面各自会在数据未就绪时展示占位 */
    });
  }, []);
}
