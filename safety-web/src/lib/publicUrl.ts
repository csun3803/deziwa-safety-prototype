/**
 * public/ 下静态资源 URL，跟随 Vite `base`（如 GitHub Pages 子路径）。
 */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const rel = path.startsWith("/") ? path : `/${path}`;
  return `${base}${rel}`;
}