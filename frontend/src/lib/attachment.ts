import { attachmentsApi } from '../api/endpoints';
import type { AttachmentEntityType } from '../api/types';
import { getErrorMessage } from '../api/client';

export const MAX_ATTACHMENT_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_ENTITY = 20;
export const ATTACHMENT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.rtf,.log,.json,.xml,.yaml,.yml,.sql,.png,.jpg,.jpeg,.gif,.webp,.bmp,.zip,.rar,.7z,.tar,.gz,.drawio,.vsdx,.msg,.eml,.mp4,.mov,.mp3,.wav';

const ALLOWED_EXTENSIONS = new Set(ATTACHMENT_ACCEPT.split(','));

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 返回中文错误提示键（调用方用 t 翻译）；通过返回 null。 */
export function validateAttachmentFile(file: File): string | null {
  if (file.size <= 0) return '不能上传空文件。';
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) return '单个附件不能超过 20 MB。';
  const dot = file.name.lastIndexOf('.');
  const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!extension || !ALLOWED_EXTENSIONS.has(extension)) {
    return '不支持该附件类型。请上传常见文档、表格、演示文稿、图片、文本或压缩包（如 pdf、docx、xlsx、pptx、png、zip 等）。';
  }
  return null;
}

export interface UploadFailure {
  fileName: string;
  reason: string;
}

export async function uploadPendingAttachments(
  entityType: AttachmentEntityType,
  entityId: number,
  files: File[],
): Promise<{ uploaded: number; failed: UploadFailure[] }> {
  let uploaded = 0;
  const failed: UploadFailure[] = [];
  for (const file of files) {
    try {
      await attachmentsApi.upload(entityType, entityId, file);
      uploaded += 1;
    } catch (error) {
      failed.push({ fileName: file.name, reason: getErrorMessage(error) });
    }
  }
  return { uploaded, failed };
}
