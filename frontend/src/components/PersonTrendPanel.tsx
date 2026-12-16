import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { RotateCcw, TrendingUp } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { boardApi } from '../api/endpoints';
import type { TrendGranularity } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { buildDefaultTrendRange, daysBetween, formatHours, todayStr } from '../lib/date';
import { ErrorPane, LoadingPane } from './ui';
import { TrendChart } from './TrendChart';

const GRANULARITIES: { value: TrendGranularity; label: string }[] = [
  { value: 'day', label: '按日' },
  { value: 'week', label: '按周' },
  { value: 'month', label: '按月' },
  { value: 'year', label: '按年' },
];

const MAX_RANGE_DAYS = 3660;

export function PersonTrendPanel({ userId }: { userId: number }) {
  const { t } = useI18n();
  const today = todayStr();
  const [granularity, setGranularity] = useState<TrendGranularity>('month');
  const initialRange = buildDefaultTrendRange('month', today);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);

  const rangeError = useMemo(() => {
    if (!from || !to) return t('请选择开始日期和结束日期。');
    if (from > to) return t('开始日期不能晚于结束日期，请调整时间范围。');
    if (daysBetween(from, to) > MAX_RANGE_DAYS) return t('趋势查询范围不能超过 10 年，请缩小日期范围。');
    return '';
  }, [from, to, t]);

  const query = useQuery({
    queryKey: ['board', 'trend', userId, { granularity, from, to }],
    queryFn: () => boardApi.trend(userId, { granularity, from, to }),
    enabled: !rangeError && userId > 0,
    placeholderData: keepPreviousData,
  });

  const data = query.data;

  const handleGranularity = (next: TrendGranularity) => {
    setGranularity(next);
    const range = buildDefaultTrendRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const resetRange = () => {
    const range = buildDefaultTrendRange(granularity, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const rangeChanged = (() => {
    const defaults = buildDefaultTrendRange(granularity, today);
    return from !== defaults.from || to !== defaults.to;
  })();

  return (
    <section className="panel trend-panel" aria-label={t('个人任务与工时趋势')}>
      <header className="panel-head trend-panel-head">
        <div>
          <h2 className="panel-title">
            <TrendingUp size={16} aria-hidden="true" />
            {t('个人任务与工时趋势')}
          </h2>
          <p className="panel-sub">
            {t('按年 / 按月 / 按周 / 按日查看该成员的历史与当前任务、计划工时与实际工时；任务按截止日期归集，工时按日志日期归集')}
          </p>
        </div>
        <div className="trend-controls">
          <div className="segmented segmented-sm" role="group" aria-label={t('趋势粒度')}>
            {GRANULARITIES.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`segmented-btn ${granularity === item.value ? 'is-active' : ''}`}
                onClick={() => handleGranularity(item.value)}
                aria-pressed={granularity === item.value}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
          <div className="filter-date-range">
            <input
              className="input filter-date"
              type="date"
              value={from}
              max={to || today}
              onChange={(event) => setFrom(event.target.value)}
              aria-label={t('开始日期')}
            />
            <span className="filter-date-sep">{t('至')}</span>
            <input
              className="input filter-date"
              type="date"
              value={to}
              min={from || undefined}
              max={today}
              onChange={(event) => setTo(event.target.value)}
              aria-label={t('结束日期')}
            />
          </div>
          {rangeChanged && (
            <button
              type="button"
              className="icon-btn"
              onClick={resetRange}
              title={t('恢复默认范围')}
              aria-label={t('恢复默认范围')}
            >
              <RotateCcw size={15} />
            </button>
          )}
        </div>
      </header>

      {data && (
        <div className="trend-kpis" aria-label={t('趋势区间合计')}>
          <div className="trend-kpi">
            <span className="trend-kpi-label">{t('任务总数')}</span>
            <span className="trend-kpi-value">{data.taskCount}</span>
          </div>
          <div className="trend-kpi">
            <span className="trend-kpi-label">{t('已完成任务')}</span>
            <span className="trend-kpi-value">{data.completedTaskCount}</span>
          </div>
          <div className="trend-kpi">
            <span className="trend-kpi-label">{t('计划工时')}</span>
            <span className="trend-kpi-value trend-kpi-planned">
              {formatHours(data.plannedHours)}
              <small>h</small>
            </span>
          </div>
          <div className="trend-kpi">
            <span className="trend-kpi-label">{t('实际工时')}</span>
            <span className="trend-kpi-value trend-kpi-actual">
              {formatHours(data.actualHours)}
              <small>h</small>
            </span>
          </div>
          <span className="trend-kpi-range">
            {data.from} {t('至')} {data.to}
          </span>
        </div>
      )}

      {rangeError ? (
        <div className="trend-message" role="alert">
          {rangeError}
        </div>
      ) : query.isLoading ? (
        <LoadingPane label={t('正在加载趋势数据…')} />
      ) : query.isError ? (
        <div className="trend-panel-error">
          <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
        </div>
      ) : data ? (
        <TrendChart data={data.buckets} granularity={granularity} />
      ) : null}
    </section>
  );
}
