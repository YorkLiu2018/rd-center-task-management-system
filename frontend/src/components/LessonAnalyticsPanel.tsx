import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, Layers, PieChart, RefreshCw, Tag, UsersRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { lessonsApi, type LessonQuery } from '../api/endpoints';
import { lessonDomainColor, lessonTypeColor } from '../lib/lessons';
import { useI18n } from '../preferences/PreferencesContext';
import { DepartmentStatusBars, type StackedRow, type StackedSegmentDef } from './DepartmentStatusBars';
import { StatusDonutChart, type DonutSegment } from './StatusDonutChart';
import { Button, ErrorPane, LoadingPane } from './ui';

interface LessonAnalyticsPanelProps {
  filters: LessonQuery;
}

/** 经验教训报表视图：根据页面筛选与高级查询条件动态汇总材料分类、领域、二级分类、标签与上传人分布。 */
export function LessonAnalyticsPanel({ filters }: LessonAnalyticsPanelProps) {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['lessons', 'analytics', filters],
    queryFn: () => lessonsApi.analytics(filters),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const data = query.data;

  const scopeParts: string[] = [];
  if (data) {
    if (data.keyword) scopeParts.push(t('关键词：{name}', { name: data.keyword }));
    if (data.typeName) scopeParts.push(t('内容分类：{name}', { name: data.typeName }));
    if (data.domainName) scopeParts.push(t('一级领域：{name}', { name: data.domainName }));
    if (data.subcategoryName) scopeParts.push(t('二级分类：{name}', { name: data.subcategoryName }));
    if (data.tag) scopeParts.push(t('标签：{name}', { name: data.tag }));
    if (data.uploaderName) scopeParts.push(t('上传人：{name}', { name: data.uploaderName }));
    if (data.reviewerName) scopeParts.push(t('审核人：{name}', { name: data.reviewerName }));
    if (data.uploaderKeyword) scopeParts.push(t('上传人关键词：{name}', { name: data.uploaderKeyword }));
    if (data.reviewerKeyword) scopeParts.push(t('审核人关键词：{name}', { name: data.reviewerKeyword }));
    if (data.tagKeyword) scopeParts.push(t('标签关键词：{name}', { name: data.tagKeyword }));
    if (data.departmentName) scopeParts.push(t('部门：{name}', { name: data.departmentName }));
    if (data.departmentKeyword) scopeParts.push(t('部门关键词：{name}', { name: data.departmentKeyword }));
    if (data.sectionName) scopeParts.push(t('科室：{name}', { name: data.sectionName }));
    if (data.from || data.to) {
      scopeParts.push(t('上传日期：{from} 至 {to}', { from: data.from ?? '…', to: data.to ?? '…' }));
    }
    if (data.mineOnly) scopeParts.push(t('只看我上传 / 创建的'));
  }
  const scopeText = data ? scopeParts.join(' · ') || t('全部经验教训') : '';

  const typeSegments: DonutSegment[] = data
    ? data.types.map((row) => ({
        key: row.typeCode,
        label: row.label,
        value: row.total,
        color: lessonTypeColor(row.typeCode),
      }))
    : [];

  const domainSegments: DonutSegment[] = data
    ? data.domains.map((row, index) => ({
        key: `domain-${row.domainId}`,
        label: row.domainName,
        value: row.total,
        color: lessonDomainColor(index),
      }))
    : [];

  const barSegments: StackedSegmentDef[] = typeSegments.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
  }));

  const domainRows: StackedRow[] = data
    ? data.domains.map((row) => ({
        key: `d-${row.domainId}`,
        label: row.domainName,
        total: row.total,
        values: row.typeCounts,
      }))
    : [];

  const subcategoryRows: StackedRow[] = data
    ? data.subcategories.map((row) => ({
        key: `s-${row.subcategoryId}`,
        label: `${row.domainName} · ${row.subcategoryName}`,
        total: row.total,
        values: row.typeCounts,
      }))
    : [];

  const uploaderRows: StackedRow[] = data
    ? data.uploaders.map((row) => {
        const org = row.sectionName ?? row.departmentName;
        return {
          key: `u-${row.userId}`,
          label: org ? `${row.userName}（${org}）` : row.userName,
          total: row.total,
          values: row.typeCounts,
        };
      })
    : [];

  const maxTagTotal = data ? data.tags.reduce((max, item) => Math.max(max, item.total), 0) : 0;
  const avgComments =
    data && data.summary.total > 0 ? (data.summary.commentCount / data.summary.total).toFixed(1) : '0.0';

  return (
    <section className="board-analytics lessons-analytics" aria-label={t('经验教训报表视图')}>
      <div className="panel board-analytics-toolbar">
        <div>
          <h2 className="analytics-heading">
            <PieChart size={18} aria-hidden="true" /> {t('经验教训报表')}
          </h2>
          <p className="analytics-sub">
            {t('根据页面上方筛选与「高级查询」条件动态汇总已导入的经验教训材料，按内容分类、一级领域、二级分类、标签与上传人展示，报表随查询结果实时变化。')}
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
        <LoadingPane label={t('正在读取经验教训报表…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : data ? (
        <>
          <div className="analytics-kpis">
            <article className="panel analytics-kpi-card" aria-label={t('经验教训概览')}>
              <h3 className="analytics-card-title">
                <BookOpen size={16} aria-hidden="true" /> {t('材料概览')}
                <span className="analytics-card-scope" title={scopeText}>
                  {scopeText}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('材料总数')}</span>
                  <strong>{data.summary.total}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('知识分享')}</span>
                  <strong>{data.summary.knowledge}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('经验教训')}</span>
                  <strong>{data.summary.experience}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('附件总数')}</span>
                  <strong>{data.summary.attachmentCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('评论总数')}</span>
                  <strong>{data.summary.commentCount}</strong>
                </div>
              </div>
            </article>
            <article className="panel analytics-kpi-card" aria-label={t('分类与来源概览')}>
              <h3 className="analytics-card-title">
                <Layers size={16} aria-hidden="true" /> {t('分类与来源')}
                <span className="analytics-card-scope">
                  {data.from || data.to
                    ? t('上传日期：{from} 至 {to}', { from: data.from ?? '…', to: data.to ?? '…' })
                    : t('全部上传日期')}
                </span>
              </h3>
              <div className="analytics-kpi-grid">
                <div className="analytics-kpi">
                  <span>{t('覆盖一级领域')}</span>
                  <strong>{data.summary.domainCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('覆盖二级分类')}</span>
                  <strong>{data.summary.subcategoryCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('覆盖标签')}</span>
                  <strong>{data.summary.tagCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('上传人数')}</span>
                  <strong>{data.summary.uploaderCount}</strong>
                </div>
                <div className="analytics-kpi">
                  <span>{t('篇均评论')}</span>
                  <strong>{avgComments}</strong>
                </div>
              </div>
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('内容分类分布饼图')}>
              <h3 className="analytics-card-title">
                <PieChart size={16} aria-hidden="true" /> {t('内容分类分布')}
              </h3>
              <StatusDonutChart
                title={t('内容分类分布')}
                total={data.summary.total}
                centerLabel={t('材料总数')}
                segments={typeSegments}
                emptyText={t('所选范围内暂无经验教训材料。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('一级领域分布饼图')}>
              <h3 className="analytics-card-title">
                <Layers size={16} aria-hidden="true" /> {t('一级领域分布')}
              </h3>
              <StatusDonutChart
                title={t('一级领域分布')}
                total={data.summary.total}
                centerLabel={t('材料总数')}
                segments={domainSegments}
                emptyText={t('所选范围内暂无经验教训材料。')}
              />
            </article>
          </div>

          <div className="analytics-grid">
            <article className="panel analytics-chart-card" aria-label={t('按一级领域分类分布柱状图')}>
              <h3 className="analytics-card-title">
                <Layers size={16} aria-hidden="true" /> {t('按一级领域分类分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={domainRows}
                emptyText={t('暂无一级领域数据。')}
              />
            </article>
            <article className="panel analytics-chart-card" aria-label={t('按二级分类分类分布柱状图')}>
              <h3 className="analytics-card-title">
                <BookOpen size={16} aria-hidden="true" /> {t('按二级分类分类分布')}
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={subcategoryRows}
                emptyText={t('暂无二级分类数据。')}
                scrollable
              />
            </article>
          </div>

          <div className="analytics-grid analytics-grid-single">
            <article className="panel analytics-chart-card" aria-label={t('按上传人分类分布柱状图')}>
              <h3 className="analytics-card-title">
                <UsersRound size={16} aria-hidden="true" /> {t('按上传人分类分布')}
                <span className="analytics-card-scope">{t('{count} 人', { count: data.uploaders.length })}</span>
              </h3>
              <DepartmentStatusBars
                segments={barSegments}
                rows={uploaderRows}
                emptyText={t('暂无上传人数据。')}
                scrollable
              />
            </article>
          </div>

          <div className="analytics-grid analytics-grid-single">
            <article className="panel analytics-chart-card" aria-label={t('标签分布')}>
              <h3 className="analytics-card-title">
                <Tag size={16} aria-hidden="true" /> {t('标签分布')}
                <span className="analytics-card-scope">{t('{count} 个标签', { count: data.tags.length })}</span>
              </h3>
              {data.tags.length === 0 ? (
                <p className="analytics-empty">{t('暂无标签数据。')}</p>
              ) : (
                <ul className="lesson-tag-bars">
                  {data.tags.map((item) => {
                    const percent = maxTagTotal > 0 ? Math.round((item.total / maxTagTotal) * 100) : 0;
                    const label = t('{tag}：{count} 份材料', { tag: item.tag, count: item.total });
                    return (
                      <li key={item.tag} className="lesson-tag-bar-row">
                        <span className="lesson-tag-chip lesson-tag-bar-label" title={item.tag}>
                          {item.tag}
                        </span>
                        <span className="lesson-tag-bar-track" role="img" aria-label={label} title={label}>
                          <span className="lesson-tag-bar-fill" style={{ width: `${percent}%` }} />
                        </span>
                        <span className="lesson-tag-bar-count">{item.total}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
