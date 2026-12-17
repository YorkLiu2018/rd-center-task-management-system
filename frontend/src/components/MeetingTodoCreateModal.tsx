import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Search, UsersRound, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, meetingsApi, projectsApi, usersApi } from '../api/endpoints';
import type { MeetingMinute, User, UserOption } from '../api/types';
import { useDebouncedValue } from '../lib/hooks';
import { formatProjectLabel } from '../lib/project';
import { normalizeRichText } from '../lib/richText';
import { uploadPendingAttachments, type UploadFailure } from '../lib/attachment';
import { useI18n } from '../preferences/PreferencesContext';
import { AttachmentManager } from './AttachmentManager';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { useToast } from './Toast';
import { Avatar, Button, Field } from './ui';

interface MeetingTodoCreateModalProps {
  open: boolean;
  meeting: MeetingMinute | null;
  onClose: () => void;
}

function toOption(user: User): UserOption {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    departmentId: user.departmentId,
    departmentName: user.departmentName,
    sectionId: user.sectionId,
    sectionName: user.sectionName,
    role: user.role,
    active: user.active,
  };
}

/** 新增会议待办：可按部门 / 科室 / 项目 / 关键词筛选团队成员，一键全选或勾选多人自动生成待办。 */
export function MeetingTodoCreateModal({ open, meeting, onClose }: MeetingTodoCreateModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [titleError, setTitleError] = useState('');
  const [formError, setFormError] = useState('');
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 250);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [selected, setSelected] = useState<Record<number, UserOption>>({});

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setDueDate('');
    setPendingFiles([]);
    setTitleError('');
    setFormError('');
    setKeyword('');
    setDepartmentId('');
    setSectionId('');
    setProjectId('');
    setSelected({});
  }, [open, meeting?.id]);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    enabled: open,
    staleTime: 300_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId || 'all', 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    enabled: open,
    staleTime: 120_000,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    enabled: open,
    staleTime: 120_000,
  });
  const membersQuery = useQuery({
    queryKey: ['meetings', 'member-search', { keywordDebounced, departmentId, sectionId, projectId }],
    queryFn: () =>
      usersApi.search({
        keyword: keywordDebounced,
        departmentId,
        sectionId,
        projectId,
        status: 'active',
        page: 1,
        pageSize: 100,
      }),
    enabled: open,
    staleTime: 20_000,
  });
  const members = useMemo(() => membersQuery.data?.items ?? [], [membersQuery.data]);
  const selectedList = Object.values(selected);

  const toggle = (user: User) => {
    setSelected((current) => {
      const next = { ...current };
      if (next[user.id]) delete next[user.id];
      else next[user.id] = toOption(user);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelected((current) => {
      const next = { ...current };
      for (const user of members) next[user.id] = toOption(user);
      return next;
    });
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!meeting) throw new Error('missing meeting');
      const created = await meetingsApi.addTodo(meeting.id, {
        title: title.trim(),
        description: normalizeRichText(description),
        dueDate: dueDate || null,
        assigneeIds: selectedList.map((user) => user.id),
      });
      let uploaded = 0;
      const failed: UploadFailure[] = [];
      if (pendingFiles.length > 0) {
        for (const todo of created) {
          const result = await uploadPendingAttachments('meeting_todo', todo.id, pendingFiles);
          uploaded += result.uploaded;
          failed.push(...result.failed);
        }
      }
      return { created, uploaded, failed };
    },
    onSuccess: ({ created, uploaded, failed }) => {
      toast.success(
        uploaded > 0
          ? t('已为 {count} 名成员创建待办，并上传附件', { count: created.length })
          : t('已为 {count} 名成员创建待办', { count: created.length }),
      );
      if (failed.length > 0) {
        const details = Array.from(new Set(failed.map((item) => `${item.fileName}（${item.reason}）`)));
        toast.error(
          t('有 {count} 个附件上传失败：{names}', {
            count: failed.length,
            names: details.join('、'),
          }),
        );
      }
      setPendingFiles([]);
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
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
    if (selectedList.length === 0) {
      setFormError(t('请至少选择一名负责人（可勾选成员或全选当前筛选团队成员）。'));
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

  const formId = 'meeting-todo-create-form';
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={t('添加会议待办')}
      description={meeting ? t('会议《{title}》 · 可一次勾选多名成员或全选筛选出的团队成员，系统会为每人生成一条待办。', { title: meeting.title }) : undefined}
      size="lg"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={mutation.isPending}>
            {t('创建待办（{count} 人）', { count: selectedList.length })}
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
            placeholder={t('例如：整理迭代验收演示脚本')}
          />
        </Field>
        <div className="field span-2">
          <span className="field-label">{t('详细说明')}</span>
          <RichTextEditor
            value={description}
            onChange={setDescription}
            placeholder={t('可选：补充交付要求或验收标准，支持标题、加粗、列表与链接等排版')}
            ariaLabel={t('待办详细说明')}
            minHeight={84}
            disabled={mutation.isPending}
          />
        </div>
        <div className="span-2">
          <AttachmentManager
            entityType="meeting_todo"
            entityId={null}
            pendingFiles={pendingFiles}
            onPendingChange={setPendingFiles}
            canEdit
          />
        </div>
        <Field label={t('截止日期')}>
          <input className="input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </Field>

        <div className="field span-2">
          <span className="field-label">
            <UsersRound size={14} aria-hidden="true" /> {t('指派给成员 / 团队成员')}（{t('已选 {count} 人', { count: selectedList.length })}）
          </span>
          {selectedList.length > 0 && (
            <div className="todo-assignee-chips">
              {selectedList.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="assignee-chip"
                  onClick={() =>
                    setSelected((current) => {
                      const next = { ...current };
                      delete next[user.id];
                      return next;
                    })
                  }
                  title={t('移除')}
                >
                  {user.name}
                  <X size={12} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          <div className="todo-member-filters">
            <label className="filter-search">
              <Search size={14} aria-hidden="true" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t('筛选成员：姓名 / 账号 / 部门 / 科室')}
                aria-label={t('筛选待办成员')}
              />
            </label>
            <select
              className="select filter-select"
              value={departmentId}
              onChange={(event) => {
                setDepartmentId(event.target.value ? Number(event.target.value) : '');
                setSectionId('');
              }}
              aria-label={t('按部门筛选成员')}
            >
              <option value="">{t('全部部门')}</option>
              {(departmentsQuery.data ?? []).map((dept) => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </select>
            <select
              className="select filter-select"
              value={sectionId}
              onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
              aria-label={t('按科室筛选成员')}
            >
              <option value="">{t('全部科室')}</option>
              {(sectionsQuery.data ?? []).map((section) => (
                <option key={section.id} value={section.id}>{section.name}</option>
              ))}
            </select>
            <select
              className="select filter-select"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : '')}
              aria-label={t('按项目筛选成员')}
            >
              <option value="">{t('全部项目')}</option>
              {(projectsQuery.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>{formatProjectLabel(project)}</option>
              ))}
            </select>
          </div>
          <div className="todo-member-actions">
            <span className="todo-member-count">{t('当前筛选 {count} 人', { count: members.length })}</span>
            <Button variant="secondary" size="sm" onClick={selectAllFiltered} disabled={members.length === 0}>
              {t('全选当前筛选')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected({})} disabled={selectedList.length === 0}>
              {t('清空已选')}
            </Button>
          </div>
          <div className="todo-member-grid" role="group" aria-label={t('待办负责人列表')}>
            {membersQuery.isLoading ? (
              <p className="todo-member-empty">{t('正在加载成员…')}</p>
            ) : members.length === 0 ? (
              <p className="todo-member-empty">{t('没有匹配的启用成员。')}</p>
            ) : (
              members.map((user) => {
                const checked = Boolean(selected[user.id]);
                return (
                  <button
                    key={user.id}
                    type="button"
                    className={`todo-member-option ${checked ? 'is-selected' : ''}`}
                    onClick={() => toggle(user)}
                    aria-pressed={checked}
                  >
                    <span className={`todo-member-check ${checked ? 'is-checked' : ''}`} aria-hidden="true">
                      {checked && <Check size={12} />}
                    </span>
                    <Avatar name={user.name} id={user.id} size="sm" />
                    <span className="todo-member-text">
                      <span className="todo-member-name">{user.name}</span>
                      <span className="todo-member-meta">
                        @{user.username} · {user.departmentName}
                        {user.sectionName ? ` / ${user.sectionName}` : ''}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
