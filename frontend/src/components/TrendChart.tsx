import { useMemo, useState } from 'react';
import type { Granularity, ReportGranularity, TrendBucket, TrendGranularity } from '../api/types';
import { formatHours, formatPeriodLabel } from '../lib/date';
import { useI18n } from '../preferences/PreferencesContext';

interface TrendChartProps {
  data: TrendBucket[];
  granularity: Granularity | TrendGranularity | ReportGranularity;
}

const WIDTH = 920;
const LEFT = 54;
const RIGHT = 44;
const TOP_Y = 28;
const TOP_HEIGHT = 150;
const BOTTOM_Y = 230;
const BOTTOM_HEIGHT = 108;
const TOTAL_HEIGHT = 372;
const TOP_BASE = TOP_Y + TOP_HEIGHT;
const BOTTOM_BASE = BOTTOM_Y + BOTTOM_HEIGHT;

function buildHourScale(maxValue: number): { max: number; ticks: number[] } {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };
  const rawStep = maxValue / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const candidates = [1, 2, 2.5, 5, 10].map((c) => c * magnitude);
  const step = candidates.find((c) => c >= rawStep) ?? 10 * magnitude;
  const max = Math.ceil(maxValue / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step / 1000; value += step) ticks.push(Number(value.toFixed(6)));
  return { max, ticks };
}

