import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { resolveRoleLevel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

export function FullPageLoading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="auth-loading" role="status">
      <span className="auth-loading-mark">
        <LoaderCircle className="spin" size={22} aria-hidden="true" />
      </span>
      <span>{label ?? t('正在进入系统…')}</span>
    </div>
  );
}

export function ProtectedRoute({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (adminOnly && resolveRoleLevel(user) !== 'admin') return <Navigate to="/board" replace />;
  return <>{children}</>;
}
