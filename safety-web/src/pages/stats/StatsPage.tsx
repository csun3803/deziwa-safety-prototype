import { useState } from "react";
import { EChart } from "@/components/common/EChart";
import { Modal } from "@/components/common/Modal";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  STATS_PERIOD_OPTIONS,
  buildStatsSnapshot,
  exportStatsReport,
  ratesOf,
  statsPeriodLabel,
  statsPlantLabel,
} from "@/lib/analysis";
import { buildChartOptions, chartTheme, reviewHighlight } from "@/lib/statsCharts";
import type { PageProps } from "@/pages/registry";

const CARDS: Array<{ id: string; cls: string; title: string; label: string }> = [
  { id: "stats-months", cls: "chart-card--trend", title: "月度趋势", label: "· 事件 vs 告警 · 条" },
  { id: "stats-escal", cls: "chart-card--gauge", title: "升告警率", label: "" },
  { id: "stats-types", cls: "chart-card--half", title: "类型结构", label: "· 条" },
  { id: "stats-areas", cls: "chart-card--half", title: "区域排行", label: "· 条" },
  { id: "stats-levels", cls: "chart-card--third", title: "等级结构", label: "· 内环事件 / 外环告警" },
  { id: "stats-review", cls: "chart-card--third", title: "复核结论", label: "· 仅事件 · 条" },
  { id: "stats-handle", cls: "chart-card--third", title: "告警处置状态", label: "· 条" },
  { id: "stats-plants", cls: "chart-card--half", title: "分厂对比", label: "· 条" },
  { id: "stats-hours", cls: "chart-card--half", title: "发生时段", label: "· 条" },
];

const WRAP_CLASS: Record<string, string> = {
  "stats-months": "chart-wrap--trend",
  "stats-escal": "chart-wrap--gauge",
  "stats-levels": "chart-wrap--pie-sm",
  "stats-review": "chart-wrap--pie-sm",
  "stats-handle": "chart-wrap--pie-sm",
  "stats-areas": "chart-wrap--rank",
};

/** t6/stats 安全统计 —— 对应 app.js renderEventStats，9 个图表由 React EChart 组件托管 */
export function StatsPage(_props: PageProps) {
  const { data, ready } = useSafetyData();
  const [plantId, setPlantId] = useState("all");
  const [periodKey, setPeriodKey] = useState("30d");
  const [exportOpen, setExportOpen] = useState(false);

  const s = buildStatsSnapshot(data, plantId, periodKey);
  const { falseRate, majorShare } = ratesOf(s);
  const summary = data?.analysis?.summary;
  const chartReady = ready && typeof window !== "undefined" && !!window.echarts;
  const options = chartReady ? buildChartOptions(s, chartTheme()) : null;
  const deps = `${plantId}|${periodKey}|${ready}`;
  const plantLabel = plantId === "all" ? "全厂" : statsPlantLabel(data, plantId) || plantId;
  const reviewCount = [s.review.trueHit, s.review.falseHit, s.review.hold, s.review.suppressed].filter(Boolean).length;

  return (
    <main className="main" id="main">
      <div className="filter-row cockpit-filters">
        <select className="field" name="period" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)}>
          {STATS_PERIOD_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <select className="field" name="plant" value={plantId} onChange={(e) => setPlantId(e.target.value)}>
          <option value="all">全厂</option>
          {(data?.plants ?? []).filter((p) => p.id !== "all").map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button type="button" className="btn" data-stats-export onClick={() => setExportOpen(true)}>导出报表</button>
      </div>

      <div className="cockpit-kpi">
        <div className="kpi-card"><span>事件</span><strong>{s.events.length}<small>条</small></strong></div>
        <div className="kpi-card"><span>正式告警</span><strong>{s.alerts.length}<small>条</small></strong></div>
        <div className="kpi-card"><span>未办结</span><strong className="danger">{s.openAlerts}<small>条</small></strong></div>
        <div className="kpi-card"><span>平均处置</span><strong>{summary?.avgHandleMin || "—"}<small>min</small></strong></div>
        <div className="kpi-card"><span>复核误报率</span><strong>{falseRate}<small>%</small></strong></div>
        <div className="kpi-card"><span>一二级占比</span><strong>{majorShare || "—"}<small>%</small></strong></div>
      </div>

      <div className="cockpit-mosaic">
        {CARDS.map((card) => (
          <div key={card.id} className={`white-card chart-card ${card.cls}`}>
            <h3>{card.title}{card.label ? <span className="meta"> {card.label}</span> : null}</h3>
            <div className={`chart-wrap ${WRAP_CLASS[card.id] ?? "chart-wrap--bar"}`}>
              {options ? (
                <EChart
                  id={card.id}
                  ariaLabel={card.title}
                  option={options[card.id]}
                  deps={deps}
                  onReady={card.id === "stats-review"
                    ? (chart) => reviewHighlight(chart, reviewCount)
                    : undefined}
                />
              ) : <div className="echart" id={card.id} role="img" aria-label={card.title} />}
            </div>
          </div>
        ))}
      </div>
      {!chartReady ? <p className="meta">图表库未加载，请检查网络后刷新。</p> : null}

      {exportOpen ? (
        <Modal
          title="导出报表"
          okLabel="导出"
          onClose={() => setExportOpen(false)}
          onConfirm={() => { exportStatsReport(data, plantId, periodKey, s); return true; }}
        >
          <p className="meta">
            按当前筛选（{statsPeriodLabel(periodKey)} · {plantLabel}）导出 CSV：汇总指标、分项统计、事件与正式告警明细。
          </p>
        </Modal>
      ) : null}
    </main>
  );
}
