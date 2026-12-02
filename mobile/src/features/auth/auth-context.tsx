import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { squadStorageKey } from '@/features/squad/storage-key';
import { squadCache } from '@/features/squad/squad-storage';

import { registerAuthenticatedSession } from '@/services/api';

import {
  deleteAccount as deleteAccountRequest, getCurrentUser,
  loginWithLegacy as loginWithLegacyRequest, loginWithSocialCode as loginWithSocialCodeRequest,
  loginWithSocialToken as loginWithSocialTokenRequest, logoutSession, refreshSession,
} from './api';
import { createSessionManager } from './session-manager';
import { loadToken, removeToken, saveToken, type StoredSession } from './token-storage';
import type { AuthUser, LegacyLoginRequest, SocialCodeRequest, SocialTokenRequest } from './types';

interface AuthContextValue {
  deleteAccount(): Promise<void>;
  isReady: boolean;
  loginWithLegacy(request: LegacyLoginRequest): Promise<AuthUser>;
  loginWithSocialCode(request: SocialCodeRequest): Promise<AuthUser>;
  loginWithSocialToken(request: SocialTokenRequest): Promise<AuthUser>;
  logout(): Promise<void>;
  updateDisplayName(displayName: string): void;
  token: string | null;
  user: AuthUser | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [manager] = useState(() => createSessionManager({
    load: loadToken, save: saveToken, remove: removeToken,
    currentUser: getCurrentUser, refresh: refreshSession, changed: setSession,
  }));

  useEffect(() => {
    let active = true;
    const unregister = registerAuthenticatedSession(manager);
    void manager.restore().catch(() => undefined).finally(() => { if (active) setIsReady(true); });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void manager.restore().catch(() => undefined);
    });
    return () => { active = false; subscription.remove(); unregister(); };
  }, [manager]);

  const loginWithLegacy = useCallback(async (request: LegacyLoginRequest) => {
    return manager.accept(await loginWithLegacyRequest(request));
  }, [manager]);
  const loginWithSocialCode = useCallback(async (request: SocialCodeRequest) => {
    return manager.accept(await loginWithSocialCodeRequest(request));
  }, [manager]);
  const loginWithSocialToken = useCallback(async (request: SocialTokenRequest) => {
    return manager.accept(await loginWithSocialTokenRequest(request));
  }, [manager]);
  const logout = useCallback(async () => {
    const refreshToken = manager.current()?.refreshToken;
    await manager.clear();
    if (refreshToken) void logoutSession(refreshToken).catch(() => undefined);
  }, [manager]);
  const deleteAccount = useCallback(async () => {
    const token = manager.current()?.token;
    if (!token) return;
    const userId = manager.current()?.user?.userId;
    const generation = manager.generation();
    await deleteAccountRequest(token);
    let cacheCleanupFailed = false;
    if (userId) await squadCache.purge(squadStorageKey(userId)).catch(() => { cacheCleanupFailed = true; });
    await manager.clear(generation);
    if (cacheCleanupFailed) throw new Error('계정은 삭제되었습니다. 기기 저장 정보 정리에 실패했으니 기기 설정에서 엪모북 앱 데이터를 지우거나 앱을 삭제해주세요.');
  }, [manager]);
  const value = useMemo(() => ({
    deleteAccount, isReady, loginWithLegacy, loginWithSocialCode, loginWithSocialToken, logout,
    updateDisplayName: manager.updateDisplayName, token: session?.token ?? null, user: session?.user ?? null,
  }), [deleteAccount, isReady, loginWithLegacy, loginWithSocialCode, loginWithSocialToken, logout, manager, session]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
