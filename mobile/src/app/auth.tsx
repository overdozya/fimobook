import * as AuthSession from 'expo-auth-session';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { colors, spacing } from '@/constants/theme';
import { CommunityPostRow } from '@/components/community-post-row';
import { PlayerListRow } from '@/components/player-list-row';
import { UserLevelBadge } from '@/components/user-level-badge';
import { useAuth } from '@/features/auth/auth-context';
import { signInWithNativeGoogle } from '@/features/auth/native-social';
import { getFavoritePlayers, getMyBookmarks, getMyPosts, getMyProfile, getMyReviews, updateMyDisplayName } from '@/features/profile/api';
import type { BookmarkedPost, FavoritePlayer, MyPost, MyProfile, MyReview } from '@/features/profile/types';
import { loadServerSquads } from '@/features/squad/api';
import { getFormationById } from '@/features/squad/formations';
import { useSquad } from '@/features/squad/squad-context';
import type { SavedSquad } from '@/features/squad/types';
import { resolveApiResourceUrl, toUserMessage } from '@/services/api';

const FAVORITES_BACKGROUND = resolveApiResourceUrl(
  '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/screenshot.jpg',
);

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};
WebBrowser.maybeCompleteAuthSession();

function platformGoogleClientId() {
  const platformClientId = Platform.select({
    android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });
  return platformClientId?.trim() || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';
}

export default function AuthScreen() {
  const { user } = useAuth();
  return <AccountScreen key={user?.userId ?? 'guest'} />;
}

