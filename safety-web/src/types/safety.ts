/** 业务数据模型（渐进迁移中，按已迁移页面逐步补全） */

export interface Operator {
  name: string;
  role: string;
  shift?: string;
}

export interface DictItem {
  value: string;
  label: string;
  enabled: boolean;
}

export interface SysDict {
  id: string;
  name: string;
  code?: string;
  note?: string;
  items: DictItem[];
}

export interface SysAudit {
  id: string;
  time: string;
  user: string;
  module: string;
  action: string;
  object: string;
  result: string;
  ip: string;
  detail: string;
}

export interface SysOrg {
  id: string;
  name: string;
  parent?: string;
  code?: string;
  abbr?: string;
  kind?: string;
  status?: string;
  duty?: string;
  sync?: string;
  note?: string;
  [key: string]: unknown;
}

export interface SysUser {
  id: string;
  name: string;
  account: string;
  org?: string;
  role?: string;
  plant?: string;
  status?: string;
  source?: string;
  mobile?: string;
  shift?: string;
  employeeId?: string;
  [key: string]: unknown;
}

export interface SysRole {
  id: string;
  name: string;
  scope?: string;
  desc?: string;
  menus?: string[];
  actions?: string[];
  objects?: string[];
  [key: string]: unknown;
}

export interface SysParam {
  id: string;
  group: string;
  name: string;
  code: string;
  value: string;
  unit?: string;
  note?: string;
  [key: string]: unknown;
}

