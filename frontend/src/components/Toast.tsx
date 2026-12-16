import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useI18n } from '../preferences/PreferencesContext';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

let nextToastId = 0;

const ToastContext = createContext<ToastContextValue | null>(null);

const KIND_ICON: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 size={17} aria-hidden="true" />,
  error: <AlertCircle size={17} aria-hidden="true" />,
  info: <Info size={17} aria-hidden="true" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = ++nextToastId;
      setItems((current) => [...current.slice(-2), { id, kind, message }]);
      window.setTimeout(() => remove(id), kind === 'error' ? 5600 : 3800);
    },
    [remove],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
      info: (message) => push('info', message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" role="region" aria-label={t('操作通知')} aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast toast-${item.kind}`} role={item.kind === 'error' ? 'alert' : 'status'}>
            <span className="toast-icon">{KIND_ICON[item.kind]}</span>
            <span className="toast-message">{item.message}</span>
            <button type="button" className="toast-close" onClick={() => remove(item.id)} aria-label={t('关闭通知')}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast 必须在 ToastProvider 内使用');
  return context;
}
