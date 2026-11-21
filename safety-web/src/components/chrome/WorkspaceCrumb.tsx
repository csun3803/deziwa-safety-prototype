import { tabById } from "@/lib/navigation";

const PAGE_TITLE_TABS = new Set(["t2", "t3", "t5"]);

interface Props {
  tabId: string;
  pageId: string;
}

export function WorkspaceCrumb({ tabId, pageId }: Props) {
  const tab = tabById(tabId);
  const page = tab?.pages.find((p) => p.id === pageId);
  if (!tab || !page) return <div className="main-head" id="crumb" />;

  const hideCrumb = tabId === "t1" && pageId === "overview";
  const hasL2 = tab.pages.length > 1;
  const usePageTitle = PAGE_TITLE_TABS.has(tabId);

  let className = "main-head";
  if (hideCrumb) className += " is-hidden";
  else if (usePageTitle) className += " has-page-title";

  return (
    <div className={className} id="crumb">
      {hideCrumb ? null : usePageTitle ? (
        <h1 className="workspace-page-title">{tab.name}</h1>
      ) : hasL2 ? (
        <>
          <span>{tab.name}</span>
          <span className="crumb-sep">/</span>
          <span className="crumb-current">{page.name}</span>
        </>
      ) : (
        <span className="crumb-current">{tab.name}</span>
      )}
    </div>
  );
}