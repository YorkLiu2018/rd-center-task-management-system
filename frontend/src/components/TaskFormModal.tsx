import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { projectsApi, tasksApi } from '../api/endpoints';
import type { CreateTaskPayload, TaskItem, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../preferences/PreferencesContext';
import { addDays, formatHours, todayStr } from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { invalidateTaskData } from '../lib/invalidation';
import { normalizeRichText } from '../lib/richText';
import { resolveRoleLevel } from '../lib/taskFlow';
import { uploadPendingAttachments, type UploadFailure } from '../lib/attachment';
import { AttachmentManager } from './AttachmentManager';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { useToast } from './Toast';
import { Button, Field } from './ui';
import { UserPicker } from './UserPicker';

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  task?: TaskItem | null;
  defaultAssigneeId?: number;
  onSaved?: (task: TaskItem) => void;
}

type Errors = Partial<Record<'title' | 'description' | 'assignee' | 'estimatedHours' | 'dueDate', string>>;

const MAX_DESCRIPTION_HTML_LENGTH = 50000;

function validateQuarterHours(value: number): boolean {
  const quarter = value * 4;
  return Math.abs(quarter - Math.round(quarter)) < 1e-9;
}

export function TaskFormModal({ open, onClose, task = null, defaultAssigneeId, onSaved }: TaskFormModalProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(task);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState<UserOption | null>(null);
  const [estimatedHours, setEstimatedHours] = useState('4');
  const [dueDate, setDueDate] = useState('');
  const [projectId, setProjectId] = useState('');
  const [parentTaskId, setParentTaskId] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');

  const selfOption = useMemo<UserOption | null>(
    () =>
      user
        ? {
            id: user.id,
            username: user.username,
            name: user.name,
            departmentId: user.departmentId,
            departmentName: user.departmentName,
            sectionId: user.sectionId,
            sectionName: user.sectionName,
            role: user.role,
          }
        : null,
    [user],
  );

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    if (task) {
      setAssignee({
        id: task.assigneeId,
        username: '',
        name: task.assigneeName,
        departmentId: task.departmentId,
        departmentName: task.departmentName,
        sectionId: task.sectionId,
        sectionName: task.sectionName,
      });
    } else {
      setAssignee(selfOption);
    }
    setEstimatedHours(String(task?.estimatedHours ?? 4));
    setDueDate(task?.dueDate ?? addDays(todayStr(), 2));
    setParentTaskId(task?.parentTaskId ? String(task.parentTaskId) : '');
    setProjectId(task?.projectId ? String(task.projectId) : '');
    setPendingFiles([]);
    setErrors({});
    setFormError('');
  }, [open, task, defaultAssigneeId, selfOption]);

  const assigneeId = assignee?.id ?? 0;

  const parentQuery = useQuery({
    queryKey: ['task-parent-candidates', assigneeId],
    queryFn: () => tasksApi.list({ assigneeId, pageSize: 100 }),
    enabled: open && assigneeId > 0,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    enabled: open,
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  const parentCandidates = useMemo(
    () => (parentQuery.data?.items ?? []).filter((item) => item.id !== task?.id && item.status !== 'done'),
    [parentQuery.data, task?.id],
  );

  const mutation = useMutation({
    mutationFn: async (payload: CreateTaskPayload) => {
      const saved =
        isEdit && task ? await tasksApi.update(task.id, payload) : await tasksApi.create(payload);
      let uploaded = 0;
      let failed: UploadFailure[] = [];
      if (!isEdit && pendingFiles.length > 0) {
        const result = await uploadPendingAttachments('task', saved.id, pendingFiles);
        uploaded = result.uploaded;
        failed = result.failed;
      }
      return { saved, uploaded, failed };
    },
    onSuccess: ({ saved, uploaded, failed }) => {
      toast.success(
        isEdit
          ? t('任务修改已保存')
          : uploaded > 0
            ? t('任务已创建并上传 {count} 个附件', { count: uploaded })
            : t('任务已创建'),
      );
      if (failed.length > 0) {
        toast.error(
          t('有 {count} 个附件上传失败：{names}', {
            count: failed.length,
            names: failed.map((item) => `${item.fileName}（${item.reason}）`).join('、'),
          }),
        );
      }
      setPendingFiles([]);
      invalidateTaskData(queryClient, saved.id);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const validate = (): boolean => {
    const next: Errors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) next.title = t('请填写任务标题。');
    else if (trimmedTitle.length > 200) next.title = t('任务标题不能超过 200 个字符。');

    const cleanDescription = normalizeRichText(description);
    if (cleanDescription && cleanDescription.length > MAX_DESCRIPTION_HTML_LENGTH) {
      next.description = t('任务描述不能超过 50000 个字符。');
    }

    if (!assignee) next.assignee = t('请选择负责人。');

    const hours = Number(estimatedHours);
    if (!estimatedHours.trim() || !Number.isFinite(hours) || hours < 0.25 || hours > 1000) {
      next.estimatedHours = t('计划工时需在 0.25 到 1000 小时之间。');
    } else if (!validateQuarterHours(hours)) {
      next.estimatedHours = t('计划工时必须是 0.25 的倍数。');
    }

    if (!dueDate) next.dueDate = t('请选择截止日期。');
    else if (!isEdit && dueDate < todayStr()) next.dueDate = t('截止日期不能早于今天。');

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!validate() || !assignee) return;
    mutation.mutate({
      title: title.trim(),
      description: normalizeRichText(description),
      assigneeId: assignee.id,
      estimatedHours: Number(estimatedHours),
      dueDate,
      parentTaskId: parentTaskId ? Number(parentTaskId) : null,
      projectId: projectId ? Number(projectId) : null,
    });
  };

  const roleLevel = resolveRoleLevel(user);
  const assigneeLocked = roleLevel === 'member';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? t('编辑任务') : t('新建任务')}
      description={
        isEdit
          ? t('修改负责人、计划工时或截止日期；状态与工时请在任务详情或看板中维护。')
          : t('新建任务从「待开始」起步，负责人将决定任务所属部门与科室，可选择关联的客户项目。')
      }
      size="lg"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="task-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建任务')}
          </Button>
        </>
      }
    >
      <form id="task-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <Field label={t('任务标题')} required error={errors.title} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t('例如：敏捷看板个人视图联调')}
            maxLength={200}
          />
        </Field>

        <div className="field span-2">
          <span className="field-label">{t('任务描述')}</span>
          <RichTextEditor
            value={description}
            onChange={setDescription}
            placeholder={t('补充目标、验收口径或依赖信息（可选），支持标题、加粗、列表与链接等排版')}
            ariaLabel={t('任务描述')}
            minHeight={120}
            disabled={mutation.isPending}
          />
          {errors.description && (
            <span className="field-error" role="alert">
              {errors.description}
            </span>
          )}
        </div>

        <div className="span-2">
          {isEdit && task ? (
            <AttachmentManager
              entityType="task"
              entityId={task.id}
              attachments={task.attachments}
              canEdit
              onChanged={() => invalidateTaskData(queryClient, task.id)}
            />
          ) : (
            <AttachmentManager
              entityType="task"
              entityId={null}
              pendingFiles={pendingFiles}
              onPendingChange={setPendingFiles}
              canEdit
            />
          )}
        </div>

        <Field
          label={t('所属项目')}
          className="span-2"
          hint={
            projects.length === 0
              ? t('暂无可选项目，请联系管理员在「系统配置 → 项目管理」中配置客户项目。')
              : t('可选；项目由管理员在「系统配置 → 项目管理」中维护，关联后将在任务、看板、工时日志与报表中显示。')
          }
        >
          <select className="select" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
            <option value="">{t('不指定项目')}</option>
            {projects.map((project) => (
              <option
                key={project.id}
                value={project.id}
                disabled={!project.active && String(project.id) !== projectId}
              >
                {formatProjectLabel(project)}
                {project.active ? '' : `（${t('已停用')}）`}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t('负责人')}
          required={!assigneeLocked}
          error={errors.assignee}
          hint={
            assigneeLocked
              ? t('成员只能为自己创建任务。')
              : roleLevel === 'manager'
                ? t('部门经理只能分配给本部门成员；支持按姓名、用户名、部门或科室模糊搜索。')
                : t('支持按姓名、用户名、部门或科室模糊搜索；负责人决定任务所属部门与科室。')
          }
          className="assignee-field"
        >
          <UserPicker
            value={assignee}
            onChange={(next) => {
              setAssignee(next);
              setParentTaskId('');
            }}
            disabled={assigneeLocked}
            departmentId={roleLevel === 'manager' ? (user?.departmentId ?? '') : ''}
            allowClear={!assigneeLocked}
            placeholder={t('输入姓名、用户名、部门或科室搜索负责人')}
            ariaLabel={t('负责人')}
          />
        </Field>

        <Field
          label={t('计划工时（小时）')}
          required
          error={errors.estimatedHours}
          hint={t('按 0.25 小时递增，用于敏捷看板的今日/本周计划工时')}
        >
          <input
            className="input"
            type="number"
            min={0.25}
            max={1000}
            step={0.25}
            value={estimatedHours}
            onChange={(event) => setEstimatedHours(event.target.value)}
            inputMode="decimal"
          />
        </Field>

        <Field label={t('截止日期')} required error={errors.dueDate}>
          <input
            className="input"
            type="date"
            value={dueDate}
            min={isEdit ? undefined : todayStr()}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </Field>

        <Field
          label={t('父任务')}
          hint={
            parentQuery.data && parentQuery.data.total > parentQuery.data.items.length
              ? t('仅展示该负责人最近 100 条未完成任务。')
              : t('可选；父任务必须与负责人属于同一部门，且不能形成循环。')
          }
        >
          <select className="select" value={parentTaskId} onChange={(event) => setParentTaskId(event.target.value)}>
            <option value="">{t('不关联父任务')}</option>
            {parentCandidates.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                #{candidate.id} {candidate.title}（{t('计划 {hours}h', { hours: formatHours(candidate.estimatedHours) })}）
              </option>
            ))}
          </select>
        </Field>
      </form>
    </Modal>
  );
}
