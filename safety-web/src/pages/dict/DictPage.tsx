import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSafetyData } from "@/hooks/useSafetyData";
import { sysTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";

/**
 * t8/dict 字典管理 —— 首个完全 React 化的业务页面。
 * 结构与 class 名保持与 app.js renderSysDictPage 一致，直接复用 app.css；
 * 交互改为 state + commit，不再走 innerHTML 全量重绘。
 */
export function DictPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({ value: "", label: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const dicts = data?.sysDicts ?? [];
  const activeId = focus && dicts.some((row) => row.id === focus) ? focus : (dicts[0]?.id ?? null);
  const item = dicts.find((row) => row.id === activeId) ?? null;
  const items = item?.items ?? [];

  function closeDialog() {
    setDialogOpen(false);
    setForm({ value: "", label: "" });
    setError("");
  }

  function toggleItem(index: number) {
    if (!item) return;
    commit((draft) => {
      const dict = draft.sysDicts.find((row) => row.id === item.id);
      const row = dict?.items?.[index];
      if (row) row.enabled = !row.enabled;
    });
  }

  function addItem() {
    if (!item) return;
    const value = form.value.trim();
    const label = form.label.trim() || value;
    if (!value) {
      setError("请填写取值。");
      return;
    }
    commit((draft) => {
      const dict = draft.sysDicts.find((row) => row.id === item.id);
      if (!dict) return;
      dict.items = dict.items ?? [];
      dict.items.push({ value, label, enabled: true });
    });
    closeDialog();
  }

  const dialog = dialogOpen && item
    ? createPortal(
        <div
          className="modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div className="modal is-wide" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <header className="modal-head">
              <h3 id="modal-title">新增字典项 · {item.name}</h3>
            </header>
            <div className="modal-body">
              <div className="form-fields">
                <label>
                  取值
                  <input
                    className="field"
                    name="value"
                    placeholder="编码或枚举值"
                    value={form.value}
                    onChange={(event) => setForm((prev) => ({ ...prev, value: event.target.value }))}
                  />
                </label>
                <label>
                  显示名
                  <input
                    className="field"
                    name="label"
                    placeholder="界面显示"
                    value={form.label}
                    onChange={(event) => setForm((prev) => ({ ...prev, label: event.target.value }))}
                  />
                </label>
              </div>
            </div>
            <p className="modal-err" id="modal-err" hidden={!error}>{error}</p>
            <footer className="modal-foot">
              <button type="button" className="btn" onClick={closeDialog}>取消</button>
              <button type="button" className="btn btn-primary" onClick={addItem}>保存</button>
            </footer>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <main className="main" id="main">
      <div className="alert-layout">
        <aside className="alert-list-panel config-list-panel">
          <div className="sys-panel-head">
            <span className="sys-panel-title">字典</span>
          </div>
          <div className="sys-panel-body">
            {!ready ? (
              <p className="meta">数据加载中…</p>
            ) : dicts.length ? (
              dicts.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className={`alert-card${row.id === activeId ? " is-on" : ""}`}
                  data-id={row.id}
                  onClick={() => setFocus(row.id)}
                >
                  <div className="row"><strong>{row.name}</strong></div>
                  <p className="meta">{row.code || "—"} · {(row.items || []).length} 项</p>
                </button>
              ))
            ) : (
              <p className="meta">暂无字典。</p>
            )}
          </div>
        </aside>
        <section className="alert-detail">
          {item ? (
            <>
              <div className="detail-head">
                <div className="detail-head-main">
                  <div className="work-order-title-row"><h2>{item.name}</h2></div>
                </div>
                <div className="detail-head-side">
                  <div className="work-order-actions" role="toolbar">
                    <button type="button" className="btn btn-primary" onClick={() => setDialogOpen(true)}>新增</button>
                  </div>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>取值</th><th>显示名</th><th>状态</th><th>操作</th></tr>
                  </thead>
                  <tbody>
                    {items.length ? (
                      items.map((row, index) => (
                        <tr key={`${row.value}-${index}`}>
                          <td className="mono">{row.value}</td>
                          <td>{row.label}</td>
                          <td><span className={`dot ${sysTone(row.enabled ? "启用" : "停用")}`}>{row.enabled ? "启用" : "停用"}</span></td>
                          <td className="table-actions">
                            <button type="button" className="btn btn-sm" onClick={() => toggleItem(index)}>
                              {row.enabled ? "停用" : "启用"}
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={4} className="meta">未配置字典项</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="meta">请选择一个字典。</p>
          )}
        </section>
      </div>
      {dialog}
    </main>
  );
}