export interface SysNotifyTemplate {
  id: string;
  name: string;
  source?: string;
  target?: string;
  channels?: string[];
  template?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

export interface SysNotifyChannel {
  id: string;
  name: string;
  kind?: string;
  protocol?: string;
  endpoint?: string;
  status?: string;
  [key: string]: unknown;
}

export interface Employee {
  id: string;
  name: string;
  code?: string;
  org?: string;
  job?: string;
  team?: string;
  kind?: string;
  status?: string;
  userId?: string;
  mobile?: string;
  note?: string;
  tagId?: string;
  locMode?: string;
  tagStatus?: string;
  tagBattery?: string;
  tagHeartbeat?: string;
  [key: string]: unknown;
}

export interface Plant {
  id: string;
  name: string;
}

export interface TrackPoint {
  t?: string;
  x?: number;
  y?: number;
  note?: string;
  label?: string;
  kind?: string;
  shape?: "circle" | "triangle" | "cross" | string;
  gap?: boolean;
}

export interface PersonTrack {
  id: string;
  personId: string;
  label?: string;
  points: TrackPoint[];
}

export interface WorkCert {
  employeeId?: string;
  person?: string;
  cert: string;
  no?: string;
  status?: string;
  due?: string;
  [key: string]: unknown;
}

export interface TimelineEntry {
  status: string;
  time: string;
  actor: string;
  note?: string;
}

/** 告警办理环节上传的现场图片、PDF 等材料（原型内嵌 data URL） */
export interface AlertDisposeAttachment {
  id: string;
  name: string;
  mime?: string;
  dataUrl: string;
  time?: string;
  actor?: string;
}

export interface AlertItem {
  id: string;
  status?: string;
  level?: number;
  type?: string;
  place?: string;
  plant?: string;
  time?: string;
  person?: string;
  rule?: string;
  camera?: string;
  x?: number;
  y?: number;
  org?: string;
  role?: string;
  assignee?: string;
  assigneePerson?: string;
  notify?: string;
  eventIds?: string[];
  timeline?: TimelineEntry[];
  attachments?: AlertDisposeAttachment[];
  workSuppressed?: boolean;
  [key: string]: unknown;
}

export interface SafetyEvent {
  id: string;
  status?: string;
  source?: string;
  sourceEventId?: string;
  locTrigger?: string;
  type?: string;
  level?: number;
  entryPath?: string;
  time?: string;
  plant?: string;
  zoneId?: string;
  place?: string;
  person?: string;
  ruleId?: string;
  alertId?: string;
  deviceId?: string;
  camera?: string;
  x?: number;
  y?: number;
  summary?: string;
  note?: string;
  confidence?: number;
  coordPrecision?: string;
  precision?: string;
  reporterName?: string;
  reviewer?: string;
  reason?: string;
  workOrderId?: string;
  mergedIntoId?: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface AnalysisMonth {
  name: string;
  count: number;
}

export interface Hotspot {
  id: string;
  name: string;
  area?: string;
  zone?: string;
  count: number;
  types?: string;
  period?: string;
  sample?: number;
  note?: string;
}

export interface AnalysisData {
  summary?: {
    periodLabel?: string;
    alertTotal?: number;
    alertPrev?: number;
    avgHandleMin?: number;
    falseRate?: number;
    majorShare?: number;
  };
  months?: AnalysisMonth[];
  types?: Array<{ name: string; count: number }>;
  areas?: Array<{ name: string; count: number; zone?: string }>;
  review?: { total: number; trueHit: number; falseHit: number; hold: number };
  levels?: Array<{ name: string; count: number }>;
  byPlant?: Array<{ name: string; count: number }>;
  byHour?: Array<{ name: string; count: number }>;
  hotspots?: Hotspot[];
}

export interface ZoneAdmission {
  person: string;
  hours?: string;
  permit?: boolean;
  startDate?: string;
  endDate?: string;
}

export interface ZoneFenceAlert {
  status?: string;
  eventType?: string;
  name?: string;
  stay?: number;
  window?: number;
  recover?: number;
  level?: number;
  sla?: string;
  org?: string;
  role?: string;
  notify?: string;
  shift?: string;
  note?: string;
  strategy?: string;
}

export interface SafetyZone {
  id: string;
  name: string;
  mapLabel?: string;
  risk?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  plant?: string;
  fence?: string;
  jobs?: string[];
  hours?: string;
  whitelist?: string;
  tempAuth?: string;
  version?: string;
  note?: string;
  owner?: string;
  admissions?: ZoneAdmission[];
  fenceAlert?: ZoneFenceAlert;
  [key: string]: unknown;
}

export interface CameraAiBinding {
  algoId: string;
  enabled?: boolean;
  strategy?: string;
  confidence?: number;
  roi?: string;
  interval?: number;
}

export interface AiAlgo {
  id: string;
  code?: string;
  name: string;
  category?: string;
  eventName?: string;
  eventTypeId?: string;
  enabled?: boolean;
  confidence?: number;
  interval?: number;
  roi?: string;
  strategy?: string;
  level?: number;
  desc?: string;
  [key: string]: unknown;
}

export interface CameraItem {
  id: string;
  code?: string;
  name: string;
  ip?: string;
  nvrChannel?: number | string;
  form?: string;
  plant?: string;
  area?: string;
  zone?: string;
  online?: boolean;
  calib?: string;
  protocol?: string;
  codec?: string;
  heading?: number;
  pitch?: number;
  fov?: number;
  maintNote?: string;
  sync?: string;
  model?: string;
  streamConfigured?: boolean;
  aiBindings?: CameraAiBinding[];
  x?: number;
  y?: number;
  [key: string]: unknown;
}

export interface WorkQual {
  role: string;
  cert?: string;
  required?: boolean;
}

export interface WorkMeasureTpl {
  name: string;
  fills?: string[];
}

export interface WorkApprovalStep {
  step: string;
  role?: string;
}

export interface WorkType {
  id: string;
  code?: string;
  name: string;
  level?: number;
  levels?: number[];
  levelSet?: string;
  enabled?: boolean;
  zoneIds?: string[];
  workerRole?: string;
  guardianRole?: string;
  approverRole?: string;
  quals?: WorkQual[];
  measures?: WorkMeasureTpl[];
  riskOptions?: string[];
  approval?: WorkApprovalStep[];
  suppressEventTypes?: string[];
  validityHours?: number;
  night?: boolean;
  extras?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WorkMeasure {
  name: string;
  done?: boolean;
  result?: string;
  confirmer?: string;
  fills?: Record<string, string>;
}

export interface WorkPerson {
  name: string;
  roleOnTicket?: string;
  cert?: string;
  certNo?: string;
  qual?: string;
}

export interface WorkOrder {
  id: string;
  typeId?: string;
  status?: string;
  level?: number;
  plant?: string;
  place?: string;
  zoneIds?: string[];
  start?: string;
  end?: string;
  acceptedAt?: string;
  closedAt?: string;
  acceptor?: string;
  applicant?: string;
  applyOrg?: string;
  content?: string;
  people?: WorkPerson[];
  measures?: WorkMeasure[];
  timeline?: TimelineEntry[];
  approvals?: Array<Record<string, unknown>>;
  risks?: string[];
  riskNote?: string;
  gasChecks?: Array<Record<string, unknown>>;
  gasStandard?: string;
  briefBy?: string;
  guardian?: string;
  briefedTo?: string;
  hotSpot?: string;
  height?: string;
  [key: string]: unknown;
}

/**
 * 与 public/data/safety.json + SafetyStore live 覆盖层对应的数据对象。
 * 迁移期它仍是 window.__SafetyLegacy.getData() 返回的同一个对象，
 * 读取请视为只读，写入统一走 useSafetyData().commit。
 */
export interface SafetyData {
  systemName?: string;
  operator?: Operator;
  alerts: AlertItem[];
  events: SafetyEvent[];
  aiEvents?: SafetyEvent[];
  sysDicts: SysDict[];
  sysAudits: SysAudit[];
  sysOrgs?: SysOrg[];
  sysUsers?: SysUser[];
  sysRoles?: SysRole[];
  sysParams?: SysParam[];
  sysNotify?: SysNotifyTemplate[];
  sysNotifyChannels?: SysNotifyChannel[];
  sysLedgers?: Array<Record<string, unknown>>;
  plants?: Plant[];
  people?: Array<Record<string, unknown>>;
  personTracks?: PersonTrack[];
  jobs?: string[];
  orgs?: string[];
  eventTypes?: Array<{ id: string; name: string; source?: string; ruleId?: string; strategy?: string; [key: string]: unknown }>;
  zones?: SafetyZone[];
  rules?: Array<{ id: string; name: string; type?: string; zone?: string; status?: string; [key: string]: unknown }>;
  cameras?: CameraItem[];
  cameraAreas?: string[];
  cameraMeta?: Record<string, unknown>;
  aiAlgos?: AiAlgo[];
  workTypes?: WorkType[];
  analysis?: AnalysisData;
  workCerts?: WorkCert[];
  workTrainings?: Array<Record<string, unknown>>;
  employees: Employee[];
  workOrders?: WorkOrder[];
  kpis?: Record<string, unknown>;
  [key: string]: unknown;
}
