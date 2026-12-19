import type { MeetingTodo, MeetingTodoStatus, MeetingType } from '../api/types';
import { translate } from '../i18n';

const MEETING_TYPE_KEYS: Record<string, string> = {
  department: '部门会议',
  section: '科室会议',
  project: '项目组会议',
  other: '其它会议',
};

const TODO_STATUS_KEYS: Record<MeetingTodoStatus, string> = {
  open: '待处理',
  in_progress: '处理中',
  done: '已完成',
  closed: '已关闭',
};

export function meetingTypeLabel(type: MeetingType | string, configuredName?: string | null): string {
  if (configuredName && configuredName.trim()) return translate(configuredName);
  return translate(MEETING_TYPE_KEYS[type] ?? type ?? '其它会议');
}

export function todoStatusLabel(status: MeetingTodoStatus | string): string {
  return translate(TODO_STATUS_KEYS[status as MeetingTodoStatus] ?? status);
}

export const TODO_STATUSES: MeetingTodoStatus[] = ['open', 'in_progress', 'done', 'closed'];

export function todoStatusTone(status: MeetingTodoStatus): string {
  switch (status) {
    case 'in_progress':
      return 'is-progress';
    case 'done':
      return 'is-done';
    case 'closed':
      return 'is-closed';
    default:
      return 'is-open';
  }
}

export interface TodoPermissionShape {
  canEdit: boolean;
  canClose: boolean;
  canReassign: boolean;
}

export function todoCanMaintain(todo: MeetingTodo): boolean {
  return todo.status !== 'closed' && (todo.canEdit || todo.canClose);
}

export function todoRelationLabel(todo: MeetingTodo): string {
  return todo.status === 'closed' ? translate('已关闭，不可编辑') : '';
}
