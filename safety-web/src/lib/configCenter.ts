/**
 * t7 配置中心（区域 / 摄像头 / 作业类型）的展示口径与纯逻辑。
 * 与 public/js/app.js 同名函数保持一致；数据读写仍由 useSafetyData().commit 完成。
 */
import type {
  AiAlgo,
  CameraAiBinding,
  CameraItem,
  SafetyData,
  SafetyZone,
  WorkApprovalStep,
  WorkType,
  ZoneAdmission,
  ZoneFenceAlert,
} from "@/types/safety";

export const CAM_FORMS = ["枪机", "球机", "半球", "云台"];
export const CAM_PROTOCOLS = ["RTSP", "ONVIF"];
export const CAM_CODECS = ["H.264", "H.265"];
export const CAM_CALIB_STATES = ["未标定", "标定中", "已标定"];
export const CAM_ALGO_ROW_STATUS = ["启用", "停用"];
export const AI_ROI_OPTS = ["全画面", "关联区域", "下半区"];
export const RISK_LVL: Record<string, number> = { 重大: 1, 高: 2, 较高: 3, 中: 4, 低: 5 };
export const LEVEL_NAME: Record<number, string> = { 1: "一级", 2: "二级", 3: "三级", 4: "四级" };
export const WORK_LEVEL_NAME: Record<number, string> = { 0: "特级", 1: "一级", 2: "二级", 3: "三级" };
export const RULE_STATUSES = ["启用", "停用"];
export const STRATEGIES = ["直接进正式告警", "先复核后告警"];
export const LEGACY_ALERT_STRATEGIES: Record<string, string> = {
  "先告警后复核": "先复核后告警",
  "真警才进正式告警": "先复核后告警",
};
export const NOTIFY_WAYS = ["待办", "待办 + 短信", "待办 + 电话"];
export const FENCE_KINDS = ["电子围栏", "风险区"];
export const RISK_NAMES = ["重大", "高", "较高", "中", "低"];
export const WORK_TICKET_ROLES = ["申请人", "作业负责人", "作业人", "监护人", "动火人", "采样人"];
export const WORK_APPROVAL_DEFAULT: WorkApprovalStep[] = [
  { step: "作业单位意见", role: "作业负责人" },
  { step: "区域单位意见", role: "分厂值班员" },
  { step: "安全管理部门意见", role: "安环专工" },
  { step: "公司领导审批意见", role: "公司领导" },
];

export function plantName(data: SafetyData | null, id?: string): string {
  if (!id) return "—";
  return data?.plants?.find((row) => row.id === id)?.name || id;
}

export function zoneNameByCamId(data: SafetyData | null, zoneId?: string): string {
  if (!zoneId) return "—";
  const zone = data?.zones?.find((row) => row.id === zoneId);
  return zone?.mapLabel || zone?.name || zoneId;
}

export function calibTone(calib?: string): string {
  if (calib === "已标定") return "ok";
  if (calib === "标定中") return "warn";
  return "off";
}

export function statusTone(status?: string): string {
  if (status === "启用") return "ok";
  if (status === "停用") return "off";
  return "warn";
}

export function admissionStatusTone(status: string): string {
  if (status === "有效") return "ok";
  if (status === "未生效") return "warn";
  return "off";
}

export function normalizeAlertStrategy(value?: string, fallback = "直接进正式告警"): string {
  const pick = (value && LEGACY_ALERT_STRATEGIES[value]) || value || fallback;
  return STRATEGIES.includes(pick) ? pick : STRATEGIES[0];
}

export function bumpVersion(version?: string): string {
  const match = String(version || "v0.0").match(/v(\d+)\.(\d+)/);
  if (!match) return "v1.0";
  return `v${match[1]}.${Number(match[2]) + 1}`;
}

/* ---------------- 区域：准入名单 ---------------- */

export function defaultAdmissionRange(): { startDate: string; endDate: string } {
  const year = new Date().getFullYear();
  return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
}

export function normalizeAdmissionRow(row: Partial<ZoneAdmission> | undefined, zone: SafetyZone): ZoneAdmission {
  const range = defaultAdmissionRange();
  return {
    person: row?.person || "",
    hours: row?.hours || zone?.hours || "全天",
    permit: false,
    startDate: row?.startDate || range.startDate,
    endDate: row?.endDate || range.endDate,
  };
}

