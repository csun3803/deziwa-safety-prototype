import { useEffect, useRef, useState } from "react";

interface Option {
  value: string;
  label: string;
}

interface Props {
  value: string[];
  options: Option[];
  onChange: (next: string[]) => void;
  /** 选中项以标签形式回填到输入框内，空值时展示的占位文案 */
  placeholder?: string;
  notFound?: string;
  id?: string;
  className?: string;
}

/**
 * 标签式多选输入框：选中项以 chip 形式进入输入框，输入文字过滤候选项。
 * 用于场景浮层（深色画布）内，配色走 --canvas-* 变量；
 * 样式内联，避免修改会被同步脚本覆盖的 public/css/app.css。
 */
export function TagMultiSelect({
  value,
  options,
  onChange,
  placeholder = "请选择",
  notFound = "无匹配项",
  id,
  className = "",
}: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selected = value.map((id) => options.find((row) => row.value === id) || { value: id, label: id });
  const rows = options.filter(
    (row) => !value.includes(row.value) && (!query || row.label.toLowerCase().includes(query.toLowerCase())),
  );

  function add(optionValue: string) {
    onChange([...value, optionValue]);
    setQuery("");
    inputRef.current?.focus();
  }

  function remove(optionValue: string) {
    onChange(value.filter((id) => id !== optionValue));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !query && value.length) {
      event.preventDefault();
      remove(value[value.length - 1]);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const first = rows[0];
      if (open && first) add(first.value);
      else setOpen((prev) => !prev);
    }
  }

  return (
    <div
      ref={wrapRef}
      id={id}
      className={`tag-multi-select ${className}`.trim()}
      style={{
        position: "relative",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 4,
        minHeight: 34,
        padding: "2px 6px",
        border: `1px solid ${open ? "var(--ring, var(--canvas-line))" : "var(--canvas-line)"}`,
        borderRadius: "var(--radius-md, 6px)",
        background: "oklch(1 0 0 / 0.08)",
        color: "var(--canvas-text)",
        cursor: "text",
      }}
      onClick={() => {
        setOpen(true);
        inputRef.current?.focus();
      }}
    >
      {selected.map((row) => (
        <span
          key={row.value}
          data-tag-value={row.value}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            height: 22,
            padding: "0 4px 0 6px",
            border: "1px solid var(--canvas-line)",
            borderRadius: 2,
            background: "oklch(1 0 0 / 0.14)",
            color: "var(--canvas-text)",
            fontSize: 12,
            lineHeight: 1,
            whiteSpace: "nowrap",
          }}
        >
          {row.label}
          <button
            type="button"
            data-tag-remove={row.value}
            aria-label={`移除 ${row.label}`}
            style={{
              border: "none",
              background: "transparent",
              color: "inherit",
              opacity: 0.65,
              padding: 0,
              width: 14,
              height: 14,
              lineHeight: 1,
              fontSize: 12,
              cursor: "pointer",
            }}
            onMouseEnter={(event) => { event.currentTarget.style.opacity = "1"; }}
            onMouseLeave={(event) => { event.currentTarget.style.opacity = "0.65"; }}
            onClick={(event) => {
              event.stopPropagation();
              remove(row.value);
            }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        className="field tag-multi-input"
        type="text"
        value={query}
        placeholder={selected.length ? "" : placeholder}
        aria-label={placeholder}
        style={{
          flex: "1 1 60px",
          minWidth: 60,
          width: "auto",
          border: "none",
          background: "transparent",
          boxShadow: "none",
          color: "var(--canvas-text)",
          font: "inherit",
          fontSize: 12,
          padding: "2px 0",
          outline: "none",
        }}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <div
          data-tag-options
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 40,
            maxHeight: 216,
            overflowY: "auto",
            padding: 4,
            border: "1px solid var(--canvas-line)",
            borderRadius: "var(--radius-md, 6px)",
            background: "oklch(0.24 0.03 255 / 0.98)",
            boxShadow: "0 12px 28px rgba(0, 0, 0, 0.32)",
          }}
        >
          {rows.length ? rows.map((row) => (
            <button
              key={row.value}
              type="button"
              data-tag-option={row.value}
              onMouseEnter={() => setHovered(row.value)}
              onMouseLeave={() => setHovered(null)}
              onClick={(event) => {
                event.stopPropagation();
                add(row.value);
              }}
              style={{
                display: "block",
                width: "100%",
                padding: "6px 8px",
                border: "none",
                borderRadius: 4,
                background: hovered === row.value ? "oklch(1 0 0 / 0.1)" : "transparent",
                color: "var(--canvas-text)",
                font: "inherit",
                fontSize: 12,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              {row.label}
            </button>
          )) : (
            <span className="meta" style={{ display: "block", padding: "6px 8px", color: "var(--canvas-muted)" }}>
              {options.length === value.length ? "已全部选择" : notFound}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
