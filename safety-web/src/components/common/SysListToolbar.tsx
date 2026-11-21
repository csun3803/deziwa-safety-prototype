import { useState, type ReactNode } from "react";

export interface SysFilterField {
  key: string;
  label: string;
  name: string;
  type?: "select" | "text";
  options?: string[];
}

export type FilterValues = Record<string, string>;

/** 单个筛选字段（与 app.js sysFilterFieldText / sysFilterFieldSelect 同构） */
export function SysFilterControl({
  field,
  value,
  onChange,
  onEnter,
}: {
  field: SysFilterField;
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) {
  return field.type === "select" ? (
    <label className="cam-field-label">
      <span className="cam-field-label-name">{field.label}</span>
      <select
        className="field alert-q-field cam-filter-sel"
        name={field.name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  ) : (
    <label className="cam-field-label">
      <span className="cam-field-label-name">{field.label}</span>
      <input
        type="search"
        className="field alert-q-field"
        name={field.name}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onEnter?.();
        }}
      />
    </label>
  );
}

interface Props {
  fields: SysFilterField[];
  defaults: FilterValues;
  onApply: (filters: FilterValues) => void;
  extraActions?: ReactNode;
}

/**
 * 系统管理各列表页共用的筛选工具条。
 * 对应 app.js 的 sysListFilterToolbar + bindSysListFilterToolbar，
 * 但用受控 state 取代 DOM 读取与事件委托。
 */
export function SysListToolbar({ fields, defaults, onApply, extraActions }: Props) {
  const [draft, setDraft] = useState<FilterValues>({ ...defaults });
  const resetOff = fields.every((field) => (draft[field.key] || "") === (defaults[field.key] || ""));

  function normalize(): FilterValues {
    const next: FilterValues = {};
    fields.forEach((field) => {
      const raw = draft[field.key] ?? "";
      next[field.key] = field.type === "select" ? raw : raw.trim().toLowerCase();
    });
    return next;
  }

  function apply() {
    onApply(normalize());
  }

  function reset() {
    setDraft({ ...defaults });
    onApply({ ...defaults });
  }

  return (
    <div className="filter-row alert-toolbar camera-toolbar camera-toolbar-search sys-list-toolbar">
      {fields.map((field) => (
        <SysFilterControl
          key={field.key}
          field={field}
          value={draft[field.key] ?? ""}
          onChange={(value) => setDraft((prev) => ({ ...prev, [field.key]: value }))}
          onEnter={apply}
        />
      ))}
      <div className="camera-toolbar-actions">
        <button type="button" className="btn btn-primary alert-q-submit" data-sys-search onClick={apply}>搜索</button>
        <button type="button" className="btn btn-ghost alert-q-reset" data-sys-reset disabled={resetOff} onClick={reset}>重置</button>
        {extraActions}
      </div>
    </div>
  );
}
