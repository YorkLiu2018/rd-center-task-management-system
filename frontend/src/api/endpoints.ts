import { api, downloadFile } from './client';
import type {
  Attachment,
  AttachmentEntityType,
  BoardAnalyticsResponse,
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
  FeedbackAnalyticsResponse,
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
  Granularity,
  InitialAdminHint,
  LessonAnalyticsResponse,
  LessonComment,
  LessonDomainAdmin,
  LessonItem,
  LessonOptions,
  LessonSubcategoryAdmin,
  LessonTagAdmin,
  LessonTypeAdmin,
  LoadGranularity,
  LoadGroup,
  LoadGroupDetail,
  LoadOverviewResponse,
  LoadSort,
  LoginResponse,
  BatchConfigChanges,
  BatchUpdateResponse,
  BatchUserUpdatePayload,
  MeetingAnalyticsResponse,
  MeetingMinute,
  MeetingQuery,
  MeetingTodo,
  MeetingTodoBoard,
  MeetingTodoStatus,
  MeetingTypeAdmin,
  MeetingTypeOption,
  SaveMeetingPayload,
  SaveMeetingTodoPayload,
  UpdateMeetingTodoPayload,
  PagedResult,
  PersonTrendResponse,
  Project,
  ProjectAdmin,
  RefreshBoardResponse,
  ReportGranularity,
  ResetPasswordPayload,
  ResetPasswordResult,
  RoleAdmin,
  RoleOption,
  SaveRolePayload,
  SaveLessonConfigPayload,
  SaveLessonPayload,
  SaveLessonSubcategoryPayload,
  Section,
  SectionAdmin,
  TaskAnalyticsResponse,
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

export const attachmentsApi = {
  upload: (entityType: AttachmentEntityType, entityId: number, file: File) => {
    const form = new FormData();
    form.append('entityType', entityType);
    form.append('entityId', String(entityId));
    form.append('file', file);
    return api<Attachment>('/attachments', { method: 'POST', body: form });
  },
  remove: (id: number) => api<void>(`/attachments/${id}`, { method: 'DELETE' }),
  download: (id: number, fileName: string) => downloadFile(`/attachments/${id}/download`, fileName),
};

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
  directLeaderId?: number | '';
  indirectLeaderId?: number | '';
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
        directLeaderId: params.directLeaderId,
        indirectLeaderId: params.indirectLeaderId,
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    ),
  searchIds: (params: Omit<UserSearchParams, 'page' | 'pageSize'> = {}) =>
    api<number[]>(
      `/users/search-ids${qs({
        keyword: params.keyword,
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        role: params.role,
        status: params.status,
        projectId: params.projectId,
        directLeaderId: params.directLeaderId,
        indirectLeaderId: params.indirectLeaderId,
      })}`,
    ),
  batchUpdate: (payload: BatchUserUpdatePayload) =>
    api<BatchUpdateResponse>('/users/batch-update', { method: 'POST', body: payload }),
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
  batchDepartments: (ids: number[], changes: BatchConfigChanges) =>
    api<BatchUpdateResponse>('/config/departments/batch-update', { method: 'POST', body: { ids, changes } }),
  sections: (departmentId?: number | '') =>
    api<SectionAdmin[]>(`/config/sections${qs({ departmentId })}`),
  createSection: (payload: { departmentId: number; name: string; sortOrder: number; active: boolean }) =>
    api<SectionAdmin>('/config/sections', { method: 'POST', body: payload }),
  updateSection: (id: number, payload: { departmentId: number; name: string; sortOrder: number; active: boolean }) =>
    api<SectionAdmin>(`/config/sections/${id}`, { method: 'PUT', body: payload }),
  batchSections: (ids: number[], changes: BatchConfigChanges) =>
    api<BatchUpdateResponse>('/config/sections/batch-update', { method: 'POST', body: { ids, changes } }),
  projects: () => api<ProjectAdmin[]>('/config/projects'),
  createProject: (payload: { customerName: string; projectCode: string; projectNumber: string; sortOrder: number; active: boolean }) =>
    api<ProjectAdmin>('/config/projects', { method: 'POST', body: payload }),
  updateProject: (id: number, payload: { customerName: string; projectCode: string; projectNumber: string; sortOrder: number; active: boolean }) =>
    api<ProjectAdmin>(`/config/projects/${id}`, { method: 'PUT', body: payload }),
  batchProjects: (ids: number[], changes: BatchConfigChanges) =>
    api<BatchUpdateResponse>('/config/projects/batch-update', { method: 'POST', body: { ids, changes } }),
  meetingTypes: () => api<MeetingTypeAdmin[]>('/config/meeting-types'),
  createMeetingType: (payload: { name: string; sortOrder: number; active: boolean }) =>
    api<MeetingTypeAdmin>('/config/meeting-types', { method: 'POST', body: payload }),
  updateMeetingType: (id: number, payload: { name: string; sortOrder: number; active: boolean }) =>
    api<MeetingTypeAdmin>(`/config/meeting-types/${id}`, { method: 'PUT', body: payload }),
  deleteMeetingType: (id: number) => api<void>(`/config/meeting-types/${id}`, { method: 'DELETE' }),
  batchMeetingTypes: (ids: number[], changes: BatchConfigChanges) =>
    api<BatchUpdateResponse>('/config/meeting-types/batch-update', { method: 'POST', body: { ids, changes } }),
  roles: () => api<RoleAdmin[]>('/config/roles'),
  createRole: (payload: SaveRolePayload) => api<RoleAdmin>('/config/roles', { method: 'POST', body: payload }),
  updateRole: (id: number, payload: SaveRolePayload) => api<RoleAdmin>(`/config/roles/${id}`, { method: 'PUT', body: payload }),
  deleteRole: (id: number) => api<void>(`/config/roles/${id}`, { method: 'DELETE' }),
  batchRoles: (ids: number[], changes: BatchConfigChanges) =>
    api<BatchUpdateResponse>('/config/roles/batch-update', { method: 'POST', body: { ids, changes } }),
  settings: () => api<ContactInfo>('/config/settings'),
  updateSettings: (payload: { developerName: string; email: string }) =>
    api<ContactInfo>('/config/settings', { method: 'PUT', body: payload }),
  lessonTypes: () => api<LessonTypeAdmin[]>('/config/lesson-types'),
  createLessonType: (payload: SaveLessonConfigPayload) =>
    api<LessonTypeAdmin>('/config/lesson-types', { method: 'POST', body: payload }),
  updateLessonType: (id: number, payload: SaveLessonConfigPayload) =>
    api<LessonTypeAdmin>(`/config/lesson-types/${id}`, { method: 'PUT', body: payload }),
  deleteLessonType: (id: number) => api<void>(`/config/lesson-types/${id}`, { method: 'DELETE' }),
  lessonDomains: () => api<LessonDomainAdmin[]>('/config/lesson-domains'),
  createLessonDomain: (payload: SaveLessonConfigPayload) =>
    api<LessonDomainAdmin>('/config/lesson-domains', { method: 'POST', body: payload }),
  updateLessonDomain: (id: number, payload: SaveLessonConfigPayload) =>
    api<LessonDomainAdmin>(`/config/lesson-domains/${id}`, { method: 'PUT', body: payload }),
  deleteLessonDomain: (id: number) => api<void>(`/config/lesson-domains/${id}`, { method: 'DELETE' }),
  lessonSubcategories: (domainId?: number | '') =>
    api<LessonSubcategoryAdmin[]>(`/config/lesson-subcategories${qs({ domainId })}`),
  createLessonSubcategory: (payload: SaveLessonSubcategoryPayload) =>
    api<LessonSubcategoryAdmin>('/config/lesson-subcategories', { method: 'POST', body: payload }),
  updateLessonSubcategory: (id: number, payload: SaveLessonSubcategoryPayload) =>
    api<LessonSubcategoryAdmin>(`/config/lesson-subcategories/${id}`, { method: 'PUT', body: payload }),
  deleteLessonSubcategory: (id: number) => api<void>(`/config/lesson-subcategories/${id}`, { method: 'DELETE' }),
  lessonTags: () => api<LessonTagAdmin[]>('/config/lesson-tags'),
  createLessonTag: (payload: SaveLessonConfigPayload) =>
    api<LessonTagAdmin>('/config/lesson-tags', { method: 'POST', body: payload }),
  updateLessonTag: (id: number, payload: SaveLessonConfigPayload) =>
    api<LessonTagAdmin>(`/config/lesson-tags/${id}`, { method: 'PUT', body: payload }),
  deleteLessonTag: (id: number) => api<void>(`/config/lesson-tags/${id}`, { method: 'DELETE' }),
};

