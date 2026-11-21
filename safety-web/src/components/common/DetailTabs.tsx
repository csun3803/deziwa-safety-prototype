import { useState, type ReactNode } from "react";

export interface DetailTab {
  key: string;
  label: string;
  count?: number;
  content: ReactNode;
}

/** app.js bindHistoryEventDetailTabs 的 React 版，档案详情弹窗共用 */
export function DetailTabs({ tabs, extraClass = "" }: { tabs: DetailTab[]; extraClass?: string }) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");
  return (
    <div className={`archive-detail${extraClass ? ` ${extraClass}` : ""}`}>
      <div className="detail-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`detail-tab${tab.key === active ? " is-on" : ""}`}
            role="tab"
            aria-selected={tab.key === active}
            data-history-tab={tab.key}
            onClick={() => setActive(tab.key)}
          >
            {tab.label}{tab.count ? <span className="detail-tab-count">{tab.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="detail-tab-panel archive-detail-panel">
        {tabs.map((tab) => (
          <div key={tab.key} data-history-panel={tab.key} hidden={tab.key !== active}>
            {tab.content}
          </div>
        ))}
      </div>
    </div>
  );
}
