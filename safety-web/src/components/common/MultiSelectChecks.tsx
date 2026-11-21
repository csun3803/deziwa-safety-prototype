import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Option {
  value: string;
  label: string;
}

interface Props {
  value: string[];
  options: Option[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  notFound?: string;
  /** 与原版 mountWorkPeopleSelect 的宿主 id 一致（如 wo-worker-select） */
  id?: string;
}

interface MenuPos {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
}

/**
 * 替代 app.js mountWorkPeopleSelect（antd Select multiple）。
 * 已选项嵌在输入框内；点框展开列表。
 */
export function MultiSelectChecks({ value, options, onChange, placeholder = "搜索并选择", notFound = "无匹配项", id }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = new Set(value);
  const rows = options.filter((row) => !query || row.label.toLowerCase().includes(query.toLowerCase()));

  function placeMenu() {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 196 && rect.top > spaceBelow;
    setPos(openUp
      ? { left: rect.left, width: rect.width, bottom: window.innerHeight - rect.top + 4 }
      : { left: rect.left, width: rect.width, top: rect.bottom + 4 });
  }

  function close() {
    setOpen(false);
    setQuery("");
    setPos(null);
  }

  function openMenu() {
    setOpen(true);
    placeMenu();
    inputRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    placeMenu();
    function onDoc(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close();
    }
    function onReposition() { placeMenu(); }
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("resize", onReposition);
    document.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("resize", onReposition);
      document.removeEventListener("scroll", onReposition, true);
    };
  }, [open, value]);

  function setValues(next: Set<string>) {
    onChange(options.filter((row) => next.has(row.value)).map((row) => row.value));
  }

  function toggle(optionValue: string) {
    const next = new Set(selected);
    if (next.has(optionValue)) next.delete(optionValue);
    else next.add(optionValue);
    setValues(next);
  }

  function remove(optionValue: string) {
    const next = new Set(selected);
    next.delete(optionValue);
    setValues(next);
  }

  function chipLabel(optionValue: string) {
    return options.find((row) => row.value === optionValue)?.label || optionValue;
  }

  return (
    <div id={id} ref={rootRef} className={`wo-people-select${open ? " is-open" : ""}`}>
      <div
        className={`wo-people-box field${open ? " is-open" : ""}`}
        onMouseDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          event.preventDefault();
          openMenu();
        }}
      >
        {value.map((v) => (
          <span className="wo-people-chip" key={v}>
            {chipLabel(v)}
            <button
              type="button"
              className="wo-people-chip-x"
              aria-label={`移除 ${chipLabel(v)}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                remove(v);
              }}
            >×</button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="wo-people-search"
          type="search"
          value={query}
          placeholder={value.length ? "" : placeholder}
          autoComplete="off"
          aria-expanded={open}
          aria-haspopup="listbox"
          onFocus={() => openMenu()}
          onChange={(event) => {
            setQuery(event.target.value);
            openMenu();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
              event.currentTarget.blur();
            }
            if (event.key === "Backspace" && !query && value.length) {
              event.preventDefault();
              remove(value[value.length - 1]);
            }
          }}
        />
      </div>
      {open && pos ? createPortal(
        <div
          ref={menuRef}
          className="wo-people-menu"
          role="listbox"
          style={{
            position: "fixed",
            left: pos.left,
            width: pos.width,
            top: pos.top,
            bottom: pos.bottom,
          }}
        >
          {rows.length ? rows.map((row) => (
            <label key={row.value} className="wo-people-option">
              <input type="checkbox" checked={selected.has(row.value)} onChange={() => toggle(row.value)} />
              <span>{row.label}</span>
            </label>
          )) : <span className="meta wo-people-empty">{notFound}</span>}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
