import { enMessages } from './en';

export type Locale = 'zh' | 'en';

let runtimeLocale: Locale = 'zh';

export function setRuntimeLocale(locale: Locale): void {
  runtimeLocale = locale;
}

export function getRuntimeLocale(): Locale {
  return runtimeLocale;
}

export function translateFor(locale: Locale, zh: string, vars?: Record<string, string | number>): string {
  let text = locale === 'en' ? (enMessages[zh] ?? zh) : zh;
  if (vars) {
    for (const [key, value] of Object.entries(vars)) {
      text = text.split(`{${key}}`).join(String(value));
    }
  }
  return text;
}

/** 供非 React 工具函数（状态标签、接口错误等）使用的翻译入口，读取当前全局界面语言。 */
export function translate(zh: string, vars?: Record<string, string | number>): string {
  return translateFor(runtimeLocale, zh, vars);
}

const EN_ERROR_MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Unable to reach the server. Check your network and try again.',
  UNAUTHORIZED: 'Your session has expired. Please sign in again.',
  INVALID_CREDENTIALS: 'Incorrect username or password, or the account is disabled.',
  ACCOUNT_DISABLED: 'This account is disabled. Please sign in again.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  VALIDATION_ERROR: 'Please check the information you entered and try again.',
  NOT_FOUND: 'The requested resource was not found.',
  TASK_NOT_FOUND: 'Task not found.',
  USER_NOT_FOUND: 'Member not found.',
  WORK_LOG_NOT_FOUND: 'Work log not found.',
  DEPARTMENT_NOT_FOUND: 'Department not found.',
  SECTION_NOT_FOUND: 'Section not found.',
  INVALID_STATUS: 'Invalid task status.',
  SAME_STATUS: 'The task is already in that status.',
  INVALID_STATUS_TRANSITION: 'This status change is not allowed by the workflow.',
  BLOCKED_REASON_REQUIRED: 'A blocking reason is required.',
  TASK_HAS_WORK_LOGS: 'Tasks with work logs cannot be deleted. Mark them done instead.',
  DUE_DATE_IN_PAST: 'Due date cannot be earlier than today.',
  PARENT_NOT_FOUND: 'Parent task not found.',
  PARENT_DEPARTMENT_MISMATCH: 'Parent task must belong to the same department as the assignee.',
  PARENT_CYCLE: 'Parent-child tasks cannot form a cycle.',
  ASSIGNEE_NOT_FOUND: 'The selected assignee does not exist or is disabled.',
  SECTION_REQUIRED: 'Please select a section.',
  SECTION_DEPARTMENT_MISMATCH: 'The selected section does not belong to the department.',
  SECTION_INACTIVE: 'The selected section is disabled.',
  DEPARTMENT_INACTIVE: 'The selected department is disabled.',
  UE_DEPARTMENT_MISMATCH: 'The selected section does not belong to the department.',
  USERNAME_EXISTS: 'This username is already taken.',
  LAST_ADMIN: 'At least one active administrator must remain.',
  CANNOT_DEACTIVATE_SELF: 'You cannot deactivate your own administrator account.',
  INVALID_RESET_MODE: 'Unsupported password reset mode.',
  FUTURE_LOG_DATE: 'Work logs cannot be recorded for future dates.',
  DAILY_HOURS_EXCEEDED: 'Total hours for a single day cannot exceed 24.',
  INVALID_DATE_RANGE: 'Start date cannot be later than end date.',
  DATE_RANGE_TOO_LARGE: 'The selected date range is too large. Please narrow it.',
  FUTURE_DATE: 'Future dates are not available.',
  INVALID_GRANULARITY: 'Unsupported time granularity.',
  INVALID_ROLE: 'Invalid role filter.',
  INVALID_EXPORT_FORMAT: 'Unsupported export format.',
  INVALID_ACTIVE_FILTER: 'Invalid member status filter.',
  DEPARTMENT_EXISTS: 'A department with this name already exists.',
  SECTION_EXISTS: 'A section with this name already exists in the department.',
  DEPARTMENT_HAS_ACTIVE_USERS: 'This department still has active members. Move them before disabling it.',
  SECTION_HAS_ACTIVE_USERS: 'This section still has active members. Move them before disabling or moving it.',
  INVALID_HOURS_RANGE: 'Minimum hours cannot be greater than maximum hours.',
  LEADER_SELF: 'A leader cannot be the member themselves.',
  LEADER_NOT_FOUND: 'The selected leader does not exist.',
  LEADER_INACTIVE: 'The selected leader is disabled.',
  MEETING_NOT_FOUND: 'Meeting minutes not found.',
  MEETING_TODO_NOT_FOUND: 'Action item not found.',
  INVALID_MEETING_TYPE: 'Unsupported meeting type.',
  INVALID_TODO_STATUS: 'Unsupported action item status.',
  TODO_CLOSED: 'This action item is closed and can no longer be edited.',
  TODO_ASSIGNEE_REQUIRED: 'Select at least one assignee.',
  TODO_ASSIGNEE_NOT_FOUND: 'The selected assignee does not exist or is disabled.',
  PROJECT_NOT_FOUND: 'The selected project was not found.',
  PROJECT_INACTIVE: 'The selected project is disabled. Please choose another active project.',
  PROJECT_CODE_EXISTS: 'This project code is already in use.',
  PROJECT_NUMBER_EXISTS: 'This project number is already in use.',
  LOAD_GROUP_NOT_FOUND: 'The selected load group was not found.',
  LOAD_GROUP_EXISTS: 'A load group with this name already exists.',
  LOAD_GROUP_FORBIDDEN: 'Only the group creator or an administrator can modify this group.',
  LOAD_GROUP_MEMBER_NOT_FOUND: 'This member is not in the group.',
  UNAUTHENTICATED: 'Please sign in first.',
  ATTACHMENT_FILE_REQUIRED: 'Please choose a file to upload.',
  ATTACHMENT_EMPTY: 'Empty files cannot be uploaded.',
  ATTACHMENT_TOO_LARGE: 'The attachment exceeds the size limit.',
  ATTACHMENT_TYPE_NOT_ALLOWED: 'This file type is not supported.',
  ATTACHMENT_LIMIT_EXCEEDED: 'This item already has the maximum number of attachments.',
  ATTACHMENT_NOT_FOUND: 'Attachment not found.',
  ATTACHMENT_FILE_MISSING: 'The attachment file is missing from storage.',
  INVALID_ENTITY_TYPE: 'Unsupported attachment target type.',
  MEETING_TYPE_EXISTS: 'A meeting type with this name already exists.',
  MEETING_TYPE_NOT_FOUND: 'Meeting type not found.',
  MEETING_TYPE_SYSTEM: 'Built-in meeting types cannot be deleted. Rename or disable them instead.',
  MEETING_TYPE_IN_USE: 'This meeting type is used by existing meeting minutes and cannot be deleted. Disable it instead.',
  MEETING_TYPE_REQUIRED: 'At least one active meeting type must remain available.',
  ROLE_EXISTS: 'A role with this name already exists.',
  ROLE_NOT_FOUND: 'Role not found.',
  ROLE_SYSTEM: 'Built-in roles cannot be deleted. Rename or disable them instead.',
  ROLE_SYSTEM_LEVEL_LOCKED: 'The permission level of built-in roles cannot be changed.',
  ROLE_IN_USE: 'This role is assigned to members and cannot be deleted. Disable it instead.',
  ROLE_REQUIRED: 'At least one active role must remain available.',
  ROLE_INACTIVE: 'The selected role is disabled. Please choose another active role.',
  FEEDBACK_NOT_FOUND: 'Feedback not found.',
  INVALID_FEEDBACK_CATEGORY: 'Unsupported feedback category.',
  INVALID_FEEDBACK_STATUS: 'Unsupported feedback status.',
  FEEDBACK_RESOLVED: 'Resolved feedback can no longer be edited. Change its status first.',
  LESSON_NOT_FOUND: 'Lesson material not found.',
  LESSON_COMMENT_NOT_FOUND: 'Comment not found.',
  INVALID_LESSON_TYPE: 'Unsupported lesson category.',
  LESSON_TYPE_EXISTS: 'A lesson category with this name already exists.',
  LESSON_TYPE_NOT_FOUND: 'Lesson category not found.',
  LESSON_TYPE_SYSTEM: 'Built-in lesson categories cannot be deleted. Rename or disable them instead.',
  LESSON_TYPE_IN_USE: 'This lesson category is used by existing materials and cannot be deleted. Disable it instead.',
  LESSON_TYPE_REQUIRED: 'At least one active lesson category must remain available.',
  LESSON_TYPE_INACTIVE: 'The selected lesson category is disabled. Please choose another active category.',
  LESSON_DOMAIN_EXISTS: 'A module domain with this name already exists.',
  LESSON_DOMAIN_NOT_FOUND: 'Module domain not found.',
  LESSON_DOMAIN_HAS_SUBCATEGORIES: 'This domain still has subcategories. Remove or reassign them first.',
  LESSON_DOMAIN_IN_USE: 'This domain is used by existing materials and cannot be deleted. Disable it instead.',
  LESSON_DOMAIN_REQUIRED: 'At least one active module domain must remain available.',
  LESSON_DOMAIN_INACTIVE: 'The selected module domain is disabled. Please choose another active domain.',
  LESSON_SUBCATEGORY_EXISTS: 'A subcategory with this name already exists in this domain.',
  LESSON_SUBCATEGORY_NOT_FOUND: 'Subcategory not found.',
  LESSON_SUBCATEGORY_IN_USE: 'This subcategory is used by existing materials and cannot be deleted or moved. Disable it instead.',
  LESSON_SUBCATEGORY_INACTIVE: 'The selected subcategory is disabled. Please choose another active subcategory.',
  LESSON_SUBCATEGORY_MISMATCH: 'The selected subcategory does not belong to the selected domain.',
  LESSON_TAG_EXISTS: 'A tag option with this name already exists.',
  LESSON_TAG_NOT_FOUND: 'Tag option not found.',
  LESSON_TAG_IN_USE: 'This tag is used by existing materials and cannot be renamed or deleted. Adjust its sort order or status instead.',
  UPLOADER_NOT_FOUND: 'The selected uploader does not exist or is disabled.',
  REVIEWER_NOT_FOUND: 'The selected reviewer does not exist or is disabled.',
};

export function localizeError(locale: Locale, code: string | undefined, status: number | undefined, fallback: string): string {
  if (locale === 'zh') return fallback;
  if (code && EN_ERROR_MESSAGES[code]) return EN_ERROR_MESSAGES[code];
  if (status === 401) return EN_ERROR_MESSAGES.UNAUTHORIZED;
  if (status === 403) return EN_ERROR_MESSAGES.FORBIDDEN;
  if (status === 404) return EN_ERROR_MESSAGES.NOT_FOUND;
  if (status === 400) return EN_ERROR_MESSAGES.VALIDATION_ERROR;
  if (status === 409) return fallback;
  return fallback;
}
