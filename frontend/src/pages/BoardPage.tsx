import { useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { GripVertical, LayoutGrid, PieChart, RefreshCw } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { boardApi, tasksApi } from '../api/endpoints';
import type { BoardSnapshotData, BoardTaskCard, TaskItem, TaskStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { BlockedReasonModal } from '../components/BlockedReasonModal';
import { BoardAnalyticsPanel } from '../components/BoardAnalyticsPanel';
import { BoardKanban, TaskCardView } from '../components/BoardKanban';
import { BoardRoster } from '../components/BoardRoster';
import { MeetingTodoBoard } from '../components/MeetingTodoBoard';
import { PersonTrendPanel } from '../components/PersonTrendPanel';
import { TaskDetailModal } from '../components/TaskDetailModal';
import { TaskFormModal } from '../components/TaskFormModal';
import { useToast } from '../components/Toast';
import { Button, EmptyState, ErrorPane, LoadingPane, PageHeader } from '../components/ui';
import { WorkLogFormModal } from '../components/WorkLogFormModal';
import { WorkloadLedger } from '../components/WorkloadLedger';
import { applyOptimisticTransition } from '../lib/boardOptimistic';
import { formatTime } from '../lib/date';
import { invalidateBoard, invalidateTaskData } from '../lib/invalidation';
import { roleNameOf, useRoles } from '../lib/roles';
import { canTransition, invalidTransitionMessage, STATUS_ORDER, statusLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

interface TransitionVars {
  taskId: number;
  toStatus: TaskStatus;
  blockedReason?: string;
}

interface TransitionContext {
  previous?: BoardSnapshotData;
  queryKey: QueryKey;
}

function BoardSkeleton() {
  return (
    <div className="board-skeleton" aria-hidden="true">
      <div className="skeleton skeleton-title" />
      <div className="ledger-grid">
        <div className="skeleton skeleton-ledger" />
        <div className="skeleton skeleton-ledger" />
        <div className="skeleton skeleton-ledger" />
      </div>
      <div className="kanban">
        {STATUS_ORDER.map((status) => (
          <div key={status} className="kanban-col">
            <div className="skeleton skeleton-line" style={{ width: '40%' }} />
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-card" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BoardPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [view, setView] = useState<'board' | 'report'>('board');
  const [activeTask, setActiveTask] = useState<BoardTaskCard | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);
  const [formState, setFormState] = useState<{ open: boolean; task: TaskItem | null }>({ open: false, task: null });
  const [logTask, setLogTask] = useState<{ id: number; title: string; status: TaskStatus } | null>(null);
  const [blockedDialogTask, setBlockedDialogTask] = useState<BoardTaskCard | null>(null);
  const [blockReasonError, setBlockReasonError] = useState('');

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const overviewQuery = useQuery({
    queryKey: ['board', 'overview'],
    queryFn: () => boardApi.overview(),
    refetchInterval: 60_000,
  });

  const users = overviewQuery.data?.users ?? [];
  const requestedId = Number(searchParams.get('user'));
  const selected =
    users.find((item) => item.userId === requestedId) ??
    users.find((item) => item.userId === user?.id) ??
    users[0];
  const selectedId = selected?.userId;

  const boardQuery = useQuery({
    queryKey: ['board', 'user', selectedId],
    queryFn: () => boardApi.user(selectedId as number),
    enabled: Boolean(selectedId),
    refetchInterval: 60_000,
  });
  const board = boardQuery.data;

  const refreshMutation = useMutation({
    mutationFn: () => boardApi.refresh(),
    onSuccess: (result) => {
      toast.success(t('已刷新 {count} 人的看板快照', { count: result.refreshedUsers }));
      invalidateBoard(queryClient);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const transitionMutation = useMutation<TaskItem, Error, TransitionVars, TransitionContext>({
    mutationFn: (vars) =>
      tasksApi.changeStatus(vars.taskId, {
        toStatus: vars.toStatus,
        blockedReason: vars.blockedReason ?? null,
        note: null,
      }),
    onMutate: async (vars) => {
      const queryKey: QueryKey = ['board', 'user', selectedId];
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<BoardSnapshotData>(queryKey);
      if (previous) {
        queryClient.setQueryData<BoardSnapshotData>(
          queryKey,
          applyOptimisticTransition(previous, vars.taskId, vars.toStatus, vars.blockedReason),
        );
      }
      return { previous, queryKey };
    },
    onSuccess: (updated) => {
      toast.success(t('「{title}」已流转为{status}', { title: updated.title, status: statusLabel(updated.status) }));
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.queryKey, context.previous);
      toast.error(getErrorMessage(error));
    },
    onSettled: (_data, _error, vars) => {
      invalidateTaskData(queryClient, vars.taskId);
    },
  });

  const handleDragStart = (event: DragStartEvent) => {
    const task = (event.active.data.current as { task?: BoardTaskCard } | undefined)?.task;
    if (task) setActiveTask(task);
  };

  const handleDragCancel = () => setActiveTask(null);

  const handleDragEnd = (event: DragEndEvent) => {
    const task = activeTask;
    setActiveTask(null);
    if (!task) return;
    const overId = event.over?.id;
    if (typeof overId !== 'string' || !STATUS_ORDER.includes(overId as TaskStatus)) return;
    const toStatus = overId as TaskStatus;
    if (toStatus === task.status) return;
    if (!canTransition(task.status, toStatus)) {
      toast.info(invalidTransitionMessage(task.status, toStatus));
      return;
    }
    if (toStatus === 'blocked') {
      setBlockReasonError('');
      setBlockedDialogTask(task);
      return;
    }
    transitionMutation.mutate({ taskId: task.id, toStatus });
  };

  const handleConfirmBlock = (reason: string) => {
    if (!blockedDialogTask) return;
    const taskId = blockedDialogTask.id;
    setBlockReasonError('');
    transitionMutation.mutate(
      { taskId, toStatus: 'blocked', blockedReason: reason },
      {
        onSuccess: () => {
          setBlockedDialogTask(null);
          setBlockReasonError('');
        },
        onError: (error) => setBlockReasonError(getErrorMessage(error)),
      },
    );
  };

  const handleCancelBlock = () => {
    if (transitionMutation.isPending) return;
    setBlockedDialogTask(null);
    setBlockReasonError('');
  };

  const handleOpenLogFromCard = (task: BoardTaskCard) => {
    setLogTask({ id: task.id, title: task.title, status: task.status });
  };

  const handleEditFromDetail = (task: TaskItem) => {
    setDetailTaskId(null);
    setFormState({ open: true, task });
  };

  const handleLogFromDetail = (task: TaskItem) => {
    setDetailTaskId(null);
    setLogTask({ id: task.id, title: task.title, status: task.status });
  };

  return (
    <div className="page board-page">
      <div className="board-sticky-head">
        <PageHeader
          title={t('敏捷看板')}
          description={t('每日站会或随时拉起的短会，按人过任务进展、计划工时、实际工时与阻塞；切换「报表视图」可一览整体任务与待办的数量及状态分布。')}
          actions={
            <div className="board-head-actions">
              <div className="segmented board-view-switch" role="group" aria-label={t('敏捷看板视图')}>
                <button
                  type="button"
                  className={`segmented-btn ${view === 'board' ? 'is-active' : ''}`}
                  onClick={() => setView('board')}
                  aria-pressed={view === 'board'}
                >
                  <LayoutGrid size={14} aria-hidden="true" />
                  {t('人员看板')}
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${view === 'report' ? 'is-active' : ''}`}
                  onClick={() => setView('report')}
                  aria-pressed={view === 'report'}
                >
                  <PieChart size={14} aria-hidden="true" />
                  {t('报表视图')}
                </button>
              </div>
              {view === 'board' && (
                <Button
                  variant="secondary"
                  icon={<RefreshCw size={15} />}
                  loading={refreshMutation.isPending}
                  onClick={() => refreshMutation.mutate()}
                >
                  {t('刷新快照')}
                </Button>
              )}
            </div>
          }
        />
      </div>

      {view === 'report' ? (
        <BoardAnalyticsPanel />
      ) : overviewQuery.isLoading ? (
        <LoadingPane label={t('正在读取团队看板概览…')} />
      ) : overviewQuery.isError ? (
        <ErrorPane message={getErrorMessage(overviewQuery.error)} onRetry={() => void overviewQuery.refetch()} />
      ) : users.length === 0 ? (
        <EmptyState
          title={t('还没有可查看的成员')}
          description={t('请管理员在「成员管理」页启用成员账号后再查看敏捷看板。')}
        />
      ) : (
        <div className="board-layout">
          <BoardRoster
            users={users}
            selectedUserId={selectedId}
            currentUserId={user?.id}
            onSelect={(userId) => setSearchParams({ user: String(userId) })}
          />

          <div className="board-main">
            {!selectedId ? (
              <EmptyState title={t('请选择一位成员')} description={t('从左侧人员列表中选择要过进展的同事。')} />
            ) : boardQuery.isLoading ? (
              <BoardSkeleton />
            ) : boardQuery.isError ? (
              <ErrorPane
                message={getErrorMessage(boardQuery.error)}
                onRetry={() => void boardQuery.refetch()}
              />
            ) : board ? (
              <>
                <div className="board-person-head">
                  <div>
                    <p className="board-person-kicker">
                      {board.user.departmentName}
                      {board.user.sectionName ? ` · ${board.user.sectionName}` : ''} · {roleNameOf(roleOptions, board.user.role)}
                    </p>
                    <h2 className="board-person-name">{board.user.name}</h2>
                    <div className="person-chips">
                      <span className="person-chip">{t('在办 {count}', { count: board.counts.active })}</span>
                      <span className="person-chip">{t('进行中 {count}', { count: board.counts.inProgress })}</span>
                      <span className={`person-chip ${board.counts.blocked > 0 ? 'is-danger' : ''}`}>
                        {t('阻塞 {count}', { count: board.counts.blocked })}
                      </span>
                      <span className="person-chip">{t('近 14 天完成 {count}', { count: board.counts.done })}</span>
                    </div>
                  </div>
                  <div className="snapshot-meta">
                    <span className="snapshot-dot" aria-hidden="true" />
                    <span>
                      {boardQuery.isFetching
                        ? t('快照 {time} 更新 · 同步中', { time: formatTime(board.generatedAt) })
                        : t('快照 {time} 更新', { time: formatTime(board.generatedAt) })}
                    </span>
                  </div>
                </div>

                <WorkloadLedger board={board} />

                <div className="kanban-bar">
                  <p className="kanban-bar-hint">
                    <GripVertical size={14} aria-hidden="true" />
                    {t('拖动卡片到其他列即可流转；待开始只能进入进行中，阻塞必须填写原因。')}
                  </p>
                  <span className="kanban-bar-note">{t('已完成列展示近 14 天完成的任务')}</span>
                </div>

                <DndContext
                  sensors={sensors}
                  collisionDetection={pointerWithin}
                  autoScroll={false}
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                  onDragCancel={handleDragCancel}
                >
                  <BoardKanban
                    board={board}
                    draggingTask={activeTask}
                    onOpenTask={(taskId) => setDetailTaskId(taskId)}
                    onLogTime={handleOpenLogFromCard}
                  />
                  <DragOverlay dropAnimation={null}>
                    {activeTask ? (
                      <div className="drag-overlay-card">
                        <TaskCardView task={activeTask} />
                      </div>
                    ) : null}
                  </DragOverlay>
                </DndContext>

                <MeetingTodoBoard userId={selectedId} />

                <PersonTrendPanel userId={selectedId} />
              </>
            ) : null}
          </div>
        </div>
      )}

      <TaskDetailModal
        open={detailTaskId !== null}
        taskId={detailTaskId}
        onClose={() => setDetailTaskId(null)}
        onEdit={handleEditFromDetail}
        onLogTime={handleLogFromDetail}
      />

      <TaskFormModal
        open={formState.open}
        task={formState.task}
        onClose={() => setFormState({ open: false, task: null })}
      />

      <WorkLogFormModal open={logTask !== null} task={logTask} onClose={() => setLogTask(null)} />

      <BlockedReasonModal
        open={blockedDialogTask !== null}
        taskTitle={blockedDialogTask?.title ?? ''}
        pending={transitionMutation.isPending}
        error={blockReasonError}
        onCancel={handleCancelBlock}
        onConfirm={handleConfirmBlock}
      />
    </div>
  );
}
