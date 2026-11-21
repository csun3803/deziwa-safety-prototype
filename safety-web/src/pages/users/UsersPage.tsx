import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { SysFilterStack } from "@/components/common/SysFilterStack";
import { SysPager } from "@/components/common/SysPager";
import { SysTableActions } from "@/components/common/SysTableActions";
import type { FilterValues, SysFilterField } from "@/components/common/SysListToolbar";
import { useSafetyData } from "@/hooks/useSafetyData";
import { sysTone } from "@/lib/format";
import type { PageProps } from "@/pages/registry";
import type { SafetyData, SysUser } from "@/types/safety";

const PAGE_SIZE = 20;
const SYS_USER_STATUS = ["启用", "停用", "临时"];
const DEFAULTS: FilterValues = { name: "", account: "", org: "全部", role: "全部", plant: "全部", status: "全部" };

interface UserForm {
  name: string;
  account: string;
  org: string;
  role: string;
  plant: string;
  status: string;
  source: string;
  mobile: string;
  shift: string;
  employeeId: string;
}

function formFromUser(user: SysUser, fallbackEmpId: string): UserForm {
  return {
    name: user.name,
    account: user.account,
    org: user.org || "",
    role: user.role || "",
    plant: user.plant || "",
    status: user.status || SYS_USER_STATUS[0],
    source: user.source || "",
    mobile: user.mobile || "",
    shift: user.shift || "",
    employeeId: user.employeeId || fallbackEmpId,
  };
}

