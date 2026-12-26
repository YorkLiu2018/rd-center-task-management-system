import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Building2, CircleCheck, Layers, MessageSquare, PieChart, RefreshCw, UsersRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { feedbackApi, type FeedbackQuery } from '../api/endpoints';
import type { FeedbackCategory, FeedbackStatus } from '../api/types';
import { categoryLabel, feedbackStatusLabel } from '../lib/feedback';
import { useI18n } from '../preferences/PreferencesContext';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { Button, ErrorPane, LoadingPane } from './ui';

interface FeedbackAnalyticsPanelProps {
  filters: FeedbackQuery;
}

const STATUS_COLORS: Record<FeedbackStatus, string> = {
  pending: 'var(--todo)',
  in_progress: 'var(--progress)',
  resolved: 'var(--done)',
};

const CATEGORY_COLORS: Record<FeedbackCategory, string> = {
  issue: '#1b6b63',
  suggestion: '#b45309',
  other: '#5f7480',
};

/** 意见反馈报表视图：根据页面筛选与高级查询条件动态汇总反馈状态、类型、部门与提交人分布。 */
export function FeedbackAnalyticsPanel({ filters }: FeedbackAnalyticsPanelProps) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['feedback', 'analytics', filters],
    queryFn: () => feedbackApi.analytics(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const data = query.data;

  const scopeParts: string[] = [];
  if (data) {
    if (data.keyword) scopeParts.push(t('关键词：{name}', { name: data.keyword }));
    if (data.category) scopeParts.push(t('类型：{name}', { name: categoryLabel(data.category) }));
    if (data.status) scopeParts.push(t('状态：{name}', { name: feedbackStatusLabel(data.status) }));
    if (data.submitterName) scopeParts.push(t('提交人：{name}', { name: data.submitterName }));
    if (data.submitterKeyword) scopeParts.push(t('提交人关键词：{name}', { name: data.submitterKeyword }));
    if (data.departmentName) scopeParts.push(t('部门：{name}', { name: data.departmentName }));
    if (data.departmentKeyword) scopeParts.push(t('部门关键词：{name}', { name: data.departmentKeyword }));
    if (data.sectionName) scopeParts.push(t('科室：{name}', { name: data.sectionName }));
    if (data.from || data.to) {
      scopeParts.push(t('提交日期：{from} 至 {to}', { from: data.from ?? '…', to: data.to ?? '…' }));
    }
  }
  const scopeText = data ? scopeParts.join(' · ') || t('全部意见反馈') : '';

  const statusSegments: DonutSegment[] = data
    ? [
        { key: 'pending', label: feedbackStatusLabel('pending'), value: data.summary.pending, color: STATUS_COLORS.pending },
        {
          key: 'in_progress',
          label: feedbackStatusLabel('in_progress'),
          value: data.summary.inProgress,
          color: STATUS_COLORS.in_progress,
        },
        { key: 'resolved', label: feedbackStatusLabel('resolved'), value: data.summary.resolved, color: STATUS_COLORS.resolved },
      ]
    : [];

  const categorySegments: DonutSegment[] = data
    ? data.categories.map((row) => ({
        key: row.category,
        label: categoryLabel(row.category),
        value: row.total,
        color: CATEGORY_COLORS[row.category] ?? '#5f7480',
      }))
    : [];

  const barSegments: StackedSegmentDef[] = statusSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));

  const categoryRows: StackedRow[] = data
    ? data.categories.map((row) => ({
        key: `c-${row.category}`,
        label: categoryLabel(row.category),
        total: row.total,
        values: { pending: row.pending, in_progress: row.inProgress, resolved: row.resolved },
      }))
    : [];

  const departmentRows: StackedRow[] = data
    ? data.departments.map((row) => ({
        key: `d-${row.departmentId}`,
        label: row.departmentName,
        total: row.total,
        values: { pending: row.pending, in_progress: row.inProgress, resolved: row.resolved },
      }))
    : [];

  const submitterRows: StackedRow[] = data
    ? data.submitters.map((row) => {
        const org = row.sectionName ?? row.departmentName;
        return {
          key: `u-${row.userId}`,
          label: org ? `${row.userName}（${org}）` : row.userName,
          total: row.total,
          values: { pending: row.pending, in_progress: row.inProgress, resolved: row.resolved },
        };
      })
    : [];

  const categoryCount = (category: FeedbackCategory) => data?.categories.find((row) => row.category === category)?.total ?? 0;
  const coveredDepartments = data ? data.departments.filter((row) => row.total > 0).length : 0;

  return (
    <section className="board-analytics feedback-analytics" aria-label={t('意见反馈报表视图')}>
      <div className="panel board-analytics-toolbar">
        <div>
          <h2 className="analytics-heading">
            <PieChart size={18} aria-hidden="true" /> {t('意见反馈报表')}
          </h2>
          <p className="analytics-sub">
            {t('根据页面上方筛选与「高级查询」条件动态汇总反馈数量、类型与处理状态，并按类型 / 部门 / 提交人展示，报表随查询结果实时变化。')}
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
        <LoadingPane label={t('正在读取意见反馈报表…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : data ? (
        <>
          <div className="analytics-kpis">
            <article className="panel analytics-kpi-card" aria-label={t('意见反馈概览')}>
              <h3 className="analytics-card-title">
                <MessageSquare size={16} aria-hidden="true" /> {t('反馈概览')}
                <span className="analytics-card-scope" title={scopeText}>
                  {scopeText}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('反馈总数')}</span>
                  <strong>{data.summary.total}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('待处理')}</span>
                  <strong>{data.summary.pending}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('处理中')}</span>
                  <strong>{data.summary.inProgress}</strong>
                </div>
                <div className="analytics-kpi is-done">
                  <span>{t('已解决')}</span>
                  <strong>{data.summary.resolved}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('解决率')}</span>
                  <strong>{data.summary.resolvedRate}%</strong>
                </div>
              </div>
            </article>
            <article className="panel analytics-kpi-card" aria-label={t('反馈来源概览')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('反馈来源')}
                <span className="analytics-card-scope">
                  {data.from || data.to
                    ? t('提交日期：{from} 至 {to}', { from: data.from ?? '…', to: data.to ?? '…' })
                    : t('全部提交日期')}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('提交人数')}</span>
                  <strong>{data.submitters.length}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('覆盖部门')}</span>
                  <strong>{coveredDepartments}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('问题反馈')}</span>
                  <strong>{categoryCount('issue')}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('改进建议')}</span>
                  <strong>{categoryCount('suggestion')}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('其他')}</span>
                  <strong>{categoryCount('other')}</strong>
                </div>
              </div>
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('反馈状态分布饼图')}>
              <h3 className="analytics-card-title">
                <CircleCheck size={16} aria-hidden="true" /> {t('反馈状态分布')}
              </h3>
              <StatusDonutChart
                title={t('反馈状态分布')}
                total={data.summary.total}
                centerLabel={t('反馈总数')}
                segments={statusSegments}
                emptyText={t('所选范围内暂无意见反馈。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('反馈类型分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('反馈类型分布')}
              </h3>
              <StatusDonutChart
                title={t('反馈类型分布')}
                total={data.summary.total}
                centerLabel={t('反馈总数')}
                segments={categorySegments}
                emptyText={t('所选范围内暂无意见反馈。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按类型反馈状态柱状图')}>
              <h3 className="analytics-card-title">
                <Layers size={16} aria-hidden="true" /> {t('按类型反馈状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={categoryRows}
                emptyText={t('暂无类型反馈数据。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按部门反馈状态柱状图')}>
              <h3 className="analytics-card-title">
                <Building2 size={16} aria-hidden="true" /> {t('按部门反馈状态分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={departmentRows}
                emptyText={t('暂无部门反馈数据。')}
              />
            </article>
          </div>

          <div className="analytics-grid analytics-grid-single">
            <article className="panel analytics-chart-card" aria-label={t('按提交人反馈状态柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按提交人反馈状态分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.submitters.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={submitterRows}
                emptyText={t('暂无提交人反馈数据。')}
                scrollable
              />
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