export const meetingTypesApi = {
  list: () => api<MeetingTypeOption[]>('/meeting-types'),
};

export const rolesApi = {
  list: () => api<RoleOption[]>('/roles'),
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

function taskQueryParams(params: TaskQuery): Record<string, QueryValue> {
  return {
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
  };
}

export const tasksApi = {
  list: (params: TaskQuery = {}) =>
    api<PagedResult<TaskItem>>(
      `/tasks${qs({
        ...taskQueryParams(params),
        page: params.page,
        pageSize: params.pageSize,
      })}`,
    ),
  analytics: (params: TaskQuery = {}) =>
    api<TaskAnalyticsResponse>(`/tasks/analytics${qs(taskQueryParams(params))}`),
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
  userKeyword?: string;
  departmentKeyword?: string;
  hoursMin?: number | '';
  hoursMax?: number | '';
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
        userKeyword: params.userKeyword,
        departmentKeyword: params.departmentKeyword,
        hoursMin: params.hoursMin,
        hoursMax: params.hoursMax,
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
  analytics: (params: {
    departmentId?: number | '';
    sectionId?: number | '';
    assigneeId?: number | '';
    groupId?: number | '';
  } = {}) =>
    api<BoardAnalyticsResponse>(
      `/board/analytics${qs({
        departmentId: params.departmentId,
        sectionId: params.sectionId,
        assigneeId: params.assigneeId,
        groupId: params.groupId,
      })}`,
    ),
};

export const summariesApi = {
  workHours: (params: {
    granularity: Granularity;
    from: string;
    to: string;
    departmentId?: number | '';
    userId?: number | '';
    sectionId?: number | '';
    projectId?: number | '';
    userKeyword?: string;
    departmentKeyword?: string;
  }) =>
    api<WorkHoursSummary>(
      `/summaries/work-hours${qs({
        granularity: params.granularity,
        from: params.from,
        to: params.to,
        departmentId: params.departmentId,
        userId: params.userId,
        sectionId: params.sectionId,
        projectId: params.projectId,
        userKeyword: params.userKeyword,
        departmentKeyword: params.departmentKeyword,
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
  assigneeKeyword?: string;
  departmentKeyword?: string;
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
        assigneeKeyword: params.assigneeKeyword,
        departmentKeyword: params.departmentKeyword,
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
      assigneeKeyword: params.assigneeKeyword,
      departmentKeyword: params.departmentKeyword,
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
  directLeaderId?: number | '';
  indirectLeaderId?: number | '';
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
        directLeaderId: params.directLeaderId,
        indirectLeaderId: params.indirectLeaderId,
      })}`,
    ),
};

function meetingQueryParams(params: MeetingQuery): Record<string, QueryValue> {
  return {
    granularity: params.granularity,
    from: params.from,
    to: params.to,
    meetingType: params.meetingType,
    departmentId: params.departmentId,
    sectionId: params.sectionId,
    projectId: params.projectId,
    assigneeId: params.assigneeId,
    todoStatus: params.todoStatus,
    keyword: params.keyword,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export const meetingsApi = {
  list: (params: MeetingQuery = {}) => api<PagedResult<MeetingMinute>>(`/meetings${qs(meetingQueryParams(params))}`),
  get: (id: number) => api<MeetingMinute>(`/meetings/${id}`),
  todoBoard: (userId: number) => api<MeetingTodoBoard>(`/meetings/todo-board/${userId}`),
  create: (payload: SaveMeetingPayload) => api<MeetingMinute>('/meetings', { method: 'POST', body: payload }),
  update: (id: number, payload: SaveMeetingPayload) => api<MeetingMinute>(`/meetings/${id}`, { method: 'PUT', body: payload }),
  remove: (id: number) => api<void>(`/meetings/${id}`, { method: 'DELETE' }),
  addTodo: (meetingId: number, payload: SaveMeetingTodoPayload) =>
    api<MeetingTodo[]>(`/meetings/${meetingId}/todos`, { method: 'POST', body: payload }),
  updateTodo: (todoId: number, payload: UpdateMeetingTodoPayload) =>
    api<MeetingTodo>(`/meetings/todos/${todoId}`, { method: 'PUT', body: payload }),
  updateTodoStatus: (todoId: number, payload: { status: MeetingTodoStatus; note: string | null }) =>
    api<MeetingTodo>(`/meetings/todos/${todoId}/status`, { method: 'PATCH', body: payload }),
  removeTodo: (todoId: number) => api<void>(`/meetings/todos/${todoId}`, { method: 'DELETE' }),
  analytics: (params: MeetingQuery = {}) =>
    api<MeetingAnalyticsResponse>(
      `/meetings/analytics${qs({ ...meetingQueryParams(params), page: undefined, pageSize: undefined })}`,
    ),
  exportPath: (params: MeetingQuery, format: 'xlsx' | 'docx', lang: 'zh' | 'en') =>
    `/meetings/export${qs({ ...meetingQueryParams(params), page: undefined, pageSize: undefined, format, lang })}`,
};

export interface FeedbackQuery {
  keyword?: string;
  category?: FeedbackCategory | '';
  status?: FeedbackStatus | '';
  submitterId?: number | '';
  departmentId?: number | '';
  sectionId?: number | '';
  submitterKeyword?: string;
  departmentKeyword?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

function feedbackQueryParams(params: FeedbackQuery): Record<string, QueryValue> {
  return {
    keyword: params.keyword,
    category: params.category,
    status: params.status,
    submitterId: params.submitterId,
    departmentId: params.departmentId,
    sectionId: params.sectionId,
    submitterKeyword: params.submitterKeyword,
    departmentKeyword: params.departmentKeyword,
    from: params.from,
    to: params.to,
  };
}

export const feedbackApi = {
  list: (params: FeedbackQuery = {}) =>
    api<PagedResult<FeedbackItem>>(
      `/feedback${qs({ ...feedbackQueryParams(params), page: params.page, pageSize: params.pageSize })}`,
    ),
  analytics: (params: FeedbackQuery = {}) =>
    api<FeedbackAnalyticsResponse>(`/feedback/analytics${qs(feedbackQueryParams(params))}`),
  ids: (params: FeedbackQuery = {}) => api<number[]>(`/feedback/ids${qs(feedbackQueryParams(params))}`),
  get: (id: number) => api<FeedbackItem>(`/feedback/${id}`),
  create: (payload: { title: string; content: string; category: FeedbackCategory }) =>
    api<FeedbackItem>('/feedback', { method: 'POST', body: payload }),
  update: (id: number, payload: { title: string; content: string; category: FeedbackCategory }) =>
    api<FeedbackItem>(`/feedback/${id}`, { method: 'PUT', body: payload }),
  updateStatus: (id: number, payload: { status: FeedbackStatus; handlerNote?: string | null }) =>
    api<FeedbackItem>(`/feedback/${id}/status`, { method: 'PATCH', body: payload }),
  remove: (id: number) => api<void>(`/feedback/${id}`, { method: 'DELETE' }),
  batchStatus: (ids: number[], payload: { status: FeedbackStatus; handlerNote?: string | null }) =>
    api<BatchUpdateResponse>('/feedback/batch-status', { method: 'POST', body: { ids, ...payload } }),
  batchDelete: (ids: number[]) =>
    api<BatchUpdateResponse>('/feedback/batch-delete', { method: 'POST', body: { ids } }),
  exportPath: (params: FeedbackQuery, format: 'xlsx' | 'pdf', lang: 'zh' | 'en') =>
    `/feedback/export${qs({ ...feedbackQueryParams(params), format, lang })}`,
};

export interface LessonQuery {
  keyword?: string;
  type?: string;
  domainId?: number | '';
  subcategoryId?: number | '';
  tag?: string;
  uploaderId?: number | '';
  reviewerId?: number | '';
  departmentId?: number | '';
  sectionId?: number | '';
  uploaderKeyword?: string;
  reviewerKeyword?: string;
  tagKeyword?: string;
  departmentKeyword?: string;
  from?: string;
  to?: string;
  mineOnly?: boolean;
  page?: number;
  pageSize?: number;
}

function lessonQueryParams(params: LessonQuery): Record<string, QueryValue> {
  return {
    keyword: params.keyword,
    type: params.type,
    domainId: params.domainId,
    subcategoryId: params.subcategoryId,
    tag: params.tag,
    uploaderId: params.uploaderId,
    reviewerId: params.reviewerId,
    departmentId: params.departmentId,
    sectionId: params.sectionId,
    uploaderKeyword: params.uploaderKeyword,
    reviewerKeyword: params.reviewerKeyword,
    tagKeyword: params.tagKeyword,
    departmentKeyword: params.departmentKeyword,
    from: params.from,
    to: params.to,
    mineOnly: params.mineOnly ? true : undefined,
  };
}

export const lessonsApi = {
  options: () => api<LessonOptions>('/lessons/options'),
  list: (params: LessonQuery = {}) =>
    api<PagedResult<LessonItem>>(
      `/lessons${qs({ ...lessonQueryParams(params), page: params.page, pageSize: params.pageSize })}`,
    ),
  analytics: (params: LessonQuery = {}) =>
    api<LessonAnalyticsResponse>(`/lessons/analytics${qs(lessonQueryParams(params))}`),
  get: (id: number) => api<LessonItem>(`/lessons/${id}`),
  create: (payload: SaveLessonPayload) => api<LessonItem>('/lessons', { method: 'POST', body: payload }),
  update: (id: number, payload: SaveLessonPayload) =>
    api<LessonItem>(`/lessons/${id}`, { method: 'PUT', body: payload }),
  remove: (id: number) => api<void>(`/lessons/${id}`, { method: 'DELETE' }),
  addComment: (id: number, content: string) =>
    api<LessonComment>(`/lessons/${id}/comments`, { method: 'POST', body: { content } }),
  updateComment: (id: number, commentId: number, content: string) =>
    api<LessonComment>(`/lessons/${id}/comments/${commentId}`, { method: 'PUT', body: { content } }),
  deleteComment: (id: number, commentId: number) =>
    api<void>(`/lessons/${id}/comments/${commentId}`, { method: 'DELETE' }),
};
