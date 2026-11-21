/** CDN UMD 版 echarts 5（由 index.html 引入，统计页与 EChart 组件共用） */
export interface EChartsHandle {
  setOption: (option: Record<string, unknown>) => void;
  resize: () => void;
  dispose: () => void;
  dispatchAction: (action: Record<string, unknown>) => void;
}

export interface EChartsGlobal {
  init: (el: HTMLElement, theme?: unknown, opts?: Record<string, unknown>) => EChartsHandle;
  graphic: {
    LinearGradient: new (
      x: number,
      y: number,
      x2: number,
      y2: number,
      stops: Array<{ offset: number; color: string }>,
    ) => unknown;
  };
}

declare global {
  interface Window {
    echarts?: EChartsGlobal;
  }
}

export {};
