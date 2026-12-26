import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useI18n } from '../preferences/PreferencesContext';
import { ExpandableTextarea } from './ExpandableTextarea';
import { Modal } from './Modal';
import { Button } from './ui';

interface BlockedReasonModalProps {
  open: boolean;
  taskTitle: string;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function BlockedReasonModal({ open, taskTitle, pending, error, onCancel, onConfirm }: BlockedReasonModalProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setLocalError('');
    }
  }, [open, taskTitle]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError(t('请填写阻塞原因，说明卡在哪里，便于站会或短会上快速对齐。'));
      return;
    }
    if (trimmed.length > 500) {
      setLocalError(t('阻塞原因不能超过 500 个字符。'));
      return;
    }
    setLocalError('');
    onConfirm(trimmed);
  };

  const shownError = localError || error;

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={t('标记为阻塞')}
      description={t('任务「{title}」将进入阻塞状态，并开始累计已阻塞时长。', { title: taskTitle })}
      size="sm"
      busy={pending}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {t('取消')}
          </Button>
          <Button
            variant="danger"
            type="submit"
            form="block-reason-form"
            icon={<AlertTriangle size={15} />}
            loading={pending}
          >
            {t('确认阻塞')}
          </Button>
        </>
      }
    >
      <form id="block-reason-form" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field-label">
            {t('阻塞原因')}
            <span className="field-req"> *</span>
          </span>
          <ExpandableTextarea
            className="textarea"
            data-autofocus="true"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (localError) setLocalError('');
            }}
            placeholder={t('例如：等待 DBA 确认索引变更窗口，当前卡在 EXPLAIN 验证')}
            maxLength={500}
            rows={4}
          />
          {shownError ? (
            <span className="field-error" role="alert">
              {shownError}
            </span>
          ) : (
            <span className="field-hint">{t('原因会高亮显示在敏捷看板与人员概览中。')}</span>
          )}
        </label>
      </form>
    </Modal>
  );
}
