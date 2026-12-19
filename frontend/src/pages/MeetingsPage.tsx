import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileSpreadsheet,
  FileText,
  List as ListIcon,
  MapPin,
  PieChart,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react';
import { downloadFile, getErrorMessage } from '../api/client';
import { departmentsApi, meetingTypesApi, meetingsApi, projectsApi } from '../api/endpoints';
import type {
  LoadGranularity,
  MeetingMinute,
  MeetingTodo,
  MeetingTodoStatus,
  MeetingType,
  UserOption,
} from '../api/types';
import { AttachmentLinks } from '../components/AttachmentManager';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MeetingAnalyticsPanel } from '../components/MeetingAnalyticsPanel';
import { MeetingFormModal } from '../components/MeetingFormModal';
import { MeetingTodoCreateModal } from '../components/MeetingTodoCreateModal';
import { MeetingTodoEditModal } from '../components/MeetingTodoEditModal';
import { RichTextView } from '../components/RichTextView';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import {
  buildDefaultLoadRange,
  daysBetween,
  formatDateCN,
  formatDateTime,
  todayStr,
} from '../lib/date';
import { useDebouncedValue } from '../lib/hooks';
import {
  TODO_STATUSES,
  meetingTypeLabel,
  todoCanMaintain,
  todoStatusLabel,
  todoStatusTone,
} from '../lib/meeting';
import { formatProjectLabel } from '../lib/project';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 8;
const MAX_RANGE_DAYS = 3660;

function fallbackExportName(format: 'xlsx' | 'docx'): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `beichen-meetings-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.${format}`;
}

