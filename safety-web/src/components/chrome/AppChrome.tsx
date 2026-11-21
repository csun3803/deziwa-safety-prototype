import { Link } from "@tanstack/react-router";
import { defaultPageId, SAFETY_TABS, sidenavGroups, tabById } from "@/lib/navigation";
import { useOperator } from "@/hooks/useOperator";
import { useSafetyMetrics } from "@/hooks/useSafetyMetrics";
import { resetSafetyData } from "@/data/runtime";
import { WorkspaceCrumb } from "./WorkspaceCrumb";

interface Props {
  tabId: string;
  pageId: string;
  children: React.ReactNode;
}

export function AppChrome({ tabId, pageId, children }: Props) {
  const metrics = useSafetyMetrics();
  const operator = useOperator();
  const tab = tabById(tabId);
  const hasL2 = (tab?.pages.length ?? 0) > 1;
  const initial = (operator?.name || "值").slice(0, 1);

  return (
    <div className="app">
      <header className="topbar dark-nav">
        <div className="brand">
          <span className="logo-mark" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
              <defs>
                <linearGradient id="mineral-logo" x1="0" y1="0" x2="26" y2="26">
                  <stop stopColor="oklch(0.5 0.14 256)" />
                  <stop offset="1" stopColor="oklch(0.82 0.125 205)" />
                </linearGradient>
              </defs>
              <rect x="1" y="1" width="24" height="24" rx="7" fill="url(#mineral-logo)" />
              <path
                d="M7 17.5 13 6l6 11.5"
                stroke="white"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M9.6 14h6.8" stroke="white" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
            </svg>
          </span>
          <strong>安全可视化与智能预警平台</strong>
        </div>
        <nav className="tabs" id="tabs" aria-label="一级功能">
          {SAFETY_TABS.map((item) => {
            const count =
              item.id === "t2" ? metrics.open : item.id === "t3" ? metrics.review : 0;
            const active = item.id === tabId;
            const badge =
              count > 0 ? (
                <span className="tab-badge num">{count > 99 ? "99+" : count}</span>
              ) : null;
            return (
              <Link
                key={item.id}
                to="/$tab/$page"
                params={{ tab: item.id, page: defaultPageId(item.id) }}
                className={`tab dark-nav-item${active ? " is-active" : ""}`}
              >
                {item.name}
                {badge}
                {active ? <span className="tab-underline" /> : null}
              </Link>
            );
          })}
        </nav>
        <div className="top-meta">
          <button
            type="button"
            className="pad-link"
            id="reset-demo"
            onClick={() => resetSafetyData()}
          >
            重置演示
          </button>
          <span className="lang">
            <b>中文</b> EN
          </span>
          <span className="user-chip" id="operator">
            {operator ? (
              <>
                <span className="user-avatar">{initial}</span>
                <span>
                  {operator.name} · {operator.role}
                </span>
              </>
            ) : null}
          </span>
        </div>
      </header>
      <div className={`body${hasL2 ? "" : " no-side"}`}>
        <nav className="sidenav" id="sidenav" aria-label="当前功能下的页面">
          {hasL2 && tab
            ? sidenavGroups(tab).map((group) => (
                <div className="sidenav-section" key={group.label || "_"}>
                  {group.label ? <h3 className="sidenav-group">{group.label}</h3> : null}
                  <div className="sidenav-links">
                    {group.pages.map((item) => (
                      <Link
                        key={item.id}
                        to="/$tab/$page"
                        params={{ tab: tabId, page: item.id }}
                        className={item.id === pageId ? "is-active" : ""}
                      >
                        {item.name}
                      </Link>
                    ))}
                  </div>
                </div>
              ))
            : null}
        </nav>
        <div className="workspace">
          <WorkspaceCrumb tabId={tabId} pageId={pageId} />
          {children}
        </div>
      </div>
    </div>
  );
}
