import { useEffect, useState, type ReactNode } from "react";
import { ArchiveFilterStack, type ArchiveField } from "@/components/common/ArchiveFilterStack";
import { Modal } from "@/components/common/Modal";
import { WorkArchiveDetail } from "@/components/archive/ArchiveDetails";
import { WorkOrderExportModal } from "@/components/work-order/WorkOrderExportModal";
import { useSafetyData } from "@/hooks/useSafetyData";
import {
  WORK_FILTER_DEFAULTS,
  archiveFieldIncludes,
  archiveLevelMatch,
  peopleByRole,
  workArchiveBaseRows,
  workArchiveTimeText,
  workLevelLabel,
  workOrderPlace,
  workOrderTypeLabel,
  type ArchiveFilters,
} from "@/lib/archive";
import { WORK_STATUS_FILTERS, workOrderMatches } from "@/lib/workOrders";
import type { PageProps } from "@/pages/registry";

const MORE: ArchiveField[] = [
  { key: "fPlant", label: "分厂" },
  { key: "fPlace", label: "区域" },
  { key: "fPerson", label: "作业人" },
  { key: "fHot", label: "动火人" },
  { key: "fApplicant", label: "申请人" },
  { key: "fLevel", label: "等级" },
  { key: "fTime", label: "作业/验收时间" },
];

/** 作业管理 · 档案视图 —— 对应 app.js renderWorkArchive */
export function WorkArchivePage({ search, leading }: PageProps & { leading?: ReactNode }) {
  const { data, ready } = useSafetyData();
  const [filters, setFilters] = useState<ArchiveFilters>({ ...WORK_FILTER_DEFAULTS });
  const [detailId, setDetailId] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFocusId, setExportFocusId] = useState("");

  const types = data?.workTypes ?? [];
  const mainFields: ArchiveField[] = [
    {
      key: "fStatus", label: "状态", type: "select", extraClass: "toolbar-status-filter",
      options: WORK_STATUS_FILTERS.map((name) => ({ value: name, label: name })),
    },
    {
      key: "fType", label: "作业类型", type: "select",
      options: [{ value: "", label: "全部" }, ...types.map((row) => ({ value: row.id, label: row.name }))],
    },
    { key: "fKeyword", label: "关键词" },
  ];

  const base = workArchiveBaseRows(data);
  const rows = base.filter((item) => {
    if (!workOrderMatches(data, item, filters.fStatus || "已归档", filters.fKeyword || "", filters.fType || "")) return false;
    if (!archiveFieldIncludes(item.plant, filters.fPlant)) return false;
    if (!archiveFieldIncludes(workOrderPlace(data, item), filters.fPlace)) return false;
    if (!archiveFieldIncludes(peopleByRole(item, "作业人").join(" "), filters.fPerson)) return false;
    if (!archiveFieldIncludes(peopleByRole(item, "动火人").join(" "), filters.fHot)) return false;
    if (!archiveLevelMatch(item, filters.fLevel)) return false;
    if (!archiveFieldIncludes(item.applicant, filters.fApplicant)) return false;
    const timeHay = `${item.start || ""} ${item.end || ""} ${workArchiveTimeText(item)}`;
    if (!archiveFieldIncludes(timeHay, filters.fTime)) return false;
    return true;
  }).sort((a, b) => String(workArchiveTimeText(b)).localeCompare(String(workArchiveTimeText(a))));

  const focus = search.id ?? search.focus ?? "";
  useEffect(() => {
    if (!focus || !ready) return;
    const hit = base.find((row) => row.id === focus);
    if (hit) {
      if (!workOrderMatches(data, hit, filters.fStatus || "已归档", "", "")) {
        setFilters((prev) => ({ ...prev, fStatus: "全部" }));
      }
      setDetailId(hit.id);
    }
    // 深链进入时自动打开对应工单详情
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, ready]);

  const detail = detailId ? base.find((row) => row.id === detailId) ?? null : null;

  return (
    <>
      <ArchiveFilterStack
        leading={leading}
        mainFields={mainFields}
        moreFields={MORE}
        defaults={WORK_FILTER_DEFAULTS}
        filters={filters}
        onApply={(next) => { setFilters(next); setDetailId(""); }}
        extraActions={(
          <button
            type="button"
            className="btn"
            data-export
            onClick={() => { setExportFocusId(""); setExportOpen(true); }}
          >
            导出
          </button>
        )}
      />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>工单编号</th><th>作业类型</th><th>等级</th><th>状态</th><th>分厂</th><th>区域</th>
              <th>作业人</th><th>动火人</th><th>申请人</th><th>作业时间</th><th>验收时间</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id}>
                <td className="meta">{row.id}</td>
                <td>{workOrderTypeLabel(data, row)}</td>
                <td>{workLevelLabel(row.level) || "—"}</td>
                <td>{row.status || "—"}</td>
                <td>{row.plant || "—"}</td>
                <td>{workOrderPlace(data, row)}</td>
                <td>{peopleByRole(row, "作业人").join("、") || "—"}</td>
                <td>{peopleByRole(row, "动火人").join("、") || "—"}</td>
                <td>{row.applicant || "—"}</td>
                <td className="meta">{row.start || "—"}</td>
                <td className="meta">{row.closedAt || row.acceptedAt || "—"}</td>
                <td className="table-actions">
                  <button type="button" className="btn btn-sm" data-work-archive-view={row.id} onClick={() => setDetailId(row.id)}>查看</button>
                </td>
              </tr>
            )) : <tr><td colSpan={12} className="meta">{ready ? "无匹配工单。" : "数据加载中…"}</td></tr>}
          </tbody>
        </table>
      </div>

      {exportOpen ? (
        <WorkOrderExportModal
          data={data}
          rows={exportFocusId ? rows.filter((row) => row.id === exportFocusId) : rows}
          initialPreviewId={exportFocusId || undefined}
          initialFormat={exportFocusId ? "pdf" : "csv"}
          onClose={() => { setExportOpen(false); setExportFocusId(""); }}
        />
      ) : null}

      {detail ? (
        <Modal
          title={`工单档案 · ${detail.id}`}
          okLabel="关闭"
          wide
          onClose={() => setDetailId("")}
          headerExtra={(
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => { setExportFocusId(detail.id); setExportOpen(true); }}
            >
              导出 PDF
            </button>
          )}
        >
          <WorkArchiveDetail data={data} order={detail} />
        </Modal>
      ) : null}
    </>
  );
}