/** boot 已执行 migrateZoneAdmissions；此处仅兜底，避免字段缺失时页面空白 */
export function zoneAdmissions(zone: SafetyZone): ZoneAdmission[] {
  if (Array.isArray(zone.admissions) && zone.admissions.length) return zone.admissions;
  const jobs = zone.jobs || [];
  const whitelist = String(zone.whitelist || "").split(/[、,，\n]/).map((s) => s.trim()).filter(Boolean);
  const people = [...new Set([...jobs, ...whitelist])];
  return people.map((person) => normalizeAdmissionRow({ person, hours: zone.hours || "全天" }, zone));
}

/** app.js syncZoneLegacyFromAdmissions：把名单同步回旧字段，保证其他页面口径一致 */
export function syncZoneLegacyFromAdmissions(data: SafetyData, zone: SafetyZone): void {
  const rows = (zone.admissions || []).filter((row) => row.person);
  const jobsCatalog = data.jobs || [];
  zone.jobs = rows.map((row) => row.person).filter((person) => jobsCatalog.includes(person));
  zone.whitelist = rows.map((row) => row.person).filter((person) => !jobsCatalog.includes(person)).join("、");
  zone.hours = rows[0]?.hours || zone.hours || "全天";
  zone.permit = false;
}

export function admissionDateText(row: ZoneAdmission): string {
  if (row.startDate && row.endDate) return `${row.startDate} ~ ${row.endDate}`;
  return row.startDate || row.endDate || "—";
}

export function admissionStatus(row: ZoneAdmission): string {
  const today = new Date().toISOString().slice(0, 10);
  if (row.endDate && row.endDate < today) return "已过期";
  if (row.startDate && row.startDate > today) return "未生效";
  return "有效";
}

export function zoneOwnerText(zone: SafetyZone): string {
  if (zone.owner) return zone.owner;
  const fa = zone.fenceAlert;
  if (fa?.org && fa?.role) return `${fa.org} · ${fa.role}`;
  if (fa?.role) return fa.role;
  if (fa?.org) return fa.org;
  return "—";
}

/* ---------------- 区域：定位告警 ---------------- */

/** boot 已执行 migrateZoneFenceAlerts；此处只做读取与兜底 */
export function zoneFenceAlert(data: SafetyData | null, zone: SafetyZone): ZoneFenceAlert {
  if (zone.fenceAlert && typeof zone.fenceAlert === "object") {
    zone.fenceAlert.strategy = normalizeAlertStrategy(zone.fenceAlert.strategy);
    return zone.fenceAlert;
  }
  const rule = (data?.rules || []).find((row) => row.zone === zone.id);
  const fresh: ZoneFenceAlert = {
    status: rule?.status === "启用" ? "启用" : "停用",
    eventType: rule?.type || "非法闯入",
    name: rule?.name || `${zone.name}围栏告警`,
    stay: 60,
    window: 300,
    recover: 60,
    level: RISK_LVL[zone.risk || "中"] || 3,
    sla: "30分钟",
    org: (data?.orgs || [])[0] || "",
    role: "",
    notify: NOTIFY_WAYS[0],
    shift: zone.hours || "",
    note: "",
    strategy: STRATEGIES[0],
  };
  zone.fenceAlert = fresh;
  return fresh;
}

/** app.js syncFenceAlertToRules：把区域围栏配置同步回规则，保证告警页口径一致 */
export function syncFenceAlertToRules(data: SafetyData | null, zone: SafetyZone): void {
  const fa = zone.fenceAlert;
  if (!fa) return;
  const rules = (data?.rules || []).filter((rule) => rule.zone === zone.id);
  rules.forEach((rule) => {
    rule.status = fa.status;
    rule.name = fa.name || "";
    rule.stay = fa.stay;
    rule.window = fa.window;
    rule.recover = fa.recover;
    rule.level = fa.level;
    rule.sla = fa.sla;
    rule.org = fa.org;
    rule.role = fa.role;
    rule.notify = fa.notify;
    rule.shift = fa.shift;
    rule.note = fa.note;
    if (fa.status === "启用" && fa.strategy) {
      const et = (data?.eventTypes || []).find((row) => row.ruleId === rule.id);
      if (et) et.strategy = normalizeAlertStrategy(fa.strategy, et.strategy);
    }
  });
}

/* ---------------- 作业类型 ---------------- */

export function workLevelLabel(level: number): string {
  return WORK_LEVEL_NAME[level] || "";
}

export function workTypeLevels(type: WorkType): number[] {
  const rows = (type?.levels || []).map(Number).filter((n) => WORK_LEVEL_NAME[n] != null);
  return rows.length ? rows : [type?.level ?? 2];
}

