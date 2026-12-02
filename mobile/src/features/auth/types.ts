export interface AuthUser {
  userId: number;
  email: string | null;
  displayName: string;
  nicknameChangeRequired: boolean;
}

export interface AuthResponse extends AuthUser {
  refreshToken: string;
  token: string;
}

export interface LegacyLoginRequest {
  email: string;
  password: string;
}

export type SocialProvider = 'APPLE' | 'GOOGLE';

export interface SocialCodeRequest {
  clientId: string;
  code: string;
  codeVerifier: string;
  displayName?: string;
  provider: Exclude<SocialProvider, 'APPLE'>;
  redirectUri: string;
}

export interface SocialTokenRequest {
  displayName?: string;
  idToken: string;
  nonce?: string;
  provider: SocialProvider;
}
