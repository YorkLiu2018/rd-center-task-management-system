import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, Check, Copy, KeyRound, RefreshCw } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { usersApi } from '../api/endpoints';
import type { User } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Button, Field } from './ui';

interface PasswordResetModalProps {
  open: boolean;
  target: User | null;
  onClose: () => void;
}

export function PasswordResetModal({ open, target, onClose }: PasswordResetModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [mode, setMode] = useState<'set' | 'reset'>('set');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{ newPassword?: string; confirmPassword?: string }>({});
  const [formError, setFormError] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('set');
    setNewPassword('');
    setConfirmPassword('');
    setErrors({});
    setFormError('');
    setTemporaryPassword(null);
    setCopied(false);
  }, [open, target?.id]);

  const mutation = useMutation({
    mutationFn: (payload: { mode: 'set' | 'reset'; newPassword: string | null }) =>
      usersApi.resetPassword(target!.id, payload),
    onSuccess: (result) => {
      if (result.mode === 'reset' && result.temporaryPassword) {
        setTemporaryPassword(result.temporaryPassword);
        setCopied(false);
      } else {
        toast.success(t('密码已修改，该成员旧的登录状态已失效'));
        onClose();
      }
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const validate = (): boolean => {
    if (mode === 'reset') return true;
    const next: typeof errors = {};
    if (!newPassword || newPassword.length < 8 || newPassword.length > 72) {
      next.newPassword = t('密码长度需为 8-72 位。');
    }
    if (confirmPassword !== newPassword) next.confirmPassword = t('两次输入的新密码不一致。');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!target || !validate()) return;
    mutation.mutate({ mode, newPassword: mode === 'set' ? newPassword : null });
  };

  const copyPassword = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
    } catch {
      setFormError(t('浏览器不允许自动复制，请手动选中并复制密码。'));
    }
  };

  const formId = 'password-reset-form';
  const showResult = temporaryPassword !== null;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (mutation.isPending) return;
        onClose();
      }}
      title={t('修改 / 复位密码')}
      description={target ? t('成员：{name}（{username}）', { name: target.name, username: target.username }) : undefined}
      size="sm"
      busy={mutation.isPending}
      footer={
        showResult ? (
          <Button variant="primary" onClick={onClose}>
            {t('我已记录，关闭')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
              {t('取消')}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form={formId}
              loading={mutation.isPending}
              icon={<KeyRound size={15} />}
            >
              {mode === 'set' ? t('修改密码') : t('生成临时密码')}
            </Button>
          </>
        )
      }
    >
      {showResult ? (
        <div className="password-result">
          <div className="password-result-icon">
            <Check size={22} aria-hidden="true" />
          </div>
          <p className="password-result-title">{t('临时密码已生成')}</p>
          <p className="password-result-desc">
            {t('密码仅本次显示，请通过安全渠道告知成员，并提醒其尽快修改。该成员旧的登录状态已失效。')}
          </p>
          <div className="password-result-box">
            <code>{temporaryPassword}</code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyPassword()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? t('已复制') : t('复制密码')}</span>
            </button>
          </div>
          {formError && (
            <p className="inline-error" role="alert">
              {formError}
            </p>
          )}
        </div>
      ) : (
        <form id={formId} className="password-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="reset-mode-tabs" role="group" aria-label={t('密码操作方式')}>
            <button
              type="button"
              className={`reset-mode-tab ${mode === 'set' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('set');
                setFormError('');
              }}
              aria-pressed={mode === 'set'}
            >
              <KeyRound size={15} aria-hidden="true" />
              <span className="reset-mode-title">{t('指定新密码')}</span>
              <span className="reset-mode-desc">{t('由管理员设置一个 8-72 位的新密码')}</span>
            </button>
            <button
              type="button"
              className={`reset-mode-tab ${mode === 'reset' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('reset');
                setFormError('');
              }}
              aria-pressed={mode === 'reset'}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span className="reset-mode-title">{t('复位为临时密码')}</span>
              <span className="reset-mode-desc">{t('系统自动生成随机强密码并仅显示一次')}</span>
            </button>
          </div>

          {mode === 'set' ? (
            <>
              <Field label={t('新密码')} required error={errors.newPassword} hint={t('长度 8-72 位；修改后该成员旧的登录状态立即失效。')}>
                <input
                  className="input"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  placeholder={t('请输入 8-72 位新密码')}
                  maxLength={72}
                  autoFocus
                />
              </Field>
              <Field label={t('确认新密码')} required error={errors.confirmPassword}>
                <input
                  className="input"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  placeholder={t('请再次输入新密码')}
                  maxLength={72}
                />
              </Field>
            </>
          ) : (
            <p className="reset-mode-note">
              {t('系统会生成 12 位随机临时密码（包含大小写字母与数字），适用于成员忘记密码或账号需要快速恢复的场景。密码只在生成后显示一次。')}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}