export function workTypeLevelsText(type: WorkType): string {
  return workTypeLevels(type).map(workLevelLabel).filter(Boolean).join("/") || "—";
}

export function workTypeAllowedLevels(type: WorkType): number[] {
  if (type?.levelSet === "hot") return [0, 1, 2];
  return [1, 2, 3];
}

export function workTypeApprovalChain(type: WorkType): WorkApprovalStep[] {
  return Array.isArray(type?.approval) && type.approval.length ? type.approval : WORK_APPROVAL_DEFAULT;
}

export function workApprovalRoleOptions(data: SafetyData | null): string[] {
  const names = new Set(["作业负责人", "分厂值班员", "安环专工", "公司领导", "班长"]);
  (data?.sysRoles || []).forEach((row) => { if (row.name) names.add(row.name); });
  return [...names];
}

export function workSuppressableEventTypes(data: SafetyData | null): Array<{ name: string; source?: string }> {
  return (data?.eventTypes || []).filter((et) => et.source === "定位" || et.source === "视频AI");
}

/* ---------------- 摄像头：AI 识别 ---------------- */

export function aiAlgos(data: SafetyData | null): AiAlgo[] {
  return data?.aiAlgos || [];
}

export function aiAlgoById(data: SafetyData | null, id: string): AiAlgo | undefined {
  return aiAlgos(data).find((row) => row.id === id);
}

export function aiAlgosByEventName(data: SafetyData | null): Array<{ eventName: string; algos: AiAlgo[] }> {
  const order: string[] = [];
  const map = new Map<string, AiAlgo[]>();
  aiAlgos(data).forEach((algo) => {
    const key = algo.eventName || algo.name;
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(algo);
  });
  return order.map((eventName) => ({ eventName, algos: map.get(eventName) || [] }));
}

export function cameraAiBindings(cam: CameraItem): CameraAiBinding[] {
  return Array.isArray(cam?.aiBindings) ? cam.aiBindings : [];
}

export function cameraAiRows(data: SafetyData | null, cam: CameraItem) {
  return cameraAiBindings(cam).map((row) => {
    const algo = aiAlgoById(data, row.algoId);
    const on = row.enabled !== false && algo?.enabled !== false;
    return {
      label: algo?.eventName || algo?.name || row.algoId,
      on,
      confidence: row.confidence ?? algo?.confidence ?? "—",
      roi: row.roi || algo?.roi || "全画面",
      interval: row.interval ?? algo?.interval ?? "—",
    };
  });
}

/* ---------------- 摄像头：筛选 ---------------- */

export interface CameraFilters {
  status: string;
  plant: string;
  area: string;
  form: string;
  calib: string;
  qName: string;
  qIp: string;
  qChannel: string;
}

export const CAMERA_FILTER_DEFAULTS: CameraFilters = {
  status: "全部",
  plant: "全部",
  area: "全部",
  form: "全部",
  calib: "全部",
  qName: "",
  qIp: "",
  qChannel: "",
};

export function filterCameras(cameras: CameraItem[], filters: CameraFilters): CameraItem[] {
  return cameras.filter((cam) => {
    if (filters.status === "在线" && !cam.online) return false;
    if (filters.status === "离线" && cam.online) return false;
    if (filters.status === "待标定" && cam.calib === "已标定") return false;
    if (filters.plant !== "全部" && cam.plant !== filters.plant) return false;
    if (filters.area !== "全部" && cam.area !== filters.area) return false;
    if (filters.form !== "全部" && cam.form !== filters.form) return false;
    if (filters.calib !== "全部" && (cam.calib || "未标定") !== filters.calib) return false;
    if (filters.qName && !String(cam.name || "").toLowerCase().includes(filters.qName.toLowerCase())) return false;
    if (filters.qIp && !String(cam.ip || "").toLowerCase().includes(filters.qIp.toLowerCase())) return false;
    if (filters.qChannel) {
      const hay = `${cam.code || ""} ${cam.nvrChannel ?? ""}`.toLowerCase();
      if (!hay.includes(filters.qChannel.toLowerCase())) return false;
    }
    return true;
  });
}

/** app.js cameraCalibOverviewHref：`#/t1/overview?id=..&calib=1` 的 TanStack search 形式 */
export function cameraCalibOverviewSearch(camId: string): Record<string, string> {
  return { id: camId, calib: "1" };
}
