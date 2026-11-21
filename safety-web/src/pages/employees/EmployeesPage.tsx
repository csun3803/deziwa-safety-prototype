import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertFacts, Fact } from "@/components/common/AlertFacts";
import { Modal } from "@/components/common/Modal";
import { SysFilterStack } from "@/components/common/SysFilterStack";
import { SysPager } from "@/components/common/SysPager";
import { SysTableActions } from "@/components/common/SysTableActions";
import type { FilterValues, SysFilterField } from "@/components/common/SysListToolbar";
import { useSafetyData } from "@/hooks/useSafetyData";
import { trainingResultTone, workStatusTone } from "@/lib/format";
import {
  applyEmployeeCerts,
  applyLocImportRows,
  livePersonForEmployee,
  parseLocImportText,
  workCertsForEmployee,
  workTrainingsForEmployee,
} from "@/lib/employeeOps";
import type { PageProps } from "@/pages/registry";
import type { Employee, SafetyData, SysUser, WorkCert } from "@/types/safety";

const PAGE_SIZE = 20;
const EMPLOYEE_KINDS = ["自有", "承包商"];
const EMPLOYEE_STATUS = ["在册", "离场"];
const LOC_MODES = ["UWB", "GPS"];
const TAG_BIND_STATUS = ["已绑定", "未绑定", "已回收"];
const WORK_CERT_NAMES = ["动火作业证", "特种作业资格证", "高处作业证", "受限空间作业证", "监护资格", "电工证"];
const WORK_CERT_STATUS = ["合格", "过期", "缺失"];
const DEFAULTS: FilterValues = { name: "", code: "", org: "全部", status: "全部", kind: "全部", tagId: "" };

type TabKey = "profile" | "loc" | "certs" | "training";
type DialogKind = "view" | "edit" | "import" | null;

interface EmpForm {
  name: string;
  code: string;
  kind: string;
  status: string;
  org: string;
  job: string;
  team: string;
  mobile: string;
  note: string;
  tagId: string;
  locMode: string;
  tagStatus: string;
  tagBattery: string;
  tagHeartbeat: string;
  userId: string;
}

function formFromEmployee(emp: Employee): EmpForm {
  return {
    name: emp.name,
    code: emp.code || "",
    kind: emp.kind || EMPLOYEE_KINDS[0],
    status: emp.status || EMPLOYEE_STATUS[0],
    org: emp.org || "",
    job: emp.job || "",
    team: emp.team || "",
    mobile: emp.mobile || "",
    note: emp.note || "",
    tagId: emp.tagId || "",
    locMode: emp.locMode || "",
    tagStatus: emp.tagStatus || "未绑定",
    tagBattery: emp.tagBattery || "",
    tagHeartbeat: emp.tagHeartbeat || "",
    userId: emp.userId || "",
  };
}

