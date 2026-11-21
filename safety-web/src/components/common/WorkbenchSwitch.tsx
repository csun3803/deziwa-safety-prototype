import { useNavigate } from "@tanstack/react-router";

interface Props {
  tab: string;
  page: string;
  search: Record<string, string>;
  current: "desk" | "archive";
}

function nextSearch(search: Record<string, string>, view: "desk" | "archive") {
  const next = { ...search };
  if (view === "archive") next.view = "archive";
  else delete next.view;
  return next;
}

/** 告警 / 复核 / 作业 查询行左侧：工作台 ↔ 档案 */
export function WorkbenchSwitch({ tab, page, search, current }: Props) {
  const navigate = useNavigate();

  function go(view: "desk" | "archive") {
    if (view === current) return;
    navigate({
      to: "/$tab/$page",
      params: { tab, page },
      search: nextSearch(search, view),
      replace: true,
    });
  }

  return (
    <div className="workbench-switch" role="tablist" aria-label="工作台与档案">
      <button
        type="button"
        role="tab"
        className={current === "desk" ? "is-on" : ""}
        aria-selected={current === "desk"}
        onClick={() => go("desk")}
      >
        工作台
      </button>
      <button
        type="button"
        role="tab"
        className={current === "archive" ? "is-on" : ""}
        aria-selected={current === "archive"}
        onClick={() => go("archive")}
      >
        档案
      </button>
    </div>
  );
}

export function isArchiveView(search: Record<string, string>) {
  return search.view === "archive";
}

export function archiveSearch(id?: string, extra: Record<string, string> = {}): Record<string, string> {
  const next: Record<string, string> = { view: "archive", ...extra };
  if (id) next.id = id;
  return next;
}
