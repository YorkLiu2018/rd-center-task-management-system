import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, Play, RotateCcw } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { tasksApi } from '../api/endpoints';
import type { TaskItem, TaskStatus } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { invalidateTaskData } from '../lib/invalidation';
import { ALLOWED_TRANSITIONS, statusLabel, transitionLabel } from '../lib/taskFlow';
import { ExpandableTextarea } from './ExpandableTextarea';
import { useToast } from './Toast';
import { Button } from './ui';

interface StatusActionsProps {
  task: { id: number; status: TaskStatus; title: string };
  onChanged?: (task: TaskItem) => void;
  showHint?: boolean;
  canManage?: boolean;
}

function targetIcon(to: TaskStatus, from: TaskStatus) {
  if (to === 'blocked') return <AlertTriangle size={15} aria-hidden="true" />;
  if (to === 'done') return <Check size={16} aria-hidden="true" />;
  if (to === 'in_progress') return from === 'done' ? <RotateCcw size={15} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />;
  return <ArrowLeft size={15} aria-hidden="true" />;
}

export function StatusActions({ task, onChanged, showHint = true, canManage = true }: StatusActionsProps) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [actionError, setActionError] = useState('');

  const allowed = ALLOWED_TRANSITIONS[task.status] ?? [];

  const mutation = useMutation({
    mutationFn: (variables: { toStatus: TaskStatus; blockedReason?: string }) =>
      tasksApi.changeStatus(task.id, {
        toStatus: variables.toStatus,
        blockedReason: variables.blockedReason ?? null,
        note: null,
      }),
    onSuccess: (updated) => {
      toast.success(t('已更新为「{status}」', { status: statusLabel(updated.status) }));
      setBlocking(false);
      setReason('');
      setReasonError('');
      setActionError('');
      invalidateTaskData(queryClient, updated.id);
      onChanged?.(updated);
    },
    onError: (error, variables) => {
      const message = getErrorMessage(error);
      if (variables.toStatus === 'blocked') setReasonError(message);
      else {
        setActionError(message);
        toast.error(message);
      }
    },
  });

  const startTransition = (to: TaskStatus) => {
    if (to === 'blocked') {
      setBlocking(true);
      setReasonError('');
      setActionError('');
      return;
    }
    setActionError('');
    mutation.mutate({ toStatus: to });
  };

  const confirmBlock = () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError(t('请填写阻塞原因，说明卡在哪里，便于站会或短会上快速对齐。'));
      return;
    }
    setReasonError('');
    mutation.mutate({ toStatus: 'blocked', blockedReason: trimmed });
  };

  const cancelBlock = () => {
    setBlocking(false);
    setReason('');
    setReasonError('');
    mutation.reset();
  };

  if (!canManage) {
    return <p className="status-hint">{t('只有任务负责人、本部门经理或管理员可以流转这项任务的状态。')}</p>;
  }

  return (
    <div className="status-actions-wrap">
      <div className="status-actions" aria-label={t('任务状态流转')}>
        {allowed.map((to) => {
          const primary =
            to === 'done' || ((task.status === 'todo' || task.status === 'blocked') && to === 'in_progress');
          const variant = to === 'blocked' ? 'danger-ghost' : primary ? 'primary' : 'secondary';
          const pending = mutation.isPending && mutation.variables?.toStatus === to;
          return (
            <Button
              key={to}
              variant={variant}
              size="sm"
              icon={targetIcon(to, task.status)}
              loading={pending}
              disabled={mutation.isPending}
              onClick={() => startTransition(to)}
            >
              {transitionLabel(task.status, to)}
            </Button>
          );
        })}
      </div>

      {showHint && task.status === 'todo' && (
        <p className="status-hint">{t('任务开始推进后，才能标记阻塞或完成。')}</p>
      )}
      {task.status === 'blocked' && (
        <p className="status-hint">{t('解除阻塞后，阻塞原因与已阻塞时长会从看板清除，但流转记录会保留。')}</p>
      )}

      {blocking && (
        <div className="block-form" role="group" aria-label={t('填写阻塞原因')}>
          <label className="field">
            <span className="field-label">
              {t('阻塞原因')}
              <span className="field-req"> *</span>
            </span>
            <ExpandableTextarea
              className="textarea"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('例如：等待 DBA 确认索引变更窗口，当前卡在 EXPLAIN 验证')}
              maxLength={500}
              rows={2}
              autoFocus
            />
            {reasonError ? (
              <span className="field-error" role="alert">
                {reasonError}
              </span>
            ) : (
              <span className="field-hint">{t('原因会高亮显示在敏捷看板的阻塞任务上。')}</span>
            )}
          </label>
          <div className="block-form-actions">
            <Button
              variant="danger"
              size="sm"
              icon={<AlertTriangle size={15} />}
              loading={mutation.isPending && mutation.variables?.toStatus === 'blocked'}
              disabled={mutation.isPending}
              onClick={confirmBlock}
            >
              {t('确认阻塞')}
            </Button>
            <Button variant="secondary" size="sm" onClick={cancelBlock} disabled={mutation.isPending}>
              {t('取消')}
            </Button>
          </div>
        </div>
      )}

      {actionError && (
        <p className="inline-error" role="alert">
          {actionError}
        </p>
      )}
    </div>
  );
}
