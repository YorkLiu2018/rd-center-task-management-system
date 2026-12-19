import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck2, ClipboardList, PieChart, RefreshCw, UsersRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { tasksApi } from '../api/endpoints';
import type { TaskQuery } from '../api/endpoints';
import { statusLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { Button, ErrorPane, LoadingPane } from './ui';

interface TaskAnalyticsPanelProps {
  filters: TaskQuery;
}

function projectRowLabel(key: string, label: string, t: (zh: string) => string): string {
  return key === 'none' ? t('未关联项目') : label;
}

/** 任务管理报表视图：根据页面筛选 / 高级查询条件动态汇总任务状态、逾期与部门 / 负责人 / 项目分布。 */
export function TaskAnalyticsPanel({ filters }: TaskAnalyticsPanelProps) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['tasks', 'analytics', filters],
    queryFn: () => tasksApi.analytics(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const data = query.data;

  const scopeText = data
    ? [
        data.departmentName ? t('部门：{name}', { name: data.departmentName }) : '',
        data.sectionName ? t('科室：{name}', { name: data.sectionName }) : '',
        data.assigneeName ? t('人员：{name}', { name: data.assigneeName }) : '',
        data.projectLabel ? t('项目：{name}', { name: data.projectLabel }) : '',
        data.keyword ? t('关键词：{name}', { name: data.keyword }) : '',
        data.status ? t('状态：{name}', { name: statusLabel(data.status) }) : '',
        data.statuses
          ? t('状态：{name}', {
              name: data.statuses
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean)
                .map((item) => statusLabel(item))
                .join('、'),
            })
          : '',
        data.overdue === true ? t('仅逾期任务') : data.overdue === false ? t('未逾期（含已完成）') : '',
        data.dueFrom || data.dueTo
          ? t('截止：{from} 至 {to}', { from: data.dueFrom ?? '—', to: data.dueTo ?? '—' })
          : '',
      ]
        .filter(Boolean)
        .join(' · ') || t('全部任务')
    : '';

  const statusSegments: DonutSegment[] = data
    ? [
        { key: 'todo', label: statusLabel('todo'), value: data.tasks.todo, color: 'var(--todo)' },
        { key: 'in_progress', label: statusLabel('in_progress'), value: data.tasks.inProgress, color: 'var(--progress)' },
        { key: 'blocked', label: statusLabel('blocked'), value: data.tasks.blocked, color: 'var(--blocked)' },
        { key: 'done', label: statusLabel('done'), value: data.tasks.done, color: 'var(--done)' },
      ]
    : [];
  const overdueSegments: DonutSegment[] = data
    ? [
        { key: 'overdue', label: t('已逾期'), value: data.overdueBreakdown.overdue, color: 'var(--blocked)' },
        { key: 'onTrack', label: t('在办未逾期'), value: data.overdueBreakdown.onTrack, color: 'var(--progress)' },
        { key: 'done', label: statusLabel('done'), value: data.overdueBreakdown.done, color: 'var(--done)' },
      ]
    : [];
  const barSegments: StackedSegmentDef[] = statusSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));

  const buildRows = (
    items: { key: string; label: string; total: number; values: Record<string, number> }[],
  ): StackedRow[] => items;

  const departmentRows = data
    ? buildRows(
        data.departments.map((row) => ({
          key: `d-${row.departmentId}`,
          label: row.departmentName,
          total: row.total,
          values: { todo: row.todo, in_progress: row.inProgress, blocked: row.blocked, done: row.done },
        })),
      )
    : [];
  const assigneeRows = data
    ? buildRows(
        data.assignees.map((row) => {
          const org = row.sectionName ?? row.departmentName;
          return {
            key: `u-${row.userId}`,
            label: org ? `${row.userName}（${org}）` : row.userName,
            total: row.total,
            values: { todo: row.todo, in_progress: row.inProgress, blocked: row.blocked, done: row.done },
          };
        }),
      )
    : [];
  const projectRows = data
    ? buildRows(
        data.projects.map((row) => ({
          key: row.key,
          label: projectRowLabel(row.key, row.projectLabel, t),
          total: row.total,
          values: { todo: row.todo, in_progress: row.inProgress, blocked: row.blocked, done: row.done },
        })),
      )
    : [];

  return (
    <section className="board-analytics task-analytics" aria-label={t('任务管理报表视图')}>
      <div className="panel board-analytics-toolbar">
        <div>
          <h2 className="analytics-heading">
            <PieChart size={18} aria-hidden="true" /> {t('任务状态报表')}
          </h2>
          <p className="analytics-sub">
            {t('根据页面上方筛选与「高级查询」条件动态汇总任务数量、状态与逾期情况，并按部门 / 负责人 / 项目展示任务状态分布，报表随查询结果实时变化。')}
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
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} />}
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('刷新报表')}
          </Button>
        </div>
      </div>

      {query.isLoading ? (
        <LoadingPane label={t('正在读取任务报表…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : data ? (
        <>
          <div className="analytics-kpis analytics-kpis-single">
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
                segments={statusSegments}
                emptyText={t('所选范围内暂无任务。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('逾期情况分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('逾期情况分布')}
              </h3>
              <StatusDonutChart
                title={t('逾期情况分布')}
                total={data.tasks.total}
                centerLabel={t('任务总数')}
                segments={overdueSegments}
                emptyText={t('所选范围内暂无任务。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按部门任务状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按部门任务状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={departmentRows}
                emptyText={t('暂无部门任务数据。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按负责人任务状态柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按负责人任务状态分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.assignees.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={assigneeRows}
                emptyText={t('暂无负责人任务数据。')}
                scrollable
              />
            </article>
          </div>

          <div className="analytics-grid analytics-grid-single">
            <article className="panel analytics-chart-card" aria-label={t('按项目任务状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按项目任务状态分布')}
                <span className="analytics-card-scope">{t('{count} 个项目', { count: data.projects.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={projectRows}
                emptyText={t('暂无项目任务数据。')}
                scrollable
              />
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
