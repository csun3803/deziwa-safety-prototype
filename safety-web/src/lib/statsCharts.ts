/** t6/stats 九个 echarts 图表的 option 构造（与 app.js renderEventStats 完全对齐） */
import {
  LEVEL_ORDER,
  lookupCount,
  ratesOf,
  type StatsSnapshot,
} from "./analysis";

const COLORS = {
  primary: "#2563eb",
  copper: "#c2410c",
  ok: "#15803d",
  warn: "#ca8a04",
  muted: "#94a3b8",
  l1: "#dc2626",
  l2: "#ea580c",
  l3: "#ca8a04",
  l4: "#64748b",
};

export interface ChartTheme {
  fg: string;
  muted: string;
  line: string;
  panel: string;
  ev: string;
  al: string;
  ok: string;
  warn: string;
  mutedBar: string;
  levels: string[];
}

export function chartTheme(): ChartTheme {
  const read = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  return {
    fg: read("--foreground", "#1e293b"),
    muted: read("--muted-foreground", "#64748b"),
    line: read("--border", "#e2e8f0"),
    panel: "#ffffff",
    ev: COLORS.primary,
    al: COLORS.copper,
    ok: COLORS.ok,
    warn: COLORS.warn,
    mutedBar: COLORS.muted,
    levels: [COLORS.l1, COLORS.l2, COLORS.l3, COLORS.l4],
  };
}

function grad(from: string, to: string, horizontal = false): unknown {
  const [x, y, x2, y2] = horizontal ? [1, 0, 0, 0] : [0, 0, 0, 1];
  return new window.echarts!.graphic.LinearGradient(x, y, x2, y2, [
    { offset: 0, color: from },
    { offset: 1, color: to },
  ]);
}

function axis(theme: ChartTheme) {
  return {
    axisLine: { lineStyle: { color: theme.line } },
    axisTick: { show: false },
    axisLabel: { color: theme.muted, fontSize: 11 },
    splitLine: { lineStyle: { color: "rgba(148, 163, 184, 0.18)", type: "dashed" } },
  };
}

function tooltip(theme: ChartTheme, trigger = "axis") {
  return {
    trigger,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderColor: theme.line,
    textStyle: { color: theme.fg, fontSize: 12 },
  };
}

function legend(theme: ChartTheme) {
  return { top: 0, right: 0, itemWidth: 10, itemHeight: 8, textStyle: { color: theme.muted, fontSize: 11 } };
}

