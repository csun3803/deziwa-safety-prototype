import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Modal } from "@/components/common/Modal";
import { MonitorUnit } from "@/components/common/MonitorUnit";
import { SysPager } from "@/components/common/SysPager";
import { LEVEL_NAME } from "@/lib/analysis";
import { alertDisplayStatus, statusCapsuleTone } from "@/lib/alerts";
import { RISK_LVL } from "@/lib/configCenter";
import { linkageCamMetaLine, plantLabel } from "@/lib/evidence";
import { workStatusTone } from "@/lib/format";
import {
  PLANT_CAM_PAGE_SIZE,
  alertsForZone,
  camerasForZone,
  filteredZones,
  inCurrentPlant,
  isFocusZone,
  isOpenAlert,
  linkageCamById,
  linkageCamsFor,
  peopleForZone,
  peopleInCurrentPlant,
  personLocAbnormal,
  personZoneName,
  selectedItem,
  zoneWorkOrderRows,
  type OverviewState,
  type SceneItem,
  type ScenePerson,
} from "@/lib/overview";
import type { AlertItem, CameraItem, SafetyData, SafetyZone } from "@/types/safety";

export type OverviewDialogKind =
  | "plant-alerts" | "plant-roster" | "plant-cameras" | "focus"
  | "zone-alerts" | "zone-roster" | "zone-cameras" | "tickets"
  | "channel" | "split";

export interface OverviewDialogState {
  kind: OverviewDialogKind;
  /** channel 弹窗的摄像头 id */
  camId?: string;
  /** zone-* 的作用域标签 */
  scopeLabel?: string;
}

interface Props {
  data: SafetyData | null;
  state: OverviewState;
  dialog: OverviewDialogState | null;
  onClose: () => void;
  onPick: (id: string) => void;
  onCamZoom: (camId: string) => void;
  onGotoSceneCam: (camId: string) => void;
  onSplitApply: (ids: string[]) => void;
  onSplitFocus: (camId: string) => void;
  onRosterFilter: (filter: "all" | "abnormal") => void;
}

function StatusCapsule({ status }: { status: string }) {
  return <span className={`capsule capsule-${statusCapsuleTone(status)}`}>{status}</span>;
}

function ViewBtn({ onClick }: { onClick: () => void }) {
  return <button type="button" className="btn btn-sm" onClick={onClick}>查看</button>;
}

