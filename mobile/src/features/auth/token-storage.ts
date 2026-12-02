import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AuthUser } from './types';

const TOKEN_KEY = 'fimobook.auth.session';

export interface StoredSession {
  refreshToken: string;
  token: string;
  user?: AuthUser;
}

export async function loadToken() {
  const value = Platform.OS === 'web'
    ? globalThis.localStorage?.getItem(TOKEN_KEY) ?? null
    : await SecureStore.getItemAsync(TOKEN_KEY);
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null || !('token' in parsed) || !('refreshToken' in parsed)
      || typeof parsed.token !== 'string' || !parsed.token || parsed.token.length > 8192
      || typeof parsed.refreshToken !== 'string' || !parsed.refreshToken || parsed.refreshToken.length > 8192) return null;
    const session: StoredSession = { token: parsed.token, refreshToken: parsed.refreshToken };
    if ('user' in parsed && typeof parsed.user === 'object' && parsed.user !== null
      && 'userId' in parsed.user && typeof parsed.user.userId === 'number' && Number.isSafeInteger(parsed.user.userId) && parsed.user.userId > 0
      && 'displayName' in parsed.user && typeof parsed.user.displayName === 'string'
      && 'nicknameChangeRequired' in parsed.user && typeof parsed.user.nicknameChangeRequired === 'boolean') {
      const user = parsed.user as AuthUser;
      session.user = { userId: user.userId, displayName: user.displayName,
        email: typeof user.email === 'string' ? user.email : null, nicknameChangeRequired: user.nicknameChangeRequired };
    }
    return session;
  } catch { return null; }
}

export async function saveToken(session: StoredSession) {
  const value = JSON.stringify(session);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(TOKEN_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function removeToken() {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
