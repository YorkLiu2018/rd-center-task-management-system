import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import type { SummaryBucket } from '../api/types';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { HoursBarChart } from './HoursBarChart';

function renderChart(element: ReactElement) {
  return render(<PreferencesProvider>{element}</PreferencesProvider>);
}

function dayBuckets(): SummaryBucket[] {
  return Array.from({ length: 14 }, (_, index) => {
    const day = index + 2;
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    return {
      key: date,
      label: `12月${day}日`,
      startDate: date,
      endDate: date,
      hours: index === 13 ? 31 : index >= 11 ? index - 7 : 0,
      logCount: index === 13 ? 12 : index >= 11 ? 3 : 0,
    };
  });
}

describe('HoursBarChart', () => {
  it('渲染单一序列柱状图并为每个区间提供可访问标签与悬停提示', () => {
    const { container } = renderChart(<HoursBarChart data={dayBuckets()} />);

    expect(screen.getByRole('img', { name: /工时柱状图，共 14 个区间，合计 40 小时/ })).toBeInTheDocument();
    const hits = container.querySelectorAll('.chart-hit');
    expect(hits).toHaveLength(14);
    expect(hits[13]).toHaveAttribute('aria-label', '12月15日：31 小时，12 条记录');

    fireEvent.focus(hits[13]);
    const tooltip = screen.getByRole('status');
    expect(tooltip).toHaveTextContent('12月15日');
    expect(tooltip).toHaveTextContent('31');
    expect(tooltip).toHaveTextContent('12 条工时记录');

    fireEvent.blur(hits[13]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('峰值柱有直接数值标签，且日期标签不会互相重叠', () => {
    const { container } = renderChart(<HoursBarChart data={dayBuckets()} />);

    expect(container.querySelector('.chart-peak-label')?.textContent).toBe('31h');

    const axisLabels = Array.from(container.querySelectorAll('.chart-axis-label')).map((node) => node.textContent);
    // 14 个区间只抽取部分标签（最后一个必显示），避免 12月14日 与 12月15日 挤在一起
    expect(axisLabels.length).toBe(7);
    expect(axisLabels[axisLabels.length - 1]).toBe('12月15日');
    expect(axisLabels).not.toContain('12月14日');
  });

  it('全为 0 时显示空态提示而不是隐藏坐标轴', () => {
    const empty = dayBuckets().map((bucket) => ({ ...bucket, hours: 0, logCount: 0 }));
    const { container } = renderChart(<HoursBarChart data={empty} />);

    expect(screen.getByText('所选区间暂无工时记录')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /所选区间暂无工时记录/ })).toBeInTheDocument();
    expect(container.querySelectorAll('.chart-bar')).toHaveLength(0);
  });

  it('数据为空数组时给出空态说明', () => {
    renderChart(<HoursBarChart data={[]} />);
    expect(screen.getByText('所选区间暂无可展示的数据。')).toBeInTheDocument();
  });
});
