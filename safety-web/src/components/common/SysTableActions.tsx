import type { MouseEvent } from "react";

interface Props {
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** app.js sysTableActions(id) 的 React 版：查看 / 编辑 / 删除 */
export function SysTableActions({ onView, onEdit, onDelete }: Props) {
  const stop = (fn: () => void) => (event: MouseEvent) => {
    event.stopPropagation();
    fn();
  };
  return (
    <td className="table-actions">
      <button type="button" className="btn btn-sm" data-view-row onClick={stop(onView)}>查看</button>
      <button type="button" className="btn btn-sm" data-edit-row onClick={stop(onEdit)}>编辑</button>
      <button type="button" className="btn btn-sm btn-ghost" data-del-row onClick={stop(onDelete)}>删除</button>
    </td>
  );
}
