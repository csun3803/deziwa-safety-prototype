// @ts-nocheck
/**
 * 业务数据初始化管线。
 *
 * 这段代码从 public/js/app.js 的 boot() 依赖闭包原样平移而来，只保留数据口径：
 * 数据迁移、默认目录补全（AI 算法/作业类型/人员/证书/通知渠道）、告警与工单的抑制联动。
 * 不含任何渲染、事件绑定或 DOM 访问，因此在 Node / SSR 环境下也可直接运行。
 *
 * 之所以保留 @ts-nocheck：这里的字段口径由历史数据决定，逐个补类型只会掩盖差异，
 * 真正的类型边界在 src/types/safety.ts 与 src/data/runtime.ts。
 */
import type { SafetyData } from "@/types/safety";

let data: any = null;

/** 原地清洗种子数据，返回同一个对象（与遗留引擎的 data 语义保持一致） */
export function bootstrapSafetyData(seed: SafetyData): SafetyData {
  data = seed as any;
  migrateSysRoleMenus();
  migrateRuleZoneIds();
  migrateZoneFenceAlerts();
  migrateZoneAdmissions();
  migrateAlertStrategies();
  migrateLocEventSources();
  bindAlertsOneEventEach();
  ensurePlantDemoAlerts();
  ensureAiCatalog();
  ensureWorkCatalog();
  applyWorkAlertSuppression();
  ensureAlertAssignees();
  ensureSysNotify();
  return data as SafetyData;
}

/* employeeForPerson */
function employeeForPerson(person) {
  if (!person) return null;
  if (person.employeeId) return employeeById(person.employeeId);
  if (person.name) return employeeByName(person.name);
  return null;
}

/* hydratePerson */
function hydratePerson(person) {
  if (!person) return person;
  const emp = employeeForPerson(person);
  if (!emp) return person;
  person.employeeId = emp.id;
  person.name = emp.name;
  person.empCode = emp.code || person.empCode || "";
  person.job = emp.job || person.job || "";
  person.org = emp.org || person.org || "";
  person.team = emp.team || person.team || "";
  person.dept = emp.team || person.dept || person.dept || "";
  person.mobile = emp.mobile || person.mobile || "";
  person.tagId = emp.tagId || person.tagId || "";
  person.locMode = emp.locMode || person.locMode || "";
  person.tagStatus = emp.tagStatus || person.tagStatus || "";
  person.tagBattery = emp.tagBattery || "";
  person.tagHeartbeat = emp.tagHeartbeat || "";
  return person;
}

/* ensurePeopleLinked */
function ensurePeopleLinked() {
  (data.people || []).forEach((row) => {
    if (!row.employeeId && row.name) {
      const emp = employeeByName(row.name);
      if (emp) row.employeeId = emp.id;
    }
    hydratePerson(row);
  });
}

/* isOpenAlert */
function isOpenAlert(item) {
  return item && item.status !== "已办结" && !item.workSuppressed;
}

/* allEvents */
function allEvents() {
  return data?.events || data?.aiEvents || [];
}

/* videoEvents */
function videoEvents() {
  return allEvents().filter((item) => item.source === "视频AI" || item.confidence != null);
}

/* eventById */
function eventById(id) {
  return allEvents().find((item) => item.id === id) || null;
}

/* personNameFromEventField */
function personNameFromEventField(personField) {
  if (!personField) return "";
  return String(personField).split(/[\/／]/)[0].trim();
}

/* linkAlertToEvent */
function linkAlertToEvent(alert, eventId) {
  if (!alert || !eventId) return;
  alert.eventIds = [eventId];
  const ev = eventById(eventId);
  if (ev) ev.alertId = alert.id;
}

/* bindAlertsOneEventEach */
function bindAlertsOneEventEach() {
  (data.alerts || []).forEach((alert) => {
    const ids = [...new Set((alert.eventIds || []).filter(Boolean))];
    if (ids.length > 1) alert.eventIds = [ids[0]];
    if (!alert.eventIds?.length) {
      const hit = allEvents().find((ev) => ev.alertId === alert.id && !ev.mergedIntoId);
      if (hit) alert.eventIds = [hit.id];
    }
    const primaryId = alert.eventIds?.[0];
    if (!primaryId) return;
    allEvents().forEach((ev) => {
      if (ev.alertId === alert.id && ev.id !== primaryId) {
        ev.alertId = "";
        if (!ev.note?.includes("未单独升告警")) {
          ev.note = [ev.note, "同学区重复信号，未单独升告警"].filter(Boolean).join("；");
        }
      }
    });
    linkAlertToEvent(alert, primaryId);
  });
}

/* LOC_EVENT_SOURCE */
const LOC_EVENT_SOURCE = "定位";

/* LEGACY_FENCE_SOURCE */
const LEGACY_FENCE_SOURCE = "电子围栏";

/* isLocSpaceEvent */
function isLocSpaceEvent(ev) {
  return ev?.source === LOC_EVENT_SOURCE || ev?.source === LEGACY_FENCE_SOURCE;
}

/* inferLocTrigger */
function inferLocTrigger(row) {
  if (row?.locTrigger) return row.locTrigger;
  if (row?.payload?.fence_id || String(row?.deviceId || "").startsWith("FENCE")
    || row?.sourceEventId?.startsWith("FENCE-")) return "围栏边界";
  if (row?.payload?.tag_id || String(row?.deviceId || "").startsWith("TAG")
    || row?.sourceEventId?.startsWith("LOC-")
    || (row?.coordPrecision || "").includes("人员")) return "人员定位";
  if (row?.source === LEGACY_FENCE_SOURCE) return "围栏边界";
  return "人员定位";
}

/* normalizeLocEventSource */
function normalizeLocEventSource(row) {
  if (!row) return row;
  if (row.source === LEGACY_FENCE_SOURCE) row.source = LOC_EVENT_SOURCE;
  if (isLocSpaceEvent(row) && !row.locTrigger) row.locTrigger = inferLocTrigger(row);
  return row;
}

/* migrateLocEventSources */
function migrateLocEventSources() {
  (data.events || []).forEach(normalizeLocEventSource);
}

/* nowTime */
function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* defaultPlantAssignee */
function defaultPlantAssignee(plant) {
  const map = {
    湿法分厂: "湿法分厂值班",
    选矿分厂: "选矿分厂值班",
    尾矿库作业区: "尾矿库值班"
  };
  return map[plant] || "当班值班";
}

/* ensureAlertAssignees */
function ensureAlertAssignees() {
  (data?.alerts || []).forEach((item) => {
    if (!item.assignee) item.assignee = defaultPlantAssignee(item.plant);
  });
}

/* 保证每个分厂都有若干条告警（演示用，按 id 幂等补齐） */
function ensurePlantDemoAlerts() {
  const extras = [
    {
      alert: {
        id: "EVT-20261120-T01",
        level: 2,
        type: "非法闯入",
        place: "坝前马道",
        plant: "尾矿库作业区",
        status: "待签收",
        time: "09:18",
        wait: "00:42",
        timeout: false,
        person: "未知人员",
        rule: "R-IN-TAIL 坝前禁入",
        camera: "cam-31",
        x: 438,
        y: 472,
        org: "尾矿库值班",
        assignee: "尾矿库值班",
        role: "坝体巡视",
        eventIds: ["SE-20261120-T01"],
        notify: "待办",
        timeline: [{ status: "正式告警", time: "09:18", actor: "定位规则", note: "坝前禁入区出现人员" }],
      },
      event: {
        id: "SE-20261120-T01",
        source: "定位",
        locTrigger: "围栏边界",
        type: "非法闯入",
        level: 2,
        status: "已升告警",
        time: "09:18",
        plant: "尾矿库作业区",
        zoneId: "z-tail",
        place: "坝前马道",
        x: 438,
        y: 472,
        alertId: "EVT-20261120-T01",
        person: "未知人员",
      },
    },
    {
      alert: {
        id: "EVT-20261120-T02",
        level: 3,
        type: "异常滞留",
        place: "回水泵站",
        plant: "尾矿库作业区",
        status: "核查中",
        time: "08:40",
        wait: "01:12",
        timeout: false,
        person: "巡视班",
        rule: "R-LG 限制区停留超过 15 分钟",
        camera: "cam-31",
        x: 452,
        y: 498,
        org: "尾矿库值班",
        assignee: "尾矿库值班",
        role: "坝体巡视",
        eventIds: ["SE-20261120-T02"],
        notify: "待办",
        lastAction: "签收",
        timeline: [
          { status: "正式告警", time: "08:40", actor: "定位规则", note: "泵站平台停留超时" },
          { status: "签收", time: "08:46", actor: "李成", note: "值班签收" },
          { status: "核查中", time: "08:46", actor: "李成", note: "进入核查" },
        ],
      },
      event: {
        id: "SE-20261120-T02",
        source: "定位",
        locTrigger: "人员定位",
        type: "异常滞留",
        level: 3,
        status: "已升告警",
        time: "08:40",
        plant: "尾矿库作业区",
        zoneId: "z-tail",
        place: "回水泵站",
        x: 452,
        y: 498,
        alertId: "EVT-20261120-T02",
        person: "巡视班",
      },
    },
    {
      alert: {
        id: "EVT-20261120-M01",
        level: 3,
        type: "安全帽缺失",
        place: "破碎区",
        plant: "选矿分厂",
        status: "待签收",
        time: "14:06",
        wait: "00:18",
        timeout: false,
        person: "未识别人员",
        rule: "R-HL 未戴安全帽",
        camera: "cam-22",
        x: 132,
        y: 410,
        org: "选矿分厂值班",
        assignee: "选矿分厂值班",
        role: "当班值班员",
        eventIds: ["SE-20261120-M01"],
        notify: "待办",
        timeline: [{ status: "正式告警", time: "14:06", actor: "视频AI", note: "破碎口未戴安全帽" }],
      },
      event: {
        id: "SE-20261120-M01",
        source: "视频AI",
        type: "安全帽缺失",
        level: 3,
        status: "已升告警",
        time: "14:06",
        plant: "选矿分厂",
        place: "破碎区",
        camera: "cam-22",
        x: 132,
        y: 410,
        confidence: 91,
        alertId: "EVT-20261120-M01",
        person: "未识别人员",
      },
    },
  ];
  data.alerts = data.alerts || [];
  data.events = data.events || [];
  extras.forEach((row) => {
    if (!data.alerts.some((item) => item.id === row.alert.id)) data.alerts.push(row.alert);
    if (!data.events.some((item) => item.id === row.event.id)) data.events.push(row.event);
  });
}

/* pushLog */
function pushLog(item, status, note) {
  item.status = status;
  item.timeline = item.timeline || [];
  item.timeline.push({ status, time: nowTime(), actor: data.operator.name, note });
}

