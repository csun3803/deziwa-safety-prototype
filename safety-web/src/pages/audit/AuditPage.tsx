import { useState } from "react";
import { SysListToolbar, type FilterValues, type SysFilterField } from "@/components/common/SysListToolbar";
import { useSafetyData } from "@/hooks/useSafetyData";
import { sysTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";

const DEFAULTS: FilterValues = { module: "全部", user: "全部", q: "" };

const FIELDS: SysFilterField[] = [
  { key: "module", label: "模块", name: "au-module", type: "select" },
  { key: "user", label: "用户", name: "au-user", type: "select" },
  { key: "q", label: "关键词", name: "au-q", type: "text" },
];

/** t8/audit 操作审计 —— 第二个 React 化页面，复用公共筛选工具条 */
export function AuditPage(_props: PageProps) {
  const { data, ready } = useSafetyData();
  const [filters, setFilters] = useState<FilterValues>(DEFAULTS);

  const audits = data?.sysAudits ?? [];
  const modules = ["全部", ...new Set(audits.map((row) => row.module))];
  const users = ["全部", ...new Set(audits.map((row) => row.user))];
  const fields = FIELDS.map((field) => {
    if (field.key === "module") return { ...field, options: modules };
    if (field.key === "user") return { ...field, options: users };
    return field;
  });

  const rows = audits.filter((item) => {
    if (filters.module && filters.module !== "全部" && item.module !== filters.module) return false;
    if (filters.user && filters.user !== "全部" && item.user !== filters.user) return false;
    if (filters.q) {
      const hay = `${item.id} ${item.object} ${item.action} ${item.detail}`.toLowerCase();
      if (!hay.includes(filters.q)) return false;
    }
    return true;
  });

  return (
    <main className="main" id="main">
      <div className="sys-stack">
        <SysListToolbar fields={fields} defaults={DEFAULTS} onApply={setFilters} />
        <div className="table-wrap sys-audit-table">
          <table>
            <thead>
              <tr>
                <th>时间</th><th>用户</th><th>模块</th><th>动作</th>
                <th>对象</th><th>结果</th><th>终端</th><th>详情</th>
              </tr>
            </thead>
            <tbody>
              {!ready ? (
                <tr><td className="empty" colSpan={8}>数据加载中…</td></tr>
              ) : rows.length ? (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.time}</td>
                    <td>{row.user}</td>
                    <td>{row.module}</td>
                    <td>{row.action}</td>
                    <td className="mono">{row.object}</td>
                    <td><span className={`dot ${sysTone(row.result)}`}>{row.result}</span></td>
                    <td className="mono">{row.ip}</td>
                    <td>{row.detail}</td>
                  </tr>
                ))
              ) : (
                <tr><td className="empty" colSpan={8}>没有符合条件的记录。</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
