import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArchiveFilterStack, type ArchiveField } from "@/components/common/ArchiveFilterStack";
import { Modal } from "@/components/common/Modal";
import { EventArchiveDetail } from "@/components/archive/ArchiveDetails";
import { useSafetyData } from "@/hooks/useSafetyData";
import { LEVEL_NAME, allEvents } from "@/lib/analysis";
import {
  EVENT_FILTER_DEFAULTS,
  archiveFieldIncludes,
  archiveLevelMatch,
  cameraName,
  eventSourceLabel,
  exportEventArchiveCsv,
  historyArchiveEvents,
  inferLocTrigger,
  isLocSpaceEvent,
  type ArchiveFilters,
} from "@/lib/archive";
import { REVIEW_STATUS_FILTERS, reviewEventWorkOrderId } from "@/lib/review";
import type { PageProps } from "@/pages/registry";
import type { SafetyEvent } from "@/types/safety";

const MAIN: ArchiveField[] = [
  {
    key: "fStatus", label: "状态", type: "select", extraClass: "toolbar-status-filter",
    options: REVIEW_STATUS_FILTERS.map((name) => ({ value: name, label: name })),
  },
  { key: "fId", label: "编号" },
  { key: "fType", label: "类型" },
  { key: "fPlace", label: "区域" },
  { key: "fCam", label: "摄像头" },
];
const MORE: ArchiveField[] = [
  { key: "fPlant", label: "分厂" },
  { key: "fSource", label: "来源" },
  { key: "fLevel", label: "等级" },
  { key: "fPerson", label: "对象" },
  { key: "fAlert", label: "正式告警" },
  { key: "fTime", label: "发生时间" },
];

function eventStatusMatch(item: SafetyEvent, filter: string): boolean {
  if (filter === "待办") return item.status === "待复核";
  if (filter === "真警") return item.status === "真警";
  if (filter === "误报") return item.status === "误报";
  return true;
}

/** 识别复核 · 档案视图 —— 对应 app.js renderEventArchive */
export function EventsPage({ search, leading }: PageProps & { leading?: ReactNode }) {
  const { data, ready } = useSafetyData();
  const [filters, setFilters] = useState<ArchiveFilters>(() => ({
    ...EVENT_FILTER_DEFAULTS,
    ...(search.filter && search.filter !== "全部" ? { fType: search.filter } : {}),
  }));
  const [detailId, setDetailId] = useState("");
  const [exportOpen, setExportOpen] = useState(false);

  const rows = historyArchiveEvents(data).filter((item) => {
    if (!eventStatusMatch(item, filters.fStatus || "全部")) return false;
    if (!archiveFieldIncludes(item.id, filters.fId)) return false;
    if (!archiveFieldIncludes(eventSourceLabel(item), filters.fSource)) return false;
    if (!archiveFieldIncludes(item.type, filters.fType)) return false;
    if (!archiveFieldIncludes(item.plant, filters.fPlant)) return false;
    if (!archiveLevelMatch(item, filters.fLevel)) return false;
    if (!archiveFieldIncludes(`${item.place || ""} ${item.plant || ""}`, filters.fPlace)) return false;
    if (!archiveFieldIncludes(item.person, filters.fPerson)) return false;
    const cam = cameraName(data, item.camera);
    if (!archiveFieldIncludes(`${item.camera || ""} ${cam}`, filters.fCam)) return false;
    if (!archiveFieldIncludes(item.time, filters.fTime)) return false;
    if (filters.fAlert) {
      if (/未生成|未升/.test(filters.fAlert)) {
        if (item.alertId) return false;
      } else if (!archiveFieldIncludes(item.alertId, filters.fAlert)) return false;
    }
    return true;
  }).sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));

  const focus = search.id ?? search.focus ?? "";
  useEffect(() => {
    if (!focus || !ready) return;
    const hit = rows.find((row) => row.id === focus || row.alertId === focus)
      ?? allEvents(data).find((row) => (row.id === focus || row.alertId === focus) && !row.mergedIntoId);
    if (hit) {
      if (!eventStatusMatch(hit, filters.fStatus || "全部")) {
        setFilters((prev) => ({ ...prev, fStatus: "全部" }));
      }
      setDetailId(hit.id);
    }
    // 仅在首次进入/深链参数变化时自动打开详情
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, ready]);

  const detail = detailId
    ? historyArchiveEvents(data).find((row) => row.id === detailId) ?? allEvents(data).find((row) => row.id === detailId) ?? null
    : null;

  return (
    <>
      <ArchiveFilterStack
        leading={leading}
        mainFields={MAIN}
        moreFields={MORE}
        defaults={EVENT_FILTER_DEFAULTS}
        filters={filters}
        onApply={(next) => { setFilters(next); setDetailId(""); }}
        extraActions={<button type="button" className="btn" data-export onClick={() => setExportOpen(true)}>导出</button>}
      />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>事件编号</th><th>来源</th><th>类型</th><th>等级</th><th>分厂</th>
              <th>区域</th><th>对象</th><th>状态</th><th>关联工单</th><th>正式告警</th><th>发生时间</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => {
              const woId = reviewEventWorkOrderId(data, row);
              return (
                <tr key={row.id}>
                  <td className="meta">{row.id}</td>
                  <td>{eventSourceLabel(row)}{isLocSpaceEvent(row) ? ` · ${inferLocTrigger(row)}` : ""}</td>
                  <td>{row.type}</td>
                  <td><span className={`lvl lvl-${row.level}`}>{(row.level && LEVEL_NAME[row.level]) || "—"}</span></td>
                  <td>{row.plant || "—"}</td>
                  <td>{row.place || "—"}</td>
                  <td>{row.person || "—"}</td>
                  <td>{row.status || "—"}</td>
                  <td>
                    {woId
                      ? <Link className="text-link" to="/$tab/$page" params={{ tab: "t5", page: "tickets" }} search={{ id: woId, view: "archive" }}>{woId}</Link>
                      : <span className="meta">—</span>}
                  </td>
                  <td>
                    {row.alertId
                      ? <Link className="text-link" to="/$tab/$page" params={{ tab: "t2", page: "alerts" }} search={{ id: row.alertId, view: "archive" }}>{row.alertId}</Link>
                      : <span className="meta">未生成</span>}
                  </td>
                  <td className="meta">{row.time || "—"}</td>
                  <td className="table-actions">
                    <button type="button" className="btn btn-sm" data-history-view={row.id} onClick={() => setDetailId(row.id)}>查看</button>
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={12} className="meta">{ready ? "暂无已落库事件。" : "数据加载中…"}</td></tr>}
          </tbody>
        </table>
      </div>

      {exportOpen ? (
        <Modal
          title="导出事件档案"
          okLabel="导出"
          onClose={() => setExportOpen(false)}
          onConfirm={() => { exportEventArchiveCsv(rows, (row) => reviewEventWorkOrderId(data, row)); return true; }}
        >
          <p className="meta">导出当前筛选 {rows.length} 条为 CSV。</p>
        </Modal>
      ) : null}

      {detail ? (
        <Modal title={`事件档案 · ${detail.id}`} okLabel="关闭" wide onClose={() => setDetailId("")}>
          <EventArchiveDetail data={data} event={detail as SafetyEvent} />
        </Modal>
      ) : null}
    </>
  );
}
