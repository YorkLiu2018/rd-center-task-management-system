import { useQuery } from '@tanstack/react-query';
import { rolesApi } from '../api/endpoints';
import type { RoleLevel, RoleOption } from '../api/types';
import { translate } from '../i18n';
import { ROLE_LABELS, isRoleLevel, roleLabel } from './taskFlow';

/** 内置三角色兜底（接口未返回时的占位，与后端内置角色保持一致）。 */
export const BUILTIN_ROLES: RoleOption[] = [
  { id: 1, code: 'admin', name: '管理员', level: 'admin', active: true, sortOrder: 10, isSystem: true },
  { id: 2, code: 'manager', name: '部门经理', level: 'manager', active: true, sortOrder: 20, isSystem: true },
  { id: 3, code: 'member', name: '成员', level: 'member', active: true, sortOrder: 30, isSystem: true },
];

export const ROLE_LEVEL_OPTIONS: { value: RoleLevel; label: string; hint: string }[] = [
  { value: 'admin', label: '管理员', hint: '全部部门任务与成员管理、系统配置与角色配置、全部报表与导出' },
  { value: 'manager', label: '部门经理', hint: '本部门任务创建 / 改派 / 流转、本部门看板刷新、全部报表与导出' },
  { value: 'member', label: '成员', hint: '自己的任务与工时、查看全员看板 / 报表与意见反馈' },
];

export function roleLevelLabel(level: RoleLevel | string | null | undefined): string {
  return isRoleLevel(level) ? translate(ROLE_LABELS[level]) : translate('成员');
}

/** 角色选项（登录用户可读全部角色，含停用角色用于历史成员展示与筛选）。 */
export function useRoles() {
  return useQuery({
    queryKey: ['roles'],
    queryFn: () => rolesApi.list(),
    staleTime: 60_000,
    placeholderData: BUILTIN_ROLES,
  });
}

export function roleByCode<T extends RoleOption>(options: T[], code: string | null | undefined): T | undefined {
  return code ? options.find((r) => r.code === code) : undefined;
}

export function roleNameOf(options: RoleOption[], code: string | null | undefined, fallbackName?: string | null): string {
  const found = roleByCode(options, code);
  return roleLabel(code, found?.name ?? fallbackName);
}

export function rolePillClass(options: RoleOption[], code: string | null | undefined): string {
  const level = roleByCode(options, code)?.level ?? (isRoleLevel(code) ? code : 'member');
  return `role-pill role-${level}`;
}

export function activeRoles<T extends RoleOption>(options: T[]): T[] {
  return options.filter((r) => r.active);
}