export function MeetingsPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const today = todayStr();

  const granularities: { value: LoadGranularity; label: string }[] = [
    { value: 'day', label: t('按日') },
    { value: 'month', label: t('按月') },
    { value: 'quarter', label: t('按季') },
    { value: 'year', label: t('按年') },
    { value: 'custom', label: t('任意时段') },
  ];

  const [view, setView] = useState<'list' | 'report'>('list');
  const [granularity, setGranularity] = useState<LoadGranularity>('month');
  const initialRange = buildDefaultLoadRange('month', today);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [meetingType, setMeetingType] = useState<MeetingType | ''>('');
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [assignee, setAssignee] = useState<UserOption | null>(null);
  const [todoStatus, setTodoStatus] = useState<MeetingTodoStatus | ''>('');
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{ open: boolean; target: MeetingMinute | null }>({ open: false, target: null });
  const [todoCreateMeeting, setTodoCreateMeeting] = useState<MeetingMinute | null>(null);
  const [editTodo, setEditTodo] = useState<MeetingTodo | null>(null);
  const [deleteMeeting, setDeleteMeeting] = useState<MeetingMinute | null>(null);
  const [deleteTodo, setDeleteTodo] = useState<MeetingTodo | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const rangeError = useMemo(() => {
    if (!from || !to) return t('请选择开始日期和结束日期。');
    if (from > to) return t('开始日期不能晚于结束日期，请调整时间范围。');
    if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) {
      return t('会议纪要与待办查询范围不能超过 3660 天（约 10 年），请缩小日期范围。');
    }
    return '';
  }, [from, to, t]);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const departments = departmentsQuery.data ?? [];
  const meetingTypesQuery = useQuery({
    queryKey: ['meeting-types'],
    queryFn: () => meetingTypesApi.list(),
    staleTime: 60_000,
  });
  const meetingTypes = meetingTypesQuery.data ?? [];
  const sectionsQuery = useQuery({
    queryKey: ['sections', departmentId || 'all'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 120_000,
  });
  const sections = sectionsQuery.data ?? [];
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  const filters = useMemo(
    () => ({
      granularity,
      from,
      to,
      meetingType,
      departmentId,
      sectionId,
      projectId,
      assigneeId: assignee?.id ?? ('' as const),
      todoStatus,
      keyword: keywordDebounced,
    }),
    [granularity, from, to, meetingType, departmentId, sectionId, projectId, assignee, todoStatus, keywordDebounced],
  );

  useEffect(() => {
    setPage(1);
  }, [filters]);

  const meetingsQuery = useQuery({
    queryKey: ['meetings', 'list', { page, ...filters }],
    queryFn: () => meetingsApi.list({ page, pageSize: PAGE_SIZE, ...filters }),
    enabled: !rangeError && view === 'list',
    placeholderData: keepPreviousData,
  });

  const data = meetingsQuery.data;
  const meetings = data?.items ?? [];

  const advancedCount =
    (sectionId !== '' ? 1 : 0) +
    (projectId !== '' ? 1 : 0) +
    (assignee ? 1 : 0) +
    (todoStatus !== '' ? 1 : 0);

  const hasFilters = Boolean(
    meetingType || departmentId !== '' || keyword || advancedCount > 0 ||
      from !== initialRange.from || to !== initialRange.to,
  );

  const handleGranularity = (next: LoadGranularity) => {
    setGranularity(next);
    const range = buildDefaultLoadRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const resetRange = () => {
    const range = buildDefaultLoadRange(granularity, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const clearAdvanced = () => {
    setSectionId('');
    setProjectId('');
    setAssignee(null);
    setTodoStatus('');
  };

  const clearFilters = () => {
    setMeetingType('');
    setDepartmentId('');
    setSectionId('');
    setProjectId('');
    setAssignee(null);
    setTodoStatus('');
    setKeyword('');
    const range = buildDefaultLoadRange(granularity, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const exportMutation = useMutation({
    mutationFn: async (format: 'xlsx' | 'docx') => {
      const path = meetingsApi.exportPath(filters, format, locale);
      const name = await downloadFile(path, fallbackExportName(format));
      return { format, name };
    },
    onSuccess: ({ name }) => toast.success(t('导出成功，已开始下载：{name}', { name })),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMeetingMutation = useMutation({
    mutationFn: (id: number) => meetingsApi.remove(id),
    onSuccess: () => {
      toast.success(t('会议纪要已删除'));
      setDeleteMeeting(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const deleteTodoMutation = useMutation({
    mutationFn: (id: number) => meetingsApi.removeTodo(id),
    onSuccess: () => {
      toast.success(t('待办已删除'));
      setDeleteTodo(null);
      setDeleteError('');
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const closeTodoMutation = useMutation({
    mutationFn: (todoId: number) => meetingsApi.updateTodoStatus(todoId, { status: 'closed', note: t('已在会议纪要中关闭待办') }),
    onSuccess: () => {
      toast.success(t('待办已关闭'));
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const exporting = exportMutation.isPending ? exportMutation.variables : null;
  const exportDisabled = Boolean(rangeError) || exportMutation.isPending;

  const renderTodoRow = (todo: MeetingTodo) => {
    const maintainable = todoCanMaintain(todo);
    return (
      <li key={todo.id} className={`meeting-todo-row ${todo.overdue ? 'is-overdue' : ''}`}>
        <div className="meeting-todo-row-main">
          <div className="meeting-todo-row-title">
            <span className={`todo-status-pill ${todoStatusTone(todo.status)}`}>{todoStatusLabel(todo.status)}</span>
            <strong>{todo.title}</strong>
            {todo.overdue && <span className="todo-overdue-tag">{t('已逾期')}</span>}
          </div>
          {todo.description && <RichTextView html={todo.description} className="meeting-todo-row-desc" />}
          {todo.attachments && todo.attachments.length > 0 && (
            <AttachmentLinks attachments={todo.attachments} compact className="meeting-todo-attachments" />
          )}
          {todo.progressNote && (
            <p className="meeting-todo-row-progress">
              <strong>{t('最新进展')}：</strong>
              {todo.progressNote}
            </p>
          )}
          {todo.logs && todo.logs.length > 0 && (
            <details className="meeting-todo-logs">
              <summary>{t('进展记录（{count}）', { count: todo.logs.length })}</summary>
              <ul>
                {todo.logs.map((log) => (
                  <li key={log.id}>
                    <span>{formatDateTime(log.createdAt)}</span>
                    <span>
                      {log.fromStatus ? `${todoStatusLabel(log.fromStatus)} → ` : ''}
                      {todoStatusLabel(log.toStatus)}
                    </span>
                    {log.note && <span>{log.note}</span>}
                    <span className="meeting-log-user">{log.createdByName}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className="meeting-todo-row-side">
          <span className="meeting-todo-assignee">
            <Avatar name={todo.assigneeName} id={todo.assigneeId} size="sm" />
            <span>
              {todo.assigneeName}
              <small>
                {todo.assigneeSectionName ?? todo.assigneeDepartmentName ?? ''}
                {todo.assigneeDirectLeaderName ? ` · ${t('直接领导')} ${todo.assigneeDirectLeaderName}` : ''}
                {todo.assigneeIndirectLeaderName ? ` · ${t('间接领导')} ${todo.assigneeIndirectLeaderName}` : ''}
              </small>
            </span>
          </span>
          {todo.dueDate && <span className="meeting-todo-due">{t('截止')} {todo.dueDate}</span>}
          <div className="meeting-todo-actions">
            {maintainable && (
              <button
                type="button"
                className="row-action"
                title={t('维护待办')}
                aria-label={t('维护待办「{title}」', { title: todo.title })}
                onClick={() => setEditTodo(todo)}
              >
                <Edit3 size={15} />
              </button>
            )}
            {maintainable && todo.canClose && todo.status !== 'closed' && (
              <button
                type="button"
                className="row-action"
                title={t('关闭待办')}
                aria-label={t('关闭待办「{title}」', { title: todo.title })}
                disabled={closeTodoMutation.isPending}
                onClick={() => closeTodoMutation.mutate(todo.id)}
              >
                <Check size={15} />
              </button>
            )}
            {todo.canReassign && (
              <button
                type="button"
                className="row-action row-action-danger"
                title={t('删除待办')}
                aria-label={t('删除待办「{title}」', { title: todo.title })}
                onClick={() => {
                  setDeleteError('');
                  setDeleteTodo(todo);
                }}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>
      </li>
    );
  };

  const renderMeeting = (meeting: MeetingMinute) => {
    const projectLabel = formatProjectLabel({
      customerName: meeting.customerName,
      projectCode: meeting.projectCode,
      projectNumber: meeting.projectNumber,
    });
    return (
      <article key={meeting.id} className="panel meeting-card">
        <header className="meeting-card-head">
          <div className="meeting-card-title-wrap">
            <span className="meeting-type-pill">{meetingTypeLabel(meeting.meetingType, meeting.meetingTypeName)}</span>
            <h2 className="meeting-card-title">{meeting.title}</h2>
          </div>
          <div className="meeting-card-head-actions">
            {meeting.canEdit && (
              <>
                <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setTodoCreateMeeting(meeting)}>
                  {t('添加待办')}
                </Button>
                <button
                  type="button"
                  className="row-action"
                  title={t('编辑会议纪要')}
                  aria-label={t('编辑会议《{title}》', { title: meeting.title })}
                  onClick={() => setFormState({ open: true, target: meeting })}
                >
                  <Edit3 size={15} />
                </button>
                <button
                  type="button"
                  className="row-action row-action-danger"
                  title={t('删除会议纪要')}
                  aria-label={t('删除会议《{title}》', { title: meeting.title })}
                  onClick={() => {
                    setDeleteError('');
                    setDeleteMeeting(meeting);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        </header>
        <div className="meeting-card-meta">
          <span><CalendarDays size={14} aria-hidden="true" /> {formatDateCN(meeting.meetingDate, { year: true, weekday: true })}</span>
          <span>{meeting.departmentName}{meeting.sectionName ? ` · ${meeting.sectionName}` : ''}</span>
          {projectLabel && <span>{t('项目')}：{projectLabel}</span>}
          {meeting.location && <span><MapPin size={14} aria-hidden="true" /> {meeting.location}</span>}
          <span><UserCheck size={14} aria-hidden="true" /> {t('主持人')}：{meeting.host}</span>
          {meeting.attendees && <span><UsersRound size={14} aria-hidden="true" /> {meeting.attendees}</span>}
          <span>{t('创建人')}：{meeting.createdByName}</span>
        </div>
        {(meeting.content || meeting.decisions) && (
          <div className="meeting-card-body">
            {meeting.content && (
              <div>
                <span className="meeting-card-section-label">{t('会议内容')}</span>
                <RichTextView html={meeting.content} />
              </div>
            )}
            {meeting.decisions && (
              <div>
                <span className="meeting-card-section-label">{t('决议与结论')}</span>
                <RichTextView html={meeting.decisions} />
              </div>
            )}
          </div>
        )}
        {meeting.attachments && meeting.attachments.length > 0 && (
          <div className="meeting-card-attachments">
            <span className="meeting-card-section-label">{t('附件')}</span>
            <AttachmentLinks attachments={meeting.attachments} compact />
          </div>
        )}
        <div className="meeting-card-todos">
          <div className="meeting-card-todos-head">
            <span>{t('待办事项')}（{meeting.todos.length}）</span>
            {meeting.todos.length > 0 && (
              <span className="meeting-card-todo-summary">
                {t('未关闭 {count}', { count: meeting.todos.filter((todo) => todo.status !== 'closed').length })}
              </span>
            )}
          </div>
          {meeting.todos.length === 0 ? (
            <p className="meeting-card-empty">{t('暂无待办，可点击「添加待办」指派给成员或团队成员。')}</p>
          ) : (
            <ul className="meeting-todo-list">{meeting.todos.map(renderTodoRow)}</ul>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="page meetings-page">
      <PageHeader
        title={t('会议纪要')}
        description={t('记录部门、科室、项目组及其它会议纪要与待办，待办可挂给成员或团队成员并在敏捷看板独立看板跟踪至关闭；支持按日 / 月 / 季 / 年 / 任意时段查询并导出 Excel、Word，切换「报表视图」可按筛选条件查看会议与待办分布。')}
        actions={
          <div className="report-export-actions">
            <div className="segmented board-view-switch" role="group" aria-label={t('会议纪要视图')}>
              <button
                type="button"
                className={`segmented-btn ${view === 'list' ? 'is-active' : ''}`}
                onClick={() => setView('list')}
                aria-pressed={view === 'list'}
              >
                <ListIcon size={14} aria-hidden="true" />
                {t('会议列表')}
              </button>
              <button
                type="button"
                className={`segmented-btn ${view === 'report' ? 'is-active' : ''}`}
                onClick={() => setView('report')}
                aria-pressed={view === 'report'}
              >
                <PieChart size={14} aria-hidden="true" />
                {t('报表视图')}
              </button>
            </div>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormState({ open: true, target: null })}>
              {t('新建会议')}
            </Button>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet size={16} />}
              loading={exporting === 'xlsx'}
              disabled={exportDisabled}
              onClick={() => exportMutation.mutate('xlsx')}
            >
              {t('导出 Excel')}
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={16} />}
              loading={exporting === 'docx'}
              disabled={exportDisabled}
              onClick={() => exportMutation.mutate('docx')}
            >
              {t('导出 Word')}
            </Button>
          </div>
        }
      />

      <div className="filter-bar meetings-filter-bar" role="search" aria-label={t('会议纪要筛选')}>
        <div className="segmented" role="group" aria-label={t('会议查询时间粒度')}>
          {granularities.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`segmented-btn ${granularity === item.value ? 'is-active' : ''}`}
              onClick={() => handleGranularity(item.value)}
              aria-pressed={granularity === item.value}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="filter-date-range">
          <input
            className="input filter-date"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
            aria-label={t('开始日期')}
          />
          <span className="filter-date-sep">{t('至')}</span>
          <input
            className="input filter-date"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            aria-label={t('结束日期')}
          />
        </div>
        <select
          className="select filter-select"
          value={meetingType}
          onChange={(event) => setMeetingType(event.target.value as MeetingType | '')}
          aria-label={t('按会议类型筛选')}
        >
          <option value="">{t('全部会议类型')}</option>
          {meetingTypes.map((type) => (
            <option key={type.code} value={type.code}>{meetingTypeLabel(type.code, type.name)}</option>
          ))}
        </select>
        <select
          className="select filter-select"
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value ? Number(event.target.value) : '');
            setSectionId('');
          }}
          aria-label={t('按部门筛选')}
        >
          <option value="">{t('全部部门')}</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>{dept.name}</option>
          ))}
        </select>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索会议主题、内容、决议、参会人、待办')}
            aria-label={t('模糊搜索会议纪要')}
          />
        </label>
        <Button
          variant={advancedOpen ? 'primary' : 'secondary'}
          size="sm"
          icon={<SlidersHorizontal size={14} />}
          onClick={() => setAdvancedOpen((open) => !open)}
          aria-expanded={advancedOpen}
        >
          {t('高级查询')}
          {advancedCount > 0 && <span className="advanced-count">{advancedCount}</span>}
          {advancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={clearFilters}>
            {t('清空筛选')}
          </Button>
        )}
        {view === 'list' && (
          <span className="filter-count">
            {data ? t('共 {count} 条', { count: data.total }) : ''}
          </span>
        )}
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('会议纪要高级查询条件')}>
          <div className="advanced-panel-head">
            <p className="advanced-panel-title">
              <SlidersHorizontal size={14} aria-hidden="true" />
              {t('高级查询与模糊匹配')}
            </p>
            <Button variant="ghost" size="sm" onClick={clearAdvanced}>
              {t('重置高级条件')}
            </Button>
          </div>
          <div className="advanced-grid">
            <label className="field">
              <span className="field-label">{t('科室')}</span>
              <select
                className="select"
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部科室')}</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.departmentName} · {section.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('关联项目')}</span>
              <select
                className="select"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部项目')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {formatProjectLabel(project)}
                    {project.active ? '' : `（${t('已停用')}）`}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="field-label">{t('待办负责人')}</span>
              <UserPicker
                value={assignee}
                onChange={setAssignee}
                placeholder={t('输入姓名/账号搜索')}
                departmentId={departmentId}
                sectionId={sectionId}
                ariaLabel={t('按待办负责人筛选')}
                allowClear
              />
            </div>
            <label className="field">
              <span className="field-label">{t('待办状态')}</span>
              <select
                className="select"
                value={todoStatus}
                onChange={(event) => setTodoStatus(event.target.value as MeetingTodoStatus | '')}
              >
                <option value="">{t('全部待办状态')}</option>
                {TODO_STATUSES.map((status) => (
                  <option key={status} value={status}>{todoStatusLabel(status)}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {rangeError && (
        <p className="inline-error report-range-error" role="alert">
          <AlertCircle size={14} aria-hidden="true" /> {rangeError}
          <button type="button" className="link-btn" onClick={resetRange}>
            {t('恢复默认范围')}
          </button>
        </p>
      )}

      {rangeError ? (
        <div className="panel">
          <EmptyState
            icon={<AlertCircle size={24} aria-hidden="true" />}
            title={t('日期范围需要调整')}
            description={rangeError}
            action={
              <Button variant="secondary" onClick={resetRange}>
                {t('恢复默认范围')}
              </Button>
            }
          />
        </div>
      ) : view === 'report' ? (
        <MeetingAnalyticsPanel filters={filters} />
      ) : meetingsQuery.isLoading ? (
        <LoadingPane label={t('正在加载会议纪要…')} />
      ) : meetingsQuery.isError ? (
        <ErrorPane message={getErrorMessage(meetingsQuery.error)} onRetry={() => void meetingsQuery.refetch()} />
      ) : meetings.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<FileText size={24} aria-hidden="true" />}
            title={hasFilters ? t('当前条件下没有会议纪要') : t('还没有会议纪要')}
            description={
              hasFilters
                ? t('换一个时间范围或筛选条件试试，或新建一条会议纪要。')
                : t('点击「新建会议」记录部门 / 科室 / 项目组会议纪要，并添加待办指派给成员。')
            }
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormState({ open: true, target: null })}>
                {t('新建会议')}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className={`meeting-list ${meetingsQuery.isFetching ? 'is-refreshing' : ''}`}>
            {meetings.map(renderMeeting)}
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}

      <MeetingFormModal
        open={formState.open}
        target={formState.target}
        onClose={() => setFormState({ open: false, target: null })}
        onSaved={(created) => {
          if (!formState.target) setTodoCreateMeeting(created);
        }}
      />

      <MeetingTodoCreateModal
        open={todoCreateMeeting !== null}
        meeting={todoCreateMeeting}
        onClose={() => setTodoCreateMeeting(null)}
      />

      <MeetingTodoEditModal
        open={editTodo !== null}
        todo={editTodo}
        onClose={() => setEditTodo(null)}
      />

      <ConfirmDialog
        open={deleteMeeting !== null}
        title={t('删除会议纪要')}
        description={deleteMeeting ? t('将同时删除会议《{title}》下的全部待办与进展记录，且不可恢复。', { title: deleteMeeting.title }) : undefined}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteMeetingMutation.isPending}
        onCancel={() => {
          if (!deleteMeetingMutation.isPending) {
            setDeleteMeeting(null);
            setDeleteError('');
          }
        }}
        onConfirm={() => {
          if (deleteMeeting) deleteMeetingMutation.mutate(deleteMeeting.id);
        }}
      >
        {deleteError && <p className="confirm-error" role="alert">{deleteError}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTodo !== null}
        title={t('删除待办')}
        description={deleteTodo ? t('确认删除待办「{title}」及其进展记录？', { title: deleteTodo.title }) : undefined}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteTodoMutation.isPending}
        onCancel={() => {
          if (!deleteTodoMutation.isPending) {
            setDeleteTodo(null);
            setDeleteError('');
          }
        }}
        onConfirm={() => {
          if (deleteTodo) deleteTodoMutation.mutate(deleteTodo.id);
        }}
      >
        {deleteError && <p className="confirm-error" role="alert">{deleteError}</p>}
      </ConfirmDialog>
    </div>
  );
}
