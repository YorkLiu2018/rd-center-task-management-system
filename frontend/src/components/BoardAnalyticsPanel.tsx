import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, ClipboardList, ListTodo, PieChart, RefreshCw } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { boardApi, departmentsApi } from '../api/endpoints';
import type { BoardDepartmentAnalytics } from '../api/types';
import { todoStatusLabel } from '../lib/meeting';
import { statusLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { Button, ErrorPane, LoadingPane } from './ui';

function buildDepartmentRows(
  departments: BoardDepartmentAnalytics[],
  task: boolean,
): StackedRow[] {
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

/** 敏捷看板「报表视图」：任务与会议待办的数量 / 状态饼图 + 按部门柱状图。 */
export function BoardAnalyticsPanel() {
  const { t } = useI18n();
  const [departmentId, setDepartmentId] = useState<number | ''>('');

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const analyticsQuery = useQuery({
    queryKey: ['board', 'analytics', departmentId],
    queryFn: () => boardApi.analytics(departmentId),
    refetchInterval: 60_000,
  });

  const data = analyticsQuery.data;
  const departments = departmentsQuery.data ?? [];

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
            {t('统计全部（或所选部门）任务与会议待办的数量及状态分布，快速一览整体进展；任务与待办状态实时汇总，不受左侧人员筛选影响。')}
          </p>
        </div>
        <div className="analytics-toolbar-actions">
          <label className="analytics-filter">
            <span>{t('统计范围')}</span>
            <select
              className="select"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value ? Number(event.target.value) : '')}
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
                <span className="analytics-card-scope">{data.departmentName ?? t('全部部门')}</span>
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
        </>
      ) : null}
    </section>
  );
}
