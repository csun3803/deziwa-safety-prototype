import { lazy, type ComponentType, type LazyExoticComponent } from "react";

export interface PageProps {
  tab: string;
  page: string;
  search: Record<string, string>;
}

type PageComponent = ComponentType<PageProps> | LazyExoticComponent<ComponentType<PageProps>>;

/**
 * 与 navigation.ts 的菜单保持一致；20 个业务页全部为真 React 页面。
 * 每个页面按需加载（code splitting），避免全部打进首包。
 */
const PAGES: Record<string, PageComponent> = {
  "t1/overview": lazy(() => import("@/pages/overview/OverviewPage").then((m) => ({ default: m.OverviewPage }))),
  "t2/alerts": lazy(() => import("@/pages/alerts/AlertsPage").then((m) => ({ default: m.AlertsPage }))),
  "t3/review": lazy(() => import("@/pages/review/ReviewPage").then((m) => ({ default: m.ReviewPage }))),
  "t5/tickets": lazy(() => import("@/pages/tickets/TicketsPage").then((m) => ({ default: m.TicketsPage }))),
  "t6/stats": lazy(() => import("@/pages/stats/StatsPage").then((m) => ({ default: m.StatsPage }))),
  "t6/heatmap": lazy(() => import("@/pages/heatmap/HeatmapPage").then((m) => ({ default: m.HeatmapPage }))),
  "t7/zones": lazy(() => import("@/pages/zones/ZonesPage").then((m) => ({ default: m.ZonesPage }))),
  "t7/cameras": lazy(() => import("@/pages/cameras/CamerasPage").then((m) => ({ default: m.CamerasPage }))),
  "t7/calib": lazy(() => import("@/pages/calib/CalibPage").then((m) => ({ default: m.CalibPage }))),
  "t7/work-types": lazy(() => import("@/pages/work-types/WorkTypesPage").then((m) => ({ default: m.WorkTypesPage }))),
  "t8/org": lazy(() => import("@/pages/org/OrgPage").then((m) => ({ default: m.OrgPage }))),
  "t8/employees": lazy(() => import("@/pages/employees/EmployeesPage").then((m) => ({ default: m.EmployeesPage }))),
  "t8/users": lazy(() => import("@/pages/users/UsersPage").then((m) => ({ default: m.UsersPage }))),
  "t8/roles": lazy(() => import("@/pages/roles/RolesPage").then((m) => ({ default: m.RolesPage }))),
  "t8/dict": lazy(() => import("@/pages/dict/DictPage").then((m) => ({ default: m.DictPage }))),
  "t8/params": lazy(() => import("@/pages/params/ParamsPage").then((m) => ({ default: m.ParamsPage }))),
  "t8/notify": lazy(() => import("@/pages/notify/NotifyPage").then((m) => ({ default: m.NotifyPage }))),
  "t8/audit": lazy(() => import("@/pages/audit/AuditPage").then((m) => ({ default: m.AuditPage }))),
};

function MissingPage({ tab, page }: PageProps) {
  return (
    <main className="main" id="main">
      <div className="main-head">
        <h1>页面未登记</h1>
        <p className="meta">
          {tab}/{page} 尚未在 src/pages/registry.ts 中登记。
        </p>
      </div>
    </main>
  );
}

export function resolvePageComponent(tab: string, page: string): PageComponent {
  return PAGES[`${tab}/${page}`] ?? MissingPage;
}

export function isPageRegistered(tab: string, page: string) {
  return `${tab}/${page}` in PAGES;
}