export function buildChartOptions(
  s: StatsSnapshot,
  theme: ChartTheme,
): Record<string, Record<string, unknown>> {
  const a = axis(theme);
  const grid = { top: 28, left: 8, right: 12, bottom: 4, containLabel: true };
  const { escalRate } = ratesOf(s);
  const barEv = {
    type: "bar",
    name: "事件",
    barWidth: 10,
    itemStyle: { borderRadius: [4, 4, 0, 0], color: grad(theme.ev, "rgba(37, 99, 235, 0.12)") },
  };
  const barAl = {
    type: "bar",
    name: "正式告警",
    barWidth: 10,
    itemStyle: { borderRadius: [4, 4, 0, 0], color: grad(theme.al, "rgba(194, 65, 12, 0.12)") },
  };

  const levelEvMap = Object.fromEntries(s.levelsEv.map((row) => [row.name, row.count])) as Record<string, number>;
  const levelAlMap = Object.fromEntries(s.levelsAl.map((row) => [row.name, row.count])) as Record<string, number>;
  const pieEv = LEVEL_ORDER.filter((name) => levelEvMap[name]).map((name, i) => ({ name, value: levelEvMap[name], itemStyle: { color: theme.levels[i] } }));
  const pieAl = LEVEL_ORDER.filter((name) => levelAlMap[name]).map((name, i) => ({ name, value: levelAlMap[name], itemStyle: { color: theme.levels[i] } }));
  const reviewData = [
    { name: "真警", value: s.review.trueHit, itemStyle: { color: theme.ok } },
    { name: "误报", value: s.review.falseHit, itemStyle: { color: theme.warn } },
    { name: "待复核", value: s.review.hold, itemStyle: { color: theme.mutedBar } },
    { name: "已抑制", value: s.review.suppressed, itemStyle: { color: theme.ev } },
  ].filter((row) => row.value);

  return {
    "stats-months": {
      color: [theme.ev, theme.al],
      tooltip: tooltip(theme),
      legend: legend(theme),
      grid,
      xAxis: { type: "category", data: s.monthLabels, ...a, splitLine: { show: false } },
      yAxis: { type: "value", name: "条", nameTextStyle: { color: theme.muted, fontSize: 10 }, ...a },
      series: [
        {
          type: "line", name: "事件", smooth: true, symbol: "none",
          lineStyle: { width: 2.4, color: theme.ev },
          areaStyle: { color: grad("rgba(37,99,235,0.28)", "rgba(37,99,235,0.02)") },
          data: s.monthEv,
        },
        {
          type: "line", name: "正式告警", smooth: true, symbol: "none",
          lineStyle: { width: 2.4, color: theme.al },
          areaStyle: { color: grad("rgba(194,65,12,0.2)", "rgba(194,65,12,0.02)") },
          data: s.monthAl,
        },
      ],
    },
    "stats-escal": {
      series: [{
        type: "gauge", startAngle: 210, endAngle: -30, min: 0, max: 100,
        progress: { show: true, width: 12, itemStyle: { color: theme.ev } },
        axisLine: { lineStyle: { width: 12, color: [[1, "rgba(148,163,184,0.2)"]] } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false },
        pointer: { show: false }, anchor: { show: false },
        detail: { fontSize: 28, color: theme.fg, fontWeight: 700, formatter: "{value}%", offsetCenter: [0, 8] },
        title: { show: true, offsetCenter: [0, 36], color: theme.muted, fontSize: 11 },
        data: [{ value: escalRate, name: `${s.escalated} / ${s.events.length} 条` }],
      }],
    },
    "stats-types": {
      tooltip: tooltip(theme), legend: legend(theme), grid,
      xAxis: { type: "category", data: s.typeLabels, ...a, splitLine: { show: false }, axisLabel: { ...a.axisLabel, interval: 0 } },
      yAxis: { type: "value", ...a },
      series: [
        { ...barEv, data: s.typeLabels.map((name) => lookupCount(s.typesEv, name)) },
        { ...barAl, data: s.typeLabels.map((name) => lookupCount(s.typesAl, name)) },
      ],
    },
    "stats-areas": {
      tooltip: tooltip(theme), legend: legend(theme), grid: { ...grid, left: 4, right: 28 },
      xAxis: { type: "value", ...a },
      yAxis: {
        type: "category", inverse: true, data: s.areaLabels, axisTick: { show: false }, axisLine: { show: false },
        axisLabel: { color: theme.muted, fontSize: 11 },
      },
      series: [
        {
          type: "bar", name: "事件", barWidth: 8,
          itemStyle: { borderRadius: 4, color: grad(theme.ev, "rgba(37,99,235,0.08)", true) },
          data: s.areaLabels.map((name) => lookupCount(s.areasEv, name)),
        },
        {
          type: "bar", name: "正式告警", barWidth: 8,
          itemStyle: { borderRadius: 4, color: grad(theme.al, "rgba(194,65,12,0.08)", true) },
          data: s.areaLabels.map((name) => lookupCount(s.areasAl, name)),
        },
      ],
    },
    "stats-levels": {
      tooltip: tooltip(theme, "item"),
      legend: { ...legend(theme), right: 0, top: "middle", orient: "vertical" },
      series: [
        {
          type: "pie", name: "事件", radius: ["0%", "38%"], center: ["38%", "52%"], label: { show: false },
          data: pieEv, itemStyle: { borderColor: theme.panel, borderWidth: 2 },
        },
        {
          type: "pie", name: "正式告警", radius: ["50%", "70%"], center: ["38%", "52%"],
          label: { color: theme.muted, fontSize: 10, formatter: "{d}%" },
          data: pieAl, itemStyle: { borderColor: theme.panel, borderWidth: 2 },
        },
      ],
    },
    "stats-review": {
      tooltip: tooltip(theme, "item"),
      legend: { ...legend(theme), right: 0, top: "middle", orient: "vertical" },
      series: [{
        type: "pie", radius: ["48%", "70%"], center: ["38%", "52%"],
        label: { color: theme.muted, fontSize: 10, formatter: "{b}\n{c}" },
        itemStyle: { borderColor: theme.panel, borderWidth: 2 }, data: reviewData,
      }],
    },
    "stats-handle": {
      tooltip: tooltip(theme), grid: { ...grid, top: 12 },
      xAxis: {
        type: "category", data: s.handleStatuses.map((row) => row.name), ...a, splitLine: { show: false },
        axisLabel: { ...a.axisLabel, interval: 0 },
      },
      yAxis: { type: "value", ...a },
      series: [{
        type: "bar", name: "告警", barWidth: 14,
        itemStyle: { borderRadius: [5, 5, 0, 0], color: grad(theme.al, "rgba(194,65,12,0.1)") },
        data: s.handleStatuses.map((row) => row.count),
      }],
    },
    "stats-plants": {
      tooltip: tooltip(theme), legend: legend(theme), grid,
      xAxis: { type: "category", data: s.plants.map((row) => row.name), ...a, splitLine: { show: false } },
      yAxis: { type: "value", ...a },
      series: [
        { ...barEv, data: s.plants.map((row) => row.events) },
        { ...barAl, data: s.plants.map((row) => row.alerts) },
      ],
    },
    "stats-hours": {
      tooltip: tooltip(theme), legend: legend(theme), grid,
      xAxis: { type: "category", data: s.hourLabels, ...a, splitLine: { show: false } },
      yAxis: { type: "value", ...a },
      series: [
        { ...barEv, data: s.hourLabels.map((name) => lookupCount(s.hoursEv, name)) },
        { ...barAl, data: s.hourLabels.map((name) => lookupCount(s.hoursAl, name)) },
      ],
    },
  };
}

/** 复核结论饼图的轮播高亮（app.js onReady 定时器） */
export function reviewHighlight(chart: { dispatchAction: (action: Record<string, unknown>) => void }, length: number): (() => void) | void {
  if (length < 2) return;
  let cur = 0;
  const timer = window.setInterval(() => {
    chart.dispatchAction({ type: "downplay", seriesIndex: 0 });
    chart.dispatchAction({ type: "highlight", seriesIndex: 0, dataIndex: cur });
    cur = (cur + 1) % length;
  }, 2400);
  return () => window.clearInterval(timer);
}
