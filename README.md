# 迪兹瓦安全预警平台

GitHub：[csun3803/deziwa-safety-prototype](https://github.com/csun3803/deziwa-safety-prototype)

| 目录 | 状态 | 说明 |
|------|------|------|
| `safety-web/` | **活跃** | React + Vite 工程。后续所有功能、样式、数据修改只在这里做。 |
| `archive/` | 快照 | 纯 HTML 历史版（2026-11-20）：解压目录 + zip。 |
| `docs/` | 文档 | 交互约定与业务说明。 |

仓库根目录若仍保留旧版静态文件（`index.html`、`js/` 等），仅作历史对照；**线上演示以 GitHub Actions 构建的 React 版为准**。

## 在线演示（GitHub Pages）

推送 `main` 后由 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 自动构建发布。

- 总览：<https://csun3803.github.io/deziwa-safety-prototype/t1/overview>
- 作业管理：<https://csun3803.github.io/deziwa-safety-prototype/t5/tickets>

首次使用：仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**，再触发一次 workflow（或推送到 `main`）。

构建使用子路径 `APP_BASE=/deziwa-safety-prototype/`（与仓库名一致）。内页刷新依赖构建时生成的 `404.html`（与 `index.html` 相同）。

## 日常开发

```bash
cd safety-web
npm install
npm run dev
```

打开 <http://127.0.0.1:5174/t1/overview>。

## 打开旧版 HTML（只看不改）

解压 `archive/迪兹瓦安全预警平台原型-HTML历史版-20261120.zip`，双击 `启动.cmd`。
或直接进入 `archive/prototype-html-20261120/` 用其中的启动脚本。