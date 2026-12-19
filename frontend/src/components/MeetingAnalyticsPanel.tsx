import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck2, ClipboardList, ListTodo, PieChart, RefreshCw, UsersRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { meetingsApi } from '../api/endpoints';
import type { MeetingQuery } from '../api/types';
import { meetingTypeLabel, todoStatusLabel } from '../lib/meeting';
import { useI18n } from '../preferences/PreferencesContext';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { Button, ErrorPane, LoadingPane } from './ui';

interface MeetingAnalyticsPanelProps {
  filters: MeetingQuery;
}

const TYPE_PALETTE = [
  '#1b6b63',
  '#b45309',
  '#3b6ea5',
  '#7a5aa6',
  '#8c6a2f',
  '#4f7d5b',
  '#b24a3f',
  '#5f7480',
];
const OTHER_TYPE_COLOR = '#8a9a94';

/** 会议纪要报表视图：根据页面时间范围、筛选与高级查询条件动态汇总会议与待办分布。 */
export function MeetingAnalyticsPanel({ filters }: MeetingAnalyticsPanelProps) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['meetings', 'analytics', filters],
    queryFn: () => meetingsApi.analytics(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const data = query.data;

  const scopeText = data
    ? [
        t('期间：{from} 至 {to}', { from: data.from, to: data.to }),
        data.meetingTypeName
          ? t('类型：{name}', { name: meetingTypeLabel(data.meetingType ?? '', data.meetingTypeName) })
          : '',
        data.departmentName ? t('部门：{name}', { name: data.departmentName }) : '',
        data.sectionName ? t('科室：{name}', { name: data.sectionName }) : '',
        data.projectLabel ? t('项目：{name}', { name: data.projectLabel }) : '',
        data.assigneeName ? t('待办负责人：{name}', { name: data.assigneeName }) : '',
        data.todoStatus ? t('待办状态：{name}', { name: todoStatusLabel(data.todoStatus) }) : '',
        data.keyword ? t('关键词：{name}', { name: data.keyword }) : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const todoSegments: DonutSegment[] = data
    ? [
        { key: 'open', label: todoStatusLabel('open'), value: data.todos.open, color: 'var(--todo)' },
        { key: 'in_progress', label: todoStatusLabel('in_progress'), value: data.todos.inProgress, color: 'var(--progress)' },
        { key: 'done', label: todoStatusLabel('done'), value: data.todos.done, color: 'var(--done)' },
        { key: 'closed', label: todoStatusLabel('closed'), value: data.todos.closed, color: 'var(--text-3)' },
      ]
    : [];

  const typeSegments: DonutSegment[] = data
    ? (() => {
        const sorted = [...data.types].sort(
          (a, b) => b.count - a.count || a.meetingTypeName.localeCompare(b.meetingTypeName),
        );
        if (sorted.length <= TYPE_PALETTE.length) {
          return sorted.map((row, index) => ({
            key: row.meetingType,
            label: t(row.meetingTypeName),
            value: row.count,
            color: TYPE_PALETTE[index],
          }));
        }
        const top = sorted.slice(0, TYPE_PALETTE.length - 1);
        const rest = sorted.slice(TYPE_PALETTE.length - 1);
        return [
          ...top.map((row, index) => ({
            key: row.meetingType,
            label: t(row.meetingTypeName),
            value: row.count,
            color: TYPE_PALETTE[index],
          })),
          {
            key: '__other_types__',
            label: t('其他类型'),
            value: rest.reduce((sum, row) => sum + row.count, 0),
            color: OTHER_TYPE_COLOR,
          },
        ];
      })()
    : [];

  const barSegments: StackedSegmentDef[] = todoSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));

  const departmentRows: StackedRow[] = data
    ? data.departments.map((row) => ({
        key: `d-${row.departmentId}`,
        label: row.departmentName,
        total: row.todoTotal,
        values: {
          open: row.todoOpen,
          in_progress: row.todoInProgress,
          done: row.todoDone,
          closed: row.todoClosed,
        },
      }))
    : [];

  const typeRows: StackedRow[] = data
    ? data.types.map((row) => ({
        key: `t-${row.meetingType}`,
        label: t(row.meetingTypeName),
        total: row.todoTotal,
        values: {
          open: row.todoOpen,
          in_progress: row.todoInProgress,
          done: row.todoDone,
          closed: row.todoClosed,
        },
      }))
    : [];

  const assigneeRows: StackedRow[] = data
    ? data.assignees.map((row) => {
        const org = row.sectionName ?? row.departmentName;
        return {
          key: `u-${row.assigneeId}`,
          label: org ? `${row.assigneeName}（${org}）` : row.assigneeName,
          total: row.todoTotal,
          values: {
            open: row.todoOpen,
            in_progress: row.todoInProgress,
            done: row.todoDone,
            closed: row.todoClosed,
          },
        };
      })
    : [];

  return (
    <section className="board-analytics meeting-analytics" aria-label={t('会议纪要报表视图')}>
      <div className="panel board-analytics-toolbar">
        <div>
          <h2 className="analytics-heading">
            <PieChart size={18} aria-hidden="true" /> {t('会议纪要与待办报表')}
          </h2>
          <p className="analytics-sub">
            {t('根据页面上方时间范围、筛选与「高级查询」条件动态汇总会议数量、会议类型分布与待办状态分布，并按部门 / 会议类型 / 待办负责人展示，报表随查询结果实时变化。')}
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
        <LoadingPane label={t('正在读取会议纪要报表…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : data ? (
        <>
          <div className="analytics-kpis">
            <article className="panel analytics-kpi-card" aria-label={t('会议数量概览')}>
              <h3 className="analytics-card-title">
                <ClipboardList size={16} aria-hidden="true" /> {t('会议概览')}
                <span className="analytics-card-scope" title={scopeText}>
                  {scopeText}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('会议总数')}</span>
                  <strong>{data.meetingTotal}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('会议类型')}</span>
                  <strong>{data.typeCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('覆盖部门')}</span>
                  <strong>{data.departmentCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('覆盖项目')}</span>
                  <strong>{data.projectCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('关联待办')}</span>
                  <strong>{data.todos.total}</strong>
                </div>
              </div>
            </article>
            <article className="panel analytics-kpi-card" aria-label={t('待办数量概览')}>
              <h3 className="analytics-card-title">
                <ListTodo size={16} aria-hidden="true" /> {t('待办概览')}
                <span className="analytics-card-scope">{data.from} ~ {data.to}</span>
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
            <article className="panel analytics-chart-card" aria-label={t('会议类型分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('会议类型分布')}
              </h3>
              <StatusDonutChart
                title={t('会议类型分布')}
                total={data.meetingTotal}
                centerLabel={t('会议总数')}
                segments={typeSegments}
                emptyText={t('所选范围内暂无会议。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按部门待办状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按部门待办状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={departmentRows}
                emptyText={t('暂无部门待办数据。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按会议类型待办状态柱状图')}>
              <h3 className="analytics-card-title">
                <CalendarCheck2 size={16} aria-hidden="true" /> {t('按会议类型待办状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={typeRows}
                emptyText={t('暂无会议类型待办数据。')}
              />
            </article>
          </div>

          <div className="analytics-grid analytics-grid-single">
            <article className="panel analytics-chart-card" aria-label={t('按待办负责人待办状态柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按待办负责人待办状态分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.assignees.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={assigneeRows}
                emptyText={t('暂无负责人待办数据。')}
                scrollable
              />
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
