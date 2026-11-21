import type { Employee, SafetyData, WorkCert } from "@/types/safety";

/** app.js bindEmployeeUser：保证员工 ↔ 用户一对一关联 */
export function bindEmployeeUser(data: SafetyData, emp: Employee, userId: string): void {
  const nextId = userId || "";
  (data.employees || []).forEach((row) => {
    if (row.id !== emp.id && row.userId === nextId && nextId) row.userId = "";
  });
  (data.sysUsers || []).forEach((user) => {
    if (user.employeeId === emp.id && user.id !== nextId) user.employeeId = "";
  });
  emp.userId = nextId;
  if (nextId) {
    const user = (data.sysUsers || []).find((row) => row.id === nextId);
    if (user) user.employeeId = emp.id;
  }
}

export function employeeByUserId(data: SafetyData, userId: string): Employee | undefined {
  return (data.employees || []).find((row) => row.userId === userId);
}

export function workCertsForEmployee(data: SafetyData, emp: Employee): WorkCert[] {
  return (data.workCerts || []).filter((row) => row.employeeId === emp.id || row.person === emp.name);
}

export function workTrainingsForEmployee(data: SafetyData, emp: Employee): Array<Record<string, unknown>> {
  return (data.workTrainings || [])
    .filter((row) => row.employeeId === emp.id || row.person === emp.name)
    .sort((a, b) => String(b.time ?? "").localeCompare(String(a.time ?? "")))
    .map((row) => ({ ...row }));
}

export function livePersonForEmployee(data: SafetyData, empId: string): Record<string, unknown> | undefined {
  return (data.people || []).find((row) => row.employeeId === empId);
}

/** app.js replaceWorkCertsForEmployee + syncCertLedgersFromWorkCerts + ensurePeopleLinked */
export function applyEmployeeCerts(data: SafetyData, emp: Employee, certs: WorkCert[]): void {
  data.workCerts = (data.workCerts || []).filter(
    (row) => row.employeeId !== emp.id && row.person !== emp.name,
  );
  certs.forEach((row) => {
    if (!row.cert) return;
    data.workCerts!.push({
      employeeId: emp.id,
      person: emp.name,
      cert: row.cert,
      no: row.no || "",
      status: row.status || "合格",
      due: row.due || "",
    });
  });
  const other = (data.sysLedgers || []).filter(
    (row) => row.kind !== "证照" || !String(row.id).startsWith("ZZ-WK-"),
  );
  const certRows = (data.workCerts || []).map((row) => ({
    id: `ZZ-WK-${row.employeeId || row.person}-${row.cert}`,
    kind: "证照",
    title: `${row.person} · ${row.cert}`,
    place: row.person,
    owner: row.person,
    status: row.status === "合格" ? "有效" : row.status,
    due: row.due || "—",
    note: row.no || "",
  }));
  data.sysLedgers = other.concat(certRows);
  (data.people || []).forEach((row) => {
    if (!row.employeeId && row.name) {
      const matched = (data.employees || []).find((emp) => emp.name === row.name);
      if (matched) row.employeeId = matched.id;
    }
  });
}

/** app.js parseLocImportText：CSV 工号,姓名,卡号,制式,班组,单位 */
export interface LocImportRow {
  code: string;
  name: string;
  tagId: string;
  locMode: string;
  team: string;
  org: string;
}

export function parseLocImportText(text: string): LocImportRow[] {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^工号/.test(line))
    .map((line) => {
      const [code, name, tagId, locMode, team, org] = line.split(/[,，\t]/).map((part) => (part ?? "").trim());
      return { code: code || "", name: name || "", tagId: tagId || "", locMode: locMode || "", team: team || "", org: org || "" };
    })
    .filter((row) => row.name);
}

/** app.js applyLocImportRows，返回新增/更新条数 */
export function applyLocImportRows(data: SafetyData, rows: LocImportRow[]): number {
  data.employees = data.employees || [];
  const locModes = ["UWB", "GPS"];
  rows.forEach((row) => {
    let emp = data.employees.find(
      (item) => (row.code && item.code === row.code) || item.name === row.name,
    );
    if (!emp) {
      emp = {
        id: `em-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: row.name,
        code: row.code || "",
        org: row.org || data.sysOrgs?.[0]?.name || "",
        job: "现场作业",
        kind: "自有",
        status: "在册",
        userId: "",
        mobile: "",
        note: "批量导入发卡",
        team: "",
        tagId: "",
        locMode: "",
        tagStatus: "未绑定",
        tagBattery: "",
        tagHeartbeat: "",
      };
      data.employees.push(emp);
    }
    if (row.code) emp.code = row.code;
    if (row.org) emp.org = row.org;
    if (row.team) emp.team = row.team;
    emp.tagId = row.tagId || "";
    emp.locMode = locModes.includes(row.locMode) ? row.locMode : emp.locMode || "";
    emp.tagStatus = emp.tagId ? "已绑定" : "未绑定";
    if (emp.tagId && !emp.tagHeartbeat) emp.tagHeartbeat = new Date().toTimeString().slice(0, 5);
    if (emp.tagId && !emp.tagBattery) emp.tagBattery = "100%";
    const live = (data.people || []).find((p) => p.employeeId === emp!.id || p.name === emp!.name);
    if (live) live.employeeId = emp.id;
  });
  return rows.length;
}
