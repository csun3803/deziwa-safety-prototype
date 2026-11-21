import { useState, type ReactNode } from "react";
import { SysFilterControl, type FilterValues, type SysFilterField } from "./SysListToolbar";

interface Props {
  mainFields: SysFilterField[];
  moreFields: SysFilterField[];
  defaults: FilterValues;
  /** 当前已应用的筛选值，用于判断更多条件是否展开了高级项 */
  filters: FilterValues;
  onApply: (filters: FilterValues) => void;
  addLabel?: string;
  onAdd?: () => void;
  extraActions?: ReactNode;
}

const TEXT_KEYS = new Set(["name", "code", "account", "tagId"]);

/** app.js sysFiltersActive：文本字段按小写去空格比较，下拉按原值比较 */
export function sysFiltersActive(filters: FilterValues, defaults: FilterValues): boolean {
  return Object.keys(defaults).some((key) => {
    const cur = String(filters[key] ?? "");
    const base = String(defaults[key] ?? "");
    return TEXT_KEYS.has(key) ? cur.trim().toLowerCase() !== base.trim().toLowerCase() : cur !== base;
  });
}

/**
 * 组织 / 用户 / 员工页的「主筛选 + 更多条件」双层工具条，
 * 对应 app.js sysFilterStackHtml + bindSysListFilterToolbar。
 */
export function SysFilterStack({
  mainFields,
  moreFields,
  defaults,
  filters,
  onApply,
  addLabel,
  onAdd,
  extraActions,
}: Props) {
  const allFields = [...mainFields, ...moreFields];
  const [draft, setDraft] = useState<FilterValues>({ ...defaults });
  const [moreToggled, setMoreToggled] = useState(false);
  const canReset = sysFiltersActive(draft, defaults);
  const extraOn = moreFields.some((field) => {
    const cur = String(filters[field.key] ?? "");
    const base = String(defaults[field.key] ?? "全部");
    return field.type === "select" ? cur !== base : cur.trim() !== "";
  });
  const moreOpen = moreToggled || extraOn;

  function apply() {
    const next: FilterValues = {};
    allFields.forEach((field) => {
      const raw = draft[field.key] ?? "";
      next[field.key] = field.type === "select" ? raw : raw.trim().toLowerCase();
    });
    onApply(next);
  }

  function reset() {
    setDraft({ ...defaults });
    setMoreToggled(false);
    onApply({ ...defaults });
  }

  const renderFields = (fields: SysFilterField[]) =>
    fields.map((field) => (
      <SysFilterControl
        key={field.key}
        field={field}
        value={draft[field.key] ?? ""}
        onChange={(value) => setDraft((prev) => ({ ...prev, [field.key]: value }))}
        onEnter={apply}
      />
    ));

  return (
    <div className="camera-toolbar-stack">
      <div className="filter-row alert-toolbar archive-toolbar camera-toolbar camera-toolbar-search sys-list-toolbar">
        {renderFields(mainFields)}
        <div className="camera-toolbar-actions">
          <button type="button" className="btn btn-primary alert-q-submit" data-sys-search onClick={apply}>搜索</button>
          <button type="button" className="btn btn-ghost alert-q-reset" data-sys-reset disabled={!canReset} onClick={reset}>重置</button>
          {moreFields.length ? (
            <button
              type="button"
              className="btn btn-ghost"
              data-sys-more
              aria-expanded={moreOpen}
              onClick={() => setMoreToggled(!moreOpen)}
            >
              {moreOpen ? "收起" : "更多条件"}
            </button>
          ) : null}
          {extraActions}
          {addLabel && onAdd ? (
            <button type="button" className="btn btn-primary" data-add onClick={onAdd}>{addLabel}</button>
          ) : null}
        </div>
      </div>
      {moreFields.length ? (
        <div className="filter-row alert-toolbar archive-toolbar camera-toolbar camera-toolbar-more" hidden={!moreOpen}>
          {renderFields(moreFields)}
        </div>
      ) : null}
    </div>
  );
}
