import { useEffect, useState, type ReactNode } from "react";
import { archiveExtraFiltersOn, archiveFiltersActive, type ArchiveFilters } from "@/lib/archive";

export interface ArchiveField {
  key: string;
  label: string;
  type?: "text" | "select";
  options?: Array<{ value: string; label: string }>;
  extraClass?: string;
  placeholder?: string;
}

interface Props {
  mainFields: ArchiveField[];
  moreFields: ArchiveField[];
  defaults: ArchiveFilters;
  filters: ArchiveFilters;
  onApply: (filters: ArchiveFilters) => void;
  extraActions?: ReactNode;
  leading?: ReactNode;
}

/**
 * app.js archiveFilterStackHtml + labeledArchiveSearch / labeledArchiveSelect 的 React 版，
 * 供事件 / 告警 / 工单三个档案页共用。
 */
export function ArchiveFilterStack({ mainFields, moreFields, defaults, filters, onApply, extraActions, leading }: Props) {
  const [draft, setDraft] = useState<ArchiveFilters>({ ...filters });
  const [moreToggled, setMoreToggled] = useState(false);

  useEffect(() => {
    setDraft({ ...filters });
  }, [filters]);
  const selectKeys = [...mainFields, ...moreFields].filter((f) => f.type === "select").map((f) => f.key);
  const canReset = archiveFiltersActive(draft, defaults, selectKeys);
  const extraOn = archiveExtraFiltersOn(filters, moreFields.map((f) => f.key), defaults);
  const moreOpen = moreToggled || extraOn;

  function apply() {
    const next: ArchiveFilters = {};
    [...mainFields, ...moreFields].forEach((field) => {
      next[field.key] = String(draft[field.key] ?? "").trim();
    });
    onApply(next);
  }

  function reset() {
    setDraft({ ...defaults });
    setMoreToggled(false);
    onApply({ ...defaults });
  }

  const renderField = (field: ArchiveField) => (
    <label key={field.key} className={`cam-field-label${field.extraClass ? ` ${field.extraClass}` : ""}`}>
      <span className="cam-field-label-name">{field.label}</span>
      {field.type === "select" ? (
        <select
          className="field alert-q-field"
          name={field.key}
          value={draft[field.key] ?? ""}
          onChange={(event) => setDraft((prev) => ({ ...prev, [field.key]: event.target.value }))}
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      ) : (
        <input
          type="search"
          className="field alert-q-field"
          name={field.key}
          value={draft[field.key] ?? ""}
          placeholder={field.placeholder ?? ""}
          autoComplete="off"
          onChange={(event) => setDraft((prev) => ({ ...prev, [field.key]: event.target.value }))}
          onKeyDown={(event) => { if (event.key === "Enter") apply(); }}
        />
      )}
    </label>
  );

  return (
    <div className="camera-toolbar-stack">
      <div className="filter-row alert-toolbar archive-toolbar">
        {leading ? (
          <>
            <div className="workbench-switch-slot">{leading}</div>
            <span className="alert-toolbar-sep" aria-hidden="true" />
          </>
        ) : null}
        {mainFields.map(renderField)}
        <div className="camera-toolbar-actions">
          <button type="button" className="btn btn-primary alert-q-submit" data-search onClick={apply}>查询</button>
          <button type="button" className="btn btn-ghost alert-q-reset" data-reset disabled={!canReset} onClick={reset}>重置</button>
          <button
            type="button"
            className="btn btn-ghost"
            data-archive-more
            aria-expanded={moreOpen}
            onClick={() => setMoreToggled(!moreOpen)}
          >
            {moreOpen ? "收起" : "更多条件"}
          </button>
          {extraActions}
        </div>
      </div>
      <div className="filter-row alert-toolbar archive-toolbar camera-toolbar-more" hidden={!moreOpen}>
        {moreFields.map(renderField)}
      </div>
    </div>
  );
}
