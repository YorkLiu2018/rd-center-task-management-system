import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { DepartmentStatusBars } from './DepartmentStatusBars';
import { StatusDonutChart } from './StatusDonutChart';

function renderChart(element: ReactElement) {
  return render(<PreferencesProvider>{element}</PreferencesProvider>);
}

const segments = [
  { key: 'todo', label: '待开始', value: 2, color: 'var(--todo)' },
  { key: 'in_progress', label: '进行中', value: 1, color: 'var(--progress)' },
  { key: 'blocked', label: '已阻塞', value: 1, color: 'var(--blocked)' },
  { key: 'done', label: '已完成', value: 1, color: 'var(--done)' },
];

describe('StatusDonutChart', () => {
  it('渲染状态分布饼图、图例计数与占比，并支持悬停/聚焦显示选中项', () => {
    const { container } = renderChart(
      <StatusDonutChart title="任务状态分布" total={5} centerLabel="任务总数" segments={segments} />,
    );
    expect(screen.getByRole('img', { name: '任务状态分布：共 5 项' })).toBeInTheDocument();
    expect(container.querySelectorAll('.analytics-donut-seg')).toHaveLength(4);
    expect(container.querySelector('.analytics-legend')?.textContent).toContain('40%');
    expect(container.querySelector('.analytics-donut-center')?.textContent).toContain('任务总数');

    const first = container.querySelector('.analytics-donut-seg')!;
    expect(first).toHaveAttribute('aria-label', '待开始：2（40%）');
    fireEvent.focus(first);
    expect(screen.getByText('待开始 · 40%')).toBeInTheDocument();
    fireEvent.blur(first);
    expect(container.querySelector('.analytics-donut-center')?.textContent).toContain('5');
  });

  it('总数为 0 时显示空态提示', () => {
    renderChart(
      <StatusDonutChart
        title="待办状态分布"
        total={0}
        centerLabel="待办总数"
        segments={segments}
        emptyText="所选范围内暂无任务。"
      />,
    );
    expect(screen.getByText('所选范围内暂无任务。')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '待办状态分布：共 0 项' })).toBeInTheDocument();
  });
});

describe('DepartmentStatusBars', () => {
  const barSegments = [
    { key: 'todo', label: '待开始', color: 'var(--todo)' },
    { key: 'done', label: '已完成', color: 'var(--done)' },
  ];

  it('按部门渲染堆叠柱，带可访问汇总标签、悬停明细与空部门提示', () => {
    const { container } = renderChart(
      <DepartmentStatusBars
        segments={barSegments}
        rows={[
          { key: '1', label: '软件开发部', total: 3, values: { todo: 2, done: 1 } },
          { key: '2', label: '产品设计部', total: 0, values: { todo: 0, done: 0 } },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: '软件开发部：待开始 2，已完成 1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '产品设计部：待开始 0，已完成 0' })).toBeInTheDocument();
    expect(container.querySelectorAll('.stacked-seg')).toHaveLength(2);
    expect(screen.getByText('暂无数据')).toBeInTheDocument();

    fireEvent.mouseEnter(container.querySelector('.stacked-seg')!);
    expect(screen.getByText('待开始 2（66.7%）')).toBeInTheDocument();
  });

  it('无部门数据时展示空态', () => {
    renderChart(<DepartmentStatusBars segments={barSegments} rows={[]} emptyText="暂无部门任务数据。" />);
    expect(screen.getByText('暂无部门任务数据。')).toBeInTheDocument();
  });
});
