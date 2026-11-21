# React 页面登记（全量）

**一级菜单下的 20 个子页** 全部是 React 页面，已在 `pages/registry.ts` 登记，逐页 `React.lazy` 按需加载。

| Tab | 路由 | 组件 |
|-----|------|------|
| t1 | overview | `overview/OverviewPage` |
| t2 | alerts | `alerts/AlertsPage` |
| t3 | review | `review/ReviewPage` |
| t5 | tickets | `tickets/TicketsPage` |
| t6 | stats / heatmap / events / alert-archive / work-archive | 对应 `pages/*` |
| t7 | zones / cameras / work-types | 对应 `pages/*` |
| t8 | org / employees / users / roles / dict / params / notify / audit | 对应 `pages/*` |

未登记的路径由路由 `beforeLoad` 重定向回总览；`resolvePageComponent` 的 `MissingPage` 只是兜底提示。

数据统一走 `useSafetyData()`（见 `src/data/runtime.ts`），页面不要再直接访问全局对象。
