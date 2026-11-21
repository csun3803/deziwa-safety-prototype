# 安全可视化 · React + Vite

**现状**：20 个菜单页全部是真 React 页面。这是后续唯一要改的工程。
原纯 HTML 原型已于 2026-11-20 冻结，见 `../archive/`。

数据由 `src/data/*` 负责加载、清洗与持久化，UI 走 TanStack Router + 按页 code splitting，样式以 `public/css/app.css` 为准。

## 启动

```bash
npm install
npm run dev
```

- 主站：<http://127.0.0.1:5174/t1/overview>
- 旧版 hash 深链（`#/t1/overview?id=...`）会在入口自动改写为路径路由。

> 移动端已移除：不再提供 `/mobile`、`/mobile.html`。HTML 历史包里仍保留 `mobile.html` 供对照。

## 数据层

| 文件 | 职责 |
|---|---|
| `src/data/runtime.ts` | 唯一入口：`ensureSafetyData` / `getSafetyData` / `commitSafetyData` / `subscribeSafetyData` / `resetSafetyData` |
| `src/data/store.ts` | localStorage `live` 覆盖层 + BroadcastChannel / storage 跨标签页同步 |
| `src/data/bootstrap.ts` | 数据迁移与默认目录补全（从原型 `boot()` 依赖闭包平移，无 DOM 依赖） |

种子数据是 `public/data/safety.json` + `deziwa-map-zones.json` + `cameras.json`；
只有 alerts / events / workOrders / workCerts / workTrainings / employees / sysUsers 会写入 `live` 覆盖层，
其余配置类字段刷新后回到种子值。

静态资源（css / data / assets / tools / vendor）以 **本仓库 `public/`** 为唯一来源，不要再从 HTML 原型同步。

## 构建

```bash
npm run build
npm run preview
```

## 尚未收尾

`@tanstack/react-query` 已安装但未使用；echarts、antd.min.css 仍走 CDN；无 ESLint / 单测。
