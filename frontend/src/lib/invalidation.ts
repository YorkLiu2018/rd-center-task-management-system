import type { QueryClient } from '@tanstack/react-query';

export function invalidateBoard(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: ['board'] });
}

export function invalidateTaskData(qc: QueryClient, taskId?: number): void {
  void qc.invalidateQueries({ queryKey: ['tasks'] });
  void qc.invalidateQueries({ queryKey: ['task'] });
  if (taskId !== undefined) void qc.invalidateQueries({ queryKey: ['task', taskId] });
  void qc.invalidateQueries({ queryKey: ['task-parent-candidates'] });
  invalidateBoard(qc);
}

export function invalidateAfterWorkLogChange(qc: QueryClient, taskId?: number): void {
  invalidateTaskData(qc, taskId);
  void qc.invalidateQueries({ queryKey: ['work-logs'] });
  void qc.invalidateQueries({ queryKey: ['summaries'] });
}

export function invalidateUsers(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: ['users'] });
  invalidateTaskData(qc);
}
