import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, post, tokens } from './api';

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  status: string;
  isSuperAdmin: boolean;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
}

interface Session {
  accessToken: string;
  refreshToken: string;
  user: CurrentUser;
}

interface AuthValue {
  user: CurrentUser | null;
  loading: boolean;
  can: (...permissions: string[]) => boolean;
  canAny: (...permissions: string[]) => boolean;
  login: (email: string, password: string) => Promise<void>;
  bootstrap: (token: string, email: string, password: string, fullName?: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!tokens.access()) {
        setLoading(false);
        return;
      }
      try {
        setUser(await get<CurrentUser>('/auth/me'));
      } catch {
        tokens.clear();
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await post<Session>('/auth/login', { email, password });
    tokens.set(session.accessToken, session.refreshToken);
    setUser(session.user);
  }, []);

  const bootstrap = useCallback(async (token: string, email: string, password: string, fullName?: string) => {
    const session = await post<Session>('/auth/bootstrap', { token, email, password, fullName });
    tokens.set(session.accessToken, session.refreshToken);
    setUser(session.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout', { refreshToken: tokens.refresh() ?? '' });
    } finally {
      tokens.clear();
      setUser(null);
    }
  }, []);

  const reload = useCallback(async () => {
    setUser(await get<CurrentUser>('/auth/me'));
  }, []);

  const can = useCallback(
    (...permissions: string[]) => {
      if (!user) return false;
      if (user.permissions.includes('*')) return true;
      return permissions.every((p) => user.permissions.includes(p));
    },
    [user],
  );

  const canAny = useCallback(
    (...permissions: string[]) => {
      if (!user) return false;
      if (user.permissions.includes('*')) return true;
      return permissions.some((p) => user.permissions.includes(p));
    },
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, can, canAny, login, bootstrap, logout, reload }),
    [user, loading, can, canAny, login, bootstrap, logout, reload],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
