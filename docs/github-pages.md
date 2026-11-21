# GitHub Pages 部署说明

仓库：<https://github.com/csun3803/deziwa-safety-prototype>

## 访问地址

| 页面 | URL |
|------|-----|
| 总览 | https://csun3803.github.io/deziwa-safety-prototype/t1/overview |
| 作业管理 | https://csun3803.github.io/deziwa-safety-prototype/t5/tickets |

## 一次性配置

1. 将本仓库推到 GitHub（默认分支建议为 `main`）。
2. **Settings → Pages → Build and deployment**：Source 选 **GitHub Actions**。
3. 推送包含 `.github/workflows/pages.yml` 的提交，或在 Actions 里手动 **Run workflow**。
4. 等待 **Deploy safety-web demo** 工作流成功；Pages 设置页会显示站点 URL。

## 构建参数

项目站 URL 形如 `https://<user>.github.io/<repo>/`，构建时：

```bash
APP_BASE=/deziwa-safety-prototype/ npm run build
```

CI 里通过 `APP_BASE=/${{ github.event.repository.name }}/` 自动与仓库名对齐。

路由与 `data/*.json` 已使用 `import.meta.env.BASE_URL`，无需再改业务代码。

## SPA 刷新

构建后复制：`cp dist/index.html dist/404.html`。否则深链刷新会落到 GitHub 默认 404。

## 本地对照构建

```bash
cd safety-web
npm ci
set APP_BASE=/deziwa-safety-prototype/
npm run build
cp dist/index.html dist/404.html
npx serve dist -l 5174
```

打开 <http://localhost:5174/deziwa-safety-prototype/t1/overview> 验证后再推送。

## 限制

- ECharts、Ant Design 样式走 CDN，需联网。
- 无后端；演示数据在浏览器 localStorage。

## 首次推送示例

本地若尚无 Git：

```bash
cd d:\My\dsy\dzw-aq
git init
git branch -M main
git remote add origin https://github.com/csun3803/deziwa-safety-prototype.git
git add .
git commit -m "feat: React safety-web and GitHub Pages workflow"
git push -u origin main
```

若远程已有历史提交，请先 `git pull origin main --rebase` 再 push，避免覆盖远程内容。