import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authService, type AppUser } from '../services/authService';

type Role = 'teacher' | 'student';
interface AuthContextType {
  user: AppUser | null;
  userRole: Role | null;
  loading: boolean;
  needsRole: boolean;
  roleError: string | null;
  chooseRole: (role: Role) => Promise<Role>;
  setUserRole: (role: Role) => void;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [userRole, setUserRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsRole, setNeedsRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const account = useRef<AppUser | null>(null);
  const generation = useRef(0);
  const resolvedUid = useRef<string | null>(null);
  const resolvingUid = useRef<string | null>(null);

  const resolveRole = useCallback(async (current: AppUser) => {
    const ticket = ++generation.current;
    resolvingUid.current = current.id;
    setRoleError(null);
    try {
      const usesGoogle = current.app_metadata?.provider === 'google' ||
        (Array.isArray(current.app_metadata?.providers) && current.app_metadata.providers.includes('google'));
      const state = await authService.getRoleState(current.id, usesGoogle);
      // A late response from an older session must not select a portal for the new account.
      if (ticket !== generation.current || account.current?.id !== current.id) return;
      setUserRole(state.role);
      setNeedsRole(state.needsChoice);
      resolvedUid.current = current.id;
    } catch (e) {
      if (ticket !== generation.current || account.current?.id !== current.id) return;
      setUserRole(null);
      setNeedsRole(false);
      setRoleError(e instanceof Error ? e.message : 'Unable to load your classroom role.');
    } finally {
      if (ticket === generation.current) {
        resolvingUid.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = authService.subscribeToAuthState(current => {
      const changed = account.current?.id !== current?.id;
      account.current = current;
      setUser(current);
      if (!current || changed) {
        generation.current++;
        resolvedUid.current = resolvingUid.current = null;
        setUserRole(null);
        setNeedsRole(false);
        setRoleError(null);
      }
      if (!current) { setLoading(false); return; }
      if (resolvedUid.current === current.id || resolvingUid.current === current.id) return;
      setLoading(true);
      void resolveRole(current);
    });
    return () => {
      generation.current++;
      account.current = null;
      resolvedUid.current = resolvingUid.current = null;
      unsubscribe();
    };
  }, [resolveRole]);

  const chooseRole = async (role: Role) => {
    const uid = account.current?.id;
    if (!uid) throw new Error('Sign in again before choosing your role.');
    const stored = await authService.chooseRole(role);
    if (account.current?.id !== uid) throw new Error('Your signed-in account changed. Try again.');
    generation.current++;
    resolvedUid.current = uid;
    resolvingUid.current = null;
    setUserRole(stored);
    setNeedsRole(false);
    setRoleError(null);
    setLoading(false);
    return stored;
  };

  const refreshAuth = async () => {
    if (account.current) { setLoading(true); await resolveRole(account.current); }
  };

  const logout = async () => {
    await authService.logout();
    generation.current++;
    account.current = null;
    resolvedUid.current = resolvingUid.current = null;
    setUser(null);
    setUserRole(null);
    setNeedsRole(false);
    setRoleError(null);
    setLoading(false);
  };

  return <AuthContext.Provider value={{ user, userRole, loading, needsRole, roleError, chooseRole, setUserRole, refreshAuth, logout }}>
    {children}
  </AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
