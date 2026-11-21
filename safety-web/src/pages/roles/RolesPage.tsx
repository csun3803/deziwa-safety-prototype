import { useEffect, useState } from "react";
import { CheckGroup, ConfigTags } from "@/components/common/CheckGroup";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { useSafetyData } from "@/hooks/useSafetyData";
import { SAFETY_TABS } from "@/lib/navigation";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SysRole } from "@/types/safety";

const SYS_MENUS = SAFETY_TABS.map((tab) => tab.name);
const SYS_ACTIONS = ["查看", "签收", "核查", "转派", "关闭", "真警误报", "现场处置", "配置规则", "系统配置"];
const SYS_OBJECTS = ["告警", "识别结果", "摄像头", "围栏", "人员", "作业票"];
const SYS_SCOPES = ["本岗位", "本分厂", "本组织", "全厂"];

interface RoleForm {
  name: string;
  scope: string;
  desc: string;
  menus: string[];
  actions: string[];
  objects: string[];
}

function formFromRole(role: SysRole): RoleForm {
  return {
    name: role.name,
    scope: role.scope || "本分厂",
    desc: role.desc || "",
    menus: [...(role.menus || [])],
    actions: [...(role.actions || [])],
    objects: [...(role.objects || [])],
  };
}

/** t8/roles 角色权限 —— 对应 app.js renderSysIamPage(kind="roles") */
export function RolesPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const roles = (data?.sysRoles ?? []) as SysRole[];
  const users = data?.sysUsers ?? [];
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<RoleForm | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const activeId = focus && roles.some((row) => row.id === focus) ? focus : roles[0]?.id ?? null;
  const item = roles.find((row) => row.id === activeId) ?? null;

  function startEdit() {
    if (!item) return;
    setForm(formFromRole(item));
    setError("");
    setEditing(true);
  }

  function addRole() {
    const fresh: SysRole = {
      id: `r-${Date.now()}`,
      name: "新角色",
      scope: "本分厂",
      desc: "",
      menus: ["告警中心"],
      actions: ["查看"],
      objects: ["告警"],
    };
    commit((next: SafetyData) => {
      next.sysRoles = next.sysRoles ?? [];
      next.sysRoles.push(fresh);
    });
    setFocus(fresh.id);
    setForm(formFromRole(fresh));
    setError("");
    setEditing(true);
  }

  function saveRole() {
    if (!form || !item) return;
    if (!form.name.trim()) {
      setError("请填写角色名称。");
      return false;
    }
    commit((next) => {
      const role = (next.sysRoles ?? []).find((row) => row.id === item.id);
      if (!role) return;
      role.name = form.name.trim();
      role.scope = form.scope;
      role.desc = form.desc;
      role.menus = form.menus;
      role.actions = form.actions;
      role.objects = form.objects;
    });
    setEditing(false);
    setForm(null);
    setError("");
    return true;
  }

  function deleteRole() {
    if (!item) return;
    if (!window.confirm(`确定删除角色「${item.name}」？`)) return;
    commit((next) => {
      next.sysRoles = (next.sysRoles ?? []).filter((row) => row.id !== item.id);
    });
    setFocus("");
    setEditing(false);
    setForm(null);
  }

  return (
    <main className="main" id="main">
      <div className="alert-layout">
        <aside className="alert-list-panel config-list-panel">
          <div className="sys-panel-head">
            <span className="sys-panel-title">角色</span>
            <button type="button" className="btn btn-sm btn-primary" data-add onClick={addRole}>新增</button>
          </div>
          <div className="sys-panel-body">
            {!ready ? <p className="meta">数据加载中…</p> : roles.length ? (
              roles.map((row) => {
                const used = users.filter((user) => user.role === row.name).length;
                const menus = (row.menus || []).length;
                return (
                  <button
                    key={row.id}
                    type="button"
                    className={`alert-card${row.id === activeId ? " is-on" : ""}`}
                    data-id={row.id}
                    onClick={() => { setFocus(row.id); setEditing(false); setForm(null); }}
                  >
                    <div className="row"><strong>{row.name}</strong><span className="meta">{row.scope || "—"}</span></div>
                    <p className="meta">{menus} 个菜单 · {used} 人</p>
                  </button>
                );
              })
            ) : <p className="meta">暂无角色。</p>}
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
                    {editing && form ? (
                      <>
                        <button type="button" className="btn" data-role-cancel onClick={() => { setEditing(false); setForm(null); setError(""); }}>取消</button>
                        <button type="button" className="btn btn-primary" data-role-save onClick={saveRole}>保存</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="btn" data-del-role onClick={deleteRole}>删除</button>
                        <button type="button" className="btn btn-primary" data-role-edit onClick={startEdit}>编辑</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="white-card sys-role-form">
                {editing && form ? (
                  <>
                    <div className="form-fields">
                      <label>名称<input className="field" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                      <label>数据范围
                        <select className="field" name="scope" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                          {SYS_SCOPES.map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </label>
                      <label className="span-2">说明<textarea className="field" name="desc" rows={2} value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} /></label>
                    </div>
                    <p className="work-form-legend">菜单</p>
                    <CheckGroup name="menus" options={SYS_MENUS} value={form.menus} onChange={(menus) => setForm({ ...form, menus })} />
                    <p className="work-form-legend">操作</p>
                    <CheckGroup name="actions" options={SYS_ACTIONS} value={form.actions} onChange={(actions) => setForm({ ...form, actions })} />
                    <p className="work-form-legend">对象引用</p>
                    <CheckGroup name="objects" options={SYS_OBJECTS} value={form.objects} onChange={(objects) => setForm({ ...form, objects })} />
                    {error ? <p className="modal-err" style={{ display: "block" }}>{error}</p> : null}
                  </>
                ) : (
                  <>
                    <AlertFacts>
                      <Fact label="数据范围">{item.scope || "—"}</Fact>
                      <Fact label="说明" wide>{item.desc || "—"}</Fact>
                    </AlertFacts>
                    <p className="work-form-legend">菜单</p>
                    <ConfigTags names={item.menus} />
                    <p className="work-form-legend">操作</p>
                    <ConfigTags names={item.actions} />
                    <p className="work-form-legend">对象引用</p>
                    <ConfigTags names={item.objects} />
                  </>
                )}
              </div>
            </>
          ) : <p className="meta">请新增一个角色。</p>}
        </section>
      </div>
    </main>
  );
}