/* plantName */
function plantName(id) {
  return data.plants.find((item) => item.id === id)?.name || id || "—";
}

/* DEFAULT_AI_ALGOS */
const DEFAULT_AI_ALGOS = [
  {
    id: "helmet",
    code: "helmet-v3.2",
    name: "安全帽佩戴",
    category: "劳保穿戴",
    eventName: "安全帽缺失",
    eventTypeId: "et-helm",
    enabled: true,
    confidence: 80,
    interval: 30,
    roi: "全画面",
    strategy: "先复核后告警",
    level: 2,
    desc: "作业区未佩戴安全帽，覆盖矿区冶炼厂常见违章。"
  },
  {
    id: "ppe",
    code: "ppe-v1.4",
    name: "劳保服穿戴",
    category: "劳保穿戴",
    eventName: "劳保服缺失",
    eventTypeId: "et-ppe",
    enabled: true,
    confidence: 75,
    interval: 60,
    roi: "全画面",
    strategy: "先复核后告警",
    level: 3,
    desc: "作业区未按规定穿戴劳保服。"
  },
  {
    id: "smoke",
    code: "smoke-v2.0",
    name: "烟雾检测",
    category: "烟火",
    eventName: "烟雾",
    eventTypeId: "et-smoke",
    enabled: true,
    confidence: 70,
    interval: 20,
    roi: "全画面",
    strategy: "先复核后告警",
    level: 2,
    desc: "矿区冶炼厂烟雾异常，可与明火结果融合上屏。"
  },
  {
    id: "fire",
    code: "fire-v2.1",
    name: "明火检测",
    category: "烟火",
    eventName: "明火",
    eventTypeId: "et-fire",
    enabled: true,
    confidence: 78,
    interval: 15,
    roi: "全画面",
    strategy: "先复核后告警",
    level: 1,
    desc: "明火识别，覆盖焊接误报比对。"
  },
  {
    id: "intrusion",
    code: "intrusion-v1.8",
    name: "区域入侵检测",
    category: "区域入侵",
    eventName: "区域入侵",
    eventTypeId: "et-inv",
    enabled: true,
    confidence: 72,
    interval: 20,
    roi: "关联区域",
    strategy: "先复核后告警",
    level: 1,
    desc: "视频入侵；置信度偏低时先复核再进告警中心。"
  }
];

/* aiAlgos */
function aiAlgos() {
  return data.aiAlgos || DEFAULT_AI_ALGOS;
}

/* defaultAiBinding */
function defaultAiBinding(algo) {
  return {
    algoId: algo.id,
    enabled: true,
    confidence: algo.confidence,
    interval: algo.interval,
    roi: algo.roi
  };
}

/* hashText */
function hashText(text) {
  let h = 0;
  String(text || "").split("").forEach((ch) => {
    h = (h * 31 + ch.charCodeAt(0)) | 0;
  });
  return Math.abs(h);
}

/* seedAiBindingsForCam */
function seedAiBindingsForCam(cam) {
  const algos = aiAlgos();
  const h = hashText(cam.id);
  if (!cam.online || h % 9 === 0) return [];
  const area = `${cam.area || ""} ${cam.name || ""}`;
  const picks = new Set(["helmet"]);
  if (/电积|萃取|沉钴|溶液|溶剂|车间/.test(area)) {
    picks.add("ppe");
    picks.add("smoke");
  }
  if (/矿坑|大门|围墙|总降|球机/.test(area) || cam.form === "球机") picks.add("intrusion");
  if (/配电|高配/.test(area) || h % 5 === 0) {
    picks.add("smoke");
    picks.add("fire");
  }
  if (h % 3 === 0) picks.add("ppe");
  return [...picks].map((id) => {
    const algo = algos.find((row) => row.id === id);
    if (!algo) return null;
    const bind = defaultAiBinding(algo);
    bind.enabled = algo.enabled !== false && (id === "helmet" || h % 11 !== 0);
    if (id === "intrusion") bind.roi = "关联区域";
    return bind;
  }).filter(Boolean);
}

/* ensureAiEventType */
function ensureAiEventType(seed) {
  const list = data.eventTypes || (data.eventTypes = []);
  let et = list.find((row) => row.id === seed.id);
  if (!et) {
    et = { ...seed };
    list.push(et);
  }
  Object.assign(et, {
    name: seed.name,
    code: seed.code,
    source: seed.source,
    strategy: seed.strategy,
    level: seed.level,
    sla: seed.sla,
    desc: seed.desc,
    ruleId: seed.ruleId
  });
  return et;
}

/* ensureAiRule */
function ensureAiRule(seed) {
  const list = data.rules || (data.rules = []);
  let rule = list.find((row) => row.id === seed.id);
  if (!rule) {
    rule = {
      zone: (data.zones || [])[0]?.id || "",
      zoneIds: [],
      status: "启用",
      version: "v1.0",
      stay: 0,
      window: 180,
      recover: 30,
      shift: "全天",
      dedup: "",
      merge: "",
      suppress: "",
      org: (data.orgs || [])[0] || "",
      role: "当班值班员",
      notify: NOTIFY_WAYS[0],
      history: [],
      ...seed
    };
    list.push(rule);
  }
  if (seed.type) rule.type = seed.type;
  if (seed.name) rule.name = seed.name;
  return rule;
}

/* ensureAiSysParams */
function ensureAiSysParams() {
  const list = data.sysParams || (data.sysParams = []);
  const extras = [
    { id: "sp-ai-conf", group: "视频AI", name: "默认置信度", code: "AI_CONFIDENCE", value: "80", unit: "%", note: "通道未单独设置时使用" },
    { id: "sp-ai-int", group: "视频AI", name: "默认识别间隔", code: "AI_INTERVAL", value: "30", unit: "秒", note: "同通道同算法最短告警间隔" },
    { id: "sp-ai-dedup", group: "视频AI", name: "融合去重窗口", code: "AI_FUSION_DEDUP", value: "120", unit: "秒", note: "同类结果空间匹配后合并上屏" },
    { id: "sp-ai-radius", group: "视频AI", name: "空间匹配半径", code: "AI_MATCH_RADIUS", value: "15", unit: "米", note: "多路识别归并同一事件" }
  ];
  extras.forEach((row) => {
    if (!list.some((item) => item.id === row.id || item.code === row.code)) list.push(row);
  });
}

/* migrateAiTypeNames */
function migrateAiTypeNames() {
  const rename = { 烟火: "明火" };
  const apply = (row) => {
    if (row && rename[row.type]) row.type = rename[row.type];
  };
  (data.events || []).forEach(apply);
  (data.alerts || []).forEach(apply);
  (data.eventTypes || []).forEach((et) => {
    if (et.id === "et-fire" || et.name === "烟火") {
      et.name = "明火";
      et.desc = et.desc?.replace("烟火", "明火") || "明火识别。先告警后复核。";
    }
  });
  (data.rules || []).forEach((rule) => {
    if (rule.id === "R-FR" || rule.type === "烟火") {
      rule.type = "明火";
      if (rule.name === "烟火识别") rule.name = "明火识别";
    }
  });
}

/* ensureAiDemoEvents */
function ensureAiDemoEvents() {
  const cams = (data.cameras || []).filter((c) => c.x != null);
  const pick = (i) => cams[i % Math.max(cams.length, 1)] || (data.cameras || [])[0];
  const samples = [
    {
      id: "AI-20261108-201",
      type: "劳保服缺失",
      typeCode: "PPE",
      algo: "ppe-v1.4",
      level: 3,
      confidence: 83,
      camera: pick(2),
      note: "作业区未穿戴劳保服，先告警后复核"
    },
    {
      id: "AI-20261108-202",
      type: "烟雾",
      typeCode: "SMOKE",
      algo: "smoke-v2.0",
      level: 2,
      confidence: 76,
      camera: pick(4),
      note: "槽区烟雾，与明火结果做空间匹配"
    }
  ];
  const events = data.events || (data.events = []);
  samples.forEach((row) => {
    if (events.some((ev) => ev.id === row.id)) return;
    const cam = row.camera;
    if (!cam) return;
    events.unshift({
      id: row.id,
      type: row.type,
      typeCode: row.typeCode,
      level: row.level,
      status: "待复核",
      confidence: row.confidence,
      time: "16:20",
      camera: cam.id,
      place: cam.area || cam.name,
      plant: plantName(cam.plant),
      x: cam.x,
      y: cam.y,
      precision: "摄像头点位",
      algo: row.algo,
      timeout: false,
      alertId: "",
      reason: "",
      note: row.note,
      source: "视频AI",
      sourceEventId: row.id,
      entryPath: "先告警后复核",
      zoneId: cam.zone || "",
      coordPrecision: "摄像头点位",
      subjectKind: "未知",
      person: "",
      ruleId: row.typeCode === "PPE" ? "R-PPE" : "R-SM",
      deviceId: cam.id,
      payload: { algo: row.algo, confidence: row.confidence, camera_id: cam.id }
    });
  });
}

/* ensureAiCatalog */
function ensureAiCatalog() {
  if (!Array.isArray(data.aiAlgos) || !data.aiAlgos.length) {
    data.aiAlgos = DEFAULT_AI_ALGOS.map((row) => ({ ...row }));
  } else {
    DEFAULT_AI_ALGOS.forEach((seed) => {
      if (!data.aiAlgos.some((row) => row.id === seed.id)) data.aiAlgos.push({ ...seed });
    });
  }
  migrateAiTypeNames();
  ensureAiEventType({
    id: "et-ppe",
    code: "PPE",
    name: "劳保服缺失",
    level: 3,
    source: "视频AI",
    strategy: "先复核后告警",
    sla: "30分钟",
    enabled: true,
    desc: "作业区未穿戴劳保服。",
    ruleId: "R-PPE"
  });
  ensureAiEventType({
    id: "et-smoke",
    code: "SMOKE",
    name: "烟雾",
    level: 2,
    source: "视频AI",
    strategy: "先复核后告警",
    sla: "15分钟",
    enabled: true,
    desc: "烟雾识别，可与明火融合上屏。",
    ruleId: "R-SM"
  });
  ensureAiEventType({
    id: "et-rpt",
    code: "FIELD",
    name: "现场隐患",
    level: 3,
    source: "人工上报",
    strategy: "直接进正式告警",
    sla: "30分钟",
    enabled: true,
    desc: "现场人员上报隐患，直接进正式告警。",
    ruleId: "R-RPT"
  });
  ensureAiRule({
    id: "R-PPE",
    name: "作业区必须穿戴劳保服",
    type: "劳保服缺失",
    sla: "30分钟",
    level: 3
  });
  ensureAiRule({
    id: "R-SM",
    name: "烟雾识别",
    type: "烟雾",
    sla: "15分钟",
    level: 2
  });
  ensureAiRule({
    id: "R-RPT",
    name: "现场隐患上报",
    type: "现场隐患",
    sla: "30分钟",
    level: 3,
    notify: "待办 + 短信"
  });
  ensureAiSysParams();
  (data.cameras || []).forEach((cam) => {
    if (!Array.isArray(cam.aiBindings)) cam.aiBindings = seedAiBindingsForCam(cam);
  });
  ensureAiDemoEvents();
}

