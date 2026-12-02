import { requestJson } from '@/services/api';

import type { AuthResponse, AuthUser, LegacyLoginRequest, SocialCodeRequest, SocialTokenRequest } from './types';

export function loginWithLegacy(request: LegacyLoginRequest) {
  return requestJson<AuthResponse>('/api/auth/legacy/login', {
    body: request,
    method: 'POST',
  });
}

export function loginWithSocialCode(request: SocialCodeRequest) {
  return requestJson<AuthResponse>('/api/auth/social/code', {
    body: request,
    method: 'POST',
  });
}

export function loginWithSocialToken(request: SocialTokenRequest) {
  return requestJson<AuthResponse>('/api/auth/social/token', {
    body: request,
    method: 'POST',
  });
}

export function getCurrentUser(token: string) {
  return requestJson<AuthUser>('/api/auth/me', { token });
}

export function refreshSession(refreshToken: string) {
  return requestJson<AuthResponse>('/api/auth/refresh', { body: { refreshToken }, method: 'POST' });
}

export function logoutSession(refreshToken: string) {
  return requestJson<void>('/api/auth/logout', { body: { refreshToken }, method: 'POST' });
}

export function deleteAccount(token: string) {
  return requestJson<void>('/api/auth/me', { method: 'DELETE', token });
}