function certTable(certs: WorkCert[], actions?: (index: number) => ReactNode): ReactNode {
  return (
    <div className="table-wrap work-cfg-table">
      <table>
        <thead><tr><th>证照类型</th><th>证号</th><th>状态</th><th>有效期至</th>{actions ? <th>操作</th> : null}</tr></thead>
        <tbody>
          {certs.length ? certs.map((row, index) => (
            <tr key={`${row.cert}-${index}`}>
              <td>{row.cert}</td>
              <td>{row.no || "—"}</td>
              <td>{row.status || "—"}</td>
              <td>{row.due || "—"}</td>
              {actions ? <td className="table-actions">{actions(index)}</td> : null}
            </tr>
          )) : <tr><td colSpan={actions ? 5 : 4} className="meta">未登记资格证</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function trainingTable(rows: Array<Record<string, unknown>>): ReactNode {
  return (
    <div className="table-wrap work-cfg-table">
      <table>
        <thead><tr><th>课程/模块</th><th>类型</th><th>结果</th><th>得分</th><th>时间</th><th>来源</th></tr></thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
            <tr key={index}>
              <td>{String(row.course ?? "—")}</td>
              <td>{String(row.kind ?? "—")}</td>
              <td><span className={`dot ${trainingResultTone(String(row.result ?? ""))}`}>{String(row.result ?? "—")}</span></td>
              <td>{String(row.score ?? "—")}</td>
              <td className="meta">{String(row.time ?? "—")}</td>
              <td className="meta">{String(row.source ?? "—")}</td>
            </tr>
          )) : <tr><td colSpan={6} className="meta">暂无培训或考核记录</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** t8/employees 员工管理 —— 对应 app.js renderSysEmployeesPage（含编辑/查看/批量导入弹窗） */
export function EmployeesPage({ search }: PageProps) {
  const { data, ready, commit } = useSafetyData();
  const employees = data?.employees ?? [];
  const orgs = data?.sysOrgs ?? [];
  const users = (data?.sysUsers ?? []) as SysUser[];

  const [filters, setFilters] = useState<FilterValues>({ ...DEFAULTS });
  const [page, setPage] = useState(1);
  const [focus, setFocus] = useState<string>(search.id ?? search.focus ?? "");
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [targetId, setTargetId] = useState("");
  const [tab, setTab] = useState<TabKey>("profile");
  const [form, setForm] = useState<EmpForm | null>(null);
  const [certs, setCerts] = useState<WorkCert[]>([]);
  const [certDialog, setCertDialog] = useState<{ index: number | null; form: WorkCert } | null>(null);
  const [importText, setImportText] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const id = search.id ?? search.focus;
    if (id) setFocus(id);
  }, [search.id, search.focus]);

  const orgNames = ["全部", ...[...new Set(orgs.map((row) => row.name).filter(Boolean))].sort()];
  const MAIN_FIELDS: SysFilterField[] = [
    { key: "name", label: "姓名", name: "emp-name" },
    { key: "code", label: "工号", name: "emp-code" },
    { key: "org", label: "组织", name: "emp-org", type: "select", options: orgNames },
  ];
  const MORE_FIELDS: SysFilterField[] = [
    { key: "status", label: "状态", name: "emp-status", type: "select", options: ["全部", ...EMPLOYEE_STATUS] },
    { key: "kind", label: "人员类型", name: "emp-kind", type: "select", options: ["全部", ...EMPLOYEE_KINDS] },
    { key: "tagId", label: "定位卡", name: "emp-tag" },
  ];

  const filtered = employees.filter((row) => {
    if (filters.org && filters.org !== "全部" && row.org !== filters.org) return false;
    if (filters.status && filters.status !== "全部" && row.status !== filters.status) return false;
    if (filters.kind && filters.kind !== "全部" && row.kind !== filters.kind) return false;
    if (filters.name && !String(row.name || "").toLowerCase().includes(filters.name)) return false;
    if (filters.code && !String(row.code || "").toLowerCase().includes(filters.code)) return false;
    if (filters.tagId && !String(row.tagId || "").toLowerCase().includes(filters.tagId)) return false;
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const target = employees.find((row) => row.id === targetId) ?? null;

  const certsOf = (emp: Employee) => (data ? workCertsForEmployee(data, emp) : []);
  const trainingsOf = (emp: Employee) => (data ? workTrainingsForEmployee(data, emp) : []);
  const liveOf = (emp: Employee) => (data ? livePersonForEmployee(data, emp.id) : undefined);

  function closeDialog() {
    setDialog(null);
    setForm(null);
    setError("");
    setCertDialog(null);
  }

  function openView(id: string) {
    setTargetId(id);
    setTab("profile");
    setDialog("view");
  }

  function openEdit(id: string) {
    const emp = employees.find((row) => row.id === id);
    if (!emp || !data) return;
    setTargetId(id);
    setTab("profile");
    setForm(formFromEmployee(emp));
    setCerts(workCertsForEmployee(data, emp).map((row) => ({ ...row })));
    setError("");
    setCertDialog(null);
    setDialog("edit");
  }

  function openImport() {
    setImportText("");
    setError("");
    setDialog("import");
  }

  function addEmployee() {
    const fresh: Employee = {
      id: `em-${Date.now()}`,
      name: "新员工",
      code: "",
      org: orgs[0]?.name || "",
      job: "现场作业",
      kind: "自有",
      status: "在册",
      userId: "",
      mobile: "",
      note: "",
      team: "",
      tagId: "",
      locMode: "",
      tagStatus: "未绑定",
      tagBattery: "",
      tagHeartbeat: "",
    };
    commit((next: SafetyData) => {
      next.employees = next.employees ?? [];
      next.employees.push(fresh);
    });
    setFocus(fresh.id);
    setTargetId(fresh.id);
    setTab("profile");
    setForm(formFromEmployee(fresh));
    setCerts([]);
    setError("");
    setDialog("edit");
  }

  function deleteEmployee(id: string) {
    const emp = employees.find((row) => row.id === id);
    if (!emp || !window.confirm(`确定删除员工「${emp.name}」？`)) return;
    commit((next) => {
      next.employees = (next.employees ?? []).filter((row) => row.id !== id);
      (next.sysUsers ?? []).forEach((user) => {
        if (user.employeeId === id) user.employeeId = "";
      });
    });
    if (focus === id) setFocus("");
  }

  function saveEmployee() {
    if (!form || !targetId) return false;
    const name = form.name.trim();
    if (!name) {
      setError("请填写姓名。");
      return false;
    }
    if (employees.some((row) => row.id !== targetId && row.name === name)) {
      setError("姓名与另一位员工重复。");
      return false;
    }
    const tagId = form.tagId.trim();
    const tagTaken = tagId && employees.find((row) => row.id !== targetId && row.tagId === tagId);
    if (tagTaken) {
      setError(`定位卡 ${tagId} 已绑定 ${tagTaken.name}。`);
      return false;
    }
    const userTaken = form.userId && employees.find((row) => row.userId === form.userId && row.id !== targetId);
    if (userTaken) {
      setError(`用户 ${form.userId} 已关联员工 ${userTaken.id}。`);
      return false;
    }
    commit((next: SafetyData) => {
      const emp = (next.employees ?? []).find((row) => row.id === targetId);
      if (!emp) return;
      emp.name = name;
      emp.code = form.code;
      emp.kind = form.kind || "自有";
      emp.status = form.status || "在册";
      emp.org = form.org;
      emp.job = form.job;
      emp.team = form.team;
      emp.mobile = form.mobile;
      emp.note = form.note;
      emp.tagId = tagId;
      emp.locMode = form.locMode;
      emp.tagStatus = form.tagStatus || (tagId ? "已绑定" : "未绑定");
      emp.tagBattery = form.tagBattery;
      emp.tagHeartbeat = form.tagHeartbeat;
      if (!emp.tagId) {
        emp.tagStatus = emp.tagStatus === "已回收" ? "已回收" : "未绑定";
      } else if (emp.tagStatus === "未绑定") {
        emp.tagStatus = "已绑定";
      }
      const emps = next.employees ?? [];
      emps.forEach((row) => { if (row.id !== targetId && row.userId === form.userId && form.userId) row.userId = ""; });
      (next.sysUsers ?? []).forEach((user) => {
        if (user.employeeId === targetId && user.id !== form.userId) user.employeeId = "";
      });
      emp.userId = form.userId || "";
      if (form.userId) {
        const user = (next.sysUsers ?? []).find((row) => row.id === form.userId);
        if (user) user.employeeId = targetId;
      }
      applyEmployeeCerts(next, emp, certs);
    });
    closeDialog();
    return true;
  }

  function saveCert() {
    if (!certDialog) return false;
    const { index } = certDialog;
    const nextCert = { ...certDialog.form };
    if (!nextCert.cert) {
      setError("请选择证照类型。");
      return false;
    }
    setCerts((prev) => {
      const next = [...prev];
      if (index == null) next.push(nextCert);
      else next[index] = nextCert;
      return next;
    });
    setCertDialog(null);
    setError("");
    return true;
  }

  function doImport() {
    const rows = parseLocImportText(importText);
    if (!rows.length) {
      setError("没有可导入的行。");
      return false;
    }
    commit((next: SafetyData) => { applyLocImportRows(next, rows); });
    closeDialog();
    return true;
  }

  const tabBar = (
    <div className="detail-tabs" role="tablist">
      {(["profile", "loc", "certs", "training"] as TabKey[]).map((key) => {
        const labels: Record<TabKey, string> = { profile: "档案", loc: "定位设备", certs: "作业资格证", training: "培训考核" };
        const count = key === "certs" ? (dialog === "edit" ? certs : target ? certsOf(target) : []).length
          : key === "training" && target ? trainingsOf(target).length : 0;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`detail-tab${tab === key ? " is-on" : ""}`}
            data-emp-tab={key}
            onClick={() => setTab(key)}
          >
            {labels[key]}{count ? <span className="detail-tab-count">{count}</span> : null}
          </button>
        );
      })}
    </div>
  );

  const liveBlock = (emp: Employee) => {
    const live = liveOf(emp);
    return live
      ? <p className="meta">实时 {String(live.status ?? "在区")}　<Link className="text-link" to="/$tab/$page" params={{ tab: "t1", page: "overview" }} search={{ id: String(live.id ?? "") }}>在地图查看</Link></p>
      : <p className="meta">当前无实时落点。</p>;
  };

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
          onAdd={addEmployee}
          extraActions={<button type="button" className="btn" data-import-loc onClick={openImport}>批量导入</button>}
        />
        {!ready ? <p className="meta">数据加载中…</p> : pageRows.length ? (
          <div className="table-wrap emp-loc-table">
            <table>
              <thead><tr><th>姓名</th><th>工号</th><th>状态</th><th>组织</th><th>岗位</th><th>定位卡</th><th>制式</th><th>实时</th><th>操作</th></tr></thead>
              <tbody>
                {pageRows.map((row) => {
                  const live = liveOf(row);
                  return (
                    <tr key={row.id} className={row.id === focus ? "is-on" : ""} data-id={row.id} onClick={() => setFocus(row.id)}>
                      <td>{row.name}</td>
                      <td className="meta">{row.code || "—"}</td>
                      <td><span className={`dot ${workStatusTone(row.status)}`}>{row.status}</span></td>
                      <td>{row.org || "—"}</td>
                      <td>{row.job || "—"}</td>
                      <td className="meta">{row.tagId || "未绑定"}</td>
                      <td>{row.locMode || "—"}</td>
                      <td>
                        {live ? (
                          <Link className="text-link" to="/$tab/$page" params={{ tab: "t1", page: "overview" }} search={{ id: String(live.id ?? "") }}>
                            {String(live.status ?? "在区")}
                          </Link>
                        ) : "—"}
                      </td>
                      <SysTableActions
                        onView={() => openView(row.id)}
                        onEdit={() => openEdit(row.id)}
                        onDelete={() => deleteEmployee(row.id)}
                      />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="table-wrap"><p className="meta" style={{ padding: 16 }}>没有员工。</p></div>}
        <SysPager page={currentPage} totalPages={totalPages} totalRows={filtered.length} onPage={setPage} />
      </div>

      {dialog === "view" && target ? (
        <Modal title={`查看员工 · ${target.name}`} okLabel="关闭" wide dismissOnly extraClass="work-modal" onClose={closeDialog}>
          {tabBar}
          <div className="detail-tab-panel">
            {tab === "profile" ? (
              <AlertFacts>
                <Fact label="员工 ID">{target.id}</Fact>
                <Fact label="姓名">{target.name}</Fact>
                <Fact label="工号">{target.code || "—"}</Fact>
                <Fact label="人员类型">{target.kind || "—"}</Fact>
                <Fact label="状态"><span className={`dot ${workStatusTone(target.status)}`}>{target.status || "—"}</span></Fact>
                <Fact label="组织">{target.org || "—"}</Fact>
                <Fact label="岗位">{target.job || "—"}</Fact>
                <Fact label="班组">{target.team || "—"}</Fact>
                <Fact label="手机">{target.mobile || "—"}</Fact>
                <Fact label="关联用户">
                  {(() => {
                    const user = target.userId ? users.find((row) => row.id === target.userId) : null;
                    return user ? `${user.id} · ${user.account} · ${user.name}` : "—";
                  })()}
                </Fact>
                <Fact label="说明" wide>{target.note || "—"}</Fact>
              </AlertFacts>
            ) : null}
            {tab === "loc" ? (
              <>
                <AlertFacts>
                  <Fact label="定位卡号">{target.tagId || "—"}</Fact>
                  <Fact label="制式">{target.locMode || "—"}</Fact>
                  <Fact label="绑定状态">{target.tagStatus || "未绑定"}</Fact>
                  <Fact label="电量">{target.tagBattery || "—"}</Fact>
                  <Fact label="最后心跳">{target.tagHeartbeat || "—"}</Fact>
                </AlertFacts>
                {liveBlock(target)}
              </>
            ) : null}
            {tab === "certs" ? certTable(certsOf(target)) : null}
            {tab === "training" ? (
              <>
                {trainingTable(trainingsOf(target))}
                <p className="meta" style={{ marginTop: 8 }}>厂内培训与操作考核结论，由仿真培训平台或公司培训系统同步，只读展示。官方作业资格证见「作业资格证」页签，二者独立维护。</p>
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {dialog === "edit" && target && form ? (
        <Modal
          title={`编辑员工 · ${target.name}`}
          okLabel="保存"
          wide
          error={error}
          extraClass="work-modal"
          onClose={closeDialog}
          onConfirm={saveEmployee}
        >
          {tabBar}
          <div className="detail-tab-panel">
            {tab === "profile" ? (
              <div className="form-fields">
                <label>员工 ID<input className="field" name="emp-id" value={target.id} readOnly /></label>
                <label>姓名<input className="field" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label>工号<input className="field" name="code" placeholder="可选" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
                <label>人员类型
                  <select className="field" name="kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                    {EMPLOYEE_KINDS.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label>状态
                  <select className="field" name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    {EMPLOYEE_STATUS.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label>组织
                  <select className="field" name="org" value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })}>
                    {[...new Set(orgs.map((row) => row.name))].map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label>岗位<input className="field" name="job" value={form.job} onChange={(e) => setForm({ ...form, job: e.target.value })} /></label>
                <label>班组<input className="field" name="team" placeholder="如 萃取甲班" value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value })} /></label>
                <label>手机<input className="field" name="mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></label>
                <label className="span-2">关联用户
                  <select className="field" name="userId" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                    <option value="">— 不关联</option>
                    {users.filter((user) => user.status !== "停用").map((user) => {
                      const taken = employees.find((emp) => emp.userId === user.id && emp.id !== target.id);
                      return <option key={user.id} value={user.id}>{user.id} · {user.account} · {user.name}{taken ? ` · 已绑 ${taken.name}` : ""}</option>;
                    })}
                  </select>
                </label>
                <label className="span-2">说明<textarea className="field" name="note" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
              </div>
            ) : null}
            {tab === "loc" ? (
              <>
                <div className="form-fields">
                  <label>定位卡号<input className="field" name="tagId" placeholder="如 TAG-2201" value={form.tagId} onChange={(e) => setForm({ ...form, tagId: e.target.value })} /></label>
                  <label>制式
                    <select className="field" name="locMode" value={form.locMode} onChange={(e) => setForm({ ...form, locMode: e.target.value })}>
                      <option value="">—</option>
                      {LOC_MODES.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <label>绑定状态
                    <select className="field" name="tagStatus" value={form.tagStatus} onChange={(e) => setForm({ ...form, tagStatus: e.target.value })}>
                      {TAG_BIND_STATUS.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <label>电量<input className="field" name="tagBattery" placeholder="如 82%" value={form.tagBattery} onChange={(e) => setForm({ ...form, tagBattery: e.target.value })} /></label>
                  <label>最后心跳<input className="field" name="tagHeartbeat" placeholder="如 11:42" value={form.tagHeartbeat} onChange={(e) => setForm({ ...form, tagHeartbeat: e.target.value })} /></label>
                </div>
                <p className="meta" style={{ marginTop: 8 }}>卡号与人员一对一。厂内用 UWB，厂外/尾矿巡视用 GPS。清空卡号即解绑。</p>
                {liveBlock(target)}
              </>
            ) : null}
            {tab === "certs" ? (
              <>
                {certTable(certs, (index) => (
                  <>
                    <button type="button" className="btn btn-sm" data-cert-edit onClick={() => setCertDialog({ index, form: { ...certs[index] } })}>编辑</button>
                    <button type="button" className="btn btn-sm btn-ghost" data-cert-del onClick={() => setCerts((prev) => prev.filter((_, i) => i !== index))}>删除</button>
                  </>
                ))}
                <button
                  type="button"
                  className="btn btn-sm"
                  data-cert-add
                  style={{ marginTop: 8 }}
                  onClick={() => setCertDialog({ index: null, form: { cert: WORK_CERT_NAMES[0], no: "", status: "合格", due: "" } })}
                >
                  新增资格证
                </button>
                <p className="meta" style={{ marginTop: 8 }}>工单开票按员工姓名对证；保存后写入作业资格证台账。</p>
              </>
            ) : null}
            {tab === "training" ? (
              <>
                {trainingTable(trainingsOf(target))}
                <p className="meta" style={{ marginTop: 8 }}>厂内培训与操作考核结论，由仿真培训平台或公司培训系统同步，只读展示。</p>
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {dialog === "import" ? (
        <Modal title="批量导入定位卡" okLabel="导入" wide error={error} onClose={closeDialog} onConfirm={doImport}>
          <p className="meta">CSV 列：工号,姓名,卡号,制式,班组,单位。按工号或姓名匹配已有员工；没有则新增档案并绑定。</p>
          <div className="form-fields">
            <label className="span-2">选择文件
              <input
                className="field"
                type="file"
                id="loc-import-file"
                accept=".csv,.txt,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setImportText(String(reader.result || ""));
                  reader.readAsText(file);
                }}
              />
            </label>
            <label className="span-2">名单
              <textarea className="field" id="loc-import-text" rows={5} value={importText} onChange={(e) => setImportText(e.target.value)} />
            </label>
          </div>
          <div id="loc-import-preview">
            {parseLocImportText(importText).length ? (
              <div className="table-wrap loc-import-preview">
                <table>
                  <thead><tr><th>工号</th><th>姓名</th><th>卡号</th><th>制式</th><th>班组</th></tr></thead>
                  <tbody>
                    {parseLocImportText(importText).map((row, index) => (
                      <tr key={index}>
                        <td>{row.code || "—"}</td><td>{row.name}</td><td>{row.tagId || "—"}</td>
                        <td>{row.locMode || "—"}</td><td>{row.team || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="meta">没有可导入的行。</p>}
          </div>
        </Modal>
      ) : null}

      {certDialog ? (
        <Modal
          title={certDialog.index == null ? "新增资格证" : "编辑资格证"}
          okLabel="确认"
          wide
          error={error}
          onClose={() => { setCertDialog(null); setError(""); }}
          onConfirm={saveCert}
        >
          <div className="form-fields">
            <label>证照类型
              <select className="field" id="emp-cert-type" value={certDialog.form.cert} onChange={(e) => setCertDialog({ ...certDialog, form: { ...certDialog.form, cert: e.target.value } })}>
                {WORK_CERT_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>证号<input className="field" id="emp-cert-no" value={certDialog.form.no || ""} onChange={(e) => setCertDialog({ ...certDialog, form: { ...certDialog.form, no: e.target.value } })} /></label>
            <label>状态
              <select className="field" id="emp-cert-status" value={certDialog.form.status || "合格"} onChange={(e) => setCertDialog({ ...certDialog, form: { ...certDialog.form, status: e.target.value } })}>
                {WORK_CERT_STATUS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label>有效期至<input className="field" id="emp-cert-due" placeholder="如 2027-06" value={certDialog.form.due || ""} onChange={(e) => setCertDialog({ ...certDialog, form: { ...certDialog.form, due: e.target.value } })} /></label>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}
