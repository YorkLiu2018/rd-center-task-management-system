import type { BoardSnapshotData, BoardTaskCard, TaskStatus } from '../api/types';
import { STATUS_META, statusLabel } from './taskFlow';

/** 拖拽后瞬时更新看板缓存，让卡片立即落到目标列；服务端返回后会整体失效重取权威快照。 */
export function applyOptimisticTransition(
  board: BoardSnapshotData,
  taskId: number,
  toStatus: TaskStatus,
  blockedReason?: string | null,
): BoardSnapshotData {
  const target = board.tasks.find((task) => task.id === taskId);
  if (!target || target.status === toStatus) return board;

  const counts = { ...board.counts };
  const decrement = (status: TaskStatus) => {
    if (status === 'todo') counts.todo = Math.max(0, counts.todo - 1);
    if (status === 'in_progress') counts.inProgress = Math.max(0, counts.inProgress - 1);
    if (status === 'blocked') counts.blocked = Math.max(0, counts.blocked - 1);
    if (status === 'done') counts.done = Math.max(0, counts.done - 1);
  };
  const increment = (status: TaskStatus) => {
    if (status === 'todo') counts.todo += 1;
    if (status === 'in_progress') counts.inProgress += 1;
    if (status === 'blocked') counts.blocked += 1;
    if (status === 'done') counts.done += 1;
  };
  decrement(target.status);
  increment(toStatus);

  const nowIso = new Date().toISOString();
  const updated: BoardTaskCard = {
    ...target,
    status: toStatus,
    statusLabel: statusLabel(toStatus),
    blockedReason: toStatus === 'blocked' ? (blockedReason ?? target.blockedReason) : null,
    blockedAt: toStatus === 'blocked' ? nowIso : null,
    blockedDurationHours: toStatus === 'blocked' ? 0 : null,
  };

  const tasks = board.tasks
    .map((task) => (task.id === taskId ? updated : task))
    .sort(
      (a, b) =>
        STATUS_META[a.status].rank - STATUS_META[b.status].rank ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.id - b.id,
    );

  counts.active = tasks.filter((task) => task.status !== 'done').length;
  return { ...board, tasks, counts };
}
