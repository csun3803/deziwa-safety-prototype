import { Suspense } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppChrome } from "@/components/chrome/AppChrome";
import { ARCHIVE_REDIRECTS, SAFETY_TABS } from "@/lib/navigation";
import { resolvePageComponent } from "@/pages/registry";

function coerceSearch(search: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(search)) {
    if (v === undefined || v === null || v === "") continue;
    out[k] = String(v);
  }
  return out;
}

function pageExists(tab: string, page: string) {
  return SAFETY_TABS.some((t) => t.id === tab && t.pages.some((p) => p.id === page));
}

export const Route = createFileRoute("/$tab/$page")({
  validateSearch: (search: Record<string, unknown>) => coerceSearch(search),
  beforeLoad: ({ params, search }) => {
    const dest = ARCHIVE_REDIRECTS[`${params.tab}/${params.page}`];
    if (dest) {
      throw redirect({
        to: "/$tab/$page",
        params: dest,
        search: { ...search, view: "archive" },
      });
    }
    if (!pageExists(params.tab, params.page)) {
      throw redirect({ to: "/$tab/$page", params: { tab: "t1", page: "overview" } });
    }
  },
  component: SafetyAppPage,
});

function SafetyAppPage() {
  const { tab, page } = Route.useParams();
  const search = Route.useSearch();
  const Page = resolvePageComponent(tab, page);
  return (
    <AppChrome tabId={tab} pageId={page}>
      <Suspense fallback={<main className="main" id="main"><p className="meta">页面加载中…</p></main>}>
        <Page tab={tab} page={page} search={search} />
      </Suspense>
    </AppChrome>
  );
}