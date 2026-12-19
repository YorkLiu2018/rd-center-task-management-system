import { useMemo, useState } from 'react';
import { useI18n } from '../preferences/PreferencesContext';

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface StatusDonutChartProps {
  title: string;
  total: number;
  centerLabel: string;
  segments: DonutSegment[];
  emptyText?: string;
}

const SIZE = 200;
const STROKE = 22;
const RADIUS = 72;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** 状态分布环形图（饼图）：SVG 分段 + 图例计数占比 + 悬停 / 聚焦切换中心数值。 */
export function StatusDonutChart({ title, total, centerLabel, segments, emptyText }: StatusDonutChartProps) {
  const { t } = useI18n();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const percentOf = (value: number) => (total > 0 ? Math.round((value / total) * 1000) / 10 : 0);

  const arcs = useMemo(() => {
    const nonZero = segments.filter((segment) => segment.value > 0);
    let accumulated = 0;
    return nonZero.map((segment) => {
      const fraction = total > 0 ? segment.value / total : 0;
      const arc = fraction * CIRCUMFERENCE;
      const gap = nonZero.length > 1 ? Math.min(2.5, arc * 0.25) : 0;
      const visible = Math.max(0, arc - gap);
      const start = accumulated;
      accumulated += arc;
      return { segment, dash: `${visible} ${CIRCUMFERENCE - visible}`, offset: -start };
    });
  }, [segments, total]);

  const active = activeKey ? segments.find((segment) => segment.key === activeKey) : null;

  return (
    <div className="analytics-donut">
      <div className="analytics-donut-chart">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={t('{title}：共 {total} 项', { title, total })}
        >
          <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--surface-2)" strokeWidth={STROKE} />
          {total > 0 &&
            arcs.map(({ segment, dash, offset }) => {
              const isActive = activeKey === segment.key;
              const dimmed = activeKey !== null && !isActive;
              const label = `${segment.label}：${segment.value}（${percentOf(segment.value)}%）`;
              return (
                <circle
                  key={segment.key}
                  cx="100"
                  cy="100"
                  r={RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={isActive ? STROKE + 4 : STROKE}
                  strokeDasharray={dash}
                  strokeDashoffset={offset}
                  transform="rotate(-90 100 100)"
                  className={`analytics-donut-seg ${dimmed ? 'is-dim' : ''}`.trim()}
                  tabIndex={0}
                  role="img"
                  aria-label={label}
                  onMouseEnter={() => setActiveKey(segment.key)}
                  onMouseLeave={() => setActiveKey((current) => (current === segment.key ? null : current))}
                  onFocus={() => setActiveKey(segment.key)}
                  onBlur={() => setActiveKey((current) => (current === segment.key ? null : current))}
                >
                  <title>{label}</title>
                </circle>
              );
            })}
        </svg>
        <div className="analytics-donut-center" aria-live="polite">
          {active ? (
            <>
              <strong>{active.value}</strong>
              <span>
                {active.label} · {percentOf(active.value)}%
              </span>
            </>
          ) : (
            <>
              <strong>{total}</strong>
              <span>{centerLabel}</span>
            </>
          )}
        </div>
      </div>
      {total === 0 ? (
        <p className="analytics-empty">{emptyText ?? t('暂无数据')}</p>
      ) : (
        <ul className="analytics-legend">
          {segments.map((segment) => (
            <li
              key={segment.key}
              className={activeKey === segment.key ? 'is-active' : ''}
              onMouseEnter={() => setActiveKey(segment.key)}
              onMouseLeave={() => setActiveKey((current) => (current === segment.key ? null : current))}
            >
              <span className="analytics-swatch" style={{ background: segment.color }} aria-hidden="true" />
              <span className="analytics-legend-label">{segment.label}</span>
              <span className="analytics-legend-value">{segment.value}</span>
              <span className="analytics-legend-pct">{percentOf(segment.value)}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
