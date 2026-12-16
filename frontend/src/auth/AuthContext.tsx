import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { tokenStore } from '../api/client';
import { authApi } from '../api/endpoints';
import type { CurrentUser } from '../api/types';

const USER_KEY = 'rdcenter.user';

function readStoredUser(): CurrentUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<CurrentUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(() => (tokenStore.get() ? readStoredUser() : null));
  const [loading, setLoading] = useState<boolean>(() => Boolean(tokenStore.get()));

  useEffect(() => {
    let cancelled = false;

    const handleUnauthorized = () => {
      window.localStorage.removeItem(USER_KEY);
      setUser(null);
      queryClient.clear();
    };
    window.addEventListener('rdcenter:unauthorized', handleUnauthorized);

    if (!tokenStore.get()) {
      setLoading(false);
    } else {
      authApi
        .me()
        .then((me) => {
          if (cancelled) return;
          window.localStorage.setItem(USER_KEY, JSON.stringify(me));
          setUser(me);
        })
        .catch(() => {
          if (cancelled) return;
          tokenStore.clear();
          window.localStorage.removeItem(USER_KEY);
          setUser(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('rdcenter:unauthorized', handleUnauthorized);
    };
  }, [queryClient]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await authApi.login(username, password);
    tokenStore.set(result.token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(result.user));
    setUser(result.user);
    setLoading(false);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    window.localStorage.removeItem(USER_KEY);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(() => ({ user, loading, login, logout }), [user, loading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return context;
}
