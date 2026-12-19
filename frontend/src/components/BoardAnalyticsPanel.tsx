import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ListTodo,
  PieChart,
  RefreshCw,
  SlidersHorizontal,
  UsersRound,
  X,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { boardApi, departmentsApi, loadApi } from '../api/endpoints';
import type { BoardDepartmentAnalytics, BoardMemberAnalytics, UserOption } from '../api/types';
import { todoStatusLabel } from '../lib/meeting';
import { statusLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { Button, ErrorPane, LoadingPane } from './ui';
import { UserPicker } from './UserPicker';

function buildDepartmentRows(departments: BoardDepartmentAnalytics[], task: boolean): StackedRow[] {
  return departments.map((row) => {
    const values: Record<string, number> = task
      ? { todo: row.taskTodo, in_progress: row.taskInProgress, blocked: row.taskBlocked, done: row.taskDone }
      : { open: row.todoOpen, in_progress: row.todoInProgress, done: row.todoDone, closed: row.todoClosed };
    return {
      key: String(row.departmentId),
      label: row.departmentName,
      total: task ? row.taskTotal : row.todoTotal,
      values,
    };
  });
}

function buildMemberRows(members: BoardMemberAnalytics[], task: boolean): StackedRow[] {
  return members.map((row) => {
    const values: Record<string, number> = task
      ? { todo: row.taskTodo, in_progress: row.taskInProgress, blocked: row.taskBlocked, done: row.taskDone }
      : { open: row.todoOpen, in_progress: row.todoInProgress, done: row.todoDone, closed: row.todoClosed };
    const org = row.sectionName ?? row.departmentName;
    return {
      key: String(row.userId),
      label: org ? `${row.userName}（${org}）` : row.userName,
      total: task ? row.taskTotal : row.todoTotal,
      values,
    };
  });
}

/** 敏捷看板「报表视图」：支持按任意人员 / 部门 / 科室 / 负荷分组高级查询，动态展示饼图、部门与人员柱状图。 */
export function BoardAnalyticsPanel() {
  const { t } = useI18n();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [assignee, setAssignee] = useState<UserOption | null>(null);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [groupId, setGroupId] = useState<number | ''>('');

  const activeCount =
    (assignee ? 1 : 0) + (departmentId !== '' ? 1 : 0) + (sectionId !== '' ? 1 : 0) + (groupId !== '' ? 1 : 0);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId || 'all', 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 120_000,
  });
  const groupsQuery = useQuery({
    queryKey: ['load', 'groups'],
    queryFn: () => loadApi.groups(),
    staleTime: 60_000,
  });
  const analyticsQuery = useQuery({
    queryKey: [
      'board',
      'analytics',
      { departmentId, sectionId, assigneeId: assignee?.id ?? '', groupId },
    ],
    queryFn: () =>
      boardApi.analytics({
        departmentId,
        sectionId,
        assigneeId: assignee?.id ?? '',
        groupId,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const data = analyticsQuery.data;
  const departments = departmentsQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];
  const groups = groupsQuery.data ?? [];

  const clearFilters = () => {
    setAssignee(null);
    setDepartmentId('');
    setSectionId('');
    setGroupId('');
  };

  const scopeText = data
    ? [
        data.assigneeName ? t('人员：{name}', { name: data.assigneeName }) : '',
        data.departmentName ? t('部门：{name}', { name: data.departmentName }) : '',
        data.sectionName ? t('科室：{name}', { name: data.sectionName }) : '',
        data.groupName ? t('分组：{name}', { name: data.groupName }) : '',
      ]
        .filter(Boolean)
        .join(' · ') || t('全部人员 / 全部部门 / 全部科室 / 全部分组')
    : '';

  const taskSegments: DonutSegment[] = data
    ? [
        { key: 'todo', label: statusLabel('todo'), value: data.tasks.todo, color: 'var(--todo)' },
        { key: 'in_progress', label: statusLabel('in_progress'), value: data.tasks.inProgress, color: 'var(--progress)' },
        { key: 'blocked', label: statusLabel('blocked'), value: data.tasks.blocked, color: 'var(--blocked)' },
        { key: 'done', label: statusLabel('done'), value: data.tasks.done, color: 'var(--done)' },
      ]
    : [];
  const todoSegments: DonutSegment[] = data
    ? [
        { key: 'open', label: todoStatusLabel('open'), value: data.todos.open, color: 'var(--todo)' },
        { key: 'in_progress', label: todoStatusLabel('in_progress'), value: data.todos.inProgress, color: 'var(--progress)' },
        { key: 'done', label: todoStatusLabel('done'), value: data.todos.done, color: 'var(--done)' },
        { key: 'closed', label: todoStatusLabel('closed'), value: data.todos.closed, color: 'var(--text-3)' },
      ]
    : [];
  const taskBarSegments: StackedSegmentDef[] = taskSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));
  const todoBarSegments: StackedSegmentDef[] = todoSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));

  return (
    <section className="board-analytics" aria-label={t('敏捷看板报表视图')}>
      <div className="panel board-analytics-toolbar">
        <div>
          <h2 className="analytics-heading">
            <PieChart size={18} aria-hidden="true" /> {t('任务与待办状态报表')}
          </h2>
          <p className="analytics-sub">
            {t('通过「高级查询」按任意人员、部门、科室或负荷分组动态匹配统计范围，实时汇总任务与会议待办的数量及状态分布；多个条件按交集匹配。')}
          </p>
          {data && (
            <p className="analytics-scope-line">
              <strong>{t('当前范围')}：</strong>
              <span>{scopeText}</span>
            </p>
          )}
        </div>
        <div className="analytics-toolbar-actions">
          <Button
            variant={advancedOpen || activeCount > 0 ? 'primary' : 'secondary'}
            size="sm"
            icon={<SlidersHorizontal size={14} />}
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
          >
            {t('高级查询')}
            {activeCount > 0 && <span className="advanced-count">{activeCount}</span>}
            {advancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
          {activeCount > 0 && (
            <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={clearFilters}>
              {t('清空筛选')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} />}
            loading={analyticsQuery.isFetching}
            onClick={() => void analyticsQuery.refetch()}
          >
            {t('刷新报表')}
          </Button>
        </div>
      </div>

      {advancedOpen && (
        <div className="advanced-panel analytics-advanced-panel" aria-label={t('报表高级查询条件')}>
          <div className="advanced-panel-head">
            <p className="advanced-panel-title">
              <SlidersHorizontal size={14} aria-hidden="true" />
              {t('高级查询：按人员 / 部门 / 科室 / 分组动态匹配')}
            </p>
            <Button variant="ghost" size="sm" onClick={clearFilters} disabled={activeCount === 0}>
              {t('重置高级条件')}
            </Button>
          </div>
          <div className="advanced-grid analytics-advanced-grid">
            <div className="field">
              <span className="field-label">{t('人员')}</span>
              <UserPicker
                value={assignee}
                onChange={setAssignee}
                placeholder={t('搜索并选择任意人员（姓名 / 账号 / 部门 / 科室）')}
                departmentId={departmentId}
                sectionId={sectionId}
                allowClear
                ariaLabel={t('按人员筛选报表')}
              />
            </div>
            <label className="field">
              <span className="field-label">{t('部门')}</span>
              <select
                className="select"
                value={departmentId}
                onChange={(event) => {
                  setDepartmentId(event.target.value ? Number(event.target.value) : '');
                  setSectionId('');
                }}
                aria-label={t('按部门筛选报表')}
              >
                <option value="">{t('全部部门')}</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('科室')}</span>
              <select
                className="select"
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
                aria-label={t('按科室筛选报表')}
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
              <span className="field-label">{t('负荷分组')}</span>
              <select
                className="select"
                value={groupId}
                onChange={(event) => setGroupId(event.target.value ? Number(event.target.value) : '')}
                aria-label={t('按分组筛选报表')}
              >
                <option value="">{t('全部分组')}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {t('{name}（{count} 人）', { name: group.name, count: group.memberCount })}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="analytics-advanced-hint">
            {t('多个条件可同时选择并按交集匹配：例如先选负荷分组再选部门，仅统计该分组中属于该部门的成员数据；选择人员时仅统计该成员的任务与待办。')}
          </p>
        </div>
      )}

      {analyticsQuery.isLoading ? (
        <LoadingPane label={t('正在读取任务与待办报表…')} />
      ) : analyticsQuery.isError ? (
        <ErrorPane message={getErrorMessage(analyticsQuery.error)} onRetry={() => void analyticsQuery.refetch()} />
      ) : data ? (
        <>
          <div className="analytics-kpis">
            <article className="panel analytics-kpi-card" aria-label={t('任务数量概览')}>
              <h3 className="analytics-card-title">
                <ClipboardList size={16} aria-hidden="true" /> {t('任务概览')}
                <span className="analytics-card-scope" title={scopeText}>
                  {scopeText}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('任务总数')}</span>
                  <strong>{data.tasks.total}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('在办任务')}</span>
                  <strong>{data.tasks.active}</strong>
                </div>
                <div className="analytics-kpi is-blocked">
                  <span>{t('已阻塞')}</span>
                  <strong>{data.tasks.blocked}</strong>
                </div>
                <div className="analytics-kpi is-done">
                  <span>{t('已完成')}</span>
                  <strong>{data.tasks.done}</strong>
                </div>
                <div className={`analytics-kpi ${data.tasks.overdue > 0 ? 'is-blocked' : ''}`}>
                  <span>{t('已逾期')}</span>
                  <strong>{data.tasks.overdue}</strong>
                </div>
              </div>
            </article>
            <article className="panel analytics-kpi-card" aria-label={t('待办数量概览')}>
              <h3 className="analytics-card-title">
                <ListTodo size={16} aria-hidden="true" /> {t('待办概览')}
                <span className="analytics-card-scope">{data.date}</span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('待办总数')}</span>
                  <strong>{data.todos.total}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('未关闭')}</span>
                  <strong>{data.todos.open + data.todos.inProgress + data.todos.done}</strong>
                </div>
                <div className="analytics-kpi is-done">
                  <span>{t('已完成')}</span>
                  <strong>{data.todos.done}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('已关闭')}</span>
                  <strong>{data.todos.closed}</strong>
                </div>
                <div className={`analytics-kpi ${data.todos.overdue > 0 ? 'is-blocked' : ''}`}>
                  <span>{t('已逾期')}</span>
                  <strong>{data.todos.overdue}</strong>
                </div>
              </div>
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('任务状态分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('任务状态分布')}
              </h3>
              <StatusDonutChart
                title={t('任务状态分布')}
                total={data.tasks.total}
                centerLabel={t('任务总数')}
                segments={taskSegments}
                emptyText={t('所选范围内暂无任务。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('待办状态分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('待办状态分布')}
              </h3>
              <StatusDonutChart
                title={t('待办状态分布')}
                total={data.todos.total}
                centerLabel={t('待办总数')}
                segments={todoSegments}
                emptyText={t('所选范围内暂无会议待办。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按部门任务状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按部门任务状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={taskBarSegments}
                rows={buildDepartmentRows(data.departments, true)}
                emptyText={t('暂无部门任务数据。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按部门待办状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按部门待办状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={todoBarSegments}
                rows={buildDepartmentRows(data.departments, false)}
                emptyText={t('暂无部门待办数据。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按人员任务状态柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按人员任务状态分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.members.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={taskBarSegments}
                rows={buildMemberRows(data.members, true)}
                emptyText={t('暂无成员任务数据。')}
                scrollable
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按人员待办状态柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按人员待办状态分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.members.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={todoBarSegments}
                rows={buildMemberRows(data.members, false)}
                emptyText={t('暂无成员待办数据。')}
                scrollable
              />
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
