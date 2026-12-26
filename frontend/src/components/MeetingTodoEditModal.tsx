import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { meetingsApi } from '../api/endpoints';
import type { MeetingTodo, MeetingTodoStatus, UserOption } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { TODO_STATUSES, todoStatusLabel } from '../lib/meeting';
import { normalizeRichText } from '../lib/richText';
import { AttachmentManager } from './AttachmentManager';
import { ExpandableTextarea } from './ExpandableTextarea';
import { RichTextEditor } from './RichTextEditor';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Button, Field } from './ui';
import { UserPicker } from './UserPicker';

interface MeetingTodoEditModalProps {
  open: boolean;
  todo: MeetingTodo | null;
  onClose: () => void;
}

function assigneeOption(todo: MeetingTodo): UserOption {
  return {
    id: todo.assigneeId,
    username: '',
    name: todo.assigneeName,
    departmentId: 0,
    departmentName: todo.assigneeDepartmentName ?? '',
    sectionId: null,
    sectionName: todo.assigneeSectionName ?? null,
  };
}

/** 待办维护弹窗：负责人 / 会议创建者 / 管理员可编辑内容、截止日期、进展说明与状态，直至关闭。 */
export function MeetingTodoEditModal({ open, todo, onClose }: MeetingTodoEditModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<MeetingTodoStatus>('open');
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState<UserOption | null>(null);
  const [titleError, setTitleError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open || !todo) return;
    setTitle(todo.title);
    setDescription(todo.description ?? '');
    setDueDate(todo.dueDate ?? '');
    setStatus(todo.status);
    setNote('');
    setAssignee(todo.canReassign ? assigneeOption(todo) : null);
    setTitleError('');
    setFormError('');
  }, [open, todo]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!todo) return;
      const nextAssigneeId = todo.canReassign ? assignee?.id ?? todo.assigneeId : todo.assigneeId;
      await meetingsApi.updateTodo(todo.id, {
        title: title.trim(),
        description: normalizeRichText(description),
        dueDate: dueDate || null,
        assigneeId: nextAssigneeId,
      });
      const trimmedNote = note.trim();
      if (status !== todo.status || trimmedNote) {
        await meetingsApi.updateTodoStatus(todo.id, { status, note: trimmedNote || null });
      }
    },
    onSuccess: () => {
      toast.success(t('待办已更新'));
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['board'] });
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setTitleError(t('请填写待办事项。'));
      return;
    }
    const cleanDescription = normalizeRichText(description);
    if (cleanDescription && cleanDescription.length > 50000) {
      setFormError(t('待办说明不能超过 50000 个字符。'));
      return;
    }
    setTitleError('');
    mutation.mutate();
  };

  const formId = 'meeting-todo-edit-form';
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={t('维护待办')}
      description={
        todo ? t('来自会议《{meeting}》 · 负责人 {assignee}', { meeting: todo.meetingTitle, assignee: todo.assigneeName }) : undefined
      }
      size="md"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={mutation.isPending}>
            {t('保存待办')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('待办事项')} required error={titleError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
          />
        </Field>
        <div className="field span-2">
          <span className="field-label">{t('详细说明')}</span>
          <RichTextEditor
            value={description}
            onChange={setDescription}
            placeholder={t('补充交付要求或验收标准，支持标题、加粗、列表与链接等排版')}
            ariaLabel={t('待办详细说明')}
            minHeight={96}
            disabled={mutation.isPending}
          />
        </div>
        <Field label={t('截止日期')}>
          <input className="input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </Field>
        <Field label={t('待办状态')}>
          <select
            className="select"
            value={status}
            onChange={(event) => setStatus(event.target.value as MeetingTodoStatus)}
          >
            {TODO_STATUSES.map((item) => (
              <option key={item} value={item}>
                {todoStatusLabel(item)}
              </option>
            ))}
          </select>
        </Field>
        {todo?.canReassign && (
          <div className="field span-2">
            <span className="field-label">{t('负责人（可改派）')}</span>
            <UserPicker
              value={assignee}
              onChange={setAssignee}
              placeholder={t('输入姓名/账号搜索负责人')}
              allowClear={false}
              ariaLabel={t('待办负责人')}
            />
          </div>
        )}
        {todo && (
          <div className="span-2">
            <AttachmentManager
              entityType="meeting_todo"
              entityId={todo.id}
              attachments={todo.attachments}
              canEdit={todo.canEdit}
              onChanged={() => {
                queryClient.invalidateQueries({ queryKey: ['meetings'] });
                queryClient.invalidateQueries({ queryKey: ['board'] });
              }}
            />
          </div>
        )}
        <Field
          label={t('进展说明 / 关闭说明')}
          hint={t('保存时若状态变化或填写进展，将自动记录一条待办进展。关闭后待办不可再编辑。')}
          className="span-2"
        >
          <ExpandableTextarea
            className="textarea"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            placeholder={t('例如：已完成接口联调，等待评审确认')}
          />
        </Field>
      </form>
    </Modal>
  );
}
