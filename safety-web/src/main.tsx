import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";

/**
 * 入口 URL 规范化：
 * - 旧 hash 深链（`#/t1/overview?id=x`）→ 路径路由
 * - 直接打开 `/index.html`（静态服或 dev --open）→ `/t1/overview`
 */
function normalizeEntryUrl() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { pathname, hash, search } = window.location;

  if (/^#\/[\w-]+\/[\w-]+/i.test(hash)) {
    try {
      const target = new URL(hash.slice(1), window.location.origin);
      window.history.replaceState(null, "", `${base}${target.pathname}${target.search}`);
      return;
    } catch {
      /* 非法 hash 直接忽略 */
    }
  }

  if (pathname === "/index.html" || (base && pathname === `${base}/index.html`)) {
    window.history.replaceState(null, "", `${base}/t1/overview${search}`);
    return;
  }

  if (pathname === base || pathname === `${base}/`) {
    window.history.replaceState(null, "", `${base}/t1/overview${search}`);
  }
}
normalizeEntryUrl();

const router = getRouter();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);