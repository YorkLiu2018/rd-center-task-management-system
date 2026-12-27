import { useEffect, useRef, useState } from 'react';
import { FileText, Paperclip, Trash2, Upload, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { attachmentsApi } from '../api/endpoints';
import type { Attachment, AttachmentEntityType } from '../api/types';
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS_PER_ENTITY,
  formatFileSize,
  validateAttachmentFile,
} from '../lib/attachment';
import { useI18n } from '../preferences/PreferencesContext';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './Toast';
import { Button } from './ui';

interface AttachmentLinksProps {
  attachments?: Attachment[] | null;
  compact?: boolean;
  className?: string;
  onDelete?: (attachment: Attachment) => void;
}

/** 附件链接列表：点击触发鉴权下载，可附带删除按钮（由调用方控制权限与确认）。 */
export function AttachmentLinks({ attachments, compact = false, className = '', onDelete }: AttachmentLinksProps) {
  const { t } = useI18n();
  const toast = useToast();
  if (!attachments || attachments.length === 0) return null;

  const download = async (attachment: Attachment) => {
    try {
      await attachmentsApi.download(attachment.id, attachment.fileName);
    } catch (error) {
      toast.error(t('附件下载失败：{reason}', { reason: getErrorMessage(error) }));
    }
  };

  return (
    <ul className={`attachment-links ${compact ? 'is-compact' : ''} ${className}`.trim()}>
      {attachments.map((attachment) => (
        <li key={attachment.id} className="attachment-link-item">
          <button
            type="button"
            className="attachment-link"
            title={`${attachment.fileName}（${formatFileSize(attachment.sizeBytes)}）`}
            onClick={(event) => {
              event.stopPropagation();
              void download(attachment);
            }}
          >
            <Paperclip size={13} aria-hidden="true" />
            <span className="attachment-link-name">{attachment.fileName}</span>
            <span className="attachment-link-size">{formatFileSize(attachment.sizeBytes)}</span>
          </button>
          {!compact && (
            <span className="attachment-link-meta">
              {attachment.uploadedByName} · {new Date(attachment.createdAt).toLocaleString()}
            </span>
          )}
          {onDelete && (
            <button
              type="button"
              className="attachment-link-remove"
              title={t('删除附件')}
              aria-label={t('删除附件「{name}」', { name: attachment.fileName })}
              onClick={(event) => {
                event.stopPropagation();
                onDelete(attachment);
              }}
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

interface AttachmentManagerProps {
  entityType: AttachmentEntityType;
  /** 已保存对象的 ID；为空时进入「保存后自动上传」的待上传模式（用于新建任务 / 会议 / 待办）。 */
  entityId?: number | null;
  attachments?: Attachment[] | null;
  canEdit: boolean;
  pendingFiles?: File[];
  onPendingChange?: (files: File[]) => void;
  onChanged?: () => void;
  className?: string;
}

/**
 * 附件管理：已有对象支持立即上传 / 下载 / 删除；新建对象收集待上传文件，保存成功后由表单统一上传。
 * 上传成功与删除后更新本地列表并触发 onChanged 刷新上层查询。
 */
export function AttachmentManager({
  entityType,
  entityId,
  attachments,
  canEdit,
  pendingFiles,
  onPendingChange,
  onChanged,
  className = '',
}: AttachmentManagerProps) {
  const { t } = useI18n();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const isPendingMode = entityId === null || entityId === undefined;
  const [items, setItems] = useState<Attachment[]>(attachments ?? []);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setItems(attachments ?? []);
  }, [attachments]);

  const pending = pendingFiles ?? [];

  const addPending = (files: File[]) => {
    if (!onPendingChange) return;
    if (pending.length + files.length > MAX_ATTACHMENTS_PER_ENTITY) {
      toast.error(t('每个任务 / 会议 / 待办 / 经验教训材料最多上传 20 个附件，请先删除不再需要的附件。'));
      return;
    }
    onPendingChange([...pending, ...files]);
  };

  const handleFileChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (inputRef.current) inputRef.current.value = '';
    const valid: File[] = [];
    for (const file of files) {
      const errorKey = validateAttachmentFile(file);
      if (errorKey) toast.error(`${file.name}：${t(errorKey)}`);
      else valid.push(file);
    }
    if (valid.length === 0) return;
    if (isPendingMode) {
      addPending(valid);
      return;
    }
    if (!entityId) return;
    if (items.length + valid.length > MAX_ATTACHMENTS_PER_ENTITY) {
      toast.error(t('每个任务 / 会议 / 待办 / 经验教训材料最多上传 20 个附件，请先删除不再需要的附件。'));
      return;
    }
    setUploading(true);
    let uploaded = 0;
    let lastError = '';
    try {
      for (const file of valid) {
        try {
          const created = await attachmentsApi.upload(entityType, entityId, file);
          setItems((current) => [...current, created]);
          uploaded += 1;
        } catch (error) {
          lastError = getErrorMessage(error);
          toast.error(`${file.name}：${lastError}`);
        }
      }
      if (uploaded > 0) {
        toast.success(t('已上传 {count} 个附件', { count: uploaded }));
        onChanged?.();
      }
    } finally {
      setUploading(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await attachmentsApi.remove(deleteTarget.id);
      setItems((current) => current.filter((item) => item.id !== deleteTarget.id));
      toast.success(t('附件已删除'));
      setDeleteTarget(null);
      onChanged?.();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  if (!isPendingMode && !canEdit && items.length === 0) return null;

  return (
    <div className={`attachment-manager ${className}`.trim()}>
      <div className="attachment-manager-head">
        <span className="attachment-manager-label">
          <Paperclip size={14} aria-hidden="true" />
          {t('附件')}
          {!isPendingMode && items.length > 0 ? `（${items.length}）` : ''}
        </span>
        {canEdit && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Upload size={14} />}
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {t('上传附件')}
          </Button>
        )}
        {canEdit && (
          <input
            ref={inputRef}
            type="file"
            className="attachment-file-input"
            accept={ATTACHMENT_ACCEPT}
            multiple
            onChange={(event) => void handleFileChange(event.target.files)}
            aria-label={t('选择附件文件')}
          />
        )}
      </div>

      {isPendingMode ? (
        pending.length > 0 ? (
          <ul className="attachment-pending-list">
            {pending.map((file, index) => (
              <li key={`${file.name}-${file.size}-${index}`} className="attachment-pending-item">
                <FileText size={14} aria-hidden="true" />
                <span className="attachment-pending-name">{file.name}</span>
                <span className="attachment-pending-size">{formatFileSize(file.size)}</span>
                {canEdit && (
                  <button
                    type="button"
                    className="attachment-link-remove"
                    title={t('移除')}
                    aria-label={t('移除附件「{name}」', { name: file.name })}
                    onClick={() => onPendingChange?.(pending.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="attachment-empty">{canEdit ? t('暂无待上传附件，可选择文件，保存后自动上传。') : t('暂无附件。')}</p>
        )
      ) : (
        <AttachmentLinks attachments={items} onDelete={canEdit ? setDeleteTarget : undefined} />
      )}

      <p className="attachment-hint">
        {isPendingMode
          ? t('保存后自动上传；支持常见文档、图片与压缩包，单个附件不超过 20 MB，最多 20 个。')
          : t('支持常见文档、图片与压缩包，单个附件不超过 20 MB，最多 20 个。')}
      </p>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除附件')}
        description={deleteTarget ? t('将删除附件「{name}」，删除后不可恢复。', { name: deleteTarget.fileName }) : undefined}
        confirmLabel={t('确认删除')}
        danger
        pending={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
