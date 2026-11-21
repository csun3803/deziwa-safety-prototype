# safety-web

## 约束

- 这是后续唯一可改的工程。纯 HTML 历史版在 `../archive/prototype-html-20261120/`，禁止修改。
- 样式以 `public/css/app.css` + antd CDN 为准；不要随便引入 Tailwind preflight 覆盖 `.app`。
- React 外壳复刻原原型的 DOM 结构（`tabs` / `sidenav` / `main` / `crumb` / `operator`）。
- 业务数据全部经 `src/data/runtime.ts`（`ensureSafetyData` / `commitSafetyData` / `subscribeSafetyData`）；
  页面只通过 `useSafetyData()` 取数，不要再读 `window` 上的全局对象。
- 数据清洗口径在 `src/data/bootstrap.ts`（从原型 boot 平移，含 `@ts-nocheck`）。需要对照旧口径时**只读** `../archive/prototype-html-20261120/js/app.js`，不要改它。
- 持久化只覆盖 `src/data/store.ts` 的字段白名单（alerts/events/work*/employees/sysUsers），其余字段以 `public/data/*.json` 为准。
- `npm run sync:prototype` 已停用。css / data / assets 的权威副本在 `public/`，直接改这里。
- 改业务逻辑：在 `src/lib/*` 里实现，不要引入第二份数据源。
