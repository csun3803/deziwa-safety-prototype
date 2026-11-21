/** 与 app.js 保持一致的展示口径 */

export function sysTone(status: string | undefined): string {
  if (["启用", "有效", "现行有效", "成功", "已结案"].includes(status || "")) return "ok";
  if (["临时", "整改中", "待复查", "临期", "标定中"].includes(status || "")) return "warn";
  if (["停用", "失败"].includes(status || "")) return "off";
  return "";
}

/** app.js workStatusTone */
export function workStatusTone(status: string | undefined): string {
  if (["作业中", "已签发", "合格", "启用", "是", "同意", "已抑制", "在册"].includes(status || "")) return "ok";
  if (["待审批", "待销项", "新建", "草稿", "过期", "不适用"].includes(status || "")) return "warn";
  if (["已驳回", "已作废", "缺失", "停用", "否", "离场"].includes(status || "")) return "off";
  return "";
}

export function trainingResultTone(result: string | undefined): string {
  if (result === "通过") return workStatusTone("合格");
  if (result === "未通过") return workStatusTone("已驳回");
  return workStatusTone("停用");
}

/** app.js listPagerPageNums：页码 + 省略号 */
export function listPagerPageNums(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 1) return [1];
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 3) {
    if (total <= 4) return Array.from({ length: total }, (_, i) => i + 1);
    return [1, 2, 3, "ellipsis", total];
  }
  if (current >= total - 2) return [1, "ellipsis", total - 2, total - 1, total];
  return [1, "ellipsis", current - 1, current, current + 1, "ellipsis", total];
}

/** app.js sysOrgDisplayCode：无编码时按数组下标生成 8 位编码 */
export function sysOrgDisplayCode(org: SysOrgLike, orgs: SysOrgLike[]): string {
  if (org.code) return org.code;
  const idx = orgs.findIndex((row) => row.id === org.id);
  return String(10000001 + Math.max(0, idx)).padStart(8, "0");
}

interface SysOrgLike {
  id: string;
  code?: string;
}
