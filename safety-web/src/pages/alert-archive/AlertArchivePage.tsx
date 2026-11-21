import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArchiveFilterStack, type ArchiveField } from "@/components/common/ArchiveFilterStack";
import { Modal } from "@/components/common/Modal";
import { AlertArchiveDetail } from "@/components/archive/ArchiveDetails";
import { useSafetyData } from "@/hooks/useSafetyData";
import { LEVEL_NAME } from "@/lib/analysis";
import { ALERT_STATUS_FILTERS, alertAssignee, filterAlerts } from "@/lib/alerts";
import {
  ALERT_FILTER_DEFAULTS,
  archiveFieldIncludes,
  archiveLevelMatch,
  eventsForAlert,
  exportAlertArchiveCsv,
  type ArchiveFilters,
} from "@/lib/archive";
import type { PageProps } from "@/pages/registry";

const MAIN: ArchiveField[] = [
  {
    key: "fStatus", label: "状态", type: "select", extraClass: "toolbar-status-filter",
    options: ALERT_STATUS_FILTERS.map((name) => ({ value: name, label: name })),
  },
  { key: "fId", label: "编号" },
  { key: "fType", label: "类型" },
  { key: "fPlace", label: "区域" },
  { key: "fAssignee", label: "责任人" },
];
const MORE: ArchiveField[] = [
  { key: "fPlant", label: "分厂" },
  { key: "fPerson", label: "对象" },
  { key: "fLevel", label: "等级" },
  { key: "fEvent", label: "关联事件" },
  { key: "fTime", label: "发生时间" },
];

/** 告警中心 · 档案视图 —— 对应 app.js renderAlertArchive */
export function AlertArchivePage({ search, leading }: PageProps & { leading?: ReactNode }) {
  const { data, ready } = useSafetyData();
  const [filters, setFilters] = useState<ArchiveFilters>(() => ({
    ...ALERT_FILTER_DEFAULTS,
    ...(search.filter && search.filter !== "全部" ? { fType: search.filter } : {}),
  }));
  const [detailId, setDetailId] = useState("");
  const [exportOpen, setExportOpen] = useState(false);

  const base = filterAlerts(data, "全部");
  const rows = filterAlerts(data, filters.fStatus || "全部").filter((item) => {
    if (!archiveFieldIncludes(item.id, filters.fId)) return false;
    if (!archiveFieldIncludes(item.type, filters.fType)) return false;
    if (!archiveFieldIncludes(item.plant, filters.fPlant)) return false;
    if (!archiveFieldIncludes(`${item.place || ""} ${item.plant || ""}`, filters.fPlace)) return false;
    if (!archiveFieldIncludes(item.person, filters.fPerson)) return false;
    if (!archiveFieldIncludes(alertAssignee(item), filters.fAssignee)) return false;
    if (!archiveLevelMatch(item, filters.fLevel)) return false;
    if (!archiveFieldIncludes(item.time, filters.fTime)) return false;
    const ev = eventsForAlert(data, item)[0];
    if (!archiveFieldIncludes(ev?.id, filters.fEvent)) return false;
    return true;
  }).sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));

  const focus = search.id ?? search.focus ?? "";
  useEffect(() => {
    if (!focus || !ready) return;
    const hit = base.find((row) => row.id === focus);
    if (hit) {
      const visible = filterAlerts(data, filters.fStatus || "全部").some((row) => row.id === hit.id);
      if (!visible) setFilters((prev) => ({ ...prev, fStatus: "全部" }));
      setDetailId(hit.id);
    }
    // 深链进入时自动打开对应告警详情
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, ready]);

  const detail = detailId ? base.find((row) => row.id === detailId) ?? null : null;

  return (
    <>
      <ArchiveFilterStack
        leading={leading}
        mainFields={MAIN}
        moreFields={MORE}
        defaults={ALERT_FILTER_DEFAULTS}
        filters={filters}
        onApply={(next) => { setFilters(next); setDetailId(""); }}
        extraActions={<button type="button" className="btn" data-export onClick={() => setExportOpen(true)}>导出</button>}
      />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>告警编号</th><th>类型</th><th>等级</th><th>分厂</th><th>区域</th>
              <th>对象</th><th>责任人</th><th>状态</th><th>关联事件</th><th>发生时间</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => {
              const ev = eventsForAlert(data, row)[0];
              return (
                <tr key={row.id}>
                  <td className="meta">{row.id}</td>
                  <td>{row.type}</td>
                  <td><span className={`lvl lvl-${row.level}`}>{(row.level && LEVEL_NAME[row.level]) || "—"}</span></td>
                  <td>{row.plant || "—"}</td>
                  <td>{row.place || "—"}</td>
                  <td>{row.person || "—"}</td>
                  <td>{alertAssignee(row)}</td>
                  <td>{row.status || "—"}</td>
                  <td>
                    {ev
                      ? <Link className="text-link" to="/$tab/$page" params={{ tab: "t3", page: "review" }} search={{ id: ev.id, view: "archive" }}>{ev.id}</Link>
                      : <span className="meta">—</span>}
                  </td>
                  <td className="meta">{row.time || "—"}</td>
                  <td className="table-actions">
                    <button type="button" className="btn btn-sm" data-alert-archive-view={row.id} onClick={() => setDetailId(row.id)}>查看</button>
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={11} className="meta">{ready ? "无匹配告警。" : "数据加载中…"}</td></tr>}
          </tbody>
        </table>
      </div>

      {exportOpen ? (
        <Modal
          title="导出告警档案"
          okLabel="导出"
          onClose={() => setExportOpen(false)}
          onConfirm={() => { exportAlertArchiveCsv(data, rows, alertAssignee); return true; }}
        >
          <p className="meta">导出当前筛选 {rows.length} 条为 CSV。</p>
        </Modal>
      ) : null}

      {detail ? (
        <Modal title={`告警档案 · ${detail.id}`} okLabel="关闭" wide onClose={() => setDetailId("")}>
          <AlertArchiveDetail data={data} alert={detail} />
        </Modal>
      ) : null}
    </>
  );
}