/** t8/users 用户管理 —— 对应 app.js renderSysIamPage(kind="users") */
export function UsersPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const users = (data?.sysUsers ?? []) as SysUser[];
  const orgs = data?.sysOrgs ?? [];
  const roles = data?.sysRoles ?? [];
  const employees = data?.employees ?? [];
  const plants = data?.plants ?? [];

  const [filters, setFilters] = useState<FilterValues>({ ...DEFAULTS });
  const [page, setPage] = useState(1);
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [modal, setModal] = useState<{ mode: "view" | "edit"; id: string } | null>(null);
  const [form, setForm] = useState<UserForm | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const orgNames = ["全部", ...[...new Set(orgs.map((row) => row.name).filter(Boolean))].sort()];
  const roleNames = ["全部", ...roles.map((row) => row.name).filter(Boolean)];
  const plantNames = ["全部", ...plants.filter((row) => row.id !== "all").map((row) => row.name), "全厂"];
  const MAIN_FIELDS: SysFilterField[] = [
    { key: "name", label: "姓名", name: "user-name" },
    { key: "account", label: "账号", name: "user-account" },
    { key: "org", label: "组织", name: "user-org", type: "select", options: orgNames },
  ];
  const MORE_FIELDS: SysFilterField[] = [
    { key: "role", label: "角色", name: "user-role", type: "select", options: roleNames },
    { key: "plant", label: "分厂 / 范围", name: "user-plant", type: "select", options: plantNames },
    { key: "status", label: "状态", name: "user-status", type: "select", options: ["全部", ...SYS_USER_STATUS] },
  ];

  const filtered = users.filter((row) => {
    if (filters.org && filters.org !== "全部" && row.org !== filters.org) return false;
    if (filters.role && filters.role !== "全部" && row.role !== filters.role) return false;
    if (filters.plant && filters.plant !== "全部" && row.plant !== filters.plant) return false;
    if (filters.status && filters.status !== "全部" && row.status !== filters.status) return false;
    if (filters.name && !String(row.name || "").toLowerCase().includes(filters.name)) return false;
    if (filters.account && !String(row.account || "").toLowerCase().includes(filters.account)) return false;
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const modalUser = modal ? users.find((row) => row.id === modal.id) ?? null : null;

  function employeeForUser(user: SysUser) {
    return user.employeeId
      ? employees.find((emp) => emp.id === user.employeeId)
      : employees.find((emp) => emp.userId === user.id);
  }

  function openView(id: string) {
    setModal({ mode: "view", id });
    setForm(null);
    setError("");
  }

  function openEdit(id: string) {
    const target = users.find((row) => row.id === id);
    if (!target) return;
    setForm(formFromUser(target, employeeForUser(target)?.id || ""));
    setError("");
    setModal({ mode: "edit", id });
  }

  function closeModal() {
    setModal(null);
    setForm(null);
    setError("");
  }

  function saveUser() {
    if (!form || !modal) return false;
    if (!form.account.trim()) {
      setError("请填写账号。");
      return false;
    }
    commit((next: SafetyData) => {
      const user = (next.sysUsers ?? []).find((row) => row.id === modal.id);
      if (!user) return;
      user.name = form.name || user.name;
      user.account = form.account.trim();
      user.org = form.org;
      user.role = form.role;
      user.plant = form.plant;
      user.status = form.status;
      user.source = form.source;
      user.mobile = form.mobile;
      user.shift = form.shift;
      const empPick = form.employeeId || "";
      const emps = next.employees || [];
      if (!empPick) {
        const prev = emps.find((emp) => emp.userId === modal.id);
        if (prev) prev.userId = "";
        user.employeeId = "";
      } else {
        const emp = emps.find((row) => row.id === empPick);
        if (emp) {
          emps.forEach((row) => { if (row.id !== empPick && row.userId === modal.id) row.userId = ""; });
          (next.sysUsers ?? []).forEach((u) => { if (u.employeeId === empPick && u.id !== modal.id) u.employeeId = ""; });
          emp.userId = modal.id;
          user.employeeId = empPick;
        }
      }
    });
    closeModal();
    return true;
  }

  function addUser() {
    const fresh: SysUser = {
      id: `u-${Date.now()}`,
      name: "新用户",
      account: "newuser",
      org: "湿法分厂值班",
      role: "分厂值班员",
      plant: "湿法分厂",
      status: "启用",
      source: "本地账号",
      mobile: "",
      shift: "",
    };
    commit((next) => {
      next.sysUsers = next.sysUsers ?? [];
      next.sysUsers.push(fresh);
    });
    setFocus(fresh.id);
    setForm(formFromUser(fresh, ""));
    setError("");
    setModal({ mode: "edit", id: fresh.id });
  }

  function deleteUser(id: string) {
    const target = users.find((row) => row.id === id);
    if (!target || !window.confirm(`确定删除用户「${target.name}」？`)) return;
    commit((next) => {
      const emp = (next.employees || []).find((row) => row.userId === id);
      if (emp) emp.userId = "";
      next.sysUsers = (next.sysUsers ?? []).filter((row) => row.id !== id);
    });
    if (focus === id) setFocus("");
  }

  return (
    <main className="main" id="main">
      <div className="sys-stack">
        <SysFilterStack
          mainFields={MAIN_FIELDS}
          moreFields={MORE_FIELDS}
          defaults={DEFAULTS}
          filters={filters}
          onApply={(next) => { setFilters(next); setPage(1); setFocus(""); }}
          addLabel="新建"
          onAdd={addUser}
        />
        {!ready ? <p className="meta">数据加载中…</p> : pageRows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>用户 ID</th><th>账号</th><th>姓名</th><th>组织</th><th>角色</th><th>员工 ID</th><th>分厂 / 范围</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const emp = employeeForUser(row);
                  return (
                    <tr key={row.id} className={row.id === focus ? "is-on" : ""} data-id={row.id} onClick={() => setFocus(row.id)}>
                      <td className="meta">{row.id}</td>
                      <td>{row.account}</td>
                      <td>{row.name}</td>
                      <td>{row.org || "—"}</td>
                      <td>{row.role || "—"}</td>
                      <td>
                        {emp ? (
                          <Link className="text-link" to="/$tab/$page" params={{ tab: "t8", page: "employees" }} search={{ id: emp.id }}>
                            {emp.id}
                          </Link>
                        ) : "—"}
                      </td>
                      <td>{row.plant || "—"}</td>
                      <td>{row.status || "—"}</td>
                      <SysTableActions
                        onView={() => openView(row.id)}
                        onEdit={() => openEdit(row.id)}
                        onDelete={() => deleteUser(row.id)}
                      />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="table-wrap"><p className="meta" style={{ padding: 16 }}>没有用户。</p></div>}
        <SysPager page={currentPage} totalPages={totalPages} totalRows={filtered.length} onPage={setPage} />
      </div>

      {modal?.mode === "view" && modalUser ? (
        <Modal title={`查看用户 · ${modalUser.name}`} okLabel="关闭" wide dismissOnly onClose={closeModal}>
          <AlertFacts>
            <Fact label="用户 ID">{modalUser.id}</Fact>
            <Fact label="账号">{modalUser.account}</Fact>
            <Fact label="姓名">{modalUser.name}</Fact>
            <Fact label="组织">{modalUser.org || "—"}</Fact>
            <Fact label="角色">{modalUser.role || "—"}</Fact>
            <Fact label="分厂 / 范围">{modalUser.plant || "—"}</Fact>
            <Fact label="状态"><span className={`dot ${sysTone(modalUser.status)}`}>{modalUser.status || "—"}</span></Fact>
            <Fact label="关联员工">{employeeForUser(modalUser) ? `${employeeForUser(modalUser)!.id} · ${employeeForUser(modalUser)!.name}` : "—"}</Fact>
            <Fact label="手机">{modalUser.mobile || "—"}</Fact>
            <Fact label="班次">{modalUser.shift || "—"}</Fact>
            <Fact label="来源" wide>{modalUser.source || "—"}</Fact>
          </AlertFacts>
        </Modal>
      ) : null}

      {modal?.mode === "edit" && modalUser && form ? (
        <Modal title={`编辑用户 · ${modalUser.name}`} okLabel="保存" wide error={error} onClose={closeModal} onConfirm={saveUser}>
          <div className="form-fields">
            <label>用户 ID<input className="field" name="uid" value={modalUser.id} readOnly /></label>
            <label>姓名<input className="field" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>账号<input className="field" name="account" value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} /></label>
            <label>组织
              <select className="field" name="org" value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })}>
                {[...new Set(orgs.map((row) => row.name))].map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>角色
              <select className="field" name="role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {roles.map((row) => <option key={row.id} value={row.name}>{row.name}</option>)}
              </select>
            </label>
            <label>分厂 / 范围
              <select className="field" name="plant" value={form.plant} onChange={(e) => setForm({ ...form, plant: e.target.value })}>
                {[...plants.filter((row) => row.id !== "all").map((row) => row.name), "全厂"].map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>状态
              <select className="field" name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {SYS_USER_STATUS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>来源<input className="field" name="source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></label>
            <label>手机<input className="field" name="mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></label>
            <label className="span-2">班次<input className="field" name="shift" value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} /></label>
            <label className="span-2">关联员工
              <select className="field" name="employeeId" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
                <option value="">— 不关联</option>
                {employees.map((emp) => {
                  const taken = emp.userId && emp.userId !== modalUser.id;
                  return (
                    <option key={emp.id} value={emp.id} disabled={!!taken}>
                      {emp.id} · {emp.name}{taken ? " · 已关联其他用户" : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
