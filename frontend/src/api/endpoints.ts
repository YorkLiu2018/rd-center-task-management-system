import { api } from './client';
import type {
  BoardOverviewResponse,
  BoardSnapshotData,
  ChangeStatusPayload,
  ContactInfo,
  CreateTaskPayload,
  CreateUserPayload,
  CreateWorkLogPayload,
  CurrentUser,
  Department,
  DepartmentAdmin,
  Granularity,
  InitialAdminHint,
  LoadGranularity,
  LoadGroup,
  LoadGroupDetail,
  LoadOverviewResponse,
  LoadSort,
  LoginResponse,
  PagedResult,
  PersonTrendResponse,
  Project,
  ProjectAdmin,
  RefreshBoardResponse,
  ReportGranularity,
  ResetPasswordPayload,
  ResetPasswordResult,
  Section,
  SectionAdmin,
  TaskItem,
  TrendGranularity,
  UpdateUserPayload,
  UpdateWorkLogPayload,
  User,
  WorkHoursSummary,
  WorkLog,
  WorkReportResponse,
} from './types';

type QueryValue = string | number | boolean | null | undefined;

function qs(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const authApi = {
  login: (username: string, password: string) =>
    api<LoginResponse>('/auth/login', { method: 'POST', body: { username, password } }),
  me: () => api<CurrentUser>('/auth/me'),
};

export const departmentsApi = {
  list: () => api<Department[]>('/departments'),
  sections: (departmentId?: number) => api<Section[]>(`/sections${qs({ departmentId })}`),
};

export const projectsApi = {
  list: (includeInactive = false) => api<Project[]>(`/projects${qs({ includeInactive })}`),
};

export interface UserSearchParams {
  keyword?: string;
  departmentId?: number | '';
  sectionId?: number | '';
  role?: string;
  status?: 'active' | 'inactive' | 'all';
  projectId?: number | '';
  page?: number;
  pageSize?: number;
}

export const usersApi = {
  list: (params: { activeOnly?: boolean; departmentId?: number } = {}) =>
    api<User[]>(`/users${qs({ activeOnly: params.activeOnly, departmentId: params.departmentId })}`),
  search: (params: UserSearchParams = {}) =>
    api<PagedResult<User>>(
      `/users/search${qs({
        keyword: params.keyword,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        role: params.role,
        status: params.status,
        projectId: params.projectId,
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    ),
  create: (payload: CreateUserPayload) => api<User>('/users', { method: 'POST', body: payload }),
  update: (id: number, payload: UpdateUserPayload) => api<User>(`/users/${id}`, { method: 'PUT', body: payload }),
  resetPassword: (id: number, payload: ResetPasswordPayload) =>
    api<ResetPasswordResult>(`/users/${id}/reset-password`, { method: 'POST', body: payload }),
};

export const configApi = {
  departments: () => api<DepartmentAdmin[]>('/config/departments'),
  createDepartment: (payload: { name: string; sortOrder: number; active: boolean }) =>
    api<DepartmentAdmin>('/config/departments', { method: 'POST', body: payload }),
  updateDepartment: (id: number, payload: { name: string; sortOrder: number; active: boolean }) =>
    api<DepartmentAdmin>(`/config/departments/${id}`, { method: 'PUT', body: payload }),
  sections: (departmentId?: number | '') =>
    api<SectionAdmin[]>(`/config/sections${qs({ departmentId })}`),
  createSection: (payload: { departmentId: number; name: string; sortOrder: number; active: boolean }) =>
    api<SectionAdmin>('/config/sections', { method: 'POST', body: payload }),
  updateSection: (id: number, payload: { departmentId: number; name: string; sortOrder: number; active: boolean }) =>
    api<SectionAdmin>(`/config/sections/${id}`, { method: 'PUT', body: payload }),
  projects: () => api<ProjectAdmin[]>('/config/projects'),
  createProject: (payload: { customerName: string; projectCode: string; projectNumber: string; sortOrder: number; active: boolean }) =>
    api<ProjectAdmin>('/config/projects', { method: 'POST', body: payload }),
  updateProject: (id: number, payload: { customerName: string; projectCode: string; projectNumber: string; sortOrder: number; active: boolean }) =>
    api<ProjectAdmin>(`/config/projects/${id}`, { method: 'PUT', body: payload }),
  settings: () => api<ContactInfo>('/config/settings'),
  updateSettings: (payload: { developerName: string; email: string }) =>
    api<ContactInfo>('/config/settings', { method: 'PUT', body: payload }),
};

export const systemApi = {
  contact: () => api<ContactInfo>('/system/contact'),
  initialAdminHint: () => api<InitialAdminHint>('/system/initial-admin-hint'),
};

export interface TaskQuery {
  assigneeId?: number | '';
  departmentId?: number | '';
  sectionId?: number | '';
  status?: string;
  statuses?: string;
  search?: string;
  keyword?: string;
  assigneeKeyword?: string;
  departmentKeyword?: string;
  dueFrom?: string;
  dueTo?: string;
  overdue?: boolean | '';
  projectId?: number | '';
  page?: number;
  pageSize?: number;
}

export const tasksApi = {
  list: (params: TaskQuery = {}) =>
    api<PagedResult<TaskItem>>(
      `/tasks${qs({
        assigneeId: params.assigneeId,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        status: params.status,
        statuses: params.statuses,
        search: params.search,
        keyword: params.keyword,
        assigneeKeyword: params.assigneeKeyword,
        departmentKeyword: params.departmentKeyword,
        dueFrom: params.dueFrom,
        dueTo: params.dueTo,
        overdue: params.overdue,
        projectId: params.projectId,
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    ),
  get: (id: number) => api<TaskItem>(`/tasks/${id}`),
  create: (payload: CreateTaskPayload) => api<TaskItem>('/tasks', { method: 'POST', body: payload }),
  update: (id: number, payload: CreateTaskPayload) => api<TaskItem>(`/tasks/${id}`, { method: 'PUT', body: payload }),
  changeStatus: (id: number, payload: ChangeStatusPayload) =>
    api<TaskItem>(`/tasks/${id}/status`, { method: 'PATCH', body: payload }),
  remove: (id: number) => api<void>(`/tasks/${id}`, { method: 'DELETE' }),
};

export interface WorkLogQuery {
  userId?: number | '';
  taskId?: number;
  from?: string;
  to?: string;
  departmentId?: number | '';
  sectionId?: number | '';
  keyword?: string;
  projectId?: number | '';
  page?: number;
  pageSize?: number;
}

export const workLogsApi = {
  list: (params: WorkLogQuery = {}) =>
    api<PagedResult<WorkLog>>(
      `/work-logs${qs({
        userId: params.userId,
        taskId: params.taskId,
        from: params.from,
        to: params.to,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        keyword: params.keyword,
        projectId: params.projectId,
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    ),
  create: (payload: CreateWorkLogPayload) => api<WorkLog>('/work-logs', { method: 'POST', body: payload }),
  update: (id: number, payload: UpdateWorkLogPayload) =>
    api<WorkLog>(`/work-logs/${id}`, { method: 'PUT', body: payload }),
  remove: (id: number) => api<void>(`/work-logs/${id}`, { method: 'DELETE' }),
};

export const boardApi = {
  user: (userId: number, date?: string) =>
    api<BoardSnapshotData>(`/board/users/${userId}${qs({ date })}`),
  trend: (
    userId: number,
    params: { granularity: TrendGranularity; from: string; to: string },
  ) => api<PersonTrendResponse>(`/board/users/${userId}/trend${qs({ ...params })}`),
  overview: (params: { departmentId?: number; date?: string } = {}) =>
    api<BoardOverviewResponse>(`/board/overview${qs({ departmentId: params.departmentId, date: params.date })}`),
  refresh: () => api<RefreshBoardResponse>('/board/refresh', { method: 'POST' }),
};

export const summariesApi = {
  workHours: (params: {
    granularity: Granularity;
    from: string;
    to: string;
    departmentId?: number | '';
    userId?: number | '';
  }) =>
    api<WorkHoursSummary>(
      `/summaries/work-hours${qs({
        granularity: params.granularity,
        from: params.from,
        to: params.to,
        departmentId: params.departmentId,
        userId: params.userId,
      })}`,
    ),
};

export interface ReportParams {
  granularity: ReportGranularity;
  from: string;
  to: string;
  departmentId?: number | '';
  sectionId?: number | '';
  userId?: number | '';
  role?: string;
  projectId?: number | '';
}

export const reportsApi = {
  overview: (params: ReportParams) =>
    api<WorkReportResponse>(
      `/reports/overview${qs({
        granularity: params.granularity,
        from: params.from,
        to: params.to,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        userId: params.userId,
        role: params.role,
        projectId: params.projectId,
      })}`,
    ),
  exportPath: (params: ReportParams, format: 'xlsx' | 'pdf', lang: 'zh' | 'en') =>
    `/reports/export${qs({
      format,
      lang,
      granularity: params.granularity,
      from: params.from,
      to: params.to,
      departmentId: params.departmentId,
      sectionId: params.sectionId,
      userId: params.userId,
      role: params.role,
      projectId: params.projectId,
    })}`,
};

export interface LoadOverviewParams {
  granularity: LoadGranularity;
  from: string;
  to: string;
  groupId?: number | '';
  departmentId?: number | '';
  sectionId?: number | '';
  projectId?: number | '';
  keyword?: string;
  sort?: LoadSort;
}

export const loadApi = {
  groups: () => api<LoadGroup[]>('/load/groups'),
  group: (id: number) => api<LoadGroupDetail>(`/load/groups/${id}`),
  createGroup: (payload: { name: string; description: string | null }) =>
    api<LoadGroupDetail>('/load/groups', { method: 'POST', body: payload }),
  updateGroup: (id: number, payload: { name: string; description: string | null }) =>
    api<LoadGroupDetail>(`/load/groups/${id}`, { method: 'PUT', body: payload }),
  deleteGroup: (id: number) => api<void>(`/load/groups/${id}`, { method: 'DELETE' }),
  addMembers: (id: number, userIds: number[]) =>
    api<LoadGroupDetail>(`/load/groups/${id}/members`, { method: 'POST', body: { userIds } }),
  removeMember: (id: number, userId: number) =>
    api<LoadGroupDetail>(`/load/groups/${id}/members/${userId}`, { method: 'DELETE' }),
  overview: (params: LoadOverviewParams) =>
    api<LoadOverviewResponse>(
      `/load/overview${qs({
        granularity: params.granularity,
        from: params.from,
        to: params.to,
        groupId: params.groupId,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        projectId: params.projectId,
        keyword: params.keyword,
        sort: params.sort,
      })}`,
    ),
};
