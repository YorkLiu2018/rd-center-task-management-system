import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, Clock3, Edit3, GitBranch, History, Paperclip } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { tasksApi } from '../api/endpoints';
import type { TaskItem } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../preferences/PreferencesContext';
import { dueLabel, formatBlockedDuration, formatDateTime, formatHours } from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { canManageTask, statusLabel } from '../lib/taskFlow';
import { AttachmentLinks } from './AttachmentManager';
import { Modal } from './Modal';
import { RichTextView } from './RichTextView';
import { StatusActions } from './StatusActions';
import { Avatar, Button, ErrorPane, LoadingPane, StatusBadge } from './ui';

interface TaskDetailModalProps {
  open: boolean;
  taskId: number | null;
  onClose: () => void;
  onEdit: (task: TaskItem) => void;
  onLogTime: (task: TaskItem) => void;
}

export function TaskDetailModal({ open, taskId, onClose, onEdit, onLogTime }: TaskDetailModalProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => tasksApi.get(taskId as number),
    enabled: open && taskId != null,
  });
  const task = query.data;
  const canManage = task ? canManageTask(task, user) : false;
  const canLog = task ? task.assigneeId === user?.id : false;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task?.title ?? t('任务详情')}
      description={
        task
          ? `${t('任务')} #${task.id} · ${task.departmentName}${task.sectionName ? ` · ${task.sectionName}` : ''}${
              formatProjectLabel(task) ? ` · ${formatProjectLabel(task)}` : ''
            }`
          : undefined
      }
      size="lg"
      footer={
        task ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('关闭')}
            </Button>
            <div className="modal-foot-spacer" />
            {canManage && (
              <Button variant="secondary" icon={<Edit3 size={15} />} onClick={() => onEdit(task)}>
                {t('编辑任务')}
              </Button>
            )}
            {canLog && (
              <Button variant="primary" icon={<Clock3 size={15} />} onClick={() => onLogTime(task)}>
                {t('记工时')}
              </Button>
            )}
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {t('关闭')}
          </Button>
        )
      }
    >
      {query.isLoading ? (
        <LoadingPane label={t('正在读取任务详情…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : task ? (
        <div className="detail-body">
          <div className="detail-top">
            <StatusBadge status={task.status} />
            <span className={`detail-meta-item detail-due ${task.overdue ? 'is-overdue' : ''}`}>
              <CalendarDays size={14} aria-hidden="true" />
              {dueLabel(task.dueDate, task.overdue)}
              <span className="detail-muted">（{task.dueDate}）</span>
            </span>
            <span className="detail-meta-item">
              <Avatar name={task.assigneeName} id={task.assigneeId} size="sm" />
              {task.assigneeName}
            </span>
            {task.parentTaskTitle && (
              <span className="detail-meta-item">
                <GitBranch size={14} aria-hidden="true" />
                {t('父任务')}：{task.parentTaskTitle}
              </span>
            )}
            {formatProjectLabel(task) && (
              <span className="detail-meta-item detail-project" title={t('所属项目')}>
                {t('所属项目')}：{formatProjectLabel(task)}
              </span>
            )}
          </div>

          {task.status === 'blocked' && (
            <div className="blocked-banner" role="status">
              <AlertTriangle size={19} aria-hidden="true" />
              <div>
                <p className="blocked-banner-title">
                  {t('已阻塞 {duration}', { duration: formatBlockedDuration(task.blockedDurationHours) })}
                  <span className="blocked-banner-since">
                    {t('起点 {time}', { time: task.blockedAt ? formatDateTime(task.blockedAt) : t('未知') })}
                  </span>
                </p>
                <p className="blocked-banner-reason">{task.blockedReason || t('未填写阻塞原因')}</p>
              </div>
            </div>
          )}

          <section className="detail-hours" aria-label={t('工时进度')}>
            <div className="detail-hour-cell">
              <span className="detail-hour-label">{t('计划工时')}</span>
              <span className="detail-hour-value">
                {formatHours(task.estimatedHours)}
                <small>h</small>
              </span>
            </div>
            <div className="detail-hour-cell">
              <span className="detail-hour-label">{t('实际工时')}</span>
              <span className="detail-hour-value detail-hour-actual">
                {formatHours(task.actualHours)}
                <small>h</small>
              </span>
            </div>
            <div className="detail-hour-cell">
              <span className="detail-hour-label">{t('剩余')}</span>
              <span className="detail-hour-value">
                {formatHours(task.remainingHours)}
                <small>h</small>
              </span>
            </div>
            <div className="detail-progress">
              <div className="detail-progress-head">
                <span>{t('工时进度')}</span>
                <span>{task.progressPercent}%</span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill ${task.progressPercent > 100 ? 'is-over' : ''}`}
                  style={{ width: `${Math.min(100, Math.max(0, task.progressPercent))}%` }}
                />
              </div>
            </div>
          </section>

          {task.description && (
            <section className="detail-section">
              <h3 className="detail-section-title">{t('任务描述')}</h3>
              <RichTextView html={task.description} className="detail-desc" />
            </section>
          )}

          {task.attachments && task.attachments.length > 0 && (
            <section className="detail-section">
              <h3 className="detail-section-title">
                <Paperclip size={15} aria-hidden="true" />
                {t('附件')}
                <span className="section-count">{task.attachments.length}</span>
              </h3>
              <AttachmentLinks attachments={task.attachments} />
            </section>
          )}

          <section className="detail-section">
            <h3 className="detail-section-title">{t('流转状态')}</h3>
            <StatusActions task={{ id: task.id, status: task.status, title: task.title }} canManage={canManage} />
          </section>

          <section className="detail-section">
            <h3 className="detail-section-title">
              <History size={15} aria-hidden="true" />
              {t('流转记录')}
              <span className="section-count">{task.statusHistory?.length ?? 0}</span>
            </h3>
            {task.statusHistory && task.statusHistory.length > 0 ? (
              <ol className="timeline">
                {task.statusHistory.map((item) => (
                  <li key={item.id} className="timeline-item">
                    <span className={`timeline-dot dot-${item.toStatus}`} aria-hidden="true" />
                    <div className="timeline-content">
                      <p className="timeline-title">
                        {item.fromStatus
                          ? `${statusLabel(item.fromStatus)} → ${statusLabel(item.toStatus)}`
                          : t('创建为「{status}」', { status: statusLabel(item.toStatus) })}
                      </p>
                      <p className="timeline-meta">
                        {item.changedByName} · {formatDateTime(item.changedAt)}
                      </p>
                      {item.note && <p className="timeline-note">{item.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted-text">{t('暂无流转记录。')}</p>
            )}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
