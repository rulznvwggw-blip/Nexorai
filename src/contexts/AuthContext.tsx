import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  emailVerified: boolean;
  balanceIdr: number;
  createdAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  authReady: boolean;
  adminProvisioned: boolean;
  isAdmin: boolean;
  refreshUser: () => Promise<void>;
  login: (params: { email: string; password: string; rememberMe?: boolean }) => Promise<AuthUser>;
  register: (params: { email: string; password: string; displayName: string }) => Promise<{ user: AuthUser; emailNotice: string | null }>;
  bootstrapAdmin: (params: { email: string; password: string; displayName: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminProvisioned, setAdminProvisioned] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const [meRes, bootRes] = await Promise.all([
        fetch('/api/auth/me', { credentials: 'include' }),
        fetch('/api/auth/bootstrap-status', { credentials: 'include' }),
      ]);
      if (meRes.ok) {
        const data = (await meRes.json()) as { user: AuthUser };
        setUser(data.user);
      } else {
        setUser(null);
      }
      if (bootRes.ok) {
        const b = (await bootRes.json()) as { adminProvisioned: boolean };
        setAdminProvisioned(Boolean(b.adminProvisioned));
      }
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (params: { email: string; password: string; rememberMe?: boolean }) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'Login failed.');
    setUser(data.user);
    return data.user as AuthUser;
  }, []);

  const register = useCallback(async (params: { email: string; password: string; displayName: string }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'Registration failed.');
    setUser(data.user);
    return { user: data.user as AuthUser, emailNotice: (data.emailNotice as string | null) ?? null };
  }, []);

  const bootstrapAdmin = useCallback(async (params: { email: string; password: string; displayName: string }) => {
    const res = await fetch('/api/auth/bootstrap-admin', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'Admin setup failed.');
    setUser(data.user);
    setAdminProvisioned(true);
    return data.user as AuthUser;
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'nexora-web' },
    }).catch(() => undefined);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        adminProvisioned,
        isAdmin: user?.role === 'admin',
        refreshUser,
        login,
        register,
        bootstrapAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
