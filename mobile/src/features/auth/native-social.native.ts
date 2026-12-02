import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isSuccessResponse,
} from 'react-native-nitro-google-signin';

import type { NativeSocialCredential } from './native-social';

export async function signInWithNativeGoogle(): Promise<NativeSocialCredential | null> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) throw new Error('Google 로그인 설정이 필요합니다.');

  GoogleOneTapSignIn.configure({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined,
    webClientId,
  });
  await GoogleOneTapSignIn.checkPlayServices(true);
  const response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (isCancelledResponse(response)) return null;
  if (!isSuccessResponse(response)) throw new Error('Google 계정을 확인하지 못했습니다.');

  return {
    displayName: response.data.user.name || undefined,
    idToken: response.data.idToken,
  };
}
