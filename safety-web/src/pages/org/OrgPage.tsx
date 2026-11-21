import { useEffect, useState, type CSSProperties } from "react";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { SysFilterStack } from "@/components/common/SysFilterStack";
import { SysTableActions } from "@/components/common/SysTableActions";
import type { FilterValues, SysFilterField } from "@/components/common/SysListToolbar";
import { useSafetyData } from "@/hooks/useSafetyData";
import { sysOrgDisplayCode, sysTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SysOrg } from "@/types/safety";

const SYS_ORG_KINDS = ["企业", "分厂", "职能部门", "岗位"];
const DEFAULTS: FilterValues = { name: "", code: "", kind: "全部", status: "全部" };
const MAIN_FIELDS: SysFilterField[] = [
  { key: "name", label: "名称", name: "org-name" },
  { key: "code", label: "组织编码", name: "org-code" },
];
const MORE_FIELDS: SysFilterField[] = [
  { key: "kind", label: "组织类型", name: "org-kind", type: "select", options: ["全部", ...SYS_ORG_KINDS] },
  { key: "status", label: "状态", name: "org-status", type: "select", options: ["全部", "启用", "停用"] },
];

interface OrgForm {
  name: string;
  kind: string;
  parent: string;
  duty: string;
  sync: string;
  note: string;
}

interface TreeRow {
  org: SysOrg;
  depth: number;
  hasChildren: boolean;
}

function buildTreeRows(orgs: SysOrg[], collapsed: Set<string>): TreeRow[] {
  const names = new Set(orgs.map((row) => row.name));
  const roots = orgs.filter((row) => row.parent === "—" || !names.has(row.parent || ""));
  const rows: TreeRow[] = [];
  function walk(org: SysOrg, depth: number) {
    const children = orgs.filter((row) => row.parent === org.name);
    const hasChildren = children.length > 0;
    rows.push({ org, depth, hasChildren });
    if (hasChildren && !collapsed.has(org.id)) children.forEach((child) => walk(child, depth + 1));
  }
  roots.forEach((root) => walk(root, 0));
  return rows;
}

function formFromOrg(org: SysOrg): OrgForm {
  return {
    name: org.name,
    kind: org.kind || SYS_ORG_KINDS[0],
    parent: org.parent || "—",
    duty: org.duty || "",
    sync: org.sync || "",
    note: org.note || "",
  };
}