/* RISK_LVL */
const RISK_LVL = { "重大": 1, "高": 2, "较高": 3, "中": 4, "低": 5 };

/* STRATEGIES */
const STRATEGIES = ["直接进正式告警", "先复核后告警"];

/* LEGACY_ALERT_STRATEGIES */
const LEGACY_ALERT_STRATEGIES = {
  "先告警后复核": "先复核后告警",
  "真警才进正式告警": "先复核后告警"
};

/* NOTIFY_WAYS */
const NOTIFY_WAYS = ["待办", "待办 + 短信", "待办 + 电话"];

/* normalizeAlertStrategy */
function normalizeAlertStrategy(value, fallback = "直接进正式告警") {
  const pick = LEGACY_ALERT_STRATEGIES[value] || value || fallback;
  return STRATEGIES.includes(pick) ? pick : STRATEGIES[0];
}

/* migrateAlertStrategies */
function migrateAlertStrategies() {
  (data.eventTypes || []).forEach((et) => {
    if (et.strategy) et.strategy = normalizeAlertStrategy(et.strategy);
  });
  (data.aiAlgos || []).forEach((row) => {
    if (row.strategy) row.strategy = normalizeAlertStrategy(row.strategy);
  });
  (data.zones || []).forEach((zone) => {
    if (zone.fenceAlert?.strategy) {
      zone.fenceAlert.strategy = normalizeAlertStrategy(zone.fenceAlert.strategy);
    }
  });
  (data.cameras || []).forEach((cam) => {
    (cam.aiBindings || []).forEach((row) => {
      if (row.strategy) row.strategy = normalizeAlertStrategy(row.strategy);
    });
  });
  [...(data.videoEvents || []), ...(data.events || [])].forEach((row) => {
    if (row.entryPath) row.entryPath = normalizeAlertStrategy(row.entryPath);
  });
}

/* isLocEventType */
function isLocEventType(et) {
  return et?.source === "定位";
}

/* eventTypeForRule */
function eventTypeForRule(rule) {
  if (!rule) return null;
  const byId = (data.eventTypes || []).find((row) => row.ruleId === rule.id);
  if (byId) return byId;
  return eventTypeByName(rule.type);
}

/* locRulesForZone */
function locRulesForZone(zoneId) {
  return (data.rules || []).filter((rule) => {
    if (rule.zone !== zoneId) return false;
    const et = eventTypeForRule(rule);
    return et && isLocEventType(et);
  });
}

/* ensureZoneFenceAlert */
function ensureZoneFenceAlert(zone) {
  if (zone.fenceAlert && typeof zone.fenceAlert === "object") {
    const locRule = locRulesForZone(zone.id)[0];
    const et = eventTypeForRule(locRule) || eventTypeByName(zone.fenceAlert.eventType || locRule?.type);
    zone.fenceAlert.strategy = normalizeAlertStrategy(zone.fenceAlert.strategy, et?.strategy);
    return zone.fenceAlert;
  }
  const locRule = locRulesForZone(zone.id)[0];
  const et = eventTypeForRule(locRule) || eventTypeByName(locRule?.type || "非法闯入");
  const riskLevel = RISK_LVL[zone.risk] || 3;
  zone.fenceAlert = {
    status: locRule?.status === "启用" ? "启用" : "停用",
    eventType: locRule?.type || "非法闯入",
    name: locRule?.name || `${zone.name}围栏告警`,
    stay: locRule?.stay ?? 60,
    window: locRule?.window ?? 300,
    recover: locRule?.recover ?? 60,
    level: locRule?.level ?? riskLevel,
    sla: locRule?.sla || "30分钟",
    org: locRule?.org || (data.orgs || [])[0] || "",
    role: locRule?.role || "",
    notify: locRule?.notify || NOTIFY_WAYS[0],
    shift: locRule?.shift || zone.hours || "",
    note: locRule?.note || "",
    strategy: normalizeAlertStrategy(et?.strategy, "直接进正式告警")
  };
  return zone.fenceAlert;
}

/* migrateSysRoleMenus */
function migrateSysRoleMenus() {
  (data.sysRoles || []).forEach((role) => {
    role.menus = (role.menus || []).map((name) => {
      if (name === "三维实景") return "安全综合监控";
      if (name === "视频与告警" || name === "视频监控") return "摄像头配置";
      return name;
    });
  });
}

/* migrateRuleZoneIds */
function migrateRuleZoneIds() {
  (data.rules || []).forEach((rule) => {
    if (!Array.isArray(rule.zoneIds) || !rule.zoneIds.length) {
      rule.zoneIds = rule.zone ? [rule.zone] : [];
    }
  });
}

/* migrateZoneFenceAlerts */
function migrateZoneFenceAlerts() {
  (data.zones || []).forEach(ensureZoneFenceAlert);
}

/* defaultAdmissionRange */
function defaultAdmissionRange() {
  const y = new Date().getFullYear();
  return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
}

/* normalizeAdmissionRow */
function normalizeAdmissionRow(row, zone) {
  const range = defaultAdmissionRange();
  const next = {
    person: row?.person || "",
    hours: row?.hours || zone?.hours || "全天",
    permit: false,
    startDate: row?.startDate || range.startDate,
    endDate: row?.endDate || range.endDate
  };
  return next;
}

/* ensureZoneAdmissions */
function ensureZoneAdmissions(zone) {
  if (Array.isArray(zone.admissions) && zone.admissions.length) {
    zone.admissions = zone.admissions.map((row) => normalizeAdmissionRow(row, zone));
    return zone.admissions;
  }
  const rows = [];
  const jobs = zone.jobs || [];
  const wl = parseWhitelistLines(zone.whitelist).filter(Boolean);
  const people = [...new Set([...jobs, ...wl])];
  if (people.length) {
    people.forEach((person) => {
      rows.push(normalizeAdmissionRow({
        person,
        hours: zone.hours || "全天"
      }, zone));
    });
  }
  zone.admissions = rows;
  return zone.admissions;
}

/* migrateZoneAdmissions */
function migrateZoneAdmissions() {
  (data.zones || []).forEach(ensureZoneAdmissions);
}

/* eventTypeByName */
function eventTypeByName(name) {
  return (data.eventTypes || []).find((row) => row.name === name);
}

/* zoneById */
function zoneById(id) {
  return (data.zones || []).find((row) => row.id === id);
}

