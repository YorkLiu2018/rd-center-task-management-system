import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, Plus, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { lessonsApi } from '../api/endpoints';
import type { LessonItem, LessonOptions, SaveLessonPayload, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { uploadPendingAttachments } from '../lib/attachment';
import {
  MAX_LESSON_TAGS,
  appendLessonTag,
  removeLessonTag,
  toggleLessonTag,
} from '../lib/lessons';
import { normalizeRichText } from '../lib/richText';
import { useI18n } from '../preferences/PreferencesContext';
import { AttachmentManager } from './AttachmentManager';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { useToast } from './Toast';
import { Button, Field } from './ui';
import { UserPicker, toUserOption } from './UserPicker';

interface LessonFormErrors {
  title?: string;
  type?: string;
  domainId?: string;
  subcategoryId?: string;
  uploader?: string;
  reviewer?: string;
  description?: string;
}

interface LessonFormModalProps {
  open: boolean;
  target: LessonItem | null;
  options: LessonOptions | undefined;
  onClose: () => void;
  onSaved: (saved: LessonItem) => void;
  onAttachmentsChanged?: () => void;
}

/**
 * 上传 / 编辑经验教训材料：标题、内容分类、一级领域 → 二级分类联动、常用标签点选与个性标签输入、
 * 富文本描述、上传人 / 审核人与附件。新建时先保存材料，再自动上传待上传附件。
 */
export function LessonFormModal({
  open,
  target,
  options,
  onClose,
  onSaved,
  onAttachmentsChanged,
}: LessonFormModalProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(target);

  const [title, setTitle] = useState('');
  const [type, setType] = useState('');
  const [domainId, setDomainId] = useState<number | ''>('');
  const [subcategoryId, setSubcategoryId] = useState<number | ''>('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');
  const [description, setDescription] = useState('');
  const [uploader, setUploader] = useState<UserOption | null>(null);
  const [reviewer, setReviewer] = useState<UserOption | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<LessonFormErrors>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(target?.title ?? '');
    const initialType = target?.typeCode ?? options?.types.find((item) => item.active)?.code ?? '';
    setType(initialType);
    setDomainId(target?.domainId ?? '');
    setSubcategoryId(target?.subcategoryId ?? '');
    setTags(target?.tags ? [...target.tags] : []);
    setTagInput('');
    setTagError('');
    setDescription(target?.description ?? '');
    setUploader(
      target
        ? {
            id: target.uploaderId,
            username: target.uploaderUsername,
            name: target.uploaderName,
            departmentId: target.departmentId,
            departmentName: target.departmentName,
            sectionId: target.sectionId,
            sectionName: target.sectionName,
          }
        : user
          ? toUserOption(user)
          : null,
    );
    setReviewer(
      target
        ? {
            id: target.reviewerId,
            username: target.reviewerUsername,
            name: target.reviewerName,
            departmentId: 0,
            departmentName: '',
            sectionId: null,
            sectionName: null,
          }
        : null,
    );
    setPendingFiles([]);
    setErrors({});
    setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target]);

  // 选项异步到达后补齐默认内容分类（仅在尚未选择时填充，不覆盖用户已填内容）。
  useEffect(() => {
    if (!open || target || type) return;
    const firstActive = options?.types.find((item) => item.active);
    if (firstActive) setType(firstActive.code);
  }, [open, target, options, type]);

  const clearError = (key: keyof LessonFormErrors) =>
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));

  const activeTypes = (options?.types ?? []).filter((item) => item.active || item.code === target?.typeCode);
  const domainOptions = (options?.domains ?? []).filter((item) => item.active || item.id === target?.domainId);
  const selectedDomain = (options?.domains ?? []).find((item) => item.id === domainId);
  const subcategoryOptions = selectedDomain
    ? selectedDomain.subcategories.filter((item) => item.active || item.id === target?.subcategoryId)
    : [];
  const activeTagOptions = (options?.tags ?? []).filter((item) => item.active);

  const addCustomTag = () => {
    const result = appendLessonTag(tags, tagInput);
    if (result.error) {
      setTagError(
        result.error === 'empty'
          ? t('请输入标签内容。')
          : result.error === 'too_long'
            ? t('单个标签不能超过 24 个字符。')
            : result.error === 'duplicate'
              ? t('该标签已添加。')
              : t('最多添加 10 个标签，请先移除不需要的标签。'),
      );
      return;
    }
    setTags(result.tags);
    setTagInput('');
    setTagError('');
  };

  const handleTagInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustomTag();
    }
  };

  const handleToggleTag = (name: string) => {
    const selected = tags.some((item) => item.toLowerCase() === name.toLowerCase());
    if (!selected && tags.length >= MAX_LESSON_TAGS) {
      setTagError(t('最多添加 10 个标签，请先移除不需要的标签。'));
      return;
    }
    setTags((current) => toggleLessonTag(current, name));
    setTagError('');
  };

  const handleRemoveTag = (name: string) => {
    setTags((current) => removeLessonTag(current, name));
    setTagError('');
  };

  const mutation = useMutation({
    mutationFn: (payload: SaveLessonPayload) =>
      isEdit && target ? lessonsApi.update(target.id, payload) : lessonsApi.create(payload),
    onSuccess: async (saved) => {
      if (!isEdit && pendingFiles.length > 0) {
        const { uploaded, failed } = await uploadPendingAttachments('lesson', saved.id, pendingFiles);
        if (failed.length > 0) {
          toast.error(
            t('材料已保存，但有 {count} 个附件上传失败：{names}', {
              count: failed.length,
              names: failed.map((item) => `${item.fileName}（${item.reason}）`).join('、'),
            }),
          );
        } else if (uploaded > 0) {
          toast.success(t('已上传 {count} 个附件', { count: uploaded }));
        }
        setPendingFiles([]);
      }
      onSaved(saved);
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setTagError('');
    const next: LessonFormErrors = {};
    if (!title.trim()) next.title = t('请填写材料标题。');
    else if (title.trim().length > 200) next.title = t('材料标题不能超过 200 个字符。');
    if (!type) next.type = t('请选择内容分类。');
    if (!domainId) next.domainId = t('请选择一级模块领域。');
    if (!domainId || !subcategoryId) next.subcategoryId = t('请选择二级分类。');
    if (!uploader) next.uploader = t('请选择上传人。');
    if (!reviewer) next.reviewer = t('请选择审核人。');
    const normalized = normalizeRichText(description);
    if (!normalized) next.description = t('请填写材料描述。');
    setErrors(next);
    if (Object.keys(next).length > 0 || !normalized || !domainId || !subcategoryId || !uploader || !reviewer) return;
    mutation.mutate({
      title: title.trim(),
      type,
      domainId: Number(domainId),
      subcategoryId: Number(subcategoryId),
      description: normalized,
      uploaderId: uploader.id,
      reviewerId: reviewer.id,
      tags,
    });
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isEdit ? t('编辑经验教训材料') : t('上传经验教训材料')}
      description={
        isEdit
          ? t('修改材料信息与附件；上传人、创建者或管理员可以编辑，保存后全员即可看到最新内容。')
          : t('上传问题复盘报告、知识分享材料或可复用的经验方法：填写标题、内容分类、一级领域与二级分类，可添加个性标签、富文本描述与附件，并指定上传人与审核人。')
      }
      size="xl"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="lesson-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('发布材料')}
          </Button>
        </>
      }
    >
      <form id="lesson-form" className="form-grid lesson-form" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('材料标题')} required error={errors.title} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              clearError('title');
            }}
            maxLength={200}
            placeholder={t('例如：XX 项目 CAN 通信丢帧问题复盘')}
          />
        </Field>
        <Field label={t('内容分类')} required error={errors.type}>
          <select
            className="select"
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              clearError('type');
            }}
          >
            {activeTypes.length === 0 && <option value="">{t('暂无启用的内容分类')}</option>}
            {activeTypes.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={t('一级模块领域')}
          required
          error={errors.domainId}
          hint={t('先选择一级模块领域，再选择对应的二级分类。')}
        >
          <select
            className="select"
            value={domainId}
            onChange={(event) => {
              setDomainId(event.target.value ? Number(event.target.value) : '');
              setSubcategoryId('');
              clearError('domainId');
              clearError('subcategoryId');
            }}
          >
            <option value="">{t('请选择一级模块领域')}</option>
            {domainOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('二级分类')} required error={errors.subcategoryId}>
          <select
            className="select"
            value={subcategoryId}
            disabled={!domainId}
            onChange={(event) => {
              setSubcategoryId(event.target.value ? Number(event.target.value) : '');
              clearError('subcategoryId');
            }}
          >
            <option value="">{domainId ? t('请选择二级分类') : t('请先选择一级模块领域')}</option>
            {subcategoryOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="field">
          <span className="field-label">
            {t('审核人')}
            <span className="field-req" aria-hidden="true"> *</span>
          </span>
          <UserPicker
            value={reviewer}
            onChange={(value) => {
              setReviewer(value);
              clearError('reviewer');
            }}
            placeholder={t('输入姓名/账号搜索审核人')}
            ariaLabel={t('审核人')}
            allowClear
          />
          {errors.reviewer ? (
            <span className="field-error" role="alert">
              {errors.reviewer}
            </span>
          ) : (
            <span className="field-hint">{t('必填，选择负责审核或推荐该材料的成员。')}</span>
          )}
        </div>
        <div className="field span-2">
          <span className="field-label">
            {t('上传人')}
            <span className="field-req" aria-hidden="true"> *</span>
          </span>
          <UserPicker
            value={uploader}
            onChange={(value) => {
              setUploader(value);
              clearError('uploader');
            }}
            placeholder={t('输入姓名/账号搜索上传人')}
            ariaLabel={t('上传人')}
            allowClear
          />
          {errors.uploader ? (
            <span className="field-error" role="alert">
              {errors.uploader}
            </span>
          ) : (
            <span className="field-hint">{t('默认当前登录用户，可按需改选其他成员；材料归属部门与科室取自上传人。')}</span>
          )}
        </div>
        <div className="field span-2">
          <span className="field-label">{t('个性标签')}</span>
          <div className="lesson-tag-picker">
            <div className="lesson-tag-selected" aria-label={t('已选标签')}>
              {tags.length === 0 ? (
                <span className="lesson-tag-selected-empty">
                  {t('暂未添加标签，可从下方常用标签中点选，或输入自定义标签。')}
                </span>
              ) : (
                tags.map((tag) => (
                  <span key={tag} className="lesson-tag-chip lesson-tag-chip-removable">
                    {tag}
                    <button
                      type="button"
                      className="lesson-tag-chip-remove"
                      aria-label={t('移除标签 {name}', { name: tag })}
                      title={t('移除标签')}
                      onClick={() => handleRemoveTag(tag)}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  </span>
                ))
              )}
            </div>
            {activeTagOptions.length > 0 && (
              <div className="lesson-tag-options" aria-label={t('常用标签')}>
                {activeTagOptions.map((option) => {
                  const selected = tags.some((item) => item.toLowerCase() === option.name.toLowerCase());
                  const limitReached = !selected && tags.length >= MAX_LESSON_TAGS;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`lesson-tag-toggle ${selected ? 'is-selected' : ''}`}
                      aria-pressed={selected}
                      aria-label={t('常用标签 {name}', { name: option.name })}
                      disabled={limitReached}
                      onClick={() => handleToggleTag(option.name)}
                    >
                      {selected && <span aria-hidden="true">✓</span>}
                      {option.name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="lesson-tag-custom">
              <input
                className="input"
                value={tagInput}
                onChange={(event) => {
                  setTagInput(event.target.value);
                  setTagError('');
                }}
                onKeyDown={handleTagInputKeyDown}
                maxLength={24}
                placeholder={t('输入个性标签后按回车或点击添加（单个不超过 24 个字符）')}
                aria-label={t('自定义标签')}
              />
              <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={addCustomTag}>
                {t('添加标签')}
              </Button>
            </div>
            {tagError ? (
              <span className="lesson-tag-error" role="alert">
                {tagError}
              </span>
            ) : (
              <span className="field-hint">
                {t('已选 {count} / {max} 个标签；可从常用标签点选，也可输入个性标签。', {
                  count: tags.length,
                  max: MAX_LESSON_TAGS,
                })}
              </span>
            )}
          </div>
        </div>
        <div className="field lesson-description-field span-2">
          <span className="field-label">
            {t('材料描述')}
            <span className="field-req" aria-hidden="true"> *</span>
          </span>
          <RichTextEditor
            value={description}
            onChange={(value) => {
              setDescription(value);
              clearError('description');
            }}
            placeholder={t('请描述问题现象、根因分析、处理过程、改进措施或可复用的经验方法等（支持字体、字号、颜色、背景色与全屏编辑）')}
            ariaLabel={t('材料描述')}
            minHeight={170}
            disabled={mutation.isPending}
          />
          {errors.description && (
            <span className="field-error" role="alert">
              {errors.description}
            </span>
          )}
        </div>
        <div className="span-2 lesson-attachment-field">
          <AttachmentManager
            entityType="lesson"
            entityId={isEdit && target ? target.id : null}
            attachments={target?.attachments ?? []}
            canEdit
            pendingFiles={pendingFiles}
            onPendingChange={setPendingFiles}
            onChanged={() => onAttachmentsChanged?.()}
          />
        </div>
      </form>
    </Modal>
  );
}