function buildCountScale(maxValue: number): { max: number; ticks: number[] } {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return { max: 2, ticks: [0, 1, 2] };
  if (maxValue <= 2) return { max: 2, ticks: [0, 1, 2] };
  if (maxValue <= 4) return { max: 4, ticks: [0, 2, 4] };
  const step = Math.ceil(maxValue / 3);
  return { max: step * 3, ticks: [0, step, step * 2, step * 3] };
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

export function TrendChart({ data, granularity }: TrendChartProps) {
  const { t, locale } = useI18n();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const stats = useMemo(() => {
    const maxHours = data.reduce((max, item) => Math.max(max, item.plannedHours, item.actualHours), 0);
    const maxTasks = data.reduce((max, item) => Math.max(max, item.taskCount), 0);
    const totals = data.reduce(
      (acc, item) => ({
        tasks: acc.tasks + item.taskCount,
        planned: acc.planned + item.plannedHours,
        actual: acc.actual + item.actualHours,
      }),
      { tasks: 0, planned: 0, actual: 0 },
    );
    let peakTaskIndex = -1;
    let peakTaskValue = 0;
    data.forEach((item, index) => {
      if (item.taskCount > peakTaskValue) {
        peakTaskValue = item.taskCount;
        peakTaskIndex = index;
      }
    });
    return {
      hourScale: buildHourScale(maxHours),
      taskScale: buildCountScale(maxTasks),
      totals,
      peakTaskIndex,
      peakTaskValue,
      isEmpty: data.length === 0 || (totals.tasks === 0 && totals.planned === 0 && totals.actual === 0),
    };
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="chart-empty">
        <p>{t('所选区间暂无可展示的数据。')}</p>
      </div>
    );
  }

  const count = data.length;
  const plotWidth = WIDTH - LEFT - RIGHT;
  const band = plotWidth / count;
  const barWidth = Math.min(26, Math.max(4, band * 0.44));
  const periodLabels = data.map((item) => formatPeriodLabel(item.startDate, item.endDate, granularity, locale));
  const labelEvery = Math.max(1, Math.ceil(count / 8));
  const showMarkers = count <= 24;

  const xAt = (index: number) => LEFT + (index + 0.5) * band;
  const yHours = (value: number) => TOP_BASE - (value / stats.hourScale.max) * TOP_HEIGHT;
  const yTasks = (value: number) => BOTTOM_BASE - (value / stats.taskScale.max) * BOTTOM_HEIGHT;

  const plannedPoints = data.map((item, index) => `${xAt(index)},${yHours(item.plannedHours)}`).join(' ');
  const actualPoints = data.map((item, index) => `${xAt(index)},${yHours(item.actualHours)}`).join(' ');

  const active = activeIndex !== null ? data[activeIndex] : null;
  const alignClass =
    activeIndex === null
      ? ''
      : activeIndex <= 1
        ? 'align-left'
        : activeIndex >= count - 2
          ? 'align-right'
          : '';
  const tooltipLeft = activeIndex === null ? 0 : (xAt(activeIndex) / WIDTH) * 100;

  const chartLabel = t(
    '任务与工时趋势图：{count} 个周期，计划工时 {planned} 小时，实际工时 {actual} 小时，任务 {tasks} 项',
    {
      count,
      planned: formatHours(stats.totals.planned),
      actual: formatHours(stats.totals.actual),
      tasks: stats.totals.tasks,
    },
  );

  return (
    <div className="trend-chart-wrap">
      <div className="trend-legend" aria-hidden="true">
        <span className="trend-legend-item">
          <span className="trend-legend-line trend-legend-planned" />
          {t('计划工时')}
        </span>
        <span className="trend-legend-item">
          <span className="trend-legend-line trend-legend-actual" />
          {t('实际工时')}
        </span>
        <span className="trend-legend-item trend-legend-note">{t('下方柱形为任务数量（项）')}</span>
      </div>

      <svg
        className="trend-chart"
        viewBox={`0 0 ${WIDTH} ${TOTAL_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={chartLabel}
      >
        <text x={LEFT} y={15} className="chart-panel-caption">
          {t('工时（小时）')}
        </text>
        <text x={LEFT} y={BOTTOM_Y - 12} className="chart-panel-caption">
          {t('任务数量（项）')}
        </text>

        {stats.hourScale.ticks.map((tick) => {
          const y = yHours(tick);
          return (
            <g key={`h-${tick}`}>
              <line
                x1={LEFT}
                x2={WIDTH - RIGHT}
                y1={y}
                y2={y}
                className={tick === 0 ? 'chart-baseline' : 'chart-grid'}
              />
              <text x={LEFT - 9} y={y + 3.5} textAnchor="end" className="chart-axis-text">
                {formatHours(tick)}
              </text>
            </g>
          );
        })}

        {stats.taskScale.ticks.map((tick) => {
          const y = yTasks(tick);
          return (
            <g key={`t-${tick}`}>
              <line
                x1={LEFT}
                x2={WIDTH - RIGHT}
                y1={y}
                y2={y}
                className={tick === 0 ? 'chart-baseline' : 'chart-grid'}
              />
              <text x={LEFT - 9} y={y + 3.5} textAnchor="end" className="chart-axis-text">
                {tick}
              </text>
            </g>
          );
        })}

        {!stats.isEmpty && (
          <>
            <polyline points={plannedPoints} className="trend-line trend-line-planned" />
            <polyline points={actualPoints} className="trend-line trend-line-actual" />
            {showMarkers &&
              data.map((item, index) => (
                <g key={`markers-${item.key}`}>
                  <circle cx={xAt(index)} cy={yHours(item.plannedHours)} r={3.2} className="trend-marker trend-marker-planned" />
                  <circle cx={xAt(index)} cy={yHours(item.actualHours)} r={3.2} className="trend-marker trend-marker-actual" />
                </g>
              ))}
            {data.map((item, index) => {
              const height = (item.taskCount / stats.taskScale.max) * BOTTOM_HEIGHT;
              if (item.taskCount <= 0 || height <= 0) return null;
              const x = xAt(index) - barWidth / 2;
              return (
                <path
                  key={`bar-${item.key}`}
                  d={barPath(x, BOTTOM_BASE - height, barWidth, height, 4)}
                  className={`trend-bar ${activeIndex === index ? 'is-active' : ''}`}
                />
              );
            })}
            {stats.peakTaskIndex >= 0 && activeIndex !== stats.peakTaskIndex && (
              <text
                x={xAt(stats.peakTaskIndex)}
                y={Math.max(BOTTOM_Y + 11, yTasks(stats.peakTaskValue) - 6)}
                textAnchor="middle"
                className="chart-peak-label"
              >
                {stats.peakTaskValue}
              </text>
            )}
          </>
        )}

        {activeIndex !== null && (
          <line
            x1={xAt(activeIndex)}
            x2={xAt(activeIndex)}
            y1={TOP_Y - 4}
            y2={BOTTOM_BASE}
            className="trend-crosshair"
          />
        )}

        {activeIndex !== null && !stats.isEmpty && (
          <g>
            <circle
              cx={xAt(activeIndex)}
              cy={yHours(data[activeIndex].plannedHours)}
              r={5}
              className="trend-marker-active trend-marker-active-planned"
            />
            <circle
              cx={xAt(activeIndex)}
              cy={yHours(data[activeIndex].actualHours)}
              r={5}
              className="trend-marker-active trend-marker-active-actual"
            />
          </g>
        )}

        {periodLabels.map((label, index) => {
          const isLast = index === count - 1;
          const show =
            isLast || (index % labelEvery === 0 && count - 1 - index >= Math.max(1, Math.ceil(labelEvery * 0.6)));
          if (!show) return null;
          return (
            <text
              key={`label-${data[index].key}`}
              x={xAt(index)}
              y={BOTTOM_BASE + 21}
              textAnchor={isLast && index % labelEvery !== 0 ? 'end' : 'middle'}
              className="chart-axis-label"
            >
              {label}
            </text>
          );
        })}

        {data.map((item, index) => {
          const periodLabel = periodLabels[index];
          const aria = t(
            '{period}：计划 {planned} 小时，实际 {actual} 小时，任务 {tasks} 项，已完成 {completed} 项',
            {
              period: periodLabel,
              planned: formatHours(item.plannedHours),
              actual: formatHours(item.actualHours),
              tasks: item.taskCount,
              completed: item.completedTaskCount,
            },
          );
          return (
            <rect
              key={`hit-${item.key}`}
              x={LEFT + index * band}
              y={TOP_Y - 4}
              width={band}
              height={BOTTOM_BASE - TOP_Y + 8}
              className="trend-hit"
              tabIndex={0}
              role="img"
              aria-label={aria}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex((current) => (current === index ? null : current))}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex((current) => (current === index ? null : current))}
            />
          );
        })}

        {stats.isEmpty && (
          <text
            x={LEFT + plotWidth / 2}
            y={(TOP_Y + BOTTOM_BASE) / 2 - 8}
            textAnchor="middle"
            className="chart-empty-label"
          >
            {t('所选区间暂无任务与工时记录')}
          </text>
        )}
      </svg>

      {active && activeIndex !== null && (
        <div
          className={`trend-tooltip ${alignClass}`}
          style={{ left: `${tooltipLeft}%` }}
          role="status"
        >
          <p className="trend-tooltip-title">{periodLabels[activeIndex]}</p>
          <p className="trend-tooltip-row">
            <span className="trend-dot trend-dot-planned" />
            <span>{t('计划工时')}</span>
            <strong>{formatHours(active.plannedHours)}h</strong>
          </p>
          <p className="trend-tooltip-row">
            <span className="trend-dot trend-dot-actual" />
            <span>{t('实际工时')}</span>
            <strong>{formatHours(active.actualHours)}h</strong>
          </p>
          <p className="trend-tooltip-row">
            <span className="trend-dot trend-dot-task" />
            <span>{t('任务数量')}</span>
            <strong>
              {active.taskCount} {t('项')}
            </strong>
          </p>
          <p className="trend-tooltip-meta">
            {t('已完成 {completed} 项 · 工时记录 {logs} 条', {
              completed: active.completedTaskCount,
              logs: active.logCount,
            })}
          </p>
        </div>
      )}
    </div>
  );
}