function AccountScreen() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const router = useRouter();
  const { loginWithLegacy, loginWithSocialCode, loginWithSocialToken, token,
    updateDisplayName, user } = useAuth();
  const { setSquadVisibility } = useSquad();
  const [error, setError] = useState<string | null>(null);
  const [legacyEmail, setLegacyEmail] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [myPosts, setMyPosts] = useState<MyPost[]>([]);
  const [myReviews, setMyReviews] = useState<MyReview[]>([]);
  const [favoritePlayers, setFavoritePlayers] = useState<FavoritePlayer[]>([]);
  const [bookmarkedPosts, setBookmarkedPosts] = useState<BookmarkedPost[]>([]);
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>([]);
  const [profileTab, setProfileTab] = useState<'posts' | 'reviews' | 'squads' | 'favorites' | 'bookmarks'>('posts');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [visibilitySaving, setVisibilitySaving] = useState<number | null>(null);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [nicknameEditorVisible, setNicknameEditorVisible] = useState(false);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const googleClientId = platformGoogleClientId();
  const redirectUri = process.env.EXPO_PUBLIC_AUTH_REDIRECT_URI?.trim()
    || AuthSession.makeRedirectUri({ path: 'auth', scheme: 'fimobook' });
  const [googleRequest, , promptGoogle] = AuthSession.useAuthRequest({
    clientId: googleClientId || 'google-not-configured',
    redirectUri,
    responseType: AuthSession.ResponseType.Code,
    scopes: ['openid', 'profile'],
    usePKCE: true,
  }, GOOGLE_DISCOVERY);
  useFocusEffect(useCallback(() => {
    if (!token || !user) return;
    const controller = new AbortController();
    setProfileLoading(true);
    setProfileError(null);
    Promise.all([
      getMyProfile(token, controller.signal),
      getMyPosts(token, 30, controller.signal),
      getMyReviews(token, 30, controller.signal),
      getFavoritePlayers(token, controller.signal),
      getMyBookmarks(token, 30, controller.signal),
      loadServerSquads(token, controller.signal),
    ]).then(([loadedProfile, loadedPosts, loadedReviews, loadedFavorites, loadedBookmarks, loadedSquads]) => {
      if (controller.signal.aborted) return;
      setProfile(loadedProfile);
      if (loadedProfile.nicknameChangeRequired) {
        setNicknameDraft(loadedProfile.displayName);
        setNicknameEditorVisible(true);
      }
      setMyPosts(loadedPosts);
      setMyReviews(loadedReviews);
      setFavoritePlayers(loadedFavorites);
      setBookmarkedPosts(loadedBookmarks);
      setSavedSquads(loadedSquads);
    }).catch((requestError: unknown) => {
      if (controller.signal.aborted) return;
      setProfileError(requestError instanceof Error ? requestError.message : '내 정보를 불러오지 못했습니다.');
    }).finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    return () => controller.abort();
  }, [token, user]));

  const webGoogleLogin = async () => {
    if (!googleClientId) {
      setError('Google 로그인 설정이 필요합니다.');
      return;
    }
    if (!googleRequest?.codeVerifier) {
      setError('로그인 준비가 끝나지 않았습니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await promptGoogle();
      if (result.type !== 'success' || !result.params.code) return;
      const signedIn = await loginWithSocialCode({
        clientId: googleClientId,
        code: result.params.code,
        codeVerifier: googleRequest.codeVerifier,
        provider: 'GOOGLE',
        redirectUri,
      });
      if (!signedIn.nicknameChangeRequired) router.back();
    } catch (requestError) {
      setError(toUserMessage(requestError, 'Google 로그인을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.'));
    } finally {
      setSubmitting(false);
    }
  };

  const googleLogin = async () => {
    if (Platform.OS === 'web') {
      await webGoogleLogin();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const credential = await signInWithNativeGoogle();
      if (!credential) return;
      const signedIn = await loginWithSocialToken({
        displayName: credential.displayName,
        idToken: credential.idToken,
        nonce: credential.nonce,
        provider: 'GOOGLE',
      });
      if (!signedIn.nicknameChangeRequired) router.back();
    } catch (requestError) {
      const message = toUserMessage(requestError, 'Google 로그인을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.');
      setError(message);
      Alert.alert('로그인 실패', message);
    } finally {
      setSubmitting(false);
    }
  };

  const legacyLogin = async () => {
    if (!legacyEmail.trim() || !legacyPassword) {
      setError('이메일과 비밀번호를 입력해주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const signedIn = await loginWithLegacy({ email: legacyEmail.trim(), password: legacyPassword });
      if (!signedIn.nicknameChangeRequired) router.back();
    } catch (requestError) {
      setError(toUserMessage(requestError, '로그인에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleSquadVisibility = async (squad: SavedSquad) => {
    if (!token || visibilitySaving !== null) return;
    const visibility = squad.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    setVisibilitySaving(squad.slotNumber);
    try {
      await setSquadVisibility(visibility, squad.slotNumber);
      if (!mounted.current) return;
      setSavedSquads((current) => current.map((item) => item.slotNumber === squad.slotNumber ? { ...item, visibility } : item));
    } catch (requestError) {
      if (!mounted.current) return;
      Alert.alert('공개 설정 변경 실패', toUserMessage(requestError, '서버에서 공개 설정을 변경하지 못했습니다. 연결을 확인하고 다시 시도해주세요.'));
    } finally { if (mounted.current) setVisibilitySaving(null); }
  };

  const saveNickname = async () => {
    if (!token) return;
    setNicknameSaving(true);
    setNicknameError(null);
    try {
      const updated = await updateMyDisplayName(nicknameDraft.trim(), token);
      if (!mounted.current) return;
      setProfile(updated);
      updateDisplayName(updated.displayName);
      setNicknameEditorVisible(false);
    } catch (requestError) {
      if (!mounted.current) return;
      setNicknameError(requestError instanceof Error ? requestError.message : '닉네임을 변경하지 못했습니다.');
    } finally {
      if (mounted.current) setNicknameSaving(false);
    }
  };

  if (user) {
    const progress = profile ? Math.min(100, Math.max(0, profile.levelExperience / profile.nextLevelExperience * 100)) : 0;
    return (
      <SafeAreaView edges={['bottom']} style={styles.profileScreen}>
        <Stack.Screen options={{
          headerRight: () => (
            <Pressable hitSlop={10} onPress={() => router.push('/settings')}>
              <Text style={styles.settingsLink}>설정</Text>
            </Pressable>
          ),
          title: '내 정보',
        }} />
        <ScrollView contentContainerStyle={styles.profileContent} showsVerticalScrollIndicator={false}>
          <View style={styles.profileCard}>
            <View style={styles.levelBadge}><UserLevelBadge level={profile?.level ?? 1} size="medium" /></View>
            <View style={styles.profileIdentity}>
              <Text style={styles.profileName}>{user.displayName}</Text>
              {user.email && <Text style={styles.profileEmail}>{user.email}</Text>}
            </View>
            <View style={styles.levelCopy}>
              <Text style={styles.levelExperience}>{profile?.levelExperience ?? 0} / {profile?.nextLevelExperience ?? 100} XP</Text>
              <Text style={styles.totalExperience}>누적 {profile?.experience ?? 0} XP</Text>
            </View>
            <View style={styles.levelTrack}>
              <View style={[styles.levelFill, { width: `${progress}%` }]} />
            </View>
            {profile && (
              <View style={styles.activityStats}>
                <View style={styles.activityStat}><Text style={styles.activityValue}>{profile.postCount}</Text><Text style={styles.activityLabel}>게시글</Text></View>
                <View style={styles.activityStat}><Text style={styles.activityValue}>{profile.reviewCount}</Text><Text style={styles.activityLabel}>후기</Text></View>
                <View style={styles.activityStat}><Text style={styles.activityValue}>{profile.receivedLikes}</Text><Text style={styles.activityLabel}>받은 공감</Text></View>
              </View>
            )}
          </View>

          <View style={styles.profileTabs}>
            <Pressable onPress={() => setProfileTab('posts')} style={[styles.profileTab, profileTab === 'posts' && styles.profileTabActive]}>
              <Text style={[styles.profileTabText, profileTab === 'posts' && styles.profileTabTextActive]}>게시글</Text>
            </Pressable>
            <Pressable onPress={() => setProfileTab('reviews')} style={[styles.profileTab, profileTab === 'reviews' && styles.profileTabActive]}>
              <Text style={[styles.profileTabText, profileTab === 'reviews' && styles.profileTabTextActive]}>후기</Text>
            </Pressable>
            <Pressable onPress={() => setProfileTab('squads')} style={[styles.profileTab, profileTab === 'squads' && styles.profileTabActive]}>
              <Text style={[styles.profileTabText, profileTab === 'squads' && styles.profileTabTextActive]}>스쿼드</Text>
            </Pressable>
            <Pressable onPress={() => setProfileTab('favorites')} style={[styles.profileTab, profileTab === 'favorites' && styles.profileTabActive]}>
              <Text style={[styles.profileTabText, profileTab === 'favorites' && styles.profileTabTextActive]}>관심선수</Text>
            </Pressable>
            <Pressable onPress={() => setProfileTab('bookmarks')} style={[styles.profileTab, profileTab === 'bookmarks' && styles.profileTabActive]}>
              <Text style={[styles.profileTabText, profileTab === 'bookmarks' && styles.profileTabTextActive]}>북마크</Text>
            </Pressable>
          </View>

          {profileLoading ? <ActivityIndicator color={colors.accent} style={styles.profileLoader} /> : profileError ? (
            <Text style={styles.profileState}>{profileError}</Text>
          ) : profileTab === 'posts' ? (
            <View style={styles.profileList}>
              {myPosts.map((post) => (
                <CommunityPostRow key={post.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(post.id) } })} post={post} />
              ))}
              {myPosts.length === 0 && <Text style={styles.profileState}>작성한 게시글이 없습니다.</Text>}
            </View>
          ) : profileTab === 'reviews' ? (
            <View style={styles.profileList}>
              {myReviews.map((review) => (
                <Pressable
                  key={review.id}
                  onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(review.cid) } })}
                  style={({ pressed }) => [styles.myReviewRow, pressed && styles.pressed]}>
                  <View style={styles.myReviewHeading}>
                    <Text style={styles.myReviewCard}>{review.position} {review.ovr}</Text>
                    <Text numberOfLines={1} style={styles.myReviewName}>{review.playerName}</Text>
                    <Text style={styles.myReviewRating}>★ {review.rating}</Text>
                  </View>
                  <Text numberOfLines={1} style={styles.myReviewText}>{review.content}</Text>
                </Pressable>
              ))}
              {myReviews.length === 0 && <Text style={styles.profileState}>작성한 선수후기가 없습니다.</Text>}
            </View>
          ) : profileTab === 'squads' ? (
            <View style={styles.savedSquadList}>
              <View style={styles.savedSquadListHeading}>
                <Text style={styles.savedSquadListTitle}>내 스쿼드</Text>
                <Text style={styles.savedSquadListCount}>{savedSquads.length} / 4</Text>
              </View>
              {savedSquads.map((squad) => (
                <View key={squad.slotNumber} style={styles.savedSquadRow}>
                  <View style={styles.savedSquadNumber}><Text style={styles.savedSquadNumberText}>{squad.slotNumber}</Text></View>
                  <View style={styles.savedSquadCopy}>
                    <Text numberOfLines={1} style={styles.savedSquadName}>{squad.name}</Text>
                    <Text style={styles.savedSquadMeta}>{getFormationById(squad.formationId).label} · {squad.entries.length}/11</Text>
                  </View>
                  <Pressable
                    disabled={visibilitySaving !== null}
                    accessibilityLabel={`${squad.name} ${squad.visibility === 'PUBLIC' ? '비공개로 변경' : '공개로 변경'}`}
                    accessibilityState={{ disabled: visibilitySaving !== null, busy: visibilitySaving === squad.slotNumber }}
                    onPress={() => void toggleSquadVisibility(squad)}
                    style={[styles.visibilityButton, squad.visibility === 'PUBLIC' && styles.visibilityButtonPublic]}>
                    <Text style={[styles.visibilityButtonText, squad.visibility === 'PUBLIC' && styles.visibilityButtonTextPublic]}>
                      {visibilitySaving === squad.slotNumber ? '저장 중…' : squad.visibility === 'PUBLIC' ? '공개' : '비공개'}
                    </Text>
                  </Pressable>
                </View>
              ))}
              {savedSquads.length === 0 && <Text style={styles.profileState}>등록된 스쿼드가 없습니다.</Text>}
              <Text style={styles.visibilityHint}>새 스쿼드는 공개 상태로 시작합니다.</Text>
            </View>
          ) : profileTab === 'favorites' ? (
            <View style={styles.favoriteStage}>
              {FAVORITES_BACKGROUND && (
                <Image
                  accessibilityIgnoresInvertColors
                  cachePolicy="memory-disk"
                  contentFit="cover"
                  contentPosition="top"
                  source={{ uri: FAVORITES_BACKGROUND }}
                  style={StyleSheet.absoluteFill}
                />
              )}
              <View style={styles.favoriteBackdrop} />
              <View style={styles.favoriteHeader}>
                <Text style={styles.favoriteTitle}>관심 선수</Text>
                <Text style={styles.favoriteCount}>{favoritePlayers.length} / 30</Text>
              </View>
              {favoritePlayers.length > 0 ? (
                <View style={styles.favoriteList}>
                  {favoritePlayers.map((player) => (
                    <PlayerListRow
                      key={player.cid}
                      onPress={() => router.push({
                        pathname: '/player/[cid]',
                        params: { cid: String(player.cid), evolutionLevel: String(player.priceLevel) },
                      })}
                      player={player}
                    />
                  ))}
                </View>
              ) : (
                <Text style={styles.favoriteEmpty}>관심 선수로 등록한 카드가 없습니다.</Text>
              )}
            </View>
          ) : (
            <View style={styles.profileList}>
              {bookmarkedPosts.map((post) => (
                <CommunityPostRow key={post.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(post.id) } })} post={post} />
              ))}
              {bookmarkedPosts.length === 0 && <Text style={styles.profileState}>북마크한 게시글이 없습니다.</Text>}
            </View>
          )}
        </ScrollView>
        <Modal
          animationType="fade"
          onRequestClose={() => {
            if (!profile?.nicknameChangeRequired) setNicknameEditorVisible(false);
          }}
          transparent
          visible={nicknameEditorVisible}
        >
          <KeyboardAvoidingView behavior="padding" style={styles.nicknameBackdrop}>
            <View style={styles.nicknameSheet}>
              <Text style={styles.nicknameTitle}>{profile?.nicknameChangeRequired ? '닉네임을 정해주세요' : '닉네임 변경'}</Text>
              <Text style={styles.nicknameDescription}>한글, 영문, 숫자, 밑줄 · 2~12자</Text>
              <TextInput
                autoFocus
                editable={!nicknameSaving}
                maxLength={12}
                onChangeText={setNicknameDraft}
                onSubmitEditing={() => void saveNickname()}
                placeholder="닉네임"
                placeholderTextColor={colors.textMuted}
                style={styles.nicknameInput}
                value={nicknameDraft}
              />
              <Text style={styles.nicknamePolicyNote}>설정한 닉네임은 30일마다 변경할 수 있습니다.</Text>
              <Text style={styles.nicknamePolicyNote}>비방·혐오·욕설·성적인 표현은 닉네임에 사용할 수 없습니다.</Text>
              {nicknameError ? <Text style={styles.nicknameError}>{nicknameError}</Text> : null}
              <View style={styles.nicknameActions}>
                {!profile?.nicknameChangeRequired && (
                  <Pressable onPress={() => setNicknameEditorVisible(false)} style={styles.nicknameCancel}>
                    <Text style={styles.nicknameCancelText}>취소</Text>
                  </Pressable>
                )}
                <Pressable disabled={nicknameSaving} onPress={() => void saveNickname()} style={styles.nicknameSave}>
                  {nicknameSaving ? <ActivityIndicator color={colors.accentForeground} size="small" /> : <Text style={styles.nicknameSaveText}>확인</Text>}
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '로그인' }} />
      <ScrollView contentContainerStyle={styles.loginContent} keyboardShouldPersistTaps="handled">
        <View style={styles.loginHeading}>
          <Text style={styles.title}>엪모북</Text>
          <Text style={styles.description}>로그인하고 스쿼드와 활동 내역을 저장하세요.</Text>
        </View>
        <View style={styles.socialButtons}>
          <Pressable disabled={submitting} onPress={() => void googleLogin()} style={[styles.socialButton, styles.googleButton]}>
            <Image
              accessibilityIgnoresInvertColors
              contentFit="contain"
              source={require('../../assets/images/social/google-g-logo.png')}
              style={styles.googleMark}
            />
            <Text style={styles.socialButtonText}>Google로 계속하기</Text>
          </Pressable>
        </View>
        {Platform.OS === 'web' && process.env.EXPO_PUBLIC_LEGACY_LOGIN_ENABLED === 'true' && (
          <View style={styles.legacyLoginArea}>
            <Text style={styles.legacyLoginTitle}>기존 테스트 계정</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              editable={!submitting}
              keyboardType="email-address"
              onChangeText={setLegacyEmail}
              onSubmitEditing={() => void legacyLogin()}
              placeholder="이메일"
              placeholderTextColor={colors.textMuted}
              style={styles.legacyInput}
              value={legacyEmail}
            />
            <TextInput
              autoCapitalize="none"
              autoComplete="current-password"
              editable={!submitting}
              onChangeText={setLegacyPassword}
              onSubmitEditing={() => void legacyLogin()}
              placeholder="비밀번호"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              style={styles.legacyInput}
              value={legacyPassword}
            />
            <Pressable
              disabled={submitting}
              onPress={() => void legacyLogin()}
              style={({ pressed }) => [styles.legacyLoginButton, pressed && styles.pressed]}
            >
              <Text style={styles.legacyLoginButtonText}>로그인</Text>
            </Pressable>
          </View>
        )}
        {error && <Text style={styles.error}>{error}</Text>}
        {submitting && <ActivityIndicator color={colors.accent} style={styles.loginLoader} />}
        <View style={styles.legalArea}>
          <Text style={styles.legalCopy}>계속하면 엪모북 정책에 동의하게 됩니다.</Text>
          <View style={styles.legalLinks}>
            <Pressable onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'terms' } })}>
              <Text style={styles.legalLink}>이용약관</Text>
            </Pressable>
            <Text style={styles.legalDivider}>·</Text>
            <Pressable onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })}>
              <Text style={styles.legalLink}>개인정보처리방침</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  profileScreen: { backgroundColor: colors.background, flex: 1 },
  profileContent: { gap: 14, padding: spacing.md, paddingBottom: 30 },
  profileCard: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 10, borderWidth: 1, padding: 14 },
  levelBadge: { alignItems: 'center', height: 58, justifyContent: 'center', left: 10, position: 'absolute', top: 8, width: 58 },
  profileIdentity: { minHeight: 48, paddingLeft: 66 },
  profileName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  settingsLink: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  profileEmail: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  levelCopy: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 15 },
  levelExperience: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  totalExperience: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  levelTrack: { backgroundColor: colors.surfaceRaised, height: 7, marginTop: 7, overflow: 'hidden' },
  levelFill: { backgroundColor: colors.accent, height: '100%' },
  activityStats: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', marginTop: 14, paddingTop: 12 },
  activityStat: { alignItems: 'center', flex: 1 },
  activityValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  activityLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 3 },
  profileTabs: { borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row' },
  profileTab: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 3, flex: 1, justifyContent: 'center', minHeight: 48 },
  profileTabActive: { borderBottomColor: colors.accent },
  profileTabText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  profileTabTextActive: { color: colors.text },
  savedSquadList: { borderColor: colors.border, borderWidth: 1 },
  savedSquadListHeading: { alignItems: 'center', backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 42, paddingHorizontal: 12 },
  savedSquadListTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  savedSquadListCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  savedSquadRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 64, paddingHorizontal: 10 },
  savedSquadNumber: { alignItems: 'center', backgroundColor: colors.surfaceRaised, height: 30, justifyContent: 'center', width: 30 },
  savedSquadNumberText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  savedSquadCopy: { flex: 1, minWidth: 0, paddingHorizontal: 10 },
  savedSquadName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  savedSquadMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 3 },
  visibilityButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 3, borderWidth: 1, justifyContent: 'center', minHeight: 31, minWidth: 56, paddingHorizontal: 8 },
  visibilityButtonPublic: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  visibilityButtonText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  visibilityButtonTextPublic: { color: colors.accent },
  visibilityHint: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, lineHeight: 17, padding: 10 },
  profileList: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  profileLoader: { marginVertical: 50 },
  profileState: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingVertical: 28, textAlign: 'center' },
  myReviewRow: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 54, paddingVertical: 7 },
  myReviewHeading: { alignItems: 'center', flexDirection: 'row' },
  myReviewCard: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  myReviewName: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginLeft: 7 },
  myReviewRating: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginLeft: 7 },
  myReviewText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 5 },
  favoriteStage: { borderColor: colors.border, borderWidth: 1, overflow: 'hidden', position: 'relative' },
  favoriteBackdrop: { backgroundColor: 'rgba(8, 12, 17, 0.72)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  favoriteHeader: { alignItems: 'center', backgroundColor: 'rgba(10, 13, 18, 0.76)', borderBottomColor: 'rgba(255,255,255,0.09)', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 39, paddingHorizontal: 12 },
  favoriteTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  favoriteCount: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  favoriteList: { backgroundColor: 'rgba(11, 16, 20, 0.12)' },
  favoriteEmpty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingVertical: 40, textAlign: 'center' },
  pressed: { opacity: 0.55 },
  loginContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  loginHeading: { marginBottom: 34 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 32 },
  description: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 15, marginTop: 9 },
  socialButtons: { gap: 10 },
  socialButton: { alignItems: 'center', borderRadius: 4, flexDirection: 'row', height: 50, justifyContent: 'center', position: 'relative' },
  googleButton: { backgroundColor: '#FFFFFF', borderColor: '#DADCE0', borderWidth: 1 },
  googleMark: { height: 20, left: 16, position: 'absolute', width: 20 },
  socialButtonText: { color: '#1F1F1F', fontFamily: 'NotoSansKR-Medium', fontSize: 14, lineHeight: 20 },
  legacyLoginArea: { borderTopColor: colors.border, borderTopWidth: 1, gap: 8, marginTop: 20, paddingTop: 16 },
  legacyLoginTitle: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  legacyInput: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 4, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, height: 44, paddingHorizontal: 12 },
  legacyLoginButton: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 4, borderWidth: 1, height: 44, justifyContent: 'center' },
  legacyLoginButtonText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 19, marginTop: 14, textAlign: 'center' },
  loginLoader: { marginTop: 14 },
  legalArea: { alignItems: 'center', marginTop: 22 },
  legalCopy: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, lineHeight: 17, textAlign: 'center' },
  legalLinks: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 4 },
  legalLink: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, textDecorationLine: 'underline' },
  legalDivider: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  nicknameBackdrop: { alignItems: 'center', backgroundColor: 'rgba(4, 6, 8, 0.76)', flex: 1, justifyContent: 'center', padding: 22 },
  nicknameSheet: { backgroundColor: colors.surface, borderRadius: 18, padding: 18, width: '100%' },
  nicknameTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  nicknameDescription: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 5 },
  nicknameInput: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 12, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17, height: 50, marginTop: 16, paddingHorizontal: 14 },
  nicknamePolicyNote: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 6 },
  nicknameError: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 8 },
  nicknameActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 15 },
  nicknameCancel: { alignItems: 'center', borderRadius: 11, justifyContent: 'center', minHeight: 43, paddingHorizontal: 18 },
  nicknameCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  nicknameSave: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 11, justifyContent: 'center', minHeight: 43, minWidth: 82, paddingHorizontal: 18 },
  nicknameSaveText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
