export type Role = 'admin' | 'manager' | 'member';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type Granularity = 'day' | 'week' | 'month';
export type TrendGranularity = 'day' | 'week' | 'month' | 'year';
export type ReportGranularity = 'day' | 'month' | 'year' | 'custom';

export interface CurrentUser {
  id: number;
  username: string;
  name: string;
  role: Role;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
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
}

export interface BoardOverviewResponse {
  date: string;
  users: BoardOverviewItem[];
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
}

export interface UpdateUserPayload {
  name: string;
  departmentId: number;
  sectionId: number;
  role: Role;
  active: boolean;
  password: string | null;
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
