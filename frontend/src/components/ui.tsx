import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight, Circle, LoaderCircle, Play, RefreshCw } from 'lucide-react';
import type { TaskStatus } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { statusLabel } from '../lib/taskFlow';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} btn-${size} ${className}`.trim()}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : icon}
      {children !== undefined && children !== null && <span>{children}</span>}
    </button>
  );
}

const AVATAR_TONES = 6;

export function Avatar({
  name,
  id,
  size = 'md',
}: {
  name: string;
  id?: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const initial = name.trim().slice(0, 1) || '?';
  const tone = id !== undefined ? Math.abs(id) % AVATAR_TONES : 0;
  return (
    <span className={`avatar avatar-${size} avatar-tone-${tone}`} aria-hidden="true">
      {initial}
    </span>
  );
}

const STATUS_ICON: Record<TaskStatus, ReactNode> = {
  todo: <Circle size={11} strokeWidth={2.8} aria-hidden="true" />,
  in_progress: <Play size={11} strokeWidth={3} aria-hidden="true" />,
  blocked: <AlertTriangle size={12} strokeWidth={2.4} aria-hidden="true" />,
  done: <Check size={12} strokeWidth={3} aria-hidden="true" />,
};

export function StatusBadge({ status, label }: { status: TaskStatus; label?: string }) {
  return (
    <span className={`status-badge status-${status}`}>
      {STATUS_ICON[status]}
      {label ?? statusLabel(status)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        {meta && <div className="page-head-meta">{meta}</div>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </header>
  );
}

export function Field({
  label,
  required,
  error,
  hint,
  children,
  className = '',
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`field ${className}`.trim()}>
      <span className="field-label">
        {label}
        {required && <span className="field-req" aria-hidden="true"> *</span>}
      </span>
      {children}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </label>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`empty-state ${compact ? 'empty-state-compact' : ''}`.trim()}>
      {icon && <div className="empty-icon">{icon}</div>}
      <p className="empty-title">{title}</p>
      {description && <p className="empty-desc">{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function LoadingPane({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="loading-pane" role="status">
      <LoaderCircle className="spin" size={22} aria-hidden="true" />
      <span>{label ?? t('正在加载…')}</span>
    </div>
  );
}

export function ErrorPane({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="error-pane" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div className="error-pane-text">
        <p className="error-pane-title">{t('内容没有加载成功')}</p>
        <p className="error-pane-desc">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={onRetry}>
          {t('重试')}
        </Button>
      )}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useI18n();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return (
    <div className="pagination">
      <span className="pagination-info">
        {t('共 {total} 条 · 第 {page} / {pages} 页', { total, page, pages: totalPages })}
      </span>
      <div className="pagination-actions">
        <Button
          variant="secondary"
          size="sm"
          icon={<ChevronLeft size={15} />}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label={t('上一页')}
        >
          {t('上一页')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label={t('下一页')}
        >
          {t('下一页')}
          <ChevronRight size={15} />
        </Button>
      </div>
    </div>
  );
}