/** t8/org 组织管理 —— 对应 app.js renderSysIamPage(kind="org") */
export function OrgPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const orgs = (data?.sysOrgs ?? []) as SysOrg[];
  const [filters, setFilters] = useState<FilterValues>({ ...DEFAULTS });
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<{ mode: "view" | "edit"; id: string } | null>(null);
  const [form, setForm] = useState<OrgForm | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const flatMode = !!(filters.name || filters.code || (filters.kind && filters.kind !== "全部") || (filters.status && filters.status !== "全部"));
  const filtered = orgs.filter((org) => {
    if (filters.kind && filters.kind !== "全部" && org.kind !== filters.kind) return false;
    if (filters.status && filters.status !== "全部" && (org.status || "启用") !== filters.status) return false;
    if (filters.name && !`${org.name} ${org.abbr || ""}`.toLowerCase().includes(filters.name)) return false;
    if (filters.code) {
      const hay = `${sysOrgDisplayCode(org, orgs)} ${org.id || ""}`.toLowerCase();
      if (!hay.includes(filters.code)) return false;
    }
    return true;
  });
  const treeRows = buildTreeRows(orgs, collapsed);
  const modalOrg = modal ? orgs.find((row) => row.id === modal.id) ?? null : null;

  function openView(id: string) {
    setModal({ mode: "view", id });
    setForm(null);
    setError("");
  }

  function openEdit(id: string) {
    const target = orgs.find((row) => row.id === id);
    if (!target) return;
    setForm(formFromOrg(target));
    setError("");
    setModal({ mode: "edit", id });
  }

  function closeModal() {
    setModal(null);
    setForm(null);
    setError("");
  }

  function saveOrg() {
    if (!form || !modal) return false;
    if (!form.name.trim()) {
      setError("请填写组织名称。");
      return false;
    }
    commit((next: SafetyData) => {
      const org = (next.sysOrgs ?? []).find((row) => row.id === modal.id);
      if (!org) return;
      org.name = form.name.trim();
      org.kind = form.kind;
      org.parent = form.parent;
      org.duty = form.duty;
      org.sync = form.sync;
      org.note = form.note;
    });
    closeModal();
    return true;
  }

  function addOrg() {
    const fresh: SysOrg = {
      id: `o-${Date.now()}`,
      name: "新组织",
      parent: "迪兹瓦铜钴矿",
      kind: "分厂",
      duty: "",
      sync: "本地",
      note: "",
      status: "启用",
    };
    commit((next) => {
      next.sysOrgs = next.sysOrgs ?? [];
      next.sysOrgs.push(fresh);
    });
    setFocus(fresh.id);
    setForm(formFromOrg(fresh));
    setError("");
    setModal({ mode: "edit", id: fresh.id });
  }

  function deleteOrg(id: string) {
    const target = orgs.find((row) => row.id === id);
    if (!target || !window.confirm(`确定删除组织「${target.name}」？`)) return;
    commit((next) => {
      next.sysOrgs = (next.sysOrgs ?? []).filter((row) => row.id !== id);
    });
    if (focus === id) setFocus("");
  }

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const actions = (org: SysOrg) => (
    <SysTableActions
      onView={() => openView(org.id)}
      onEdit={() => openEdit(org.id)}
      onDelete={() => deleteOrg(org.id)}
    />
  );

  return (
    <main className="main" id="main">
      <div className="sys-stack">
        <SysFilterStack
          mainFields={MAIN_FIELDS}
          moreFields={MORE_FIELDS}
          defaults={DEFAULTS}
          filters={filters}
          onApply={(next) => { setFilters(next); setFocus(""); }}
          addLabel="新建"
          onAdd={addOrg}
        />
        {!ready ? <p className="meta">数据加载中…</p> : flatMode ? (
          filtered.length ? (
            <div className="table-wrap sys-tree-table">
              <table>
                <thead><tr><th>组织编码</th><th>组织名称</th><th>组织简称</th><th>组织类型</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  {filtered.map((org) => (
                    <tr key={org.id} className={org.id === focus ? "is-on" : ""} data-id={org.id} onClick={() => setFocus(org.id)}>
                      <td className="meta">{sysOrgDisplayCode(org, orgs)}</td>
                      <td>{org.name}</td>
                      <td>{org.abbr || org.name}</td>
                      <td>{org.kind || "—"}</td>
                      <td>{org.status || "启用"}</td>
                      {actions(org)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="table-wrap"><p className="meta" style={{ padding: 16 }}>没有组织。</p></div>
        ) : treeRows.length ? (
          <div className="table-wrap sys-tree-table">
            <table>
              <thead><tr><th className="tree-col" /><th>组织编码</th><th>组织名称</th><th>组织简称</th><th>组织类型</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                {treeRows.map(({ org, depth, hasChildren }) => (
                  <tr key={org.id} className={org.id === focus ? "is-on" : ""} data-id={org.id} onClick={() => setFocus(org.id)}>
                    <td className="tree-cell">
                      <span className="tree-indent" style={{ "--tree-depth": depth } as CSSProperties}>
                        {hasChildren ? (
                          <button
                            type="button"
                            className="tree-toggle"
                            data-toggle={org.id}
                            aria-label={collapsed.has(org.id) ? "展开" : "收起"}
                            onClick={(event) => { event.stopPropagation(); toggleCollapse(org.id); }}
                          >
                            {collapsed.has(org.id) ? "+" : "−"}
                          </button>
                        ) : <span className="tree-leaf" aria-hidden="true" />}
                      </span>
                    </td>
                    <td className="meta">{sysOrgDisplayCode(org, orgs)}</td>
                    <td>{org.name}</td>
                    <td>{org.abbr || org.name}</td>
                    <td>{org.kind || "—"}</td>
                    <td>{org.status || "启用"}</td>
                    {actions(org)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="table-wrap"><p className="meta" style={{ padding: 16 }}>没有组织。</p></div>}
      </div>

      {modal?.mode === "view" && modalOrg ? (
        <Modal title={`查看组织 · ${modalOrg.name}`} okLabel="关闭" wide dismissOnly onClose={closeModal}>
          <AlertFacts>
            <Fact label="组织编码">{sysOrgDisplayCode(modalOrg, orgs)}</Fact>
            <Fact label="名称">{modalOrg.name}</Fact>
            <Fact label="类型">{modalOrg.kind || "—"}</Fact>
            <Fact label="上级">{modalOrg.parent || "—"}</Fact>
            <Fact label="状态"><span className={`dot ${sysTone(modalOrg.status || "启用")}`}>{modalOrg.status || "启用"}</span></Fact>
            <Fact label="职责" wide>{modalOrg.duty || "—"}</Fact>
            <Fact label="同步来源">{modalOrg.sync || "—"}</Fact>
            <Fact label="说明" wide>{modalOrg.note || "—"}</Fact>
          </AlertFacts>
        </Modal>
      ) : null}

      {modal?.mode === "edit" && modalOrg && form ? (
        <Modal
          title={`编辑组织 · ${modalOrg.name}`}
          okLabel="保存"
          wide
          error={error}
          onClose={closeModal}
          onConfirm={saveOrg}
        >
          <div className="form-fields">
            <label>名称<input className="field" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>类型
              <select className="field" name="kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {SYS_ORG_KINDS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>上级
              <select className="field" name="parent" value={form.parent} onChange={(e) => setForm({ ...form, parent: e.target.value })}>
                {["—", ...orgs.map((row) => row.name).filter((name) => name !== modalOrg.name)].map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>职责<input className="field" name="duty" value={form.duty} onChange={(e) => setForm({ ...form, duty: e.target.value })} /></label>
            <label>同步来源<input className="field" name="sync" value={form.sync} onChange={(e) => setForm({ ...form, sync: e.target.value })} /></label>
            <label className="span-2">说明<textarea className="field" name="note" rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
