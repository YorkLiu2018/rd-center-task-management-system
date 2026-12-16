import { useMemo, useState } from 'react';
import type { Granularity, SummaryBucket } from '../api/types';
import { formatHours, formatPeriodLabel } from '../lib/date';
import { useI18n } from '../preferences/PreferencesContext';

interface HoursBarChartProps {
  data: SummaryBucket[];
  granularity?: Granularity;
}

const WIDTH = 840;
const HEIGHT = 300;
const MARGIN = { top: 34, right: 18, bottom: 46, left: 50 };

function buildScale(maxValue: number): { max: number; ticks: number[] } {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };
  const rawStep = maxValue / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const candidates = [1, 2, 2.5, 5, 10].map((c) => c * magnitude);
  const step = candidates.find((c) => c >= rawStep) ?? 10 * magnitude;
  const max = Math.ceil(maxValue / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step / 1000; value += step) {
    ticks.push(Number(value.toFixed(6)));
  }
  return { max, ticks };
}

function barPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height);
  return [
    `M ${x} ${y + height}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `Q ${x + width} ${y} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height}`,
    'Z',
  ].join(' ');
}

export function HoursBarChart({ data, granularity = 'day' }: HoursBarChartProps) {
  const { t, locale } = useI18n();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const labelOf = (bucket: SummaryBucket) =>
    formatPeriodLabel(bucket.startDate, bucket.endDate, granularity, locale) || bucket.label;

  const axisLabel = (bucket: SummaryBucket) => {
    const full = labelOf(bucket);
    return full.includes('–') ? full.split('–')[0].trim() : full;
  };

  const stats = useMemo(() => {
    const total = data.reduce((sum, item) => sum + item.hours, 0);
    const peakValue = data.reduce((max, item) => Math.max(max, item.hours), 0);
    const peakIndex = peakValue > 0 ? data.findIndex((item) => item.hours === peakValue) : -1;
    return { total: Number(total.toFixed(2)), peakIndex, scale: buildScale(peakValue) };
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="chart-empty">
        <p>{t('所选区间暂无可展示的数据。')}</p>
      </div>
    );
  }

  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const baselineY = MARGIN.top + plotHeight;
  const band = plotWidth / data.length;
  const barWidth = Math.min(38, Math.max(6, band * 0.46));
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  const active = activeIndex !== null ? data[activeIndex] : null;
  const alignClass =
    activeIndex === null
      ? ''
      : activeIndex <= 1
        ? 'align-left'
        : activeIndex >= data.length - 2
          ? 'align-right'
          : '';
  const totalLabel =
    stats.total > 0
      ? t('工时柱状图，共 {count} 个区间，合计 {hours} 小时', {
          count: data.length,
          hours: formatHours(stats.total),
        })
      : t('工时柱状图，共 {count} 个区间，所选区间暂无工时记录', { count: data.length });

  return (
    <div className="chart-wrap">
      <svg
        className="hours-chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={totalLabel}
        preserveAspectRatio="xMidYMid meet"
      >
        {stats.scale.ticks.map((tick) => {
          const y = baselineY - (tick / stats.scale.max) * plotHeight;
          return (
            <g key={tick} className="chart-grid-row">
              <line
                x1={MARGIN.left}
                x2={WIDTH - MARGIN.right}
                y1={y}
                y2={y}
                className={tick === 0 ? 'chart-baseline' : 'chart-grid'}
              />
              <text x={MARGIN.left - 10} y={y + 4} textAnchor="end" className="chart-axis-text">
                {formatHours(tick)}
              </text>
            </g>
          );
        })}

        {data.length === 1 ? (
          <text x={MARGIN.left + plotWidth / 2} y={MARGIN.top + 14} textAnchor="middle" className="chart-axis-caption">
            {t('单位：小时')}
          </text>
        ) : (
          <text x={MARGIN.left - 10} y={MARGIN.top - 16} textAnchor="end" className="chart-axis-caption">
            {t('小时')}
          </text>
        )}

        {data.map((item, index) => {
          const bandX = MARGIN.left + index * band;
          const barX = bandX + (band - barWidth) / 2;
          const barHeight = stats.scale.max > 0 ? (item.hours / stats.scale.max) * plotHeight : 0;
          const barY = baselineY - barHeight;
          const isActive = activeIndex === index;
          const isPeak = stats.peakIndex === index;
          const isLast = index === data.length - 1;
          const showAxisLabel =
            isLast ||
            (index % labelEvery === 0 &&
              data.length - 1 - index >= Math.max(1, Math.ceil(labelEvery * 0.6)));
          const cx = MARGIN.left + index * band + band / 2;

          return (
            <g key={item.key}>
              {item.hours > 0 && (
                <path
                  d={barPath(barX, barY, barWidth, barHeight, 4)}
                  className={`chart-bar ${isActive ? 'is-active' : ''}`}
                />
              )}
              {isPeak && !isActive && (
                <text
                  x={cx}
                  y={Math.max(MARGIN.top + 12, barY - 7)}
                  textAnchor="middle"
                  className="chart-peak-label"
                >
                  {formatHours(item.hours)}h
                </text>
              )}
              {showAxisLabel && (
                <text
                  x={cx}
                  y={baselineY + 20}
                  textAnchor={index === data.length - 1 && index % labelEvery !== 0 ? 'end' : 'middle'}
                  className="chart-axis-label"
                >
                  {axisLabel(item)}
                </text>
              )}
              <rect
                x={bandX}
                y={MARGIN.top}
                width={band}
                height={plotHeight}
                className="chart-hit"
                tabIndex={0}
                role="img"
                aria-label={t('{period}：{hours} 小时，{count} 条记录', {
                  period: labelOf(item),
                  hours: formatHours(item.hours),
                  count: item.logCount,
                })}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex((current) => (current === index ? null : current))}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex((current) => (current === index ? null : current))}
              />
            </g>
          );
        })}

        {stats.total <= 0 && (
          <text x={MARGIN.left + plotWidth / 2} y={MARGIN.top + plotHeight / 2 - 4} textAnchor="middle" className="chart-empty-label">
            {t('所选区间暂无工时记录')}
          </text>
        )}
      </svg>

      {active && (
        <div
          className={`chart-tooltip ${alignClass}`}
          style={{ left: `${((MARGIN.left + (activeIndex ?? 0) * band + band / 2) / WIDTH) * 100}%` }}
          role="status"
        >
          <p className="chart-tooltip-label">{labelOf(active)}</p>
          <p className="chart-tooltip-value">
            {formatHours(active.hours)}
            <span> {t('小时')}</span>
          </p>
          <p className="chart-tooltip-meta">{t('{count} 条工时记录', { count: active.logCount })}</p>
        </div>
      )}
    </div>
  );
}
