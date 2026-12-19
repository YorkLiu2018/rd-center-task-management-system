import { useState } from 'react';
import { useI18n } from '../preferences/PreferencesContext';

export interface StackedSegmentDef {
  key: string;
  label: string;
  color: string;
}

export interface StackedRow {
  key: string;
  label: string;
  total: number;
  values: Record<string, number>;
}

interface DepartmentStatusBarsProps {
  segments: StackedSegmentDef[];
  rows: StackedRow[];
  emptyText?: string;
  scrollable?: boolean;
}

/** 按部门堆叠横向柱状图：每个部门一条状态构成柱，带图例、悬停明细与可访问标签。 */
export function DepartmentStatusBars({ segments, rows, emptyText, scrollable = false }: DepartmentStatusBarsProps) {
  const { t } = useI18n();
  const [active, setActive] = useState<{ rowKey: string; segmentKey: string } | null>(null);

  if (rows.length === 0) {
    return <p className="analytics-empty">{emptyText ?? t('暂无部门数据')}</p>;
  }

  const activeValue = active
    ? rows.find((row) => row.key === active.rowKey)?.values[active.segmentKey] ?? 0
    : 0;
  const activeRow = active ? rows.find((row) => row.key === active.rowKey) : null;
  const activeSeg = active ? segments.find((segment) => segment.key === active.segmentKey) : null;

  return (
    <div className="stacked-chart">
      <div className="analytics-legend analytics-legend-inline" aria-hidden="true">
        {segments.map((segment) => (
          <span key={segment.key} className="analytics-legend-item">
            <span className="analytics-swatch" style={{ background: segment.color }} />
            {segment.label}
          </span>
        ))}
      </div>
      <div className={`stacked-rows ${scrollable ? 'is-scrollable' : ''}`.trim()}>
        {rows.map((row) => {
          const summary = segments
            .map((segment) => `${segment.label} ${row.values[segment.key] ?? 0}`)
            .join('，');
          return (
            <div key={row.key} className="stacked-row">
              <div className="stacked-row-head">
                <span className="stacked-row-label">{row.label}</span>
                <span className="stacked-row-total">
                  {activeRow?.key === row.key && activeSeg
                    ? `${activeSeg.label} ${activeValue}（${row.total > 0 ? Math.round((activeValue / row.total) * 1000) / 10 : 0}%）`
                    : `${t('共 {count} 项', { count: row.total })}`}
                </span>
              </div>
              <div
                className="stacked-bar"
                role="img"
                aria-label={`${row.label}：${summary}`}
                onMouseLeave={() => setActive(null)}
              >
                {row.total > 0 ? (
                  segments
                    .filter((segment) => (row.values[segment.key] ?? 0) > 0)
                    .map((segment) => {
                      const value = row.values[segment.key] ?? 0;
                      const isActive = active?.rowKey === row.key && active.segmentKey === segment.key;
                      return (
                        <span
                          key={segment.key}
                          className={`stacked-seg ${isActive ? 'is-active' : ''}`.trim()}
                          style={{ width: `${(value / row.total) * 100}%`, background: segment.color }}
                          title={`${row.label} · ${segment.label}：${value}（${Math.round((value / row.total) * 1000) / 10}%）`}
                          onMouseEnter={() => setActive({ rowKey: row.key, segmentKey: segment.key })}
                        />
                      );
                    })
                ) : (
                  <span className="stacked-bar-empty">{t('暂无数据')}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
