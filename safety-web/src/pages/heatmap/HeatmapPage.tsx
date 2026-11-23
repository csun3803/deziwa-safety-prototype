import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  eventsForAnalysis,
  heatBucketsFromEvents,
  hotspotsForPlant,
  repeatEventGroups,
  statsPlantLabel,
} from "@/lib/analysis";
import { publicUrl } from "@/lib/publicUrl";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SafetyZone } from "@/types/safety";

const MAP_W = 576;
const MAP_H = 655;
const AERIAL = publicUrl("/assets/deziwa-aerial.png?v=4");

/** app.js drawMap({zones:true}) + drawHeatOverlay 的 TSX 版，纯 SVG 无字符串拼接 */
function HeatScene({ data, buckets }: { data: SafetyData | null; buckets: Array<{ x: number; y: number; count: number }> }) {
  const zones: SafetyZone[] = data?.zones ?? [];
  const people = data?.people ?? [];
  const max = Math.max(...buckets.map((b) => b.count), 1);
  return (
    <div className="scene-map-stage">
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label="Deziwa 厂区俯视图卫图场景">
        <defs>
          <linearGradient id="scene-vignette" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(15,23,42,0)" />
            <stop offset="100%" stopColor="rgba(15,23,42,0.12)" />
          </linearGradient>
          <filter id="scene-label-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.15" stdDeviation="0.35" floodColor="#0f172a" floodOpacity="0.85" />
          </filter>
          <filter id="scene-marker-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="0.2" stdDeviation="0.45" floodColor="#0f172a" floodOpacity="0.7" />
          </filter>
        </defs>
        <image href={AERIAL} x="0" y="0" width={MAP_W} height={MAP_H} />
        <rect width={MAP_W} height={MAP_H} fill="url(#scene-vignette)" pointerEvents="none" />
        <g className="scene-map-overlays">
          {zones.map((zone) => {
            const count = people.filter((person) => person.zone === zone.id || person.zoneId === zone.id).length;
            const riskStroke = zone.risk === "重大" ? "#f87171" : zone.risk === "高" ? "#fb923c" : zone.risk === "低" ? "#94a3b8" : "#fbbf24";
            const label = zone.mapLabel || zone.name;
            const x = zone.x ?? 0;
            const y = zone.y ?? 0;
            const w = zone.w ?? 0;
            const h = zone.h ?? 0;
            const fontSize = Math.min(13, Math.max(8, w / 16));
            const countText = count ? ` · ${count}人` : "";
            const key = zone.fence === "电子围栏" || zone.risk === "高" || zone.risk === "重大";
            return (
              <g key={zone.id} data-pick={zone.id} className="scene-zone">
                <rect
                  x={x} y={y} width={w} height={h}
                  fill={key ? "rgba(220,38,38,0.16)" : "rgba(220,38,38,0.08)"}
                  stroke={riskStroke} strokeWidth={key ? 1.8 : 1.2} strokeDasharray={key ? "0" : "4 2"} rx="2"
                />
                <text
                  x={x + 3} y={y + Math.min(h - 4, fontSize + 2)}
                  fontSize={fontSize} fill="#fff" filter="url(#scene-label-shadow)"
                >
                  {label}{countText}
                </text>
              </g>
            );
          })}
          <g className="heat-layer" pointerEvents="none">
            {buckets.map((b) => (
              <circle
                key={`${b.x},${b.y}`} cx={b.x} cy={b.y}
                r={10 + (b.count / max) * 26}
                fill={`rgba(220,38,38,${(0.12 + (b.count / max) * 0.5).toFixed(2)})`}
              />
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}

/** t6/heatmap 安全热力分析 —— 对应 app.js renderHeatAnalysis，地图改为 React SVG */
export function HeatmapPage({ search }: PageProps) {
  const { data, ready } = useSafetyData();
  const [plantId, setPlantId] = useState("all");
  const [layer, setLayer] = useState<"events" | "alerts">("events");
  const [focus, setFocus] = useState(search.id ?? search.focus ?? "");

  const allEv = eventsForAnalysis(data, plantId);
  const alertEv = allEv.filter((row) => row.alertId);
  const heatSource = layer === "alerts" ? alertEv : allEv;
  const buckets = heatBucketsFromEvents(heatSource);
  const repeats = repeatEventGroups(allEv).slice(0, 8);
  const spots = hotspotsForPlant(data, plantId);
  const focused = spots.find((row) => row.id === focus) ?? spots[0] ?? null;
  const activeSpot = focused?.id ?? "";
  const spotMax = Math.max(...spots.map((row) => row.count), 1);

  return (
    <main className="main" id="main">
      <div className="heatmap-page">
        <div className="filter-row cockpit-filters heatmap-toolbar">
          <select className="field" name="plant" value={plantId} onChange={(e) => setPlantId(e.target.value)}>
            <option value="all">全厂</option>
            {(data?.plants ?? []).filter((p) => p.id !== "all").map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <div className="alert-status-chips">
            <button type="button" className={`chip${layer === "events" ? " is-on" : ""}`} data-heat-layer="events" onClick={() => setLayer("events")}>事件热力</button>
            <button type="button" className={`chip${layer === "alerts" ? " is-on" : ""}`} data-heat-layer="alerts" onClick={() => setLayer("alerts")}>告警热力</button>
          </div>
        </div>

        <div className="cockpit-kpi heatmap-kpi">
          <div className="kpi-card"><span>落点</span><strong>{heatSource.length}<small>条</small></strong></div>
          <div className="kpi-card"><span>聚合格</span><strong>{buckets.length}<small>个</small></strong></div>
          <div className="kpi-card"><span>重复组合</span><strong>{repeats.length}<small>组</small></strong></div>
          <div className="kpi-card"><span>重点点位</span><strong>{spots.length}<small>处</small></strong></div>
        </div>

        <div className="heatmap-layout">
          <div className="white-card heatmap-map-card">
            <div className="heatmap-map-head">
              <h3>{layer === "alerts" ? "告警" : "事件"}热力 · {statsPlantLabel(data, plantId) || "全厂"}</h3>
              <span className="heat-legend" aria-hidden="true"><i />低<span />高</span>
            </div>
            <div className="heatmap-scene">
              <section className="canvas-wrap canvas-bg">
                {ready ? <HeatScene data={data} buckets={buckets} /> : null}
              </section>
            </div>
          </div>

          <div className="heatmap-side">
            <div className="white-card heatmap-panel heat-spot-card">
              <h3>重点点位</h3>
              <div className="table-wrap">
                <table className="heat-rank-table">
                  <colgroup><col className="heat-col-name" /><col className="heat-col-type" /><col className="heat-col-count" /></colgroup>
                  <thead><tr><th>点位</th><th>类型</th><th>次</th></tr></thead>
                  <tbody>
                    {spots.length ? spots.map((row) => (
                      <tr
                        key={row.id}
                        className={row.id === activeSpot ? "is-on" : ""}
                        data-spot={row.id}
                        tabIndex={0}
                        onClick={() => setFocus(row.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setFocus(row.id); }
                        }}
                      >
                        <td title={row.name}>{row.name}</td>
                        <td title={row.types || "—"}>{row.types || "—"}</td>
                        <td>
                          <div className="heat-count">
                            <i style={{ width: `${Math.round((row.count / spotMax) * 100)}%` }} />
                            <strong>{row.count}</strong>
                          </div>
                        </td>
                      </tr>
                    )) : <tr><td colSpan={3} className="meta">暂无点位</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="white-card heatmap-panel heat-repeat-card">
              <h3>重复事件 <span className="meta">· 同类型同区域</span></h3>
              <div className="table-wrap">
                <table className="heat-repeat-table">
                  <colgroup>
                    <col className="heat-col-type" /><col className="heat-col-place" />
                    <col className="heat-col-n" /><col className="heat-col-act" />
                  </colgroup>
                  <thead><tr><th>类型</th><th>区域</th><th>次</th><th /></tr></thead>
                  <tbody>
                    {repeats.length ? repeats.map((row, idx) => (
                      <tr key={`${row.type}-${row.place}-${idx}`}>
                        <td title={row.type}>{row.type}</td>
                        <td title={row.place || "—"}>{row.place || "—"}</td>
                        <td><strong>{row.count}</strong></td>
                        <td className="table-actions">
                          <Link className="btn btn-sm" to="/$tab/$page" params={{ tab: "t3", page: "review" }} search={{ id: row.sample, view: "archive" }}>查看</Link>
                        </td>
                      </tr>
                    )) : <tr><td colSpan={4} className="meta">暂无重复组合</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
