import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Clock3, Edit3, Eye, GitBranch, List as ListIcon, PieChart, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, projectsApi, tasksApi } from '../api/endpoints';
import type { TaskItem, TaskStatus, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TaskAnalyticsPanel } from '../components/TaskAnalyticsPanel';
import { TaskDetailModal } from '../components/TaskDetailModal';
import { TaskFormModal } from '../components/TaskFormModal';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader, Pagination, StatusBadge } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import { WorkLogFormModal } from '../components/WorkLogFormModal';
import { formatDateCN, formatHours } from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { richTextToPlain } from '../lib/richText';
import { useDebouncedValue } from '../lib/hooks';
import { invalidateTaskData } from '../lib/invalidation';
import { canManageTask, STATUS_ORDER, statusLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 12;

export function TasksPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [view, setView] = useState<'list' | 'report'>('list');
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [assignee, setAssignee] = useState<UserOption | null>(null);
  const [status, setStatus] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [assigneeKeyword, setAssigneeKeyword] = useState('');
  const assigneeKeywordDebounced = useDebouncedValue(assigneeKeyword.trim(), 300);
  const [departmentKeyword, setDepartmentKeyword] = useState('');
  const departmentKeywordDebounced = useDebouncedValue(departmentKeyword.trim(), 300);
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [selectedStatuses, setSelectedStatuses] = useState<TaskStatus[]>([]);
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [overdue, setOverdue] = useState<'' | 'true' | 'false'>('');
  const [projectId, setProjectId] = useState<number | ''>('');

  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);
  const [taskForm, setTaskForm] = useState<{ open: boolean; task: TaskItem | null }>({ open: false, task: null });
  const [logTask, setLogTask] = useState<{ id: number; title: string; status: TaskStatus } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const dueRangeError = dueFrom && dueTo && dueFrom > dueTo ? t('截止日期开始不能晚于结束。') : '';

  const queryFilters = useMemo(
    () => ({
      keyword: keywordDebounced,
      departmentId,
      assigneeId: assignee?.id ?? '' as const,
      status,
      statuses: selectedStatuses.join(','),
      assigneeKeyword: assigneeKeywordDebounced,
      departmentKeyword: departmentKeywordDebounced,
      sectionId,
      dueFrom,
      dueTo,
      overdue: (overdue === '' ? '' : overdue === 'true') as boolean | '',
      projectId,
    }),
    [
      keywordDebounced,
      departmentId,
      assignee,
      status,
      selectedStatuses,
      assigneeKeywordDebounced,
      departmentKeywordDebounced,
      sectionId,
      dueFrom,
      dueTo,
      overdue,
      projectId,
    ],
  );

  useEffect(() => {
    setPage(1);
  }, [queryFilters]);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['sections', departmentId || 'all'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 120_000,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'list', { page, ...queryFilters }],
    queryFn: () => tasksApi.list({ page, pageSize: PAGE_SIZE, ...queryFilters }),
    placeholderData: keepPreviousData,
    enabled: !dueRangeError && view === 'list',
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => tasksApi.remove(id),
    onSuccess: (_data, id) => {
      toast.success(t('任务已删除'));
      setDeleteTarget(null);
      setDeleteError('');
      if (detailTaskId === id) setDetailTaskId(null);
      invalidateTaskData(queryClient, id);
      if (page > 1 && tasksQuery.data && tasksQuery.data.items.length === 1) setPage((current) => current - 1);
    },
    onError: (error) => {
      setDeleteError(getErrorMessage(error));
      invalidateTaskData(queryClient, deleteTarget?.id);
    },
  });

  const advancedCount =
    (assigneeKeyword.trim() ? 1 : 0) +
    (departmentKeyword.trim() ? 1 : 0) +
    (sectionId !== '' ? 1 : 0) +
    (selectedStatuses.length > 0 ? 1 : 0) +
    (dueFrom ? 1 : 0) +
    (dueTo ? 1 : 0) +
    (overdue !== '' ? 1 : 0) +
    (projectId !== '' ? 1 : 0);

  const hasFilters = Boolean(
    keyword ||
      departmentId !== '' ||
      assignee ||
      status ||
      advancedCount > 0,
  );

  const clearAdvanced = () => {
    setAssigneeKeyword('');
    setDepartmentKeyword('');
    setSectionId('');
    setSelectedStatuses([]);
    setDueFrom('');
    setDueTo('');
    setOverdue('');
    setProjectId('');
  };

  const clearFilters = () => {
    setKeyword('');
    setDepartmentId('');
    setAssignee(null);
    setStatus('');
    clearAdvanced();
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const toggleStatus = (value: TaskStatus) => {
    setSelectedStatuses((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  };

  const handleEditFromDetail = (task: TaskItem) => {
    setDetailTaskId(null);
    setTaskForm({ open: true, task });
  };

  const handleLogFromDetail = (task: TaskItem) => {
    setDetailTaskId(null);
    setLogTask({ id: task.id, title: task.title, status: task.status });
  };

  const openNewTask = () => setTaskForm({ open: true, task: null });
  const tasks = tasksQuery.data?.items ?? [];

  return (
    <div className="page tasks-page">
      <PageHeader
        title={t('任务管理')}
        description={t('把任务分派清楚，状态流转留痕。支持标题 / 描述 / 负责人 / 部门 / 科室 / 项目的模糊查询与多条件高级筛选；切换「报表视图」可按筛选结果查看任务数量、状态与分布。实际工时只来自工时日志。')}
        actions={
          <div className="board-head-actions">
            <div className="segmented board-view-switch" role="group" aria-label={t('任务管理视图')}>
              <button
                type="button"
                className={`segmented-btn ${view === 'list' ? 'is-active' : ''}`}
                onClick={() => setView('list')}
                aria-pressed={view === 'list'}
              >
                <ListIcon size={14} aria-hidden="true" />
                {t('任务列表')}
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
            <Button variant="primary" icon={<Plus size={16} />} onClick={openNewTask}>
              {t('新建任务')}
            </Button>
          </div>
        }
      />

      <div className="filter-bar tasks-filter-bar" role="search" aria-label={t('任务筛选')}>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索标题、描述、负责人、部门、科室')}
            aria-label={t('模糊搜索任务')}
          />
        </label>
        <select
          className="select filter-select"
          value={departmentId}
          onChange={(event) => handleDepartmentChange(event.target.value)}
          aria-label={t('按部门筛选')}
        >
          <option value="">{t('全部部门')}</option>
          {(departmentsQuery.data ?? []).map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
        <UserPicker
          value={assignee}
          onChange={setAssignee}
          placeholder={t('负责人：输入姓名/账号搜索')}
          className="filter-picker"
          ariaLabel={t('按负责人筛选')}
        />
        <select
          className="select filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label={t('按状态筛选')}
        >
          <option value="">{t('全部状态')}</option>
          {STATUS_ORDER.map((item) => (
            <option key={item} value={item}>
              {statusLabel(item)}
            </option>
          ))}
        </select>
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
            {tasksQuery.data ? t('共 {count} 项', { count: tasksQuery.data.total }) : t('加载中…')}
          </span>
        )}
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('高级查询条件')}>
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
              <span className="field-label">{t('负责人姓名 / 账号（模糊）')}</span>
              <input
                className="input"
                value={assigneeKeyword}
                onChange={(event) => setAssigneeKeyword(event.target.value)}
                placeholder={t('例如：陈思远 或 alice')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('部门名称（模糊）')}</span>
              <input
                className="input"
                value={departmentKeyword}
                onChange={(event) => setDepartmentKeyword(event.target.value)}
                placeholder={t('例如：软件、测试、硬件')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('科室')}</span>
              <select
                className="select"
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部科室')}</option>
                {(sectionsQuery.data ?? []).map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.departmentName} · {section.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('所属项目')}</span>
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
            <label className="field">
              <span className="field-label">{t('是否逾期')}</span>
              <select
                className="select"
                value={overdue}
                onChange={(event) => setOverdue(event.target.value as '' | 'true' | 'false')}
              >
                <option value="">{t('全部')}</option>
                <option value="true">{t('仅逾期任务')}</option>
                <option value="false">{t('未逾期（含已完成）')}</option>
              </select>
            </label>
            <div className="field">
              <span className="field-label">{t('截止日期范围')}</span>
              <div className="filter-date-range">
                <input
                  className="input filter-date"
                  type="date"
                  value={dueFrom}
                  max={dueTo || undefined}
                  onChange={(event) => setDueFrom(event.target.value)}
                  aria-label={t('截止日期开始')}
                />
                <span className="filter-date-sep">{t('至')}</span>
                <input
                  className="input filter-date"
                  type="date"
                  value={dueTo}
                  min={dueFrom || undefined}
                  onChange={(event) => setDueTo(event.target.value)}
                  aria-label={t('截止日期结束')}
                />
              </div>
            </div>
            <div className="field advanced-status-field">
              <span className="field-label">{t('状态（可多选）')}</span>
              <div className="status-chip-group" role="group" aria-label={t('状态（可多选）')}>
                {STATUS_ORDER.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`status-chip ${selectedStatuses.includes(item) ? 'is-active' : ''}`}
                    onClick={() => toggleStatus(item)}
                    aria-pressed={selectedStatuses.includes(item)}
                  >
                    {statusLabel(item)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {dueRangeError && (
            <p className="inline-error" role="alert">
              {dueRangeError}
            </p>
          )}
        </div>
      )}

      {dueRangeError ? (
        <div className="panel">
          <EmptyState
            title={t('日期范围需要调整')}
            description={dueRangeError}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setDueFrom('');
                  setDueTo('');
                }}
              >
                {t('清除截止日期范围')}
              </Button>
            }
          />
        </div>
      ) : view === 'report' ? (
        <TaskAnalyticsPanel filters={queryFilters} />
      ) : tasksQuery.isLoading ? (
        <LoadingPane label={t('正在加载任务列表…')} />
      ) : tasksQuery.isError ? (
        <ErrorPane message={getErrorMessage(tasksQuery.error)} onRetry={() => void tasksQuery.refetch()} />
      ) : tasks.length === 0 ? (
        <div className="panel">
          <EmptyState
            title={hasFilters ? t('没有符合条件的任务') : t('还没有任务')}
            description={
              hasFilters
                ? t('换一组筛选条件，或清空筛选查看全部任务。')
                : t('创建第一项任务：填写标题、负责人、计划工时与截止日期，它会立即出现在敏捷看板上。')
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  {t('清空筛选')}
                </Button>
              ) : (
                <Button variant="primary" icon={<Plus size={16} />} onClick={openNewTask}>
                  {t('新建任务')}
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className={`table-shell ${tasksQuery.isFetching ? 'is-refreshing' : ''}`}>
          <div className="table-scroll">
            <table className="data-table tasks-table">
              <thead>
                <tr>
                  <th>{t('任务')}</th>
                  <th>{t('负责人')}</th>
                  <th>{t('部门')}</th>
                  <th>{t('科室')}</th>
                  <th>{t('项目')}</th>
                  <th>{t('状态')}</th>
                  <th>{t('工时进度')}</th>
                  <th>{t('截止日期')}</th>
                  <th className="th-actions">{t('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const manage = canManageTask(task, user);
                  const own = task.assigneeId === user?.id;
                  const width = Math.min(100, Math.max(0, task.progressPercent));
                  return (
                    <tr key={task.id} className="task-row" onClick={() => setDetailTaskId(task.id)}>
                      <td className="cell-task">
                        <div className="task-cell-title">
                          <button
                            type="button"
                            className="task-title-link"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetailTaskId(task.id);
                            }}
                          >
                            {task.title}
                          </button>
                          {task.parentTaskTitle && (
                            <span className="task-parent-chip" title={t('父任务：{title}', { title: task.parentTaskTitle })}>
                              <GitBranch size={12} aria-hidden="true" />
                              {task.parentTaskTitle}
                            </span>
                          )}
                        </div>
                        {task.description && <p className="task-cell-desc">{richTextToPlain(task.description)}</p>}
                      </td>
                      <td>
                        <span className="cell-person">
                          <Avatar name={task.assigneeName} id={task.assigneeId} size="sm" />
                          {task.assigneeName}
                        </span>
                      </td>
                      <td className="cell-muted">{task.departmentName}</td>
                      <td className="cell-muted">{task.sectionName ?? '—'}</td>
                      <td className="cell-muted cell-project">
                        {task.projectId ? (
                          <span className="project-cell" title={formatProjectLabel(task)}>
                            <span className="project-cell-customer">{task.customerName}</span>
                            <span className="project-cell-code">
                              {[task.projectCode, task.projectNumber].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <StatusBadge status={task.status} />
                      </td>
                      <td>
                        <div className="cell-hours">
                          <span className="cell-hours-text">
                            {formatHours(task.actualHours)} / {formatHours(task.estimatedHours)}h
                          </span>
                          <div className="mini-track">
                            <div
                              className={`mini-fill ${task.progressPercent > 100 ? 'is-over' : ''}`}
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`cell-due ${task.overdue ? 'is-overdue' : ''}`}>
                          {formatDateCN(task.dueDate, {
                            year: task.dueDate.slice(0, 4) !== String(new Date().getFullYear()),
                          })}
                          {task.overdue ? ` · ${t('已逾期')}` : ''}
                        </span>
                      </td>
                      <td className="cell-actions" onClick={(event) => event.stopPropagation()}>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="row-action"
                            title={t('查看详情')}
                            aria-label={t('查看「{title}」详情', { title: task.title })}
                            onClick={() => setDetailTaskId(task.id)}
                          >
                            <Eye size={15} />
                          </button>
                          {own && (
                            <button
                              type="button"
                              className="row-action"
                              title={t('记工时')}
                              aria-label={t('为「{title}」记工时', { title: task.title })}
                              onClick={() => setLogTask({ id: task.id, title: task.title, status: task.status })}
                            >
                              <Clock3 size={15} />
                            </button>
                          )}
                          {manage && (
                            <>
                              <button
                                type="button"
                                className="row-action"
                                title={t('编辑任务')}
                                aria-label={t('编辑「{title}」', { title: task.title })}
                                onClick={() => setTaskForm({ open: true, task })}
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                className="row-action row-action-danger"
                                title={t('删除任务')}
                                aria-label={t('删除「{title}」', { title: task.title })}
                                onClick={() => {
                                  setDeleteError('');
                                  setDeleteTarget(task);
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={tasksQuery.data?.total ?? 0}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <TaskDetailModal
        open={detailTaskId !== null}
        taskId={detailTaskId}
        onClose={() => setDetailTaskId(null)}
        onEdit={handleEditFromDetail}
        onLogTime={handleLogFromDetail}
      />

      <TaskFormModal
        open={taskForm.open}
        task={taskForm.task}
        onClose={() => setTaskForm({ open: false, task: null })}
      />

      <WorkLogFormModal open={logTask !== null} task={logTask} onClose={() => setLogTask(null)} />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除任务')}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      >
        <p className="confirm-text">
          {t('确定删除任务「{title}」吗？删除后无法恢复；已有工时记录的任务不能删除，请改为标记完成。', {
            title: deleteTarget?.title ?? '',
          })}
        </p>
        {deleteError && (
          <p className="inline-error" role="alert">
            {deleteError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
