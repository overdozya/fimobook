export interface NativeSocialCredential {
  displayName?: string;
  idToken: string;
  nonce?: string;
}

export async function signInWithNativeGoogle(): Promise<NativeSocialCredential | null> {
  throw new Error('Google 네이티브 로그인은 Android 또는 iOS 빌드에서 사용할 수 있습니다.');
}
