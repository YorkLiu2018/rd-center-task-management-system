export interface ProjectLike {
  customerName?: string | null;
  projectCode?: string | null;
  projectNumber?: string | null;
}

/** 项目统一展示格式：客户名称 · 项目代号 · 项目编号；未关联项目返回空字符串。 */
export function formatProjectLabel(project: ProjectLike | null | undefined): string {
  if (!project) return '';
  return [project.customerName, project.projectCode, project.projectNumber]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' · ');
}

/** 项目短标签：客户名称 · 项目代号（看板卡片等窄区域使用）。 */
export function formatProjectShort(project: ProjectLike | null | undefined): string {
  if (!project) return '';
  return [project.customerName, project.projectCode]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' · ');
}
