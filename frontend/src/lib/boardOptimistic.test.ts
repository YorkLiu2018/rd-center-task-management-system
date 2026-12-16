import { describe, expect, it } from 'vitest';
import type { BoardSnapshotData, BoardTaskCard } from '../api/types';
import { applyOptimisticTransition } from './boardOptimistic';

function card(overrides: Partial<BoardTaskCard>): BoardTaskCard {
  return {
    id: 1,
    title: '任务',
    description: null,
    status: 'todo',
    statusLabel: '待开始',
    estimatedHours: 8,
    actualHours: 0,
    remainingHours: 8,
    dailyPlannedHours: 2,
    dueDate: '2026-12-18',
    parentTaskId: null,
    projectId: null,
    customerName: null,
    projectCode: null,
    projectNumber: null,
    overdue: false,
    blockedReason: null,
    blockedAt: null,
    blockedDurationHours: null,
    createdAt: '2026-12-10T01:00:00Z',
    updatedAt: '2026-12-10T01:00:00Z',
    ...overrides,
  };
}

function board(): BoardSnapshotData {
  return {
    user: {
      id: 3,
      name: '陈思远',
      role: 'member',
      departmentId: 1,
      departmentName: '软件开发部',
      sectionId: null,
      sectionName: null,
    },
    date: '2026-12-15',
    generatedAt: '2026-12-15T06:00:00Z',
    today: { date: '2026-12-15', plannedHours: 4, actualHours: 0 },
    week: { startDate: '2026-12-14', endDate: '2026-12-20', plannedHours: 8, actualHours: 0 },
    counts: { todo: 1, inProgress: 1, blocked: 0, done: 1, active: 2 },
    tasks: [
      card({ id: 1, title: '待办任务', status: 'todo', statusLabel: '待开始' }),
      card({ id: 2, title: '进行中任务', status: 'in_progress', statusLabel: '进行中' }),
      card({ id: 3, title: '已完成任务', status: 'done', statusLabel: '已完成' }),
    ],
  };
}

describe('applyOptimisticTransition', () => {
  it('todo -> in_progress 时移动任务、更新计数且不修改原对象', () => {
    const original = board();
    const next = applyOptimisticTransition(original, 1, 'in_progress');

    expect(original.tasks.find((t) => t.id === 1)?.status).toBe('todo');
    expect(original.counts).toMatchObject({ todo: 1, inProgress: 1, active: 2 });

    expect(next.tasks.find((t) => t.id === 1)?.status).toBe('in_progress');
    expect(next.counts).toEqual({ todo: 0, inProgress: 2, blocked: 0, done: 1, active: 2 });
  });

  it('in_progress -> blocked 时写入阻塞原因与起点', () => {
    const next = applyOptimisticTransition(board(), 2, 'blocked', '等待接口权限');
    const moved = next.tasks.find((t) => t.id === 2)!;
    expect(moved.status).toBe('blocked');
    expect(moved.blockedReason).toBe('等待接口权限');
    expect(moved.blockedAt).not.toBeNull();
    expect(moved.blockedDurationHours).toBe(0);
    expect(next.counts).toMatchObject({ inProgress: 0, blocked: 1, active: 2 });
    // 阻塞列排在最前
    expect(next.tasks[0].status).toBe('blocked');
  });

  it('in_progress -> done 时减少在办数并移出阻塞字段', () => {
    const blockedBoard = applyOptimisticTransition(board(), 2, 'blocked', '阻塞');
    const next = applyOptimisticTransition(blockedBoard, 2, 'done');
    const moved = next.tasks.find((t) => t.id === 2)!;
    expect(moved.status).toBe('done');
    expect(moved.blockedReason).toBeNull();
    expect(moved.blockedAt).toBeNull();
    expect(moved.blockedDurationHours).toBeNull();
    expect(next.counts).toEqual({ todo: 1, inProgress: 0, blocked: 0, done: 2, active: 1 });
  });

  it('未知任务或同状态返回原对象', () => {
    const original = board();
    expect(applyOptimisticTransition(original, 999, 'done')).toBe(original);
    expect(applyOptimisticTransition(original, 1, 'todo')).toBe(original);
  });
});
