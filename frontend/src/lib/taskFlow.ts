import type { CurrentUser, Role, TaskStatus } from '../api/types';
import { getRuntimeLocale, translate } from '../i18n';

export const STATUS_ORDER: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done'];

/** 排序权重：看板 / 快照按 阻塞 → 进行中 → 待开始 → 已完成 排列。 */
export const STATUS_META: Record<TaskStatus, { rank: number }> = {
  todo: { rank: 2 },
  in_progress: { rank: 1 },
  blocked: { rank: 0 },
  done: { rank: 3 },
};

export function statusLabel(status: TaskStatus | string | null | undefined): string {
  switch (status) {
    case 'todo':
      return translate('待开始');
    case 'in_progress':
      return translate('进行中');
    case 'blocked':
      return translate('已阻塞');
    case 'done':
      return translate('已完成');
    default:
      return translate('未知状态');
  }
}

/** 与服务端 TaskStatuses.TransitionMap 保持一致；服务端仍是最终权威。 */
export const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress'],
  in_progress: ['blocked', 'done', 'todo'],
  blocked: ['in_progress', 'todo'],
  done: ['in_progress'],
};

const TRANSITION_LABELS: Record<string, string> = {
  'todo->in_progress': '开始处理',
  'in_progress->blocked': '标记阻塞',
  'in_progress->done': '标记完成',
  'in_progress->todo': '退回待开始',
  'blocked->in_progress': '解除阻塞',
  'blocked->todo': '退回待开始',
  'done->in_progress': '重新打开',
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionLabel(from: TaskStatus, to: TaskStatus): string {
  const zh = TRANSITION_LABELS[`${from}->${to}`] ?? '流转状态';
  return translate(zh);
}

export function invalidTransitionMessage(from: TaskStatus, to: TaskStatus): string {
  const allowed = ALLOWED_TRANSITIONS[from] ?? [];
  const separator = getRuntimeLocale() === 'en' ? ', ' : '、';
  const allowedText = allowed.length > 0 ? allowed.map(statusLabel).join(separator) : '—';
  return translate('任务当前为「{from}」，不能直接移到「{to}」。可流转到：{allowed}。', {
    from: statusLabel(from),
    to: statusLabel(to),
    allowed: allowedText,
  });
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: '管理员',
  manager: '部门经理',
  member: '成员',
};

export function roleLabel(role: Role | string | null | undefined): string {
  if (role && role in ROLE_LABELS) return translate(ROLE_LABELS[role as Role]);
  return translate('成员');
}

/** 与服务端权限口径一致：管理员全部；经理本部门；成员仅自己负责的任务。 */
export function canManageTask(
  task: { assigneeId: number; departmentId: number },
  user: Pick<CurrentUser, 'id' | 'role' | 'departmentId'> | null,
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'manager') return task.departmentId === user.departmentId;
  return task.assigneeId === user.id;
}
