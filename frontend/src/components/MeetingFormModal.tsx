import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, meetingTypesApi, meetingsApi, projectsApi } from '../api/endpoints';
import type { MeetingMinute, MeetingType } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { todayStr } from '../lib/date';
import { meetingTypeLabel } from '../lib/meeting';
import { formatProjectLabel } from '../lib/project';
import { normalizeRichText } from '../lib/richText';
import { uploadPendingAttachments, type UploadFailure } from '../lib/attachment';
import { useI18n } from '../preferences/PreferencesContext';
import { AttachmentManager } from './AttachmentManager';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { useToast } from './Toast';
import { Button, Field } from './ui';

interface MeetingFormModalProps {
  open: boolean;
  target: MeetingMinute | null;
  onClose: () => void;
  onSaved?: (meeting: MeetingMinute) => void;
}

const MAX_CONTENT_HTML_LENGTH = 100000;
const MAX_DECISIONS_HTML_LENGTH = 50000;

export function MeetingFormModal({ open, target, onClose, onSaved }: MeetingFormModalProps) {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(target);
  const [title, setTitle] = useState('');
  const [meetingType, setMeetingType] = useState<MeetingType>('');
  const [departmentId, setDepartmentId] = useState(0);
  const [sectionId, setSectionId] = useState(0);
  const [projectId, setProjectId] = useState<number | ''>('');
  const [meetingDate, setMeetingDate] = useState(todayStr());
  const [location, setLocation] = useState('');
  const [host, setHost] = useState('');
  const [attendees, setAttendees] = useState('');
  const [content, setContent] = useState('');
  const [decisions, setDecisions] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [titleError, setTitleError] = useState('');
  const [hostError, setHostError] = useState('');
  const [formError, setFormError] = useState('');

  const meetingTypesQuery = useQuery({
    queryKey: ['meeting-types'],
    queryFn: () => meetingTypesApi.list(),
    enabled: open,
    staleTime: 60_000,
  });
  const meetingTypes = meetingTypesQuery.data ?? [];
  const activeMeetingTypes = meetingTypes.filter((item) => item.active);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    enabled: open,
    staleTime: 300_000,
  });
  const departments = departmentsQuery.data ?? [];
  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId, 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    enabled: open && departmentId > 0,
    staleTime: 60_000,
  });
  const sections = sectionsQuery.data ?? [];
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    enabled: open,
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  useEffect(() => {
    if (!open) return;
    setTitle(target?.title ?? '');
    setMeetingType(target?.meetingType ?? '');
    setDepartmentId(target?.departmentId ?? departments[0]?.id ?? 0);
    setSectionId(target?.sectionId ?? 0);
    setProjectId(target?.projectId ?? '');
    setMeetingDate(target?.meetingDate ?? todayStr());
    setLocation(target?.location ?? '');
    setHost(target?.host ?? user?.name ?? '');
    setAttendees(target?.attendees ?? '');
    setContent(target?.content ?? '');
    setDecisions(target?.decisions ?? '');
    setPendingFiles([]);
    setTitleError('');
    setHostError('');
    setFormError('');
  }, [open, target, departments, user?.name]);

  useEffect(() => {
    if (!open) return;
    if (target) {
      setMeetingType(target.meetingType);
      return;
    }
    setMeetingType((current) => {
      if (current && activeMeetingTypes.some((item) => item.code === current)) return current;
      return activeMeetingTypes[0]?.code ?? '';
    });
  }, [open, target, meetingTypesQuery.data]);

  useEffect(() => {
    if (!open || sectionsQuery.isLoading || !sectionsQuery.data) return;
    setSectionId((current) => (current && sections.some((s) => s.id === current) ? current : 0));
  }, [open, sectionsQuery.isLoading, sectionsQuery.data, sections]);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        title: title.trim(),
        meetingType,
        departmentId,
        sectionId: sectionId || null,
        projectId: projectId === '' ? null : projectId,
        meetingDate,
        location: location.trim() || null,
        host: host.trim(),
        attendees: attendees.trim() || null,
        content: normalizeRichText(content),
        decisions: normalizeRichText(decisions),
      };
      const saved = isEdit && target ? await meetingsApi.update(target.id, payload) : await meetingsApi.create(payload);
      let uploaded = 0;
      let failed: UploadFailure[] = [];
      if (!isEdit && pendingFiles.length > 0) {
        const result = await uploadPendingAttachments('meeting', saved.id, pendingFiles);
        uploaded = result.uploaded;
        failed = result.failed;
      }
      return { saved, uploaded, failed };
    },
    onSuccess: ({ saved, uploaded, failed }) => {
      toast.success(
        isEdit
          ? t('会议纪要已更新')
          : uploaded > 0
            ? t('会议纪要已创建并上传 {count} 个附件', { count: uploaded })
            : t('会议纪要已创建'),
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
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setTitleError(t('请填写会议主题。'));
      return;
    }
    if (!host.trim()) {
      setHostError(t('请填写会议主持人。'));
      return;
    }
    if (host.trim().length > 100) {
      setHostError(t('会议主持人不能超过 100 个字符。'));
      return;
    }
    const typeValid =
      activeMeetingTypes.some((item) => item.code === meetingType) ||
      (isEdit && target !== null && meetingType === target.meetingType);
    if (!meetingType || !typeValid) {
      setFormError(t('请选择有效的会议类型。'));
      return;
    }
    if (!departmentId) {
      setFormError(t('请选择所属部门。'));
      return;
    }
    if (!meetingDate) {
      setFormError(t('请选择会议日期。'));
      return;
    }
    const cleanContent = normalizeRichText(content);
    if (cleanContent && cleanContent.length > MAX_CONTENT_HTML_LENGTH) {
      setFormError(t('会议内容不能超过 100000 个字符。'));
      return;
    }
    const cleanDecisions = normalizeRichText(decisions);
    if (cleanDecisions && cleanDecisions.length > MAX_DECISIONS_HTML_LENGTH) {
      setFormError(t('决议与结论不能超过 50000 个字符。'));
      return;
    }
    setTitleError('');
    setHostError('');
    mutation.mutate();
  };

  const formId = 'meeting-form';
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isEdit ? t('编辑会议纪要') : t('新建会议纪要')}
      description={t('记录部门 / 科室 / 项目组 / 其它会议的内容与决议，支持富文本排版与附件；创建后可在会议卡片中添加待办并指派给成员或团队成员。')}
      size="lg"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建会议')}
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
        <Field label={t('会议主题')} required error={titleError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder={t('例如：软件开发部周例会')}
          />
        </Field>
        <Field
          label={t('会议类型')}
          required
          hint={t('会议类型由管理员在「系统配置 → 会议类型」维护，仅启用中的类型可供选择。')}
        >
          <select
            className="select"
            value={meetingType}
            onChange={(event) => setMeetingType(event.target.value as MeetingType)}
          >
            {!meetingType && (
              <option value="" disabled>
                {t('请选择会议类型')}
              </option>
            )}
            {isEdit && target && !activeMeetingTypes.some((item) => item.code === target.meetingType) && (
              <option value={target.meetingType} disabled>
                {meetingTypeLabel(target.meetingType, target.meetingTypeName)}（{t('已停用')}）
              </option>
            )}
            {activeMeetingTypes.map((type) => (
              <option key={type.code} value={type.code}>
                {meetingTypeLabel(type.code, type.name)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('会议日期')} required>
          <input
            className="input"
            type="date"
            value={meetingDate}
            onChange={(event) => setMeetingDate(event.target.value)}
          />
        </Field>
        <Field label={t('所属部门')} required>
          <select
            className="select"
            value={departmentId}
            onChange={(event) => {
              setDepartmentId(Number(event.target.value));
              setSectionId(0);
            }}
          >
            <option value={0} disabled>
              {t('请选择部门')}
            </option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('所属科室')} hint={t('可选；科室会议建议选择具体科室。')}>
          <select
            className="select"
            value={sectionId}
            onChange={(event) => setSectionId(Number(event.target.value))}
          >
            <option value={0}>{t('不指定科室')}</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('关联项目')} hint={t('项目组会议建议关联客户项目。')}>
          <select
            className="select"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : '')}
          >
            <option value="">{t('不关联项目')}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {formatProjectLabel(project)}
                {project.active ? '' : `（${t('已停用')}）`}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('会议地点')}>
          <input
            className="input"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            maxLength={200}
            placeholder={t('例如：3F 大会议室')}
          />
        </Field>
        <Field label={t('会议主持人')} required error={hostError} className="span-2">
          <input
            className="input"
            value={host}
            onChange={(event) => setHost(event.target.value)}
            maxLength={100}
            placeholder={t('例如：林知远')}
          />
        </Field>
        <Field label={t('参会人员')} className="span-2" hint={t('多名成员可用顿号或逗号分隔。')}>
          <input
            className="input"
            value={attendees}
            onChange={(event) => setAttendees(event.target.value)}
            maxLength={1000}
            placeholder={t('例如：林知远、周明哲、陈思远')}
          />
        </Field>
        <div className="field span-2">
          <span className="field-label">{t('会议内容')}</span>
          <RichTextEditor
            value={content}
            onChange={setContent}
            placeholder={t('记录会议讨论要点、进展与问题，支持标题、加粗、列表与链接等排版')}
            ariaLabel={t('会议内容')}
            minHeight={150}
            disabled={mutation.isPending}
          />
        </div>
        <div className="field span-2">
          <span className="field-label">{t('决议与结论')}</span>
          <RichTextEditor
            value={decisions}
            onChange={setDecisions}
            placeholder={t('记录会议形成的决议、结论与后续要求')}
            ariaLabel={t('决议与结论')}
            minHeight={110}
            disabled={mutation.isPending}
          />
        </div>
        <div className="span-2">
          {isEdit && target ? (
            <AttachmentManager
              entityType="meeting"
              entityId={target.id}
              attachments={target.attachments}
              canEdit
              onChanged={() => {
                queryClient.invalidateQueries({ queryKey: ['meetings'] });
              }}
            />
          ) : (
            <AttachmentManager
              entityType="meeting"
              entityId={null}
              pendingFiles={pendingFiles}
              onPendingChange={setPendingFiles}
              canEdit
            />
          )}
        </div>
      </form>
    </Modal>
  );
}