function RosterTable({ data, rows, onView }: { data: SafetyData | null; rows: ScenePerson[]; onView: (id: string) => void }) {
  if (!rows.length) return <p className="meta">当前范围无在区人员。</p>;
  return (
    <div className="table-wrap plant-roster-modal-table">
      <table>
        <thead>
          <tr><th>姓名</th><th>工号</th><th>岗位</th><th>区域</th><th>状态</th><th>定位卡</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td><button type="button" className="text-link" onClick={() => onView(p.id)}>{p.name}</button></td>
              <td className="meta">{p.empCode || "—"}</td>
              <td>{p.job || "—"}</td>
              <td>{personZoneName(data, p)}</td>
              <td><span className={`dot ${personLocAbnormal(p) ? "danger" : "ok"}`}>{p.status || "正常"}</span></td>
              <td className="meta">{p.tagId || "未发卡"}</td>
              <td className="table-actions"><ViewBtn onClick={() => onView(p.id)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AlertTable({ data, rows, onView }: { data: SafetyData | null; rows: AlertItem[]; onView: (id: string) => void }) {
  if (!rows.length) return <p className="meta">当前范围无未结束告警。</p>;
  return (
    <div className="table-wrap plant-roster-modal-table">
      <table>
        <thead>
          <tr><th>编号</th><th>类型</th><th>地点</th><th>状态</th><th>等级</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="meta">{row.id}</td>
              <td>{row.type}</td>
              <td>{row.place || "—"}</td>
              <td><StatusCapsule status={alertDisplayStatus(data, row)} /></td>
              <td><span className={`lvl lvl-${row.level} lvl-sm`}>{LEVEL_NAME[row.level ?? 0]}</span></td>
              <td className="table-actions"><ViewBtn onClick={() => onView(row.id)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ZoneTable({ data, rows, onView }: { data: SafetyData | null; rows: SafetyZone[]; onView: (id: string) => void }) {
  if (!rows.length) return <p className="meta">当前范围无重点区域。</p>;
  return (
    <div className="table-wrap plant-roster-modal-table">
      <table>
        <thead><tr><th>名称</th><th>分厂</th><th>风险</th><th>围栏</th><th /></tr></thead>
        <tbody>
          {rows.map((zone) => (
            <tr key={zone.id}>
              <td>{zone.mapLabel || zone.name}</td>
              <td className="meta">{plantLabel(data, zone.plant)}</td>
              <td><span className={`lvl lvl-${RISK_LVL[zone.risk || ""] || 4} lvl-sm`}>{zone.risk || "—"}</span></td>
              <td className="meta">{zone.fence || "—"}</td>
              <td className="table-actions"><ViewBtn onClick={() => onView(zone.id)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TicketTable({ data, zoneId }: { data: SafetyData | null; zoneId: string }) {
  const rows = zoneWorkOrderRows(data, zoneId);
  if (!rows.length) return <p className="meta">当前区域无在办工单。</p>;
  return (
    <div className="table-wrap plant-roster-modal-table">
      <table>
        <thead><tr><th>编号</th><th>作业类型</th><th>状态</th><th>作业人</th><th /></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="meta">{row.id}</td>
              <td>{row.type}</td>
              <td><span className={`dot ${workStatusTone(row.status)}`}>{row.status}</span></td>
              <td>{row.people}</td>
              <td className="table-actions">
                <Link className="btn btn-sm" to="/$tab/$page" params={{ tab: "t5", page: "tickets" }} search={{ id: row.id }}>查看</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CameraGrid({ rows, onCamZoom }: { rows: CameraItem[]; onCamZoom: (id: string) => void }) {
  const [page, setPage] = useState(1);
  if (!rows.length) return <p className="meta">当前范围无摄像头。</p>;
  const totalPages = Math.max(1, Math.ceil(rows.length / PLANT_CAM_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = rows.slice((safePage - 1) * PLANT_CAM_PAGE_SIZE, safePage * PLANT_CAM_PAGE_SIZE);
  return (
    <>
      <div className="plant-cam-grid">
        {slice.map((cam) => (
          <button type="button" key={cam.id} className="linkage-tile plant-cam-tile"
            data-scene-cam-zoom={cam.id} title="放大查看" onClick={() => onCamZoom(cam.id)}>
            <MonitorUnit cam={cam} active={false} layout="tile" />
          </button>
        ))}
      </div>
      <SysPager page={safePage} totalPages={totalPages} totalRows={rows.length} onPage={setPage} />
    </>
  );
}

function SplitDialogBody({
  data, state, onSplitApply, onSplitFocus,
}: {
  data: SafetyData | null;
  state: OverviewState;
  onSplitApply: (ids: string[]) => void;
  onSplitFocus: (camId: string) => void;
}) {
  const item = selectedItem(data, state);
  const pack = linkageCamsFor(data, item, state.linkageFocusCamId);
  const pool = (data?.cameras || []).filter((c) => c.x != null)
    .filter((cam) => inCurrentPlant(data, state.plant, cam as unknown as SceneItem));
  const initial = (state.linkageSplitCamIds && state.linkageSplitCamIds.length
    ? state.linkageSplitCamIds : pack.grid.map((c) => c.id)).slice(0, 4);
  const [picked, setPicked] = useState<string[]>(initial);
  const [shown, setShown] = useState<string[]>(initial);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const focusId = state.linkageFocusCamId || pack.primary?.id || shown[0];
  const byId = (id: string) => pool.find((c) => c.id === id) || linkageCamById(data, id);
  const options = pool.filter((cam) => !picked.includes(cam.id))
    .filter((cam) => !query || `${cam.name} ${cam.code || ""} ${cam.id} ${cam.area || ""}`.toLowerCase().includes(query.toLowerCase()));

  function apply() {
    if (!picked.length) return;
    setShown(picked);
    setMenuOpen(false);
    onSplitApply(picked);
  }

  return (
    <>
      <p className="linkage-split-channel-label">分屏通道 <span className="meta">最多 4 路</span></p>
      <div className="linkage-split-channel-row">
        <div className={`linkage-split-picker${menuOpen ? " is-open" : ""}`} id="linkage-split-picker">
          <div className="linkage-split-box" onClick={() => { setMenuOpen(true); }}>
            <div className="linkage-split-tags">
              {picked.map((id) => (
                <span className="linkage-split-tag" data-split-tag={id} key={id}>
                  {byId(id)?.name || id}
                  <button type="button" className="linkage-split-tag-x" data-split-remove={id} aria-label="移除"
                    onClick={(event) => { event.stopPropagation(); setPicked(picked.filter((v) => v !== id)); }}>×</button>
                </span>
              ))}
            </div>
            <input type="text" className="linkage-split-search" autoComplete="off"
              placeholder={picked.length ? "继续添加" : "选择或搜索通道"}
              value={query} onChange={(event) => { setQuery(event.currentTarget.value); setMenuOpen(true); }}
              onFocus={() => setMenuOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Backspace" && !query && picked.length) setPicked(picked.slice(0, -1));
                if (event.key === "Escape") { setMenuOpen(false); setQuery(""); }
                if (event.key === "Enter") event.preventDefault();
              }} />
          </div>
          <div className="linkage-split-menu" hidden={!menuOpen}>
            {options.length ? options.map((cam) => (
              <button type="button" key={cam.id} className="linkage-split-opt" data-split-add={cam.id}
                disabled={picked.length >= 4}
                onClick={() => { setPicked([...picked, cam.id]); setQuery(""); }}>
                {`${cam.name} · ${cam.code || cam.id}`}
              </button>
            )) : <div className="linkage-split-empty">{picked.length >= 4 ? "最多选择 4 路" : "无匹配通道"}</div>}
          </div>
        </div>
        <button type="button" className="btn btn-sm linkage-split-apply" data-linkage-split-apply onClick={apply}>应用</button>
      </div>
      <div id="linkage-split-grid-slot">
        {shown.length ? (
          <div className="video-grid ai-shots linkage-split-modal" id="linkage-split-grid">
            {shown.slice(0, 4).map((id) => {
              const cam = byId(id);
              if (!cam) return null;
              return (
                <button type="button" key={id}
                  className={`linkage-tile${id === focusId ? " is-on" : ""}`}
                  data-linkage-split-pick={id} onClick={() => onSplitFocus(id)}>
                  <MonitorUnit cam={cam} active={id === focusId} layout="tile" />
                </button>
              );
            })}
          </div>
        ) : <p className="meta">请在下方选择最多 4 路通道后点「应用」。</p>}
      </div>
    </>
  );
}

/** app.js 中 overview 相关的 openAlertDialog 系列弹窗的 React 版 */
export function OverviewDialogs({
  data, state, dialog, onClose, onPick, onCamZoom: _onCamZoom, onGotoSceneCam: _onGotoSceneCam,
  onSplitApply, onSplitFocus, onRosterFilter,
}: Props) {
  void _onCamZoom;
  void _onGotoSceneCam;
  if (!dialog) return null;
  const zone = (() => {
    const item = selectedItem(data, state);
    return item && !item.empty && (data?.zones || []).some((row) => row.id === item.id)
      ? item as unknown as SafetyZone : null;
  })();
  const scopeLabel = dialog.scopeLabel
    || (zone?.mapLabel || zone?.name)
    || (state.plant === "all" ? "全厂" : plantLabel(data, state.plant));
  const shared = { okLabel: "关闭", onClose, wide: true };
  const viewOnScene = (id: string) => {
    onClose();
    onPick(id);
  };

  switch (dialog.kind) {
    case "plant-roster":
    case "zone-roster": {
      const all = dialog.kind === "zone-roster" && zone
        ? peopleForZone(data, zone)
        : peopleInCurrentPlant(data, state.plant);
      const filter = state.rosterFilter;
      const rows = filter === "abnormal" ? all.filter(personLocAbnormal) : all;
      const abnormalCount = all.filter(personLocAbnormal).length;
      const split = state.plant === "all" && dialog.kind === "plant-roster"
        ? (() => {
          const byPlant: Record<string, number> = {};
          (data?.plants || []).filter((p) => p.id !== "all").forEach((p) => { byPlant[p.id] = 0; });
          all.forEach((p) => {
            const z = (data?.zones || []).find((row) => row.id === p.zone);
            if (z?.plant && byPlant[z.plant] != null) byPlant[z.plant] += 1;
          });
          return (data?.plants || []).filter((p) => p.id !== "all")
            .map((p) => `${p.name.replace("作业区", "")} ${byPlant[p.id] || 0}`).join(" · ");
        })()
        : "";
      return (
        <Modal {...shared} title={`在区人员 · ${scopeLabel}`} extraClass="">
          {split ? <p className="meta plant-roster-split">{split}</p> : null}
          <div className="alert-status-chips plant-roster-chips">
            <button type="button" className={`chip${filter === "all" ? " is-on" : ""}`}
              data-roster-filter="all" onClick={() => onRosterFilter("all")}>在区 {all.length}</button>
            <button type="button" className={`chip${filter === "abnormal" ? " is-on" : ""}`}
              data-roster-filter="abnormal" onClick={() => onRosterFilter("abnormal")}>异常 {abnormalCount}</button>
          </div>
          <div id="plant-roster-host"><RosterTable data={data} rows={rows} onView={viewOnScene} /></div>
        </Modal>
      );
    }
    case "plant-alerts":
    case "zone-alerts": {
      const rows = dialog.kind === "zone-alerts" && zone
        ? alertsForZone(data, zone)
        : (data?.alerts || []).filter((row) => isOpenAlert(row)
          && inCurrentPlant(data, state.plant, row as unknown as SceneItem));
      return <Modal {...shared} title={`告警 · ${scopeLabel}`}><AlertTable data={data} rows={rows} onView={viewOnScene} /></Modal>;
    }
    case "plant-cameras":
    case "zone-cameras": {
      const rows = dialog.kind === "zone-cameras" && zone
        ? camerasForZone(data, zone, state.linkageFocusCamId)
        : (data?.cameras || []).filter((cam) => inCurrentPlant(data, state.plant, cam as unknown as SceneItem));
      return (
        <Modal {...shared} title={`摄像头 · ${scopeLabel}`} extraClass="is-cam-grid">
          <CameraGrid rows={rows} onCamZoom={viewOnScene} />
        </Modal>
      );
    }
    case "focus": {
      const rows = filteredZones(data, state.plant).filter(isFocusZone);
      return <Modal {...shared} title={`重点区域 · ${scopeLabel}`}><ZoneTable data={data} rows={rows} onView={viewOnScene} /></Modal>;
    }
    case "tickets": {
      return (
        <Modal {...shared} title={`作业工单 · ${scopeLabel}`}>
          {zone ? <TicketTable data={data} zoneId={zone.id} /> : <p className="meta">当前区域无在办工单。</p>}
        </Modal>
      );
    }
    case "channel": {
      const cam = linkageCamById(data, dialog.camId);
      if (!cam) return null;
      return (
        <Modal
          title={`实时画面 · ${cam.name}`}
          onClose={onClose}
          okLabel="关闭"
          wide
          headerExtra={
            <Link
              className="btn btn-sm scene-cam-modal-goto"
              to="/$tab/$page"
              params={{ tab: "t7", page: "cameras" }}
              search={{ id: cam.id, view: "archive" }}
            >
              摄像头详情
            </Link>
          }
        >
          <div className="linkage-modal-video"><MonitorUnit cam={cam} active layout="feed" /></div>
          <p className="meta linkage-modal-meta">{linkageCamMetaLine(data, cam)}</p>
        </Modal>
      );
    }
    case "split": {
      return (
        <Modal title="多路分屏" onClose={onClose} okLabel="关闭" wide
          onConfirm={() => { return true; }}>
          <div className="linkage-split-body">
            <SplitDialogBody data={data} state={state} onSplitApply={onSplitApply} onSplitFocus={onSplitFocus} />
          </div>
        </Modal>
      );
    }
    default:
      return null;
  }
}
