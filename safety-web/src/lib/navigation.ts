/** 菜单结构以本文件为准（HTML 原型已冻结，仅作对照） */

export interface SafetyPage {
  id: string;
  name: string;
  group?: string;
}

export interface SafetyTab {
  id: string;
  name: string;
  pages: SafetyPage[];
}

export const SAFETY_TABS: SafetyTab[] = [
  { id: "t1", name: "安全综合监控", pages: [{ id: "overview", name: "安全综合监控" }] },
  { id: "t2", name: "告警中心", pages: [{ id: "alerts", name: "告警中心" }] },
  { id: "t3", name: "识别复核", pages: [{ id: "review", name: "识别复核" }] },
  { id: "t5", name: "作业管理", pages: [{ id: "tickets", name: "作业工单" }] },
  {
    id: "t6",
    name: "安全分析",
    pages: [
      { id: "stats", name: "安全统计", group: "统计分析" },
      { id: "heatmap", name: "安全热力分析", group: "统计分析" },
    ],
  },
  {
    id: "t7",
    name: "配置中心",
    pages: [
      { id: "zones", name: "区域配置", group: "告警规则" },
      { id: "cameras", name: "摄像头配置", group: "告警规则" },
      { id: "calib", name: "三维标定", group: "告警规则" },
      { id: "work-types", name: "作业配置", group: "作业规则" },
    ],
  },
  {
    id: "t8",
    name: "系统管理",
    pages: [
      { id: "org", name: "组织管理", group: "组织与人员" },
      { id: "employees", name: "员工管理", group: "组织与人员" },
      { id: "users", name: "用户管理", group: "组织与人员" },
      { id: "roles", name: "角色权限", group: "组织与人员" },
      { id: "dict", name: "字典管理", group: "系统运行" },
      { id: "params", name: "运行参数", group: "系统运行" },
      { id: "notify", name: "消息管理", group: "系统运行" },
      { id: "audit", name: "操作审计", group: "系统运行" },
    ],
  },
];

export function tabById(id: string): SafetyTab | undefined {
  return SAFETY_TABS.find((t) => t.id === id);
}

export function pageInTab(tabId: string, pageId: string): SafetyPage | undefined {
  return tabById(tabId)?.pages.find((p) => p.id === pageId);
}

export function sidenavGroups(tab: SafetyTab) {
  const labels: string[] = [];
  const buckets = new Map<string, SafetyPage[]>();
  tab.pages.forEach((page) => {
    const label = page.group || "";
    if (!buckets.has(label)) {
      buckets.set(label, []);
      labels.push(label);
    }
    buckets.get(label)!.push(page);
  });
  return labels.map((label) => ({ label, pages: buckets.get(label)! }));
}

export function defaultPageId(tabId: string) {
  return tabById(tabId)?.pages[0]?.id ?? "overview";
}

/** 旧 t6 档案页 → 对应工作台的档案视图 */
export const ARCHIVE_REDIRECTS: Record<string, { tab: string; page: string }> = {
  "t6/events": { tab: "t3", page: "review" },
  "t6/alert-archive": { tab: "t2", page: "alerts" },
  "t6/work-archive": { tab: "t5", page: "tickets" },
};