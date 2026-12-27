/** 权限级别模板：admin（管理员）/ manager（部门经理）/ member（成员）。角色编码可由系统配置自定义。 */
export type RoleLevel = 'admin' | 'manager' | 'member';
export type Role = RoleLevel | (string & {});
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type Granularity = 'day' | 'week' | 'month';
export type TrendGranularity = 'day' | 'week' | 'month' | 'year';
export type ReportGranularity = 'day' | 'month' | 'year' | 'custom';

export interface CurrentUser {
  id: number;
  username: string;
  name: string;
  role: Role;
  roleName?: string | null;
  roleLevel?: RoleLevel | null;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
}

export interface RoleOption {
  id: number;
  code: string;
  name: string;
  level: RoleLevel;
  active: boolean;
  sortOrder: number;
  isSystem: boolean;
}

export interface RoleAdmin extends RoleOption {
  userCount: number;
}

export interface SaveRolePayload {
  name: string;
  level: RoleLevel;
  sortOrder: number;
  active: boolean;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: CurrentUser;
}

export interface Department {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
}

export interface Section {
  id: number;
  departmentId: number;
  departmentName: string;
  name: string;
  active: boolean;
  sortOrder: number;
}

export interface Project {
  id: number;
  customerName: string;
  projectCode: string;
  projectNumber: string;
  active: boolean;
  sortOrder: number;
}

export interface ProjectAdmin extends Project {
  taskCount: number;
}

export interface User {
  id: number;
  username: string;
  name: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  role: Role;
  active: boolean;
  directLeaderId: number | null;
  directLeaderName: string | null;
  indirectLeaderId: number | null;
  indirectLeaderName: string | null;
}

export type AttachmentEntityType = 'task' | 'meeting' | 'meeting_todo' | 'lesson';

export interface Attachment {
  id: number;
  entityType: AttachmentEntityType;
  entityId: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedById: number;
  uploadedByName: string;
  createdAt: string;
}

export interface TaskHistory {
  id: number;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: string;
  changedById: number;
  changedByName: string;
  note: string | null;
}

export interface TaskItem {
  id: number;
  title: string;
  description: string | null;
  assigneeId: number;
  assigneeName: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  projectId: number | null;
  customerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  status: TaskStatus;
  statusLabel: string;
  estimatedHours: number;
  actualHours: number;
  remainingHours: number;
  progressPercent: number;
  dueDate: string;
  parentTaskId: number | null;
  parentTaskTitle: string | null;
  blockedReason: string | null;
  blockedAt: string | null;
  blockedDurationHours: number | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
  statusHistory?: TaskHistory[] | null;
  attachments?: Attachment[] | null;
}

export interface TaskStatusAnalytics {
  total: number;
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
  overdue: number;
  active: number;
}

export interface TaskOverdueAnalytics {
  overdue: number;
  onTrack: number;
  done: number;
}

export interface TaskDepartmentAnalytics {
  departmentId: number;
  departmentName: string;
  total: number;
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
}

export interface TaskAssigneeAnalytics {
  userId: number;
  userName: string;
  departmentName: string | null;
  sectionName: string | null;
  total: number;
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
}

export interface TaskProjectAnalytics {
  key: string;
  projectId: number | null;
  projectLabel: string;
  total: number;
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
}

export interface TaskAnalyticsResponse {
  date: string;
  departmentId: number | null;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  projectId: number | null;
  projectLabel: string | null;
  keyword: string | null;
  status: string | null;
  statuses: string | null;
  overdue: boolean | null;
  dueFrom: string | null;
  dueTo: string | null;
  tasks: TaskStatusAnalytics;
  overdueBreakdown: TaskOverdueAnalytics;
  departments: TaskDepartmentAnalytics[];
  assignees: TaskAssigneeAnalytics[];
  projects: TaskProjectAnalytics[];
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface WorkLog {
  id: number;
  taskId: number;
  taskTitle: string;
  userId: number;
  userName: string;
  departmentId: number;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  projectId: number | null;
  projectCustomerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  logDate: string;
  hours: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardUserRef {
  id: number;
  name: string;
  role: Role;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
}

export interface BoardToday {
  date: string;
  plannedHours: number;
  actualHours: number;
}

export interface BoardWeek {
  startDate: string;
  endDate: string;
  plannedHours: number;
  actualHours: number;
}

export interface BoardCounts {
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
  active: number;
}

export interface BoardTaskCard {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  statusLabel: string;
  estimatedHours: number;
  actualHours: number;
  remainingHours: number;
  dailyPlannedHours: number;
  dueDate: string;
  parentTaskId: number | null;
  projectId: number | null;
  customerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  overdue: boolean;
  blockedReason: string | null;
  blockedAt: string | null;
  blockedDurationHours: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardSnapshotData {
  user: BoardUserRef;
  date: string;
  generatedAt: string;
  today: BoardToday;
  week: BoardWeek;
  counts: BoardCounts;
  tasks: BoardTaskCard[];
}

export interface BlockedTaskBrief {
  taskId: number;
  title: string;
  blockedReason: string | null;
  blockedDurationHours: number | null;
  blockedAt: string | null;
}

export interface BoardOverviewItem {
  userId: number;
  name: string;
  role: Role;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  plannedHours: number;
  actualHours: number;
  weekPlannedHours: number;
  weekActualHours: number;
  activeTaskCount: number;
  blockedCount: number;
  blockedTasks: BlockedTaskBrief[];
  generatedAt: string | null;
  directLeaderId: number | null;
  indirectLeaderId: number | null;
}

export interface BoardOverviewResponse {
  date: string;
  users: BoardOverviewItem[];
}

export interface BoardTaskAnalytics {
  total: number;
  todo: number;
  inProgress: number;
  blocked: number;
  done: number;
  overdue: number;
  active: number;
}

export interface BoardTodoAnalytics {
  total: number;
  open: number;
  inProgress: number;
  done: number;
  closed: number;
  overdue: number;
}

export interface BoardDepartmentAnalytics {
  departmentId: number;
  departmentName: string;
  taskTotal: number;
  taskTodo: number;
  taskInProgress: number;
  taskBlocked: number;
  taskDone: number;
  todoTotal: number;
  todoOpen: number;
  todoInProgress: number;
  todoDone: number;
  todoClosed: number;
}

export interface BoardMemberAnalytics {
  userId: number;
  userName: string;
  departmentName: string | null;
  sectionName: string | null;
  taskTotal: number;
  taskTodo: number;
  taskInProgress: number;
  taskBlocked: number;
  taskDone: number;
  todoTotal: number;
  todoOpen: number;
  todoInProgress: number;
  todoDone: number;
  todoClosed: number;
}

export interface BoardAnalyticsResponse {
  date: string;
  departmentId: number | null;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  groupId: number | null;
  groupName: string | null;
  tasks: BoardTaskAnalytics;
  todos: BoardTodoAnalytics;
  departments: BoardDepartmentAnalytics[];
  members: BoardMemberAnalytics[];
}

export interface RefreshBoardResponse {
  refreshedUsers: number;
  date: string;
}

/** 趋势 / 报表共用的周期桶结构：任务按截止日期归集，工时按日志日期归集。 */
export interface TrendBucket {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
}

export interface PersonTrendResponse {
  userId: number;
  userName: string;
  granularity: TrendGranularity;
  from: string;
  to: string;
  buckets: TrendBucket[];
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
}

export interface ReportSummary {
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
  userCount: number;
}

export interface ReportDepartmentRow {
  departmentId: number;
  departmentName: string;
  userCount: number;
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
}

export interface ReportSectionRow {
  sectionId: number;
  sectionName: string;
  departmentId: number;
  departmentName: string;
  userCount: number;
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
}

export interface ReportProjectRow {
  projectId: number;
  customerName: string;
  projectCode: string;
  projectNumber: string;
  userCount: number;
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
}

export interface ReportUserRow {
  userId: number;
  userName: string;
  role: Role;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  taskCount: number;
  completedTaskCount: number;
  plannedHours: number;
  actualHours: number;
  logCount: number;
}

export interface WorkReportResponse {
  granularity: ReportGranularity;
  from: string;
  to: string;
  generatedAt: string;
  summary: ReportSummary;
  buckets: TrendBucket[];
  departments: ReportDepartmentRow[];
  sections: ReportSectionRow[];
  projects: ReportProjectRow[];
  users: ReportUserRow[];
}

export interface SummaryBucket {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  hours: number;
  logCount: number;
}

export interface SummaryUserRow {
  userId: number;
  userName: string;
  departmentId: number;
  departmentName: string;
  hours: number;
  logCount: number;
}

export interface WorkHoursSummary {
  granularity: Granularity;
  from: string;
  to: string;
  totalHours: number;
  totalLogs: number;
  buckets: SummaryBucket[];
  users: SummaryUserRow[];
}

export interface DepartmentAdmin {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  sectionCount: number;
  activeUserCount: number;
}

export interface SectionAdmin {
  id: number;
  departmentId: number;
  departmentName: string;
  name: string;
  active: boolean;
  sortOrder: number;
  activeUserCount: number;
}

export interface ContactInfo {
  developerName: string;
  email: string;
  version?: string;
}

/** 首次登录默认管理员提示：仅当管理员仍使用内置默认初始密码时 show=true，修改密码后自动消失。 */
export interface InitialAdminHint {
  show: boolean;
  username: string | null;
  name: string | null;
  password: string | null;
  departmentName: string | null;
  sectionName: string | null;
}

export interface ErrorResponse {
  code: string;
  message: string;
  errors?: Record<string, string[]>;
}

export interface CreateTaskPayload {
  title: string;
  description: string | null;
  assigneeId: number;
  estimatedHours: number;
  dueDate: string;
  parentTaskId: number | null;
  projectId: number | null;
}

export interface ChangeStatusPayload {
  toStatus: TaskStatus;
  blockedReason?: string | null;
  note?: string | null;
}

export interface CreateWorkLogPayload {
  taskId: number;
  logDate: string;
  hours: number;
  note: string | null;
}

export interface UpdateWorkLogPayload {
  logDate: string;
  hours: number;
  note: string | null;
}

export interface CreateUserPayload {
  username: string;
  name: string;
  departmentId: number;
  sectionId: number;
  role: Role;
  password: string;
  active: boolean;
  directLeaderId: number | null;
  indirectLeaderId: number | null;
}

export interface UpdateUserPayload {
  name: string;
  departmentId: number;
  sectionId: number;
  role: Role;
  active: boolean;
  password: string | null;
  directLeaderId: number | null;
  indirectLeaderId: number | null;
}

export interface ResetPasswordPayload {
  mode: 'set' | 'reset';
  newPassword: string | null;
}

export interface ResetPasswordResult {
  mode: 'set' | 'reset';
  temporaryPassword: string | null;
}

/** 人员选择器 / 负责人下拉使用的轻量选项。 */
export interface UserOption {
  id: number;
  username: string;
  name: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  role?: Role;
  active?: boolean;
}


// ---------------- 负荷管理 ----------------
export type LoadGranularity = 'day' | 'month' | 'quarter' | 'year' | 'custom';
export type LoadLevel = 'danger' | 'warning' | 'normal' | 'under';
export type LoadSort = 'load' | 'planned' | 'actual' | 'tasks' | 'name';

export interface LoadGroupMember {
  userId: number;
  username: string;
  name: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  role: Role;
  active: boolean;
}

export interface LoadGroup {
  id: number;
  name: string;
  description: string | null;
  createdById: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  canEdit: boolean;
}

export interface LoadGroupDetail {
  id: number;
  name: string;
  description: string | null;
  createdById: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  members: LoadGroupMember[];
}

export interface LoadPeriod {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  workdays: number;
}

export interface LoadCell {
  periodKey: string;
  plannedHours: number;
  actualHours: number;
  plannedDailyAvg: number;
  actualDailyAvg: number;
  plannedLevel: LoadLevel;
  actualLevel: LoadLevel;
  taskCount: number;
  logCount: number;
}

export interface LoadUserRow {
  userId: number;
  username: string;
  name: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  role: Role;
  plannedHours: number;
  actualHours: number;
  plannedDailyAvg: number;
  actualDailyAvg: number;
  taskCount: number;
  completedTaskCount: number;
  openTaskCount: number;
  loadLevel: LoadLevel;
  cells: LoadCell[];
}

export interface LoadSummary {
  userCount: number;
  plannedHours: number;
  actualHours: number;
  plannedDailyAvg: number;
  actualDailyAvg: number;
  taskCount: number;
  completedTaskCount: number;
  openTaskCount: number;
}

export interface LoadOverviewResponse {
  granularity: LoadGranularity;
  from: string;
  to: string;
  workdays: number;
  groupId: number | null;
  groupName: string | null;
  periods: LoadPeriod[];
  users: LoadUserRow[];
  summary: LoadSummary;
}


// ---------------- 批量修改 ----------------
export interface UserBatchChanges {
  setDepartment: boolean;
  departmentId: number | null;
  sectionId: number | null;
  setRole: boolean;
  role: Role | null;
  setActive: boolean;
  active: boolean | null;
  setDirectLeader: boolean;
  directLeaderId: number | null;
  clearDirectLeader: boolean;
  setIndirectLeader: boolean;
  indirectLeaderId: number | null;
  clearIndirectLeader: boolean;
}

export interface BatchUserUpdatePayload {
  ids: number[] | null;
  selectAll: boolean;
  keyword?: string;
  departmentId?: number | '';
  sectionId?: number | '';
  role?: string;
  status?: 'active' | 'inactive' | 'all';
  projectId?: number | '';
  directLeaderId?: number | '';
  indirectLeaderId?: number | '';
  changes: UserBatchChanges;
}

export interface BatchUpdateResponse {
  affected: number;
}

export interface BatchConfigChanges {
  setActive?: boolean;
  active?: boolean | null;
  setSortOrder?: boolean;
  sortOrder?: number | null;
}

// ---------------- 会议纪要与待办 ----------------
export type MeetingType = string;
export type MeetingTodoStatus = 'open' | 'in_progress' | 'done' | 'closed';

export interface MeetingTypeOption {
  id: number;
  code: string;
  name: string;
  active: boolean;
  sortOrder: number;
  isSystem: boolean;
}

export interface MeetingTypeAdmin extends MeetingTypeOption {
  meetingCount: number;
}

export interface MeetingTodoLog {
  id: number;
  fromStatus: MeetingTodoStatus | null;
  toStatus: MeetingTodoStatus;
  note: string | null;
  createdById: number;
  createdByName: string;
  createdAt: string;
}

export interface MeetingTodo {
  id: number;
  meetingId: number;
  meetingTitle: string;
  meetingDate: string;
  meetingType: MeetingType;
  meetingTypeName: string;
  departmentId: number;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  projectId: number | null;
  customerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  title: string;
  description: string | null;
  assigneeId: number;
  assigneeName: string;
  assigneeDepartmentName: string | null;
  assigneeSectionName: string | null;
  assigneeDirectLeaderName: string | null;
  assigneeIndirectLeaderName: string | null;
  dueDate: string | null;
  status: MeetingTodoStatus;
  progressNote: string | null;
  closedAt: string | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canClose: boolean;
  canReassign: boolean;
  logs: MeetingTodoLog[] | null;
  attachments?: Attachment[] | null;
}

export interface MeetingMinute {
  id: number;
  title: string;
  meetingType: MeetingType;
  meetingTypeName: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  projectId: number | null;
  customerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  meetingDate: string;
  location: string | null;
  host: string;
  attendees: string | null;
  content: string | null;
  decisions: string | null;
  createdById: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  todos: MeetingTodo[];
  attachments?: Attachment[] | null;
}

export interface MeetingTodoBrief {
  id: number;
  title: string;
  assigneeId: number;
  assigneeName: string;
  dueDate: string | null;
  status: MeetingTodoStatus;
  progressNote: string | null;
}

export interface MeetingMinuteBrief {
  id: number;
  title: string;
  meetingType: MeetingType;
  meetingTypeName: string;
  meetingDate: string;
  location: string | null;
  host: string;
  content: string | null;
  decisions: string | null;
  departmentName: string;
  sectionName: string | null;
  customerName: string | null;
  projectCode: string | null;
  projectNumber: string | null;
  createdByName: string;
  todos: MeetingTodoBrief[];
  attachments?: Attachment[] | null;
}

export interface MeetingTodoBoard {
  userId: number;
  userName: string;
  directLeaderId: number | null;
  directLeaderName: string | null;
  indirectLeaderId: number | null;
  indirectLeaderName: string | null;
  openCount: number;
  inProgressCount: number;
  doneCount: number;
  closedCount: number;
  overdueCount: number;
  ownTodos: MeetingTodo[];
  directReportTodos: MeetingTodo[];
  indirectReportTodos: MeetingTodo[];
  minutes: MeetingMinuteBrief[];
}

export interface MeetingQuery {
  granularity?: LoadGranularity;
  from?: string;
  to?: string;
  meetingType?: MeetingType | '';
  departmentId?: number | '';
  sectionId?: number | '';
  projectId?: number | '';
  assigneeId?: number | '';
  todoStatus?: MeetingTodoStatus | '';
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export interface MeetingTodoAnalytics {
  total: number;
  open: number;
  inProgress: number;
  done: number;
  closed: number;
  overdue: number;
}

export interface MeetingTypeAnalytics {
  meetingType: MeetingType;
  meetingTypeName: string;
  count: number;
  todoTotal: number;
  todoOpen: number;
  todoInProgress: number;
  todoDone: number;
  todoClosed: number;
}

export interface MeetingDepartmentAnalytics {
  departmentId: number;
  departmentName: string;
  meetingCount: number;
  todoTotal: number;
  todoOpen: number;
  todoInProgress: number;
  todoDone: number;
  todoClosed: number;
}

export interface MeetingAssigneeAnalytics {
  assigneeId: number;
  assigneeName: string;
  departmentName: string | null;
  sectionName: string | null;
  todoTotal: number;
  todoOpen: number;
  todoInProgress: number;
  todoDone: number;
  todoClosed: number;
}

export interface MeetingAnalyticsResponse {
  from: string;
  to: string;
  departmentId: number | null;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  projectId: number | null;
  projectLabel: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  meetingType: MeetingType | null;
  meetingTypeName: string | null;
  todoStatus: MeetingTodoStatus | null;
  keyword: string | null;
  meetingTotal: number;
  typeCount: number;
  departmentCount: number;
  projectCount: number;
  todos: MeetingTodoAnalytics;
  types: MeetingTypeAnalytics[];
  departments: MeetingDepartmentAnalytics[];
  assignees: MeetingAssigneeAnalytics[];
}

export interface SaveMeetingTodoPayload {
  title: string;
  description: string | null;
  assigneeIds: number[];
  dueDate: string | null;
}

export interface UpdateMeetingTodoPayload {
  title: string;
  description: string | null;
  assigneeId: number | null;
  dueDate: string | null;
}

export interface SaveMeetingPayload {
  title: string;
  meetingType: MeetingType;
  departmentId: number;
  sectionId: number | null;
  projectId: number | null;
  meetingDate: string;
  location: string | null;
  host: string;
  attendees: string | null;
  content: string | null;
  decisions: string | null;
}

// ---------------- 意见反馈 ----------------
export type FeedbackCategory = 'issue' | 'suggestion' | 'other';
export type FeedbackStatus = 'pending' | 'in_progress' | 'resolved';

export interface FeedbackItem {
  id: number;
  title: string;
  content: string;
  category: FeedbackCategory;
  categoryLabel: string;
  status: FeedbackStatus;
  statusLabel: string;
  submitterId: number;
  submitterName: string;
  submitterUsername: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolvedById: number | null;
  resolvedByName: string | null;
  handlerNote: string | null;
  canEdit: boolean;
  canManage: boolean;
}

export interface FeedbackSummaryAnalytics {
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
  resolvedRate: number;
}

export interface FeedbackCategoryAnalytics {
  category: FeedbackCategory;
  label: string;
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
}

export interface FeedbackDepartmentAnalytics {
  departmentId: number;
  departmentName: string;
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
}

export interface FeedbackSubmitterAnalytics {
  userId: number;
  userName: string;
  departmentName: string | null;
  sectionName: string | null;
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
}

export interface FeedbackAnalyticsResponse {
  date: string;
  keyword: string | null;
  category: FeedbackCategory | null;
  status: FeedbackStatus | null;
  submitterId: number | null;
  submitterName: string | null;
  departmentId: number | null;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  submitterKeyword: string | null;
  departmentKeyword: string | null;
  from: string | null;
  to: string | null;
  summary: FeedbackSummaryAnalytics;
  categories: FeedbackCategoryAnalytics[];
  departments: FeedbackDepartmentAnalytics[];
  submitters: FeedbackSubmitterAnalytics[];
}

// ---------------- 经验教训 ----------------
export interface LessonTypeOption {
  id: number;
  code: string;
  name: string;
  active: boolean;
  sortOrder: number;
  isSystem: boolean;
}

export interface LessonSubcategoryOption {
  id: number;
  domainId: number;
  name: string;
  active: boolean;
  sortOrder: number;
}

export interface LessonDomainOption {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  subcategories: LessonSubcategoryOption[];
}

export interface LessonTagOption {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
}

export interface LessonOptions {
  types: LessonTypeOption[];
  domains: LessonDomainOption[];
  tags: LessonTagOption[];
}

export interface LessonTypeAdmin {
  id: number;
  code: string;
  name: string;
  active: boolean;
  sortOrder: number;
  isSystem: boolean;
  materialCount: number;
}

export interface LessonDomainAdmin {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  subcategoryCount: number;
  materialCount: number;
}

export interface LessonSubcategoryAdmin {
  id: number;
  domainId: number;
  domainName: string;
  name: string;
  active: boolean;
  sortOrder: number;
  materialCount: number;
}

export interface LessonTagAdmin {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  materialCount: number;
}

export interface SaveLessonConfigPayload {
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface SaveLessonSubcategoryPayload {
  domainId: number;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface LessonComment {
  id: number;
  lessonId: number;
  userId: number;
  userName: string;
  userUsername: string;
  departmentId: number;
  departmentName: string;
  sectionName: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export interface LessonItem {
  id: number;
  title: string;
  typeCode: string;
  typeName: string;
  domainId: number;
  domainName: string;
  subcategoryId: number;
  subcategoryName: string;
  description: string;
  tags: string[];
  uploaderId: number;
  uploaderName: string;
  uploaderUsername: string;
  reviewerId: number;
  reviewerName: string;
  reviewerUsername: string;
  createdById: number;
  createdByName: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  commentCount: number;
  canEdit: boolean;
  canDelete: boolean;
  attachments: Attachment[];
  comments?: LessonComment[] | null;
}

export interface SaveLessonPayload {
  title: string;
  type: string;
  domainId: number;
  subcategoryId: number;
  description: string;
  uploaderId: number | null;
  reviewerId: number | null;
  tags: string[];
}

export interface LessonSummaryAnalytics {
  total: number;
  knowledge: number;
  experience: number;
  attachmentCount: number;
  commentCount: number;
  domainCount: number;
  subcategoryCount: number;
  tagCount: number;
  uploaderCount: number;
}

export interface LessonTypeAnalytics {
  typeCode: string;
  label: string;
  total: number;
}

export interface LessonDomainAnalytics {
  domainId: number;
  domainName: string;
  total: number;
  typeCounts: Record<string, number>;
}

export interface LessonSubcategoryAnalytics {
  subcategoryId: number;
  domainId: number;
  domainName: string;
  subcategoryName: string;
  total: number;
  typeCounts: Record<string, number>;
}

export interface LessonTagAnalytics {
  tag: string;
  total: number;
}

export interface LessonUploaderAnalytics {
  userId: number;
  userName: string;
  departmentName: string | null;
  sectionName: string | null;
  total: number;
  typeCounts: Record<string, number>;
}

export interface LessonAnalyticsResponse {
  date: string;
  keyword: string | null;
  type: string | null;
  typeName: string | null;
  domainId: number | null;
  domainName: string | null;
  subcategoryId: number | null;
  subcategoryName: string | null;
  tag: string | null;
  uploaderId: number | null;
  uploaderName: string | null;
  reviewerId: number | null;
  reviewerName: string | null;
  departmentId: number | null;
  departmentName: string | null;
  sectionId: number | null;
  sectionName: string | null;
  uploaderKeyword: string | null;
  reviewerKeyword: string | null;
  tagKeyword: string | null;
  departmentKeyword: string | null;
  from: string | null;
  to: string | null;
  mineOnly: boolean;
  summary: LessonSummaryAnalytics;
  types: LessonTypeAnalytics[];
  domains: LessonDomainAnalytics[];
  subcategories: LessonSubcategoryAnalytics[];
  tags: LessonTagAnalytics[];
  uploaders: LessonUploaderAnalytics[];
}
