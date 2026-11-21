import { useEffect, useRef } from "react";
import type { EChartsHandle } from "@/types/globals";

interface Props {
  id: string;
  /** 图表容器 class，对应 app.css 的 .echart / .chart-wrap 组合 */
  className?: string;
  ariaLabel?: string;
  option: Record<string, unknown>;
  /** 变化时才重建图表（例如 plantId|periodKey），避免每次 render 都 dispose */
  deps: string;
  /** 可返回清理函数，用于清除图表动画定时器 */
  onReady?: (chart: EChartsHandle) => void | (() => void);
}

/**
 * app.js cockpitEchart 的 React 版：用 CDN 全局 echarts 初始化图表，
 * 组件卸载/筛选切换时 dispose + resize 清理，避免遗留引擎的定时器与监听器泄漏。
 */
export function EChart({ id, className = "echart", ariaLabel, option, deps, onReady }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const optionRef = useRef(option);
  const readyRef = useRef(onReady);
  optionRef.current = option;
  readyRef.current = onReady;

  useEffect(() => {
    const el = ref.current;
    const engine = window.echarts;
    if (!el || !engine) return;
    const chart = engine.init(el, null, { renderer: "canvas" });
    chart.setOption(optionRef.current);
    const cleanup = readyRef.current?.(chart);
    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (typeof cleanup === "function") cleanup();
      chart.dispose();
    };
    // option 由 optionRef 读取，deps 变化时重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps]);

  return <div ref={ref} id={id} className={className} role="img" aria-label={ariaLabel} />;
}