/* parseWhitelistLines */
function parseWhitelistLines(text) {
  const lines = String(text || "")
    .split(/[\n,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return lines.length ? lines : [""];
}

/* WORK_ACTIVE */
const WORK_ACTIVE = ["已签发", "作业中", "待销项"];

/* WORK_LEVEL_NAME */
const WORK_LEVEL_NAME = { 0: "特级", 1: "一级", 2: "二级", 3: "三级" };

/* WORK_APPROVAL_DEFAULT */
const WORK_APPROVAL_DEFAULT = [
  { step: "作业单位意见", role: "作业负责人" },
  { step: "区域单位意见", role: "分厂值班员" },
  { step: "安全管理部门意见", role: "安环专工" },
  { step: "公司领导审批意见", role: "公司领导" }
];

/* workTypeById */
function workTypeById(id) {
  return (data.workTypes || []).find((row) => row.id === id) || null;
}

/* workTypeLevels */
function workTypeLevels(type) {
  const rows = (type?.levels || []).map(Number).filter((n) => WORK_LEVEL_NAME[n] != null);
  return rows.length ? rows : [type?.level || 2];
}

/* zoneForAlertPlace */
function zoneForAlertPlace(alert) {
  const place = alert?.place || "";
  return (data.zones || []).find((zone) => zone.name === place || zone.mapLabel === place) || null;
}

/* workClock */
function workClock() {
  return data.workClock || "2026-11-06 10:30";
}

/* workStampFromRecord */
function workStampFromRecord(row) {
  const m = String(row?.id || "").match(/(\d{8})/);
  if (m) {
    const d = m[1];
    const t = (row.time && String(row.time).includes(":")) ? String(row.time).slice(-5) : "12:00";
    return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} ${t}`;
  }
  return workClock();
}

/* workInWindow */
function workInWindow(order, at) {
  const t = Date.parse(String(at || workClock()).replace(" ", "T"));
  const a = Date.parse(String(order.start || "").replace(" ", "T"));
  const b = Date.parse(String(order.end || "").replace(" ", "T"));
  if (!Number.isFinite(t) || !Number.isFinite(a) || !Number.isFinite(b)) return WORK_ACTIVE.includes(order.status);
  return t >= a && t <= b;
}

/* workEventTypeNames */
function workEventTypeNames(name) {
  if (name === "明火" || name === "烟火") return ["明火", "烟火"];
  return [name];
}

/* workTypeSuppresses */
function workTypeSuppresses(type, eventType) {
  const list = type?.suppressEventTypes || [];
  const names = workEventTypeNames(eventType);
  return list.some((item) => names.includes(item) || workEventTypeNames(item).includes(eventType));
}

/* workIntrusionType */
function workIntrusionType(eventType) {
  return eventType === "非法闯入" || eventType === "区域入侵";
}

/* workPersonOnTicket */
function workPersonOnTicket(order, person) {
  if (!person) return false;
  const name = personNameFromEventField(person);
  return (order.people || []).some((row) => row.name === name);
}

/* matchingSuppressWorkOrders */
function matchingSuppressWorkOrders({ zoneId, place, eventType, person, at } = {}) {
  const when = at || workClock();
  const zone = zoneId ? zoneById(zoneId) : zoneForAlertPlace({ place });
  if (!zone || !eventType) return [];
  return (data.workOrders || []).filter((order) => {
    if (!WORK_ACTIVE.includes(order.status)) return false;
    if (!(order.zoneIds || []).includes(zone.id)) return false;
    if (!workInWindow(order, when)) return false;
    const type = workTypeById(order.typeId);
    if (!workTypeSuppresses(type, eventType)) return false;
    if (workIntrusionType(eventType) && person && !workPersonOnTicket(order, person)) return false;
    return true;
  });
}

/* recordWorkSuppression */
function recordWorkSuppression(order, payload) {
  order.suppressions = order.suppressions || [];
  if (payload.eventId && order.suppressions.some((row) => row.eventId === payload.eventId)) return;
  if (!payload.eventId && payload.alertId && order.suppressions.some((row) => row.alertId === payload.alertId)) return;
  order.suppressions.unshift({
    eventId: payload.eventId || "",
    alertId: payload.alertId || "",
    type: payload.type || "",
    time: payload.time || nowTime(),
    place: payload.place || "",
    note: payload.note || "识别未升告警"
  });
}

/* suppressAlertByWork */
function suppressAlertByWork(alert, order) {
  if (!alert || alert.workSuppressed) return;
  alert.workSuppressed = true;
  alert.suppressedBy = order.id;
  pushLog(alert, "已办结", `有效工单 ${order.id} 抑制升告警`);
  recordWorkSuppression(order, {
    alertId: alert.id,
    type: alert.type,
    time: alert.time,
    place: alert.place,
    note: "正式告警已抑制，不进待办"
  });
}

/* linkReviewEventToWorkOrder */
function linkReviewEventToWorkOrder(event, order) {
  if (!event || !order) return;
  event.workOrderId = order.id;
  event.note = event.note || `关联有效工单 ${order.id}，请先核对作业许可`;
  recordWorkSuppression(order, {
    eventId: event.id,
    type: event.type,
    time: event.time,
    place: event.place,
    note: "识别复核关联工单"
  });
  if (event.alertId) {
    const linked = (data.alerts || []).find((row) => row.id === event.alertId);
    if (linked) suppressAlertByWork(linked, order);
  }
}

/* isManualAlert */
function isManualAlert(alert) {
  if (!alert) return false;
  if (alert.person === "人工上报" || alert.person === "值班登记") return true;
  return (alert.timeline || []).some((row) => (row.note || "").includes("人工上报") || row.status === "人工登记");
}

/* applyWorkAlertSuppression */
function applyWorkAlertSuppression() {
  (data.alerts || []).forEach((alert) => {
    if (!isOpenAlert(alert) || isManualAlert(alert)) return;
    const hits = matchingSuppressWorkOrders({
      place: alert.place,
      eventType: alert.type,
      person: alert.person,
      at: workStampFromRecord(alert)
    });
    if (hits[0]) suppressAlertByWork(alert, hits[0]);
  });
  videoEvents().forEach((event) => {
    if (!["待复核", "真警"].includes(event.status)) return;
    if (event.workOrderId) return;
    const hits = matchingSuppressWorkOrders({
      place: event.place,
      eventType: event.type,
      person: event.person,
      at: workStampFromRecord(event)
    });
    if (hits[0]) linkReviewEventToWorkOrder(event, hits[0]);
  });
  ensureWorkSuppressDemo();
}

/* ensureWorkSuppressDemo */
function ensureWorkSuppressDemo() {
  const order = (data.workOrders || []).find((row) => row.id === "WO-261106-01");
  if (!order || !WORK_ACTIVE.includes(order.status)) return;
  const type = workTypeById(order.typeId);
  if (!workTypeSuppresses(type, "明火")) return;
  data.events = data.events || [];
  const id = "AI-20261106-HOT";
  let ev = data.events.find((row) => row.id === id);
  const cam = (data.cameras || []).find((row) => row.zone === "z-crush") || {};
  if (!ev) {
    ev = {
      id,
      source: "视频AI",
      sourceEventId: id,
      type: "明火",
      typeCode: "FIRE",
      algo: "fire-v2.1",
      level: 2,
      status: "待复核",
      confidence: 88,
      time: "10:18",
      camera: cam.id || "",
      place: "磨矿区",
      plant: "选矿分厂",
      x: cam.x,
      y: cam.y,
      workOrderId: order.id,
      note: `关联有效工单 ${order.id}，请先核对作业许可`,
      payload: { algo: "fire-v2.1", camera_id: cam.id || "" }
    };
    data.events.unshift(ev);
  }
  linkReviewEventToWorkOrder(ev, order);
}

/* EMPLOYEE_LOC_SEED */
const EMPLOYEE_LOC_SEED = {
  "李成": { code: "DZW-H-1088", team: "值班甲班", tagId: "TAG-1108", locMode: "UWB", tagStatus: "已绑定", tagBattery: "91%", tagHeartbeat: "09:18" },
  "张卫东": { code: "DZW-H-1001", team: "萃取甲班", job: "萃取操作工", tagId: "TAG-2201", locMode: "UWB", tagStatus: "已绑定", tagBattery: "82%", tagHeartbeat: "11:42" },
  "穆萨": { code: "DZW-H-1002", team: "电积甲班", job: "电积巡检", tagId: "TAG-3308", locMode: "UWB", tagStatus: "已绑定", tagBattery: "76%", tagHeartbeat: "11:40" },
  "陈立": { code: "DZW-C-2088", team: "现场施工", job: "外来承包商", tagId: "TAG-8841", locMode: "UWB", tagStatus: "已绑定", tagBattery: "64%", tagHeartbeat: "11:32" },
  "王慧": { code: "DZW-H-1004", team: "浸出甲班", job: "浸出班长", tagId: "TAG-7712", locMode: "UWB", tagStatus: "已绑定", tagBattery: "48%", tagHeartbeat: "11:52" },
  "卡比拉": { code: "DZW-T-3001", team: "坝体巡视", job: "坝体巡视", tagId: "TAG-GPS-09", locMode: "GPS", tagStatus: "已绑定", tagBattery: "71%", tagHeartbeat: "11:45" },
  "赵宁": { code: "DZW-M-2001", team: "值班甲班" },
  "刘洋": { code: "DZW-T-3008", team: "值班甲班", tagId: "TAG-GPS-12", locMode: "GPS", tagStatus: "已绑定", tagBattery: "88%", tagHeartbeat: "11:46" },
  "周安": { code: "DZW-A-4001" },
  "张磊": { code: "DZW-M-2011", team: "破碎班", job: "破碎巡检", tagId: "TAG-6602", locMode: "UWB", tagStatus: "已绑定", tagBattery: "80%", tagHeartbeat: "11:41" },
  "苏晨": { code: "DZW-A-4002" }
};

/* employeeById */
function employeeById(id) {
  return (data.employees || []).find((row) => row.id === id) || null;
}

/* employeeByName */
function employeeByName(name) {
  return (data.employees || []).find((row) => row.name === name) || null;
}

/* employeeByUserId */
function employeeByUserId(userId) {
  if (!userId) return null;
  return (data.employees || []).find((row) => row.userId === userId) || null;
}

/* bindEmployeeUser */
function bindEmployeeUser(emp, userId) {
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

/* defaultWorkTrainings */
function defaultWorkTrainings() {
  return [
    { id: "tr-001", person: "张磊", course: "动火安全专项培训", kind: "培训", result: "通过", score: "", time: "2026-09-20", source: "仿真培训平台" },
    { id: "tr-002", person: "张磊", course: "动火仿真操作考核 L2", kind: "操作考核", result: "通过", score: "92", time: "2026-10-15", source: "仿真培训平台" },
    { id: "tr-003", person: "穆萨", course: "高处作业年度复训", kind: "培训", result: "通过", score: "", time: "2026-08-05", source: "公司培训系统" },
    { id: "tr-004", person: "穆萨", course: "高处仿真操作考核", kind: "操作考核", result: "通过", score: "88", time: "2026-08-12", source: "仿真培训平台" },
    { id: "tr-005", person: "陈立", course: "受限空间入场培训", kind: "培训", result: "通过", score: "", time: "2026-07-01", source: "公司培训系统" },
    { id: "tr-006", person: "陈立", course: "受限空间仿真操作考核", kind: "操作考核", result: "未通过", score: "58", time: "2026-07-08", source: "仿真培训平台" },
    { id: "tr-007", person: "卡比拉", course: "高处作业入场培训", kind: "培训", result: "通过", score: "", time: "2026-06-18", source: "公司培训系统" },
    { id: "tr-008", person: "赵宁", course: "监护人角色培训", kind: "培训", result: "通过", score: "", time: "2026-05-10", source: "公司培训系统" }
  ];
}

/* ensureWorkTrainings */
function ensureWorkTrainings() {
  const seeds = defaultWorkTrainings();
  if (!Array.isArray(data.workTrainings) || !data.workTrainings.length) {
    data.workTrainings = seeds.map((row) => ({ ...row }));
  } else {
    seeds.forEach((seed) => {
      if (!data.workTrainings.some((row) => row.id === seed.id)) {
        data.workTrainings.push({ ...seed });
      }
    });
  }
  (data.workTrainings || []).forEach((row) => {
    if (!row.employeeId && row.person) {
      const emp = employeeByName(row.person);
      if (emp) row.employeeId = emp.id;
    }
  });
}

/* syncCertLedgersFromWorkCerts */
function syncCertLedgersFromWorkCerts() {
  const other = (data.sysLedgers || []).filter((row) => row.kind !== "证照" || !String(row.id).startsWith("ZZ-WK-"));
  const certRows = (data.workCerts || []).map((row) => ({
    id: `ZZ-WK-${row.employeeId || row.person}-${row.cert}`,
    kind: "证照",
    title: `${row.person} · ${row.cert}`,
    place: row.person,
    owner: row.person,
    status: row.status === "合格" ? "有效" : row.status,
    due: row.due || "—",
    note: row.no || ""
  }));
  data.sysLedgers = other.concat(certRows);
}

/* emptyLocFields */
function emptyLocFields() {
  return {
    team: "",
    tagId: "",
    locMode: "",
    tagStatus: "未绑定",
    tagBattery: "",
    tagHeartbeat: ""
  };
}

/* defaultEmployees */
function defaultEmployees() {
  const fromUser = (user, kind = "自有") => ({
    id: `em-${user.id.slice(2)}`,
    name: user.name,
    code: "",
    org: user.org || "",
    job: user.role || "",
    kind: user.role === "承包商" ? "承包商" : kind,
    status: user.status === "临时" ? "在册" : (user.status === "停用" ? "离场" : "在册"),
    userId: user.id,
    mobile: user.mobile || "",
    note: "",
    ...emptyLocFields()
  });
  const workNames = new Set((defaultWorkCerts().map((row) => row.person)));
  const rows = [];
  (data.sysUsers || []).forEach((user) => {
    if (!["现场作业", "承包商", "分厂值班员", "公司领导", "安环专工"].includes(user.role)) return;
    if (user.name === "系统管理员") return;
    rows.push(fromUser(user));
  });
  workNames.forEach((name) => {
    if (rows.some((row) => row.name === name)) return;
    const user = (data.sysUsers || []).find((u) => u.name === name);
    rows.push({
      id: `em-${name}`,
      name,
      code: "",
      org: user?.org || "",
      job: user?.role || "现场作业",
      kind: user?.role === "承包商" ? "承包商" : "自有",
      status: "在册",
      userId: user?.id || "",
      mobile: user?.mobile || "",
      note: "",
      ...emptyLocFields()
    });
  });
  return rows;
}

/* ensureEmployees */
function ensureEmployees() {
  const seeds = defaultEmployees();
  if (!Array.isArray(data.employees) || !data.employees.length) {
    data.employees = seeds.map((row) => ({ ...row }));
  } else {
    seeds.forEach((seed) => {
      if (!data.employees.some((row) => row.id === seed.id || row.name === seed.name)) {
        data.employees.push({ ...seed });
      }
    });
  }
  ensureWorkTrainings();
  (data.employees || []).forEach((emp) => {
    if (!emp.tagStatus) emp.tagStatus = emp.tagId ? "已绑定" : "未绑定";
    if (emp.team == null) emp.team = "";
    if (emp.tagId == null) emp.tagId = "";
    if (emp.locMode == null) emp.locMode = "";
    if (emp.tagBattery == null) emp.tagBattery = "";
    if (emp.tagHeartbeat == null) emp.tagHeartbeat = "";
    const locSeed = EMPLOYEE_LOC_SEED[emp.name];
    if (locSeed && !emp.tagId && !emp.code) {
      Object.assign(emp, locSeed);
    }
    (data.workCerts || []).forEach((cert) => {
      if (cert.person === emp.name) cert.employeeId = emp.id;
    });
    (data.workTrainings || []).forEach((row) => {
      if (row.person === emp.name) row.employeeId = emp.id;
    });
    if (!emp.userId) {
      const user = (data.sysUsers || []).find((u) => u.name === emp.name);
      if (user) bindEmployeeUser(emp, user.id);
    } else {
      const user = (data.sysUsers || []).find((u) => u.id === emp.userId);
      if (user && user.employeeId !== emp.id) user.employeeId = emp.id;
    }
  });
  (data.sysUsers || []).forEach((user) => {
    if (user.employeeId) return;
    const emp = employeeByUserId(user.id);
    if (emp) user.employeeId = emp.id;
  });
  ensurePeopleLinked();
}

/* lookupWorkCert */
function lookupWorkCert(person, cert) {
  if (!person || !cert) return { qual: "合格", certNo: "" };
  const emp = employeeByName(person);
  const row = (data.workCerts || []).find((item) => item.cert === cert && (
    (emp && item.employeeId === emp.id) || item.person === person
  ));
  if (!row) return { qual: "缺失", certNo: "" };
  return { qual: row.status || "合格", certNo: row.no || "" };
}

/* workExtras */
function workExtras(type) {
  return type?.extras || {};
}

/* cloneWorkMeasures */
function cloneWorkMeasures(type) {
  return (type?.measures || []).map((row) => {
    const name = typeof row === "string" ? row : row.name;
    const keys = typeof row === "string" ? [] : (row.fills || []);
    const fills = {};
    keys.forEach((key) => { fills[key] = ""; });
    return { name, result: "", confirmer: "", fills };
  });
}

/* workTypeApprovalChain */
function workTypeApprovalChain(type) {
  return Array.isArray(type?.approval) ? type.approval : [];
}

/* cloneWorkApprovals */
function cloneWorkApprovals(type) {
  const chain = workTypeApprovalChain(type);
  const steps = chain.length ? chain : WORK_APPROVAL_DEFAULT;
  return steps.map((row) => ({
    step: row.step,
    role: row.role,
    result: "",
    opinion: "",
    actor: "",
    time: ""
  }));
}

/* defaultWorkTypeSeeds */
function defaultWorkTypeSeeds() {
  return [
    {
      id: "wt-hot",
      code: "HOT",
      name: "动火",
      level: 1,
      levelSet: "hot",
      levels: [0, 1, 2],
      enabled: true,
      zoneIds: ["z-crush", "z-wh", "z-stock", "z-unload"],
      workerRole: "现场作业",
      guardianRole: "当班值班员",
      approverRole: "分厂值班员",
      quals: [
        { role: "作业人", cert: "动火作业证", required: true },
        { role: "动火人", cert: "特种作业资格证", required: true },
        { role: "监护人", cert: "监护资格", required: true }
      ],
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", fills: [] },
        { name: "断开与动火设备相连接的所有管线，加盲板", fills: ["盲板块数"] },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", fills: [] },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", fills: [] },
        { name: "高处作业已采取防火花飞溅措施", fills: [] },
        { name: "动火点周围易燃物已清除", fills: [] },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", fills: [] },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", fills: [] },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", fills: ["消防带根数", "灭火器个数", "铁锹把数", "消防沙桶数", "灭火毯块数"] },
        { name: "其他安全措施", fills: ["说明"] }
      ],
      approval: WORK_APPROVAL_DEFAULT.map((row) => ({ ...row })),
      riskOptions: ["火灾", "触电", "灼烫", "爆炸"],
      validityHours: 8,
      night: false,
      extras: {
        gas: true,
        gasStandard: "可燃气体浓度 <20%LEL",
        gasHint: "作业前 30 min 内应对动火现场进行气体采样分析，分析合格后方可进入；作业中如有必要应 2h 监测一次或加密。",
        gasLimit: 20,
        maxHours: 8,
        hotWorker: true,
        heightRequired: false
      },
      suppressEventTypes: ["明火", "烟雾"]
    },
    {
      id: "wt-height",
      code: "WAH",
      name: "高处",
      level: 2,
      levelSet: "height",
      levels: [1, 2, 3],
      enabled: true,
      zoneIds: ["z-ew", "z-tail", "z-cmd"],
      workerRole: "现场作业",
      guardianRole: "当班值班员",
      approverRole: "分厂值班员",
      quals: [
        { role: "作业人", cert: "高处作业证", required: true },
        { role: "监护人", cert: "监护资格", required: true }
      ],
      measures: [
        { name: "作业人员身体条件符合要求", fills: [] },
        { name: "作业人员着装符合工作要求", fills: [] },
        { name: "作业人员佩戴合格的安全帽", fills: [] },
        { name: "作业人员佩戴安全带，安全带高挂低用", fills: [] },
        { name: "作业人员携带有工具袋及安全绳", fills: [] },
        { name: "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定", fills: [] },
        { name: "垂直分层作业中间有隔离设施", fills: [] },
        { name: "上下梯子、绳子符合安全规定", fills: [] },
        { name: "承重梁、柱能承受作业过程最大负荷的要求", fills: [] },
        { name: "作业现场四周已设置警戒", fills: [] },
        { name: "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施", fills: [] },
        { name: "禁止在石棉瓦等不承重的物件上行走或停留", fills: [] },
        { name: "其他安全措施", fills: ["说明"] }
      ],
      approval: WORK_APPROVAL_DEFAULT.map((row) => ({ ...row })),
      riskOptions: ["高处坠落", "物体打击", "触电"],
      validityHours: 8,
      night: false,
      extras: {
        gas: false,
        heightRequired: true,
        hotWorker: false,
        maxHours: 8
      },
      suppressEventTypes: ["非法闯入", "区域入侵"]
    }
  ];
}

/* defaultWorkCerts */
function defaultWorkCerts() {
  return [
    { person: "张磊", cert: "动火作业证", no: "DH-049", status: "合格", due: "2027-06" },
    { person: "张磊", cert: "特种作业资格证", no: "049", status: "合格", due: "2027-06" },
    { person: "穆萨", cert: "动火作业证", no: "DH-051", status: "合格", due: "2027-03" },
    { person: "穆萨", cert: "高处作业证", no: "WAH-118", status: "合格", due: "2027-08" },
    { person: "穆萨", cert: "特种作业资格证", no: "051", status: "合格", due: "2027-03" },
    { person: "赵宁", cert: "监护资格", no: "GRD-012", status: "合格", due: "2027-12" },
    { person: "李成", cert: "监护资格", no: "GRD-007", status: "合格", due: "2027-12" },
    { person: "张卫东", cert: "受限空间作业证", no: "CSE-033", status: "合格", due: "2027-04" },
    { person: "陈立", cert: "受限空间作业证", no: "CSE-088", status: "过期", due: "2026-08" },
    { person: "卡比拉", cert: "高处作业证", no: "", status: "缺失", due: "" },
    { person: "赵宁", cert: "电工证", no: "EL-021", status: "合格", due: "2027-09" }
  ];
}

/* normalizeWorkMeasureTpl */
function normalizeWorkMeasureTpl(row) {
  if (typeof row === "string") return { name: row, fills: [] };
  return { name: row?.name || "", fills: Array.isArray(row?.fills) ? row.fills : [] };
}

/* normalizeWorkType */
function normalizeWorkType(type, seed) {
  const next = type || {};
  if (seed) {
    const oldMeasures = next.measures || [];
    const looksLegacy = !oldMeasures.length
      || oldMeasures.every((row) => typeof row === "string")
      || (typeof oldMeasures[0] !== "string" && oldMeasures.length < (seed.measures || []).length && seed.id === next.id);
    if (looksLegacy && seed.measures) next.measures = seed.measures.map((row) => ({ ...row, fills: [...(row.fills || [])] }));
    if (!Array.isArray(next.approval) || !next.approval.length) {
      next.approval = (seed.approval || WORK_APPROVAL_DEFAULT).map((row) => ({ ...row }));
    }
    if (!Array.isArray(next.levels) || !next.levels.length) next.levels = seed.levels ? [...seed.levels] : [next.level || 2];
    if (!next.levelSet) next.levelSet = seed.levelSet || "normal";
    if (!next.extras) next.extras = { ...(seed.extras || {}) };
    else next.extras = { ...(seed.extras || {}), ...next.extras };
    if (!Array.isArray(next.riskOptions) || !next.riskOptions.length) next.riskOptions = [...(seed.riskOptions || [])];
    if (seed.quals && (next.quals || []).length < seed.quals.length) next.quals = seed.quals.map((row) => ({ ...row }));
    if (!Array.isArray(next.suppressEventTypes)) next.suppressEventTypes = [...(seed.suppressEventTypes || [])];
  }
  next.measures = (next.measures || []).map(normalizeWorkMeasureTpl);
  if (!Array.isArray(next.approval) || !next.approval.length) {
    next.approval = WORK_APPROVAL_DEFAULT.map((row) => ({ ...row }));
  }
  next.approval = next.approval.map((row) => ({ step: row.step || "", role: row.role || "" }));
  delete next.flowId;
  next.quals = (next.quals || []).map((row) => ({ role: row.role || "", cert: row.cert || "", required: row.required !== false }));
  next.levels = workTypeLevels(next);
  next.extras = next.extras || {};
  next.riskOptions = next.riskOptions || [];
  next.suppressEventTypes = Array.isArray(next.suppressEventTypes) ? next.suppressEventTypes : [];
  delete next.permitSource;
  return next;
}

/* normalizeWorkOrderMeasure */
function normalizeWorkOrderMeasure(row) {
  if (typeof row === "string") return { name: row, result: "", confirmer: "", fills: {} };
  const fills = row.fills && typeof row.fills === "object" && !Array.isArray(row.fills) ? { ...row.fills } : {};
  let result = row.result || "";
  if (!result && row.done === true) result = "是";
  return { name: row.name || "", result, confirmer: row.confirmer || "", fills };
}

/* peopleByRole */
function peopleByRole(order, role) {
  return (order.people || []).filter((row) => row.roleOnTicket === role).map((row) => row.name).filter(Boolean);
}

/* firstPersonByRole */
function firstPersonByRole(order, role) {
  return peopleByRole(order, role)[0] || "";
}

/* normalizeWorkOrder */
function normalizeWorkOrder(order, type) {
  const next = order;
  next.measures = (next.measures || []).map(normalizeWorkOrderMeasure);
  next.people = (next.people || []).map((row) => {
    if (!row.cert || row.certNo) return row;
    const found = lookupWorkCert(row.name, row.cert);
    return { ...row, certNo: found.certNo, qual: row.qual || found.qual };
  });
  if (type && (!next.measures.length || next.measures.length < type.measures.length) && next.status === "草稿") {
    next.measures = cloneWorkMeasures(type);
  }
  if (!Array.isArray(next.approvals) || !next.approvals.length) {
    next.approvals = cloneWorkApprovals(type);
    if (["已签发", "作业中", "待销项", "已归档"].includes(next.status)) {
      next.approvals.forEach((row) => {
        row.result = "同意";
        row.opinion = "同意";
        row.actor = next.timeline?.find((t) => t.status === "已签发")?.actor || data.operator?.name || "";
        row.time = next.timeline?.find((t) => t.status === "已签发")?.time || "";
      });
    }
  }
  if (next.level == null) next.level = type?.level ?? workTypeLevels(type)[0] ?? 2;
  if (!next.applyOrg) next.applyOrg = next.plant || "";
  if (!next.applicant) next.applicant = firstPersonByRole(next, "申请人") || next.people?.[0]?.name || "";
  if (!next.content) next.content = next.place || "";
  if (!Array.isArray(next.risks)) next.risks = [];
  if (!next.riskNote) next.riskNote = "";
  if (!Array.isArray(next.gasChecks)) next.gasChecks = [];
  if (!next.briefBy) next.briefBy = firstPersonByRole(next, "作业负责人") || next.applicant || "";
  if (!next.briefedTo) next.briefedTo = peopleByRole(next, "作业人").join("、");
  if (!next.guardian) next.guardian = firstPersonByRole(next, "监护人");
  if (next.gasStandard == null) next.gasStandard = workExtras(type).gasStandard || "";
  delete next.source;
  delete next.externalNo;
  delete next.externalSystem;
  (next.timeline || []).forEach((row) => {
    if (typeof row.note === "string" && row.note.includes("关联许可")) row.note = "提交审批";
  });
  return next;
}

/* paperDemoOrders */
const PAPER_ARCHIVE_TICKET_IDS = new Set([
  "WO-261106-01",
  "WO-261106-04",
  "WO-261104-02",
  "WO-261015-04"
]);

function paperDemoOrders() {
  return {
    "WO-261106-01": {
      id: "WO-261106-01",
      typeId: "wt-hot",
      level: 1,
      status: "作业中",
      plant: "选矿分厂",
      applyOrg: "选矿分厂",
      applicant: "赵宁",
      content: "磨矿区支架加固焊接",
      hotSpot: "磨矿区支架焊缝",
      zoneIds: ["z-crush"],
      place: "磨矿区",
      start: "2026-11-06 08:00",
      end: "2026-11-06 16:00",
      people: [
        { name: "赵宁", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-012", qual: "合格" },
        { name: "张磊", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-049", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-051", qual: "合格" },
        { name: "张磊", roleOnTicket: "动火人", cert: "特种作业资格证", certNo: "049", qual: "合格" },
        { name: "赵宁", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-012", qual: "合格" }
      ],
      risks: ["火灾", "触电"],
      riskNote: "",
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", result: "是", confirmer: "赵宁", fills: {} },
        { name: "断开与动火设备相连接的所有管线，加盲板", result: "不适用", confirmer: "赵宁", fills: { 盲板块数: "" } },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", result: "是", confirmer: "赵宁", fills: {} },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", result: "是", confirmer: "赵宁", fills: {} },
        { name: "高处作业已采取防火花飞溅措施", result: "是", confirmer: "赵宁", fills: {} },
        { name: "动火点周围易燃物已清除", result: "是", confirmer: "赵宁", fills: {} },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", result: "是", confirmer: "赵宁", fills: {} },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", result: "是", confirmer: "赵宁", fills: { 消防带根数: "2", 灭火器个数: "2", 铁锹把数: "2", 消防沙桶数: "1", 灭火毯块数: "1" } },
        { name: "其他安全措施", result: "是", confirmer: "赵宁", fills: { 说明: "专人监护" } }
      ],
      gasChecks: [
        { time: "2026-11-06 07:37", lel: "0", sampler: "李成" }
      ],
      gasStandard: "可燃气体浓度 <20%LEL",
      briefBy: "赵宁",
      guardian: "赵宁",
      briefedTo: "张磊、穆萨",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "赵宁", time: "07:40" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "赵宁", time: "07:46" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:50" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "07:52" }
      ],
      timeline: [
        { status: "待审批", time: "07:40", actor: "张磊", note: "提交审批" },
        { status: "已签发", time: "07:52", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:05", actor: "张磊", note: "开始焊接" }
      ]
    },
    "WO-261106-03": {
      id: "WO-261106-03",
      typeId: "wt-height",
      level: 2,
      status: "已签发",
      plant: "湿法分厂",
      applyOrg: "湿法分厂",
      applicant: "李成",
      content: "铜电积区桁架检修",
      height: "20m",
      zoneIds: ["z-ew"],
      place: "铜电积区",
      start: "2026-11-06 08:00",
      end: "2026-11-06 16:00",
      people: [
        { name: "李成", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "李成", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-007", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业人", cert: "高处作业证", certNo: "WAH-118", qual: "合格" },
        { name: "李成", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-007", qual: "合格" }
      ],
      risks: ["高处坠落", "物体打击"],
      riskNote: "槽面边缘作业，工具防坠落。",
      measures: [
        { name: "作业人员身体条件符合要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员着装符合工作要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴合格的安全帽", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴安全带，安全带高挂低用", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员携带有工具袋及安全绳", result: "是", confirmer: "李成", fills: {} },
        { name: "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定", result: "否", confirmer: "李成", fills: {} },
        { name: "垂直分层作业中间有隔离设施", result: "否", confirmer: "李成", fills: {} },
        { name: "上下梯子、绳子符合安全规定", result: "否", confirmer: "李成", fills: {} },
        { name: "承重梁、柱能承受作业过程最大负荷的要求", result: "否", confirmer: "李成", fills: {} },
        { name: "作业现场四周已设置警戒", result: "是", confirmer: "李成", fills: {} },
        { name: "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施", result: "否", confirmer: "李成", fills: {} },
        { name: "禁止在石棉瓦等不承重的物件上行走或停留", result: "否", confirmer: "李成", fills: {} },
        { name: "其他安全措施", result: "是", confirmer: "李成", fills: { 说明: "槽顶周边设警戒" } }
      ],
      gasChecks: [],
      briefBy: "李成",
      guardian: "李成",
      briefedTo: "穆萨",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "李成", time: "08:20" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "李成", time: "08:26" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "08:32" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "08:36" }
      ],
      timeline: [
        { status: "待审批", time: "08:20", actor: "穆萨", note: "提交审批" },
        { status: "已签发", time: "08:36", actor: "苏晨", note: "四方签批完成" }
      ]
    },
    "WO-261106-04": {
      id: "WO-261106-04",
      typeId: "wt-height",
      level: 2,
      status: "待销项",
      plant: "选矿分厂",
      applyOrg: "选矿分厂",
      applicant: "赵宁",
      content: "总降变电站电缆桥架检修",
      height: "8m",
      zoneIds: ["z-sub"],
      place: "总降变电站",
      start: "2026-11-06 07:30",
      end: "2026-11-06 15:30",
      people: [
        { name: "赵宁", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业负责人", cert: "高处作业证", certNo: "WAH-102", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业人", cert: "高处作业证", certNo: "WAH-102", qual: "合格" },
        { name: "张磊", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-011", qual: "合格" }
      ],
      risks: ["高处坠落", "触电"],
      riskNote: "带电区域邻近作业，保持安全距离。",
      measures: [
        { name: "作业人员身体条件符合要求", result: "是", confirmer: "张磊", fills: {} },
        { name: "作业人员着装符合工作要求", result: "是", confirmer: "张磊", fills: {} },
        { name: "作业人员佩戴合格的安全帽", result: "是", confirmer: "张磊", fills: {} },
        { name: "作业人员佩戴安全带，安全带高挂低用", result: "是", confirmer: "张磊", fills: {} },
        { name: "作业人员携带有工具袋及安全绳", result: "是", confirmer: "张磊", fills: {} },
        { name: "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定", result: "是", confirmer: "张磊", fills: {} },
        { name: "垂直分层作业中间有隔离设施", result: "否", confirmer: "张磊", fills: {} },
        { name: "上下梯子、绳子符合安全规定", result: "是", confirmer: "张磊", fills: {} },
        { name: "承重梁、柱能承受作业过程最大负荷的要求", result: "是", confirmer: "张磊", fills: {} },
        { name: "作业现场四周已设置警戒", result: "是", confirmer: "张磊", fills: {} },
        { name: "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施", result: "否", confirmer: "张磊", fills: {} },
        { name: "禁止在石棉瓦等不承重的物件上行走或停留", result: "是", confirmer: "张磊", fills: {} },
        { name: "其他安全措施", result: "是", confirmer: "张磊", fills: { 说明: "邻近带电设备设专人监护" } }
      ],
      gasChecks: [],
      briefBy: "赵宁",
      guardian: "张磊",
      briefedTo: "赵宁",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "赵宁", time: "07:00" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "张磊", time: "07:06" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:10" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "07:12" }
      ],
      timeline: [
        { status: "待审批", time: "06:50", actor: "赵宁", note: "提交审批" },
        { status: "已签发", time: "07:12", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "07:35", actor: "赵宁", note: "开始桥架检修" },
        { status: "待销项", time: "14:50", actor: "赵宁", note: "作业结束，申请销项" }
      ]
    },
    "WO-261104-02": {
      id: "WO-261104-02",
      typeId: "wt-height",
      level: 2,
      status: "已归档",
      plant: "湿法分厂",
      applyOrg: "湿法分厂",
      applicant: "张卫东",
      content: "萃取槽顶平台检修、更换护栏",
      height: "12m",
      zoneIds: ["z-sx"],
      place: "萃取+洗涤+反萃区",
      start: "2026-11-04 08:00",
      end: "2026-11-04 12:00",
      acceptedAt: "2026-11-04 12:10",
      closedAt: "2026-11-04 12:10",
      acceptor: "李成",
      people: [
        { name: "张卫东", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "张卫东", roleOnTicket: "作业负责人", cert: "高处作业证", certNo: "WAH-090", qual: "合格" },
        { name: "张卫东", roleOnTicket: "作业人", cert: "高处作业证", certNo: "WAH-090", qual: "合格" },
        { name: "李成", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-007", qual: "合格" }
      ],
      risks: ["高处坠落", "物体打击"],
      riskNote: "槽顶边缘作业，工具防坠落。",
      measures: [
        { name: "作业人员身体条件符合要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员着装符合工作要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴合格的安全帽", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴安全带，安全带高挂低用", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员携带有工具袋及安全绳", result: "是", confirmer: "李成", fills: {} },
        { name: "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定", result: "是", confirmer: "李成", fills: {} },
        { name: "垂直分层作业中间有隔离设施", result: "否", confirmer: "李成", fills: {} },
        { name: "上下梯子、绳子符合安全规定", result: "是", confirmer: "李成", fills: {} },
        { name: "承重梁、柱能承受作业过程最大负荷的要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业现场四周已设置警戒", result: "是", confirmer: "李成", fills: {} },
        { name: "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施", result: "否", confirmer: "李成", fills: {} },
        { name: "禁止在石棉瓦等不承重的物件上行走或停留", result: "是", confirmer: "李成", fills: {} },
        { name: "其他安全措施", result: "是", confirmer: "李成", fills: { 说明: "槽顶周边设警戒专人值守" } }
      ],
      gasChecks: [],
      briefBy: "张卫东",
      guardian: "李成",
      briefedTo: "张卫东",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "张卫东", time: "07:40" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "李成", time: "07:48" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:55" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "08:02" }
      ],
      timeline: [
        { status: "待审批", time: "07:40", actor: "张卫东", note: "提交审批" },
        { status: "已签发", time: "08:02", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:05", actor: "张卫东", note: "槽顶检修" },
        { status: "已归档", time: "12:10", actor: "李成", note: "销项" }
      ]
    },
    "WO-261015-04": {
      id: "WO-261015-04",
      typeId: "wt-hot",
      level: 2,
      status: "已归档",
      plant: "选矿分厂",
      applyOrg: "选矿分厂",
      applicant: "张磊",
      content: "磨矿区皮带机架加固焊接",
      hotSpot: "磨矿区皮带机架焊缝",
      zoneIds: ["z-crush"],
      place: "磨矿区",
      start: "2026-10-15 08:00",
      end: "2026-10-15 16:00",
      acceptedAt: "2026-10-15 16:20",
      closedAt: "2026-10-15 16:20",
      acceptor: "赵宁",
      people: [
        { name: "张磊", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-012", qual: "合格" },
        { name: "张磊", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-049", qual: "合格" },
        { name: "张磊", roleOnTicket: "动火人", cert: "特种作业资格证", certNo: "049", qual: "合格" },
        { name: "赵宁", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-012", qual: "合格" }
      ],
      risks: ["火灾", "触电"],
      riskNote: "",
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", result: "是", confirmer: "赵宁", fills: {} },
        { name: "断开与动火设备相连接的所有管线，加盲板", result: "不适用", confirmer: "赵宁", fills: { 盲板块数: "" } },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", result: "是", confirmer: "赵宁", fills: {} },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", result: "是", confirmer: "赵宁", fills: {} },
        { name: "高处作业已采取防火花飞溅措施", result: "是", confirmer: "赵宁", fills: {} },
        { name: "动火点周围易燃物已清除", result: "是", confirmer: "赵宁", fills: {} },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", result: "是", confirmer: "赵宁", fills: {} },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", result: "是", confirmer: "赵宁", fills: { 消防带根数: "2", 灭火器个数: "2", 铁锹把数: "2", 消防沙桶数: "1", 灭火毯块数: "1" } },
        { name: "其他安全措施", result: "是", confirmer: "赵宁", fills: { 说明: "专人监护" } }
      ],
      gasChecks: [
        { time: "2026-10-15 07:40", lel: "2", sampler: "赵宁" }
      ],
      gasStandard: "可燃气体浓度 <20%LEL",
      briefBy: "赵宁",
      guardian: "赵宁",
      briefedTo: "张磊",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "赵宁", time: "07:30" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "赵宁", time: "07:38" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:45" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "07:52" }
      ],
      timeline: [
        { status: "待审批", time: "07:30", actor: "张磊", note: "提交审批" },
        { status: "已签发", time: "07:52", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:10", actor: "张磊", note: "焊接监护" },
        { status: "已归档", time: "16:20", actor: "赵宁", note: "销项。对应烟火告警已关闭" }
      ]
    },
    "WO-261028-01": {
      id: "WO-261028-01",
      typeId: "wt-hot",
      level: 2,
      status: "已归档",
      plant: "湿法分厂",
      applyOrg: "湿法分厂",
      applicant: "穆萨",
      content: "铜电积槽体焊缝补焊",
      hotSpot: "铜电积区槽体东侧焊缝",
      zoneIds: ["z-ew"],
      place: "铜电积区",
      start: "2026-10-28 08:00",
      end: "2026-10-28 14:00",
      acceptedAt: "2026-10-28 14:25",
      closedAt: "2026-10-28 14:25",
      acceptor: "李成",
      people: [
        { name: "穆萨", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "李成", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-007", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-051", qual: "合格" },
        { name: "穆萨", roleOnTicket: "动火人", cert: "特种作业资格证", certNo: "051", qual: "合格" },
        { name: "李成", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-007", qual: "合格" }
      ],
      risks: ["火灾", "触电"],
      riskNote: "槽区潮湿，加强监护。",
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", result: "是", confirmer: "李成", fills: {} },
        { name: "断开与动火设备相连接的所有管线，加盲板", result: "不适用", confirmer: "李成", fills: { 盲板块数: "" } },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", result: "是", confirmer: "李成", fills: {} },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", result: "是", confirmer: "李成", fills: {} },
        { name: "高处作业已采取防火花飞溅措施", result: "是", confirmer: "李成", fills: {} },
        { name: "动火点周围易燃物已清除", result: "是", confirmer: "李成", fills: {} },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", result: "是", confirmer: "李成", fills: {} },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", result: "不适用", confirmer: "李成", fills: {} },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", result: "是", confirmer: "李成", fills: { 消防带根数: "2", 灭火器个数: "2", 铁锹把数: "2", 消防沙桶数: "1", 灭火毯块数: "1" } },
        { name: "其他安全措施", result: "是", confirmer: "李成", fills: { 说明: "槽顶设警戒" } }
      ],
      gasChecks: [
        { time: "2026-10-28 07:45", lel: "1", sampler: "李成" },
        { time: "2026-10-28 10:20", lel: "0", sampler: "李成" },
        { time: "2026-10-28 13:05", lel: "2", sampler: "穆萨" },
      ],
      gasStandard: "可燃气体浓度 <20%LEL",
      briefBy: "李成",
      guardian: "李成",
      briefedTo: "穆萨",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "李成", time: "07:50" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "李成", time: "07:55" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "08:00" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "08:02" }
      ],
      timeline: [
        { status: "待审批", time: "07:50", actor: "穆萨", note: "提交审批" },
        { status: "已签发", time: "08:02", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:15", actor: "穆萨", note: "槽体补焊" },
        { status: "已归档", time: "14:25", actor: "李成", note: "销项" }
      ]
    },
    "WO-261025-03": {
      id: "WO-261025-03",
      typeId: "wt-hot",
      level: 2,
      status: "已归档",
      plant: "选矿分厂",
      applyOrg: "选矿分厂",
      applicant: "穆萨",
      content: "仓库区货架维修焊接",
      hotSpot: "1-6号仓库北侧货架立柱",
      zoneIds: ["z-wh"],
      place: "1-6号仓库区",
      start: "2026-10-25 09:00",
      end: "2026-10-25 17:00",
      acceptedAt: "2026-10-25 17:10",
      closedAt: "2026-10-25 17:10",
      acceptor: "赵宁",
      people: [
        { name: "穆萨", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-012", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-051", qual: "合格" },
        { name: "穆萨", roleOnTicket: "动火人", cert: "特种作业资格证", certNo: "051", qual: "合格" },
        { name: "赵宁", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-012", qual: "合格" }
      ],
      risks: ["火灾"],
      riskNote: "",
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", result: "是", confirmer: "赵宁", fills: {} },
        { name: "断开与动火设备相连接的所有管线，加盲板", result: "不适用", confirmer: "赵宁", fills: { 盲板块数: "" } },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", result: "是", confirmer: "赵宁", fills: {} },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", result: "是", confirmer: "赵宁", fills: {} },
        { name: "高处作业已采取防火花飞溅措施", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "动火点周围易燃物已清除", result: "是", confirmer: "赵宁", fills: {} },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", result: "是", confirmer: "赵宁", fills: {} },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", result: "是", confirmer: "赵宁", fills: { 消防带根数: "2", 灭火器个数: "2", 铁锹把数: "2", 消防沙桶数: "1", 灭火毯块数: "1" } },
        { name: "其他安全措施", result: "是", confirmer: "赵宁", fills: { 说明: "仓库内禁烟标识复核" } }
      ],
      gasChecks: [{ time: "2026-10-25 08:50", lel: "0", sampler: "赵宁" }],
      gasStandard: "可燃气体浓度 <20%LEL",
      briefBy: "赵宁",
      guardian: "赵宁",
      briefedTo: "穆萨",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "赵宁", time: "08:40" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "赵宁", time: "08:48" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "08:52" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "08:58" }
      ],
      timeline: [
        { status: "待审批", time: "08:40", actor: "穆萨", note: "提交审批" },
        { status: "已签发", time: "08:58", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "09:20", actor: "穆萨", note: "货架维修焊接" },
        { status: "已归档", time: "17:10", actor: "赵宁", note: "销项" }
      ]
    },
    "WO-261020-02": {
      id: "WO-261020-02",
      typeId: "wt-height",
      level: 2,
      status: "已归档",
      plant: "湿法分厂",
      applyOrg: "湿法分厂",
      applicant: "穆萨",
      content: "浸出区钢结构防腐检修",
      height: "6m",
      zoneIds: ["z-leach"],
      place: "浸出区",
      start: "2026-10-20 08:00",
      end: "2026-10-20 12:00",
      acceptedAt: "2026-10-20 12:05",
      closedAt: "2026-10-20 12:05",
      acceptor: "李成",
      people: [
        { name: "穆萨", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业负责人", cert: "高处作业证", certNo: "WAH-118", qual: "合格" },
        { name: "穆萨", roleOnTicket: "作业人", cert: "高处作业证", certNo: "WAH-118", qual: "合格" },
        { name: "李成", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-007", qual: "合格" }
      ],
      risks: ["高处坠落", "物体打击"],
      riskNote: "管廊下方通行警戒线。",
      measures: [
        { name: "作业人员身体条件符合要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员着装符合工作要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴合格的安全帽", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员佩戴安全带，安全带高挂低用", result: "是", confirmer: "李成", fills: {} },
        { name: "作业人员携带有工具袋及安全绳", result: "是", confirmer: "李成", fills: {} },
        { name: "现场搭设的脚手架、防护网、围栏、挡脚板、跳板符合安全规定", result: "是", confirmer: "李成", fills: {} },
        { name: "垂直分层作业中间有隔离设施", result: "否", confirmer: "李成", fills: {} },
        { name: "上下梯子、绳子符合安全规定", result: "是", confirmer: "李成", fills: {} },
        { name: "承重梁、柱能承受作业过程最大负荷的要求", result: "是", confirmer: "李成", fills: {} },
        { name: "作业现场四周已设置警戒", result: "是", confirmer: "李成", fills: {} },
        { name: "屋顶等斜面作业设置有牢固可靠的安全绳、安全网及相关防护措施", result: "否", confirmer: "李成", fills: {} },
        { name: "禁止在石棉瓦等不承重的物件上行走或停留", result: "是", confirmer: "李成", fills: {} },
        { name: "其他安全措施", result: "是", confirmer: "李成", fills: { 说明: "下方设专人监护" } }
      ],
      gasChecks: [],
      briefBy: "穆萨",
      guardian: "李成",
      briefedTo: "穆萨",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "穆萨", time: "07:30" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "李成", time: "07:38" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:42" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "07:48" }
      ],
      timeline: [
        { status: "待审批", time: "07:30", actor: "穆萨", note: "提交审批" },
        { status: "已签发", time: "07:48", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:10", actor: "穆萨", note: "钢结构防腐检修" },
        { status: "已归档", time: "12:05", actor: "李成", note: "销项" }
      ]
    },
    "WO-261012-06": {
      id: "WO-261012-06",
      typeId: "wt-hot",
      level: 1,
      status: "已归档",
      plant: "选矿分厂",
      applyOrg: "选矿分厂",
      applicant: "张磊",
      content: "总降变电站电缆沟盖板焊接",
      hotSpot: "总降变电站电缆沟东侧盖板",
      zoneIds: ["z-sub"],
      place: "总降变电站",
      start: "2026-10-12 08:00",
      end: "2026-10-12 16:00",
      acceptedAt: "2026-10-12 16:15",
      closedAt: "2026-10-12 16:15",
      acceptor: "赵宁",
      people: [
        { name: "张磊", roleOnTicket: "申请人", cert: "", certNo: "", qual: "合格" },
        { name: "赵宁", roleOnTicket: "作业负责人", cert: "监护资格", certNo: "GRD-012", qual: "合格" },
        { name: "张磊", roleOnTicket: "作业人", cert: "动火作业证", certNo: "DH-049", qual: "合格" },
        { name: "张磊", roleOnTicket: "动火人", cert: "特种作业资格证", certNo: "049", qual: "合格" },
        { name: "赵宁", roleOnTicket: "监护人", cert: "监护资格", certNo: "GRD-012", qual: "合格" }
      ],
      risks: ["火灾", "触电"],
      riskNote: "邻近带电设备保持安全距离。",
      measures: [
        { name: "动火设备内部构件清理干净，蒸汽吹扫或水洗合格，达到动火条件", result: "是", confirmer: "赵宁", fills: {} },
        { name: "断开与动火设备相连接的所有管线，加盲板", result: "不适用", confirmer: "赵宁", fills: { 盲板块数: "" } },
        { name: "动火点周围的下水道、地漏、地沟、电缆沟等已清除易燃物，并已采取覆盖、铺沙、水封等手段进行隔离", result: "是", confirmer: "赵宁", fills: {} },
        { name: "罐区内动火点同一围堰内和防火间距内的油罐不同时进行脱水作业", result: "是", confirmer: "赵宁", fills: {} },
        { name: "高处作业已采取防火花飞溅措施", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "动火点周围易燃物已清除", result: "是", confirmer: "赵宁", fills: {} },
        { name: "电焊回路线已接在焊件上，把线未穿过下水井或其他设备搭接", result: "是", confirmer: "赵宁", fills: {} },
        { name: "乙炔气瓶直立有防倾倒措施，气瓶间距大于5m，与明火间距大于10m", result: "不适用", confirmer: "赵宁", fills: {} },
        { name: "现场配备消防带、灭火器、铁锹、消防沙、灭火毯", result: "是", confirmer: "赵宁", fills: { 消防带根数: "2", 灭火器个数: "2", 铁锹把数: "2", 消防沙桶数: "1", 灭火毯块数: "1" } },
        { name: "其他安全措施", result: "是", confirmer: "赵宁", fills: { 说明: "电缆沟内可燃物清理复核" } }
      ],
      gasChecks: [{ time: "2026-10-12 07:35", lel: "0", sampler: "赵宁" }],
      gasStandard: "可燃气体浓度 <20%LEL",
      briefBy: "赵宁",
      guardian: "赵宁",
      briefedTo: "张磊",
      approvals: [
        { step: "作业单位意见", role: "作业负责人", result: "同意", opinion: "同意", actor: "赵宁", time: "07:25" },
        { step: "区域单位意见", role: "分厂值班员", result: "同意", opinion: "同意", actor: "赵宁", time: "07:32" },
        { step: "安全管理部门意见", role: "安环专工", result: "同意", opinion: "同意", actor: "周安", time: "07:38" },
        { step: "公司领导审批意见", role: "公司领导", result: "同意", opinion: "同意", actor: "苏晨", time: "07:42" }
      ],
      timeline: [
        { status: "待审批", time: "07:25", actor: "张磊", note: "提交审批" },
        { status: "已签发", time: "07:42", actor: "苏晨", note: "四方签批完成" },
        { status: "作业中", time: "08:25", actor: "张磊", note: "电缆沟盖板焊接" },
        { status: "已归档", time: "16:15", actor: "赵宁", note: "销项" }
      ]
    }
  };
}

/* ensureWorkUsers */
function ensureWorkUsers() {
  const extra = [
    { id: "u-zl", name: "张磊", account: "zhanglei", org: "选矿分厂值班", role: "现场作业", plant: "选矿分厂" },
    { id: "u-sc", name: "苏晨", account: "suchen", org: "安环部", role: "公司领导", plant: "全厂" }
  ];
  data.sysUsers = data.sysUsers || [];
  extra.forEach((row) => {
    if (data.sysUsers.some((u) => u.name === row.name || u.id === row.id)) return;
    data.sysUsers.push({ ...row, status: "启用", source: "组织主数据", mobile: "—", shift: "—" });
  });
}

function paperDemoIncomplete(order, demo) {
  if (!order.applicant || !Array.isArray(order.approvals) || !order.approvals.length) return true;
  if (order.typeId === "wt-hot" && !order.hotSpot) return true;
  if (order.typeId === "wt-height" && !order.height) return true;
  const demoNames = (demo.measures || []).map((row) => row.name);
  const have = new Set((order.measures || []).map((row) => row.name));
  if (demoNames.some((name) => !have.has(name))) return true;
  return (order.measures || []).length < (demo.measures || []).length;
}

function mergePaperArchiveDemo(order, demo, type) {
  const next = JSON.parse(JSON.stringify(demo));
  if (order.id === "WO-261106-01" || order.id === "WO-261106-04") {
    if (order.status) next.status = order.status;
    if (order.status === "已归档") {
      if (order.acceptedAt) next.acceptedAt = order.acceptedAt;
      if (order.closedAt) next.closedAt = order.closedAt;
      if (order.acceptor) next.acceptor = order.acceptor;
    }
    if (Array.isArray(order.timeline) && order.timeline.length) next.timeline = order.timeline;
  }
  return normalizeWorkOrder(next, type);
}

/* ensureWorkCatalog */
function ensureWorkCatalog() {
  ensureWorkUsers();
  if (!Array.isArray(data.workCerts) || !data.workCerts.length) data.workCerts = defaultWorkCerts();
  ensureEmployees();
  syncCertLedgersFromWorkCerts();
  delete data.externalPermits;
  delete data.workFlows;
  const seeds = defaultWorkTypeSeeds();
  const byId = new Map(seeds.map((row) => [row.id, row]));
  data.workTypes = (data.workTypes || []).map((row) => normalizeWorkType(row, byId.get(row.id)));
  seeds.forEach((seed) => {
    if (!data.workTypes.some((row) => row.id === seed.id)) data.workTypes.push(normalizeWorkType({ ...seed }, seed));
  });
  const keepTypeIds = new Set(["wt-hot", "wt-height"]);
  data.workTypes = data.workTypes.filter((row) => keepTypeIds.has(row.id));
  const demos = paperDemoOrders();
  data.workOrders = (data.workOrders || []).map((order) => {
    if (order.typeId === "wt-confined" || order.typeId === "wt-elec") order.typeId = "wt-height";
    const type = workTypeById(order.typeId);
    const demo = demos[order.id];
    if (demo && (PAPER_ARCHIVE_TICKET_IDS.has(order.id) || paperDemoIncomplete(order, demo))) {
      return mergePaperArchiveDemo(order, demo, type);
    }
    return normalizeWorkOrder(order, type);
  });
}

/* ensureSysNotify */
function ensureSysNotify() {
  if (!Array.isArray(data.sysNotify) || !data.sysNotify.length) {
    data.sysNotify = [
      { id: "n-ack", name: "告警待签收", source: "告警中心", target: "责任组织", channels: ["待办", "短信"], template: "【告警】${type} ${place}，请尽快签收 ${id}", enabled: true }
    ];
  }
  const seedChannels = [
    { id: "nc-todo", name: "待办", kind: "系统内", protocol: "—", endpoint: "平台待办", status: "启用" },
    { id: "nc-sms", name: "短信", kind: "运营商", protocol: "HTTP", endpoint: "https://sms.plant.local/send", status: "启用" },
    { id: "nc-phone", name: "电话", kind: "语音网关", protocol: "TCP", endpoint: "10.12.8.40:5060", status: "启用" },
    { id: "nc-modbus", name: "声光联动", kind: "现场设备", protocol: "Modbus-TCP", endpoint: "10.152.25.80:502", status: "停用" }
  ];
  data.sysNotifyChannels = data.sysNotifyChannels || [];
  seedChannels.forEach((seed) => {
    if (!data.sysNotifyChannels.some((row) => row.id === seed.id)) data.sysNotifyChannels.push({ ...seed });
  });
}
