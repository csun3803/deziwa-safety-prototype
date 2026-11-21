import type { ReactNode } from "react";

interface Props {
  title: string;
  headers: string[];
  /** 编辑态才显示「新增」与操作列 */
  editing?: boolean;
  /** 始终显示新增按钮（区域准入表在原版即使非编辑态也可编辑） */
  alwaysAdd?: boolean;
  onAdd?: () => void;
  /** 原版按钮上的 data 属性，便于自动化校验，如 data-admission-add */
  addAttr?: string;
  children: ReactNode;
}

/** app.js workCfgTable 的 React 版 */
export function WorkCfgTable({ title, headers, editing = false, alwaysAdd = false, onAdd, addAttr, children }: Props) {
  const showAdd = alwaysAdd || editing;
  const addProps = addAttr ? { [addAttr]: "" } : {};
  return (
    <div className="white-card">
      <div className="zone-admission-toolbar">
        <h3>{title}</h3>
        {showAdd && onAdd ? (
          <button type="button" className="btn btn-sm btn-primary" {...addProps} onClick={onAdd}>新增</button>
        ) : null}
      </div>
      <div className="table-wrap work-cfg-table">
        <table>
          <thead>
            <tr>
              {headers.map((head) => <th key={head}>{head}</th>)}
              {editing || alwaysAdd ? <th>操作</th> : null}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
