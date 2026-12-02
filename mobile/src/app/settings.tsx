import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { useAds } from '@/features/ads/ads-context';
import { useAuth } from '@/features/auth/auth-context';
import { getMyProfile, updateMyDisplayName } from '@/features/profile/api';
import type { MyProfile } from '@/features/profile/types';
import { useTheme } from '@/features/theme/theme-context';

export default function SettingsScreen() {
  const router = useRouter();
  const { deleteAccount, logout, token, updateDisplayName, user } = useAuth();
  const { privacyOptionsRequired, showPrivacyOptions } = useAds();
  const { mode, setMode } = useTheme();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [nicknameVisible, setNicknameVisible] = useState(false);
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const openPrivacyOptions = async () => {
    if (privacyBusy) return;
    setPrivacyBusy(true);
    try { await showPrivacyOptions(); }
    catch { Alert.alert('광고 개인정보 설정', '설정을 열지 못했습니다. 잠시 후 다시 시도해주세요.'); }
    finally { setPrivacyBusy(false); }
  };

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    if (!token || !user) {
      setLoading(false);
      return () => controller.abort();
    }
    setLoading(true);
    getMyProfile(token, controller.signal)
      .then(setProfile)
      .catch((error) => {
        if (!controller.signal.aborted) Alert.alert('불러오기 실패', error instanceof Error ? error.message : '설정을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, user]));

  const openNickname = () => {
    if (!profile?.nicknameChangeAvailable) {
      Alert.alert('닉네임 변경', profile?.nextNicknameChangeAt
        ? `${formatDate(profile.nextNicknameChangeAt)}부터 다시 변경할 수 있습니다.`
        : '닉네임은 30일마다 변경할 수 있습니다.');
      return;
    }
    setNicknameDraft(profile.displayName);
    setNicknameError(null);
    setNicknameVisible(true);
  };

  const saveNickname = async () => {
    if (!token || nicknameSaving) return;
    setNicknameSaving(true);
    setNicknameError(null);
    try {
      const updated = await updateMyDisplayName(nicknameDraft.trim(), token);
      setProfile(updated);
      updateDisplayName(updated.displayName);
      setNicknameVisible(false);
    } catch (error) {
      setNicknameError(error instanceof Error ? error.message : '닉네임을 변경하지 못했습니다.');
    } finally {
      setNicknameSaving(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert('로그아웃', '로그아웃하시겠습니까?', [
      { style: 'cancel', text: '취소' },
      { onPress: () => void logout().then(() => router.replace('/')), text: '로그아웃' },
    ]);
  };

  const confirmDeleteAccount = () => {
    Alert.alert('계정 삭제', '게시글, 댓글, 후기, 북마크, 관심 선수와 저장한 스쿼드가 모두 삭제됩니다.', [
      { style: 'cancel', text: '취소' },
      {
        onPress: () => void deleteAccount()
          .then(() => router.replace('/'))
          .catch((error: unknown) => Alert.alert('삭제 실패', error instanceof Error ? error.message : '계정을 삭제하지 못했습니다.')),
        style: 'destructive',
        text: '계정 삭제',
      },
    ]);
  };

  if (!user) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <Stack.Screen options={{ title: '설정' }} />
        <ScrollView contentContainerStyle={styles.signedOut}>
          <Text style={styles.signedOutTitle}>로그인이 필요합니다</Text>
          <View style={styles.signedOutTheme}>
            <Text style={styles.signedOutThemeLabel}>화면 모드</Text>
            <ThemeModeControl mode={mode} onChange={setMode} />
          </View>
          <Pressable onPress={() => router.replace('/auth')} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>로그인</Text>
          </Pressable>
          <View style={{ alignSelf: 'stretch', marginTop: 20 }}>
            {privacyOptionsRequired && <SettingRow label={privacyBusy ? '광고 개인정보 설정 여는 중…' : '광고 개인정보 설정'} onPress={() => void openPrivacyOptions()} />}
            <SettingRow label="이용약관" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'terms' } })} />
            <SettingRow label="개인정보처리방침" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })} />
            <SettingRow label="커뮤니티 운영정책" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'community' } })} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '설정' }} />
      {loading ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionTitle}>화면</Text>
          <View style={styles.section}>
            <View style={styles.themeRow}>
              <Text style={styles.rowLabel}>화면 모드</Text>
              <ThemeModeControl mode={mode} onChange={setMode} />
            </View>
          </View>

          <Text style={styles.sectionTitle}>계정</Text>
          <View style={styles.section}>
            <SettingRow label="닉네임 변경" onPress={openNickname} value={profile?.displayName ?? user.displayName} />
            {user.email ? <SettingRow label="이메일" value={user.email} /> : null}
          </View>

          <Text style={styles.sectionTitle}>커뮤니티</Text>
          <View style={styles.section}>
            <SettingRow label="차단한 사용자" onPress={() => router.push('/blocked-users')} />
            <SettingRow label="커뮤니티 운영정책" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'community' } })} />
          </View>

          <Text style={styles.sectionTitle}>서비스</Text>
          <View style={styles.section}>
            {privacyOptionsRequired ? <SettingRow label={privacyBusy ? '광고 개인정보 설정 여는 중…' : '광고 개인정보 설정'} onPress={() => void openPrivacyOptions()} /> : null}
            <SettingRow label="이용약관" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'terms' } })} />
            <SettingRow label="개인정보처리방침" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })} />
          </View>

          <View style={styles.accountActions}>
            <Pressable onPress={confirmLogout} style={styles.logoutButton}><Text style={styles.logoutText}>로그아웃</Text></Pressable>
            <Pressable onPress={confirmDeleteAccount} style={styles.deleteButton}><Text style={styles.deleteText}>계정 삭제</Text></Pressable>
          </View>
        </ScrollView>
      )}

      <Modal animationType="fade" onRequestClose={() => setNicknameVisible(false)} transparent visible={nicknameVisible}>
        <KeyboardAvoidingView behavior="padding" style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>닉네임 변경</Text>
            <Text style={styles.modalDescription}>한글, 영문, 숫자, 밑줄 · 2~12자</Text>
            <TextInput
              autoFocus
              editable={!nicknameSaving}
              maxLength={12}
              onChangeText={setNicknameDraft}
              onSubmitEditing={() => void saveNickname()}
              placeholder="닉네임"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={nicknameDraft}
            />
            <Text style={styles.nicknamePolicyNote}>변경 후 30일이 지나야 다시 변경할 수 있습니다.</Text>
            <Text style={styles.nicknamePolicyNote}>비방·혐오·욕설·성적인 표현은 닉네임에 사용할 수 없습니다.</Text>
            {nicknameError ? <Text style={styles.error}>{nicknameError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setNicknameVisible(false)} style={styles.cancelButton}><Text style={styles.cancelText}>취소</Text></Pressable>
              <Pressable disabled={nicknameSaving} onPress={() => void saveNickname()} style={styles.saveButton}>
                {nicknameSaving ? <ActivityIndicator color={colors.accentForeground} size="small" /> : <Text style={styles.saveText}>변경</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function ThemeModeControl({ mode, onChange }: { mode: 'dark' | 'light'; onChange(mode: 'dark' | 'light'): Promise<void> }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.themeControl}>
      {([
        ['dark', '다크'],
        ['light', '라이트'],
      ] as const).map(([value, label]) => (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: mode === value }}
          key={value}
          onPress={() => void onChange(value)}
          style={[styles.themeOption, mode === value && styles.themeOptionActive]}>
          <Text style={[styles.themeOptionText, mode === value && styles.themeOptionTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SettingRow({ label, onPress, value }: { label: string; onPress?(): void; value?: string }) {
  const content = (
    <>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? <Text numberOfLines={1} style={styles.rowValue}>{value}</Text> : null}
        {onPress ? <Text style={styles.chevron}>›</Text> : null}
      </View>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{content}</Pressable>
  ) : <View style={styles.row}>{content}</View>;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  accountActions: { gap: 8, marginTop: 18 },
  cancelButton: { alignItems: 'center', height: 43, justifyContent: 'center', paddingHorizontal: 18 },
  cancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  chevron: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 24, marginLeft: 8 },
  content: { padding: spacing.md, paddingBottom: 34 },
  deleteButton: { alignItems: 'center', height: 42, justifyContent: 'center' },
  deleteText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, textDecorationLine: 'underline' },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 8 },
  input: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 8, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17, height: 50, marginTop: 16, paddingHorizontal: 14 },
  loader: { flex: 1 },
  logoutButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 6, borderWidth: 1, height: 48, justifyContent: 'center' },
  logoutText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 15 },
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(4, 6, 8, 0.76)', flex: 1, justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: colors.surface, borderRadius: 14, padding: 18, width: '100%' },
  modalDescription: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 5 },
  nicknamePolicyNote: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 6 },
  modalTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  pressed: { opacity: 0.58 },
  primaryButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 6, height: 46, justifyContent: 'center', marginTop: 16, paddingHorizontal: 28 },
  primaryButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 13 },
  rowLabel: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  rowRight: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, marginLeft: 14 },
  rowValue: { color: colors.textMuted, flexShrink: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  saveButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 7, height: 43, justifyContent: 'center', minWidth: 78, paddingHorizontal: 18 },
  saveText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  screen: { backgroundColor: colors.background, flex: 1 },
  section: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 8, borderWidth: 1, overflow: 'hidden' },
  sectionTitle: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginBottom: 7, marginLeft: 4, marginTop: 18 },
  signedOut: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', padding: 16 },
  signedOutTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18 },
  signedOutTheme: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 9, borderWidth: 1, marginTop: 18, padding: 13, width: 250 },
  signedOutThemeLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginBottom: 10 },
  themeControl: { backgroundColor: colors.surfaceRaised, borderRadius: 7, flexDirection: 'row', padding: 3 },
  themeOption: { alignItems: 'center', borderRadius: 5, justifyContent: 'center', minHeight: 32, minWidth: 62, paddingHorizontal: 10 },
  themeOptionActive: { backgroundColor: colors.accent },
  themeOptionText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  themeOptionTextActive: { color: colors.accentForeground },
  themeRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 58, paddingHorizontal: 13 },
});
