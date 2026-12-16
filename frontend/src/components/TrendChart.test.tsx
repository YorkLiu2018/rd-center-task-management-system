import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { TrendBucket } from '../api/types';
import { setRuntimeLocale } from '../i18n';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { TrendChart } from './TrendChart';

function buckets(): TrendBucket[] {
  return [
    {
      key: '2026-10',
      label: '2026年10月',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      taskCount: 2,
      completedTaskCount: 1,
      plannedHours: 12,
      actualHours: 8,
      logCount: 3,
    },
    {
      key: '2026-11',
      label: '2026年11月',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      taskCount: 4,
      completedTaskCount: 2,
      plannedHours: 20,
      actualHours: 18.5,
      logCount: 5,
    },
    {
      key: '2026-12',
      label: '2026年12月',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      taskCount: 1,
      completedTaskCount: 0,
      plannedHours: 6,
      actualHours: 0,
      logCount: 0,
    },
  ];
}

function renderChart(node: ReactElement) {
  return render(<PreferencesProvider>{node}</PreferencesProvider>);
}

afterEach(() => {
  setRuntimeLocale('zh');
  window.localStorage.clear();
});

describe('TrendChart', () => {
  it('渲染计划 / 实际折线与任务数量柱形，并给出可访问标签', () => {
    const { container } = renderChart(<TrendChart data={buckets()} granularity="month" />);

    expect(
      screen.getByRole('img', { name: /任务与工时趋势图：3 个周期，计划工时 38 小时，实际工时 26.5 小时，任务 7 项/ }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('.trend-line')).toHaveLength(2);
    expect(container.querySelector('.trend-line-planned')).toBeInTheDocument();
    expect(container.querySelector('.trend-line-actual')).toBeInTheDocument();
    expect(container.querySelectorAll('.trend-bar')).toHaveLength(3);
    expect(screen.getByText('计划工时')).toBeInTheDocument();
    expect(screen.getByText('实际工时')).toBeInTheDocument();
    expect(screen.getByText('下方柱形为任务数量（项）')).toBeInTheDocument();

    const hits = container.querySelectorAll('.trend-hit');
    expect(hits).toHaveLength(3);
    expect(hits[1]).toHaveAttribute(
      'aria-label',
      '2026年11月：计划 20 小时，实际 18.5 小时，任务 4 项，已完成 2 项',
    );
  });

  it('悬停 / 聚焦命中区时显示周期明细提示', () => {
    const { container } = renderChart(<TrendChart data={buckets()} granularity="month" />);
    const hits = container.querySelectorAll('.trend-hit');

    fireEvent.focus(hits[1]);
    const tooltip = screen.getByRole('status');
    expect(tooltip).toHaveTextContent('2026年11月');
    expect(tooltip).toHaveTextContent('计划工时');
    expect(tooltip).toHaveTextContent('20h');
    expect(tooltip).toHaveTextContent('实际工时');
    expect(tooltip).toHaveTextContent('18.5h');
    expect(tooltip).toHaveTextContent('4 项');
    expect(tooltip).toHaveTextContent('已完成 2 项 · 工时记录 5 条');

    fireEvent.blur(hits[1]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('数据为空数组时显示空态，全部为 0 时仍绘制坐标轴并显示空态文案', () => {
    const { rerender, container } = renderChart(<TrendChart data={[]} granularity="day" />);
    expect(screen.getByText('所选区间暂无可展示的数据。')).toBeInTheDocument();

    const zero = buckets().map((item) => ({
      ...item,
      taskCount: 0,
      completedTaskCount: 0,
      plannedHours: 0,
      actualHours: 0,
      logCount: 0,
    }));
    rerender(
      <PreferencesProvider>
        <TrendChart data={zero} granularity="month" />
      </PreferencesProvider>,
    );
    expect(screen.getByText('所选区间暂无任务与工时记录')).toBeInTheDocument();
    expect(container.querySelectorAll('.trend-bar')).toHaveLength(0);
  });

  it('英文界面使用英文周期标签与图例', () => {
    window.localStorage.setItem('rdcenter.locale', 'en');
    setRuntimeLocale('en');
    const { container } = renderChart(<TrendChart data={buckets()} granularity="month" />);

    expect(screen.getByText('Planned Hours')).toBeInTheDocument();
    expect(screen.getByText('Actual Hours')).toBeInTheDocument();
    expect(container.querySelector('.trend-hit')).toHaveAttribute(
      'aria-label',
      'Oct 2026: planned 12h, actual 8h, tasks 2, completed 1',
    );
    const axisLabels = Array.from(container.querySelectorAll('.chart-axis-label')).map((node) => node.textContent);
    expect(axisLabels).toContain('Oct 2026');
    expect(axisLabels).toContain('Dec 2026');
  });
});
