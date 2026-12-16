import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, CalendarDays, Clock3, GitBranch } from 'lucide-react';
import type { BoardSnapshotData, BoardTaskCard, TaskStatus } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { dueLabel, formatBlockedDuration, formatHours } from '../lib/date';
import { formatProjectLabel, formatProjectShort } from '../lib/project';
import { canTransition, STATUS_ORDER, statusLabel } from '../lib/taskFlow';

interface BoardKanbanProps {
  board: BoardSnapshotData;
  draggingTask: BoardTaskCard | null;
  onOpenTask: (taskId: number) => void;
  onLogTime: (task: BoardTaskCard) => void;
}

export function TaskCardView({
  task,
  onLogTime,
  dragging = false,
}: {
  task: BoardTaskCard;
  onLogTime?: (task: BoardTaskCard) => void;
  dragging?: boolean;
}) {
  const { t } = useI18n();
  const percent = task.estimatedHours > 0 ? Math.round((task.actualHours / task.estimatedHours) * 100) : 0;
  const width = Math.min(100, Math.max(0, percent));

  return (
    <article
      className={`task-card ${task.status === 'blocked' ? 'is-blocked' : ''} ${
        task.status === 'done' ? 'is-done' : ''
      } ${dragging ? 'is-dragging' : ''}`}
    >
      <div className="task-card-top">
        <h4 className="task-card-title">{task.title}</h4>
        {task.parentTaskId !== null && (
          <span className="task-parent-mark" title={t('这是某任务的子任务')}>
            <GitBranch size={12} aria-hidden="true" />
          </span>
        )}
      </div>

      {(task.projectCode || task.projectNumber || task.customerName) && (
        <p className="task-card-project" title={formatProjectLabel(task)}>
          {formatProjectShort(task) || task.projectNumber}
        </p>
      )}

      {task.status === 'blocked' && task.blockedReason && (
        <p className="task-blocked-box">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>{task.blockedReason}</span>
        </p>
      )}

      <div className="task-card-meta">
        <span className={`due-chip ${task.overdue ? 'is-overdue' : ''}`}>
          <CalendarDays size={12} aria-hidden="true" />
          {dueLabel(task.dueDate, task.overdue)}
        </span>
        {task.status === 'blocked' && task.blockedDurationHours != null && (
          <span className="blocked-duration">
            {t('已阻塞 {duration}', { duration: formatBlockedDuration(task.blockedDurationHours) })}
          </span>
        )}
      </div>

      <div className="task-progress">
        <div className="task-progress-text">
          <span>
            {t('工时')} {formatHours(task.actualHours)} / {formatHours(task.estimatedHours)}h
          </span>
          <span>{percent}%</span>
        </div>
        <div className="task-progress-track">
          <div
            className={`task-progress-fill ${percent > 100 ? 'is-over' : ''}`}
            style={{ width: `${width}%` }}
          />
        </div>
      </div>

      <div className="task-card-foot">
        <span className="task-card-points">
          {t('今日计划 {hours}h', { hours: formatHours(task.dailyPlannedHours) })}
        </span>
        {onLogTime && (
          <button
            type="button"
            className="log-quick-btn"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onLogTime(task);
            }}
            aria-label={t('为「{title}」记工时', { title: task.title })}
          >
            <Clock3 size={12} aria-hidden="true" />
            {t('记工时')}
          </button>
        )}
      </div>
    </article>
  );
}

function DraggableTaskCard({
  task,
  onOpen,
  onLogTime,
}: {
  task: BoardTaskCard;
  onOpen: (taskId: number) => void;
  onLogTime: (task: BoardTaskCard) => void;
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `task-${task.id}`,
    data: { task },
  });
  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`task-drag-wrap ${isDragging ? 'is-dragging' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={t('查看任务详情：{title}', { title: task.title })}
      onClick={() => {
        if (!isDragging) onOpen(task.id);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(task.id);
        }
      }}
    >
      <TaskCardView task={task} onLogTime={onLogTime} dragging={isDragging} />
    </div>
  );
}

function KanbanColumn({
  status,
  tasks,
  draggingTask,
  onOpenTask,
  onLogTime,
}: {
  status: TaskStatus;
  tasks: BoardTaskCard[];
  draggingTask: BoardTaskCard | null;
  onOpenTask: (taskId: number) => void;
  onLogTime: (task: BoardTaskCard) => void;
}) {
  const { t } = useI18n();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const label = statusLabel(status);
  const isValidTarget = Boolean(
    draggingTask && draggingTask.status !== status && canTransition(draggingTask.status, status),
  );
  const isInvalidTarget = Boolean(
    draggingTask && draggingTask.status !== status && !canTransition(draggingTask.status, status),
  );
  const isOverValid = isOver && isValidTarget;
  const isOverInvalid = isOver && isInvalidTarget;

  return (
    <section
      ref={setNodeRef}
      className={`kanban-col col-${status} ${isOverValid ? 'is-over' : ''} ${
        isOverInvalid ? 'is-over-invalid' : ''
      } ${draggingTask ? (isValidTarget ? 'is-valid-target' : isInvalidTarget ? 'is-invalid-target' : '') : ''}`}
      aria-label={t('{label}列', { label })}
    >
      <header className="kanban-col-head">
        <span className={`kanban-col-dot dot-${status}`} aria-hidden="true" />
        <h3 className="kanban-col-title">{label}</h3>
        <span className="kanban-col-count">{tasks.length}</span>
      </header>
      {draggingTask && isValidTarget && (
        <p className="kanban-drop-hint">{t('松手移到「{label}」', { label })}</p>
      )}
      <div className="kanban-col-body">
        {tasks.length === 0 ? (
          <div className="kanban-empty">
            {draggingTask
              ? isValidTarget
                ? t('拖到这里，松手完成流转')
                : t('当前任务不能移到这一列')
              : status === 'done'
                ? t('近 14 天没有已完成任务')
                : t('这一列还没有任务')}
          </div>
        ) : (
          tasks.map((task) => (
            <DraggableTaskCard key={task.id} task={task} onOpen={onOpenTask} onLogTime={onLogTime} />
          ))
        )}
      </div>
    </section>
  );
}

export function BoardKanban({ board, draggingTask, onOpenTask, onLogTime }: BoardKanbanProps) {
  const { t } = useI18n();
  return (
    <div className="kanban" aria-label={t('任务看板')}>
      {STATUS_ORDER.map((status) => (
        <KanbanColumn
          key={status}
          status={status}
          tasks={board.tasks.filter((task) => task.status === status)}
          draggingTask={draggingTask}
          onOpenTask={onOpenTask}
          onLogTime={onLogTime}
        />
      ))}
    </div>
  );
}
