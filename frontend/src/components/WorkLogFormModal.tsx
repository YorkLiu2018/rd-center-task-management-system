import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Clock3 } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { tasksApi, workLogsApi } from '../api/endpoints';
import type { TaskStatus, WorkLog } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../preferences/PreferencesContext';
import { formatHours, todayStr } from '../lib/date';
import { invalidateAfterWorkLogChange } from '../lib/invalidation';
import { statusLabel } from '../lib/taskFlow';
import { ExpandableTextarea } from './ExpandableTextarea';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Button, EmptyState, Field, StatusBadge } from './ui';

interface WorkLogFormModalProps {
  open: boolean;
  onClose: () => void;
  task?: { id: number; title: string; status: TaskStatus } | null;
  log?: WorkLog | null;
  onSaved?: (log: WorkLog) => void;
}

const QUICK_HOURS = [0.5, 1, 2, 4];
const STATUS_SORT: Record<TaskStatus, number> = { blocked: 0, in_progress: 1, todo: 2, done: 3 };

export function WorkLogFormModal({ open, onClose, task = null, log = null, onSaved }: WorkLogFormModalProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const formId = useId();
  const isEdit = Boolean(log);

  const [taskId, setTaskId] = useState('');
  const [logDate, setLogDate] = useState(todayStr());
  const [hours, setHours] = useState('1');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ taskId?: string; logDate?: string; hours?: string; note?: string }>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTaskId(log ? String(log.taskId) : task ? String(task.id) : '');
    setLogDate(log?.logDate ?? todayStr());
    setHours(String(log?.hours ?? 1));
    setNote(log?.note ?? '');
    setErrors({});
    setFormError('');
  }, [open, task, log]);

  const needsTaskList = open && !log && !task;
  const myTasksQuery = useQuery({
    queryKey: ['tasks', 'mine', user?.id],
    queryFn: () => tasksApi.list({ assigneeId: user?.id, pageSize: 100 }),
    enabled: needsTaskList && Boolean(user?.id),
  });

  const myTasks = useMemo(
    () =>
      [...(myTasksQuery.data?.items ?? [])].sort(
        (a, b) => STATUS_SORT[a.status] - STATUS_SORT[b.status] || a.dueDate.localeCompare(b.dueDate),
      ),
    [myTasksQuery.data],
  );

  const presetTask: { id: number; title: string; status?: TaskStatus } | null =
    task ?? (log ? { id: log.taskId, title: log.taskTitle } : null);
  const selectedFromList = myTasks.find((item) => String(item.id) === taskId);
  const presetStatus: TaskStatus | undefined = task?.status ?? (!log ? selectedFromList?.status : undefined);

  const mutation = useMutation({
    mutationFn: (payload: { taskId: number; logDate: string; hours: number; note: string | null }) =>
      isEdit && log
        ? workLogsApi.update(log.id, { logDate: payload.logDate, hours: payload.hours, note: payload.note })
        : workLogsApi.create(payload),
    onSuccess: (saved) => {
      toast.success(isEdit ? t('工时记录已更新') : t('已记录 {hours} 小时', { hours: formatHours(saved.hours) }));
      invalidateAfterWorkLogChange(queryClient, saved.taskId);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!taskId || Number(taskId) <= 0) next.taskId = t('请选择要填报工时的任务。');

    if (!logDate) next.logDate = t('请选择工时日期。');
    else if (logDate > todayStr()) next.logDate = t('不能填报未来日期的工时。');

    const value = Number(hours);
    if (!hours.trim() || !Number.isFinite(value) || value < 0.25 || value > 24) {
      next.hours = t('单条工时需在 0.25 到 24 小时之间。');
    } else {
      const quarter = value * 4;
      if (Math.abs(quarter - Math.round(quarter)) > 1e-9) next.hours = t('工时必须是 0.25 的倍数。');
    }

    if (note.trim().length > 500) next.note = t('备注不能超过 500 个字符。');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;
    mutation.mutate({
      taskId: Number(taskId),
      logDate,
      hours: Number(hours),
      note: note.trim() ? note.trim() : null,
    });
  };

  const noTaskSelectable = needsTaskList && myTasksQuery.isSuccess && myTasks.length === 0;
  const titleText = isEdit ? t('修改工时记录') : t('填报工时');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleText}
      description={t('工时写入 work_logs 后，会实时汇总到任务实际工时与敏捷看板。')}
      size="md"
      busy={mutation.isPending}
      footer={
        noTaskSelectable ? (
          <Button variant="secondary" onClick={onClose}>
            {t('关闭')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
              {t('取消')}
            </Button>
            <Button variant="primary" type="submit" form={formId} loading={mutation.isPending} icon={<Clock3 size={15} />}>
              {isEdit ? t('保存修改') : t('保存工时')}
            </Button>
          </>
        )
      }
    >
      {noTaskSelectable ? (
        <EmptyState
          compact
          title={t('你还没有负责的任务')}
          description={t('请先在「任务」页创建任务，或联系部门经理分配任务后再填报工时。')}
        />
      ) : (
        <form id={formId} className="form-grid" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error span-2" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          {presetTask ? (
            <div className="selected-task span-2">
              <span className="field-label">{t('任务')}</span>
              <div className="selected-task-row">
                <span className="selected-task-title">{presetTask.title}</span>
                {presetStatus && <StatusBadge status={presetStatus} />}
              </div>
            </div>
          ) : (
            <Field label={t('任务')} required error={errors.taskId} className="span-2" hint={t('仅可为自己负责的任务填报工时。')}>
              <select
                className="select"
                data-autofocus="true"
                value={taskId}
                onChange={(event) => setTaskId(event.target.value)}
                disabled={myTasksQuery.isLoading}
              >
                <option value="">
                  {myTasksQuery.isLoading ? t('正在加载你的任务…') : t('请选择任务')}
                </option>
                {myTasks.map((item) => (
                  <option key={item.id} value={item.id}>
                    【{statusLabel(item.status)}】{item.title}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label={t('工时日期')} required error={errors.logDate}>
            <input
              className="input"
              type="date"
              value={logDate}
              max={todayStr()}
              onChange={(event) => setLogDate(event.target.value)}
            />
          </Field>

          <Field label={t('工时（小时）')} required error={errors.hours}>
            <input
              className="input"
              type="number"
              min={0.25}
              max={24}
              step={0.25}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              inputMode="decimal"
              data-autofocus={presetTask ? 'true' : undefined}
            />
          </Field>

          <div className="field span-2">
            <span className="field-label">{t('快捷工时')}</span>
            <div className="quick-hours" role="group" aria-label={t('快捷工时')}>
              {QUICK_HOURS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`quick-chip ${Number(hours) === value ? 'is-active' : ''}`}
                  onClick={() => setHours(String(value))}
                  aria-pressed={Number(hours) === value}
                >
                  {t('{hours} 小时', { hours: value })}
                </button>
              ))}
            </div>
          </div>

          <Field
            label={t('备注')}
            error={errors.note}
            className="span-2"
            hint={t('可选；写清今天完成了什么，方便站会追溯。单日合计不超过 24 小时。')}
          >
            <ExpandableTextarea
              className="textarea"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('例如：联调看板接口与拖拽交互')}
              maxLength={500}
              rows={3}
            />
          </Field>
        </form>
      )}
    </Modal>
  );
}
