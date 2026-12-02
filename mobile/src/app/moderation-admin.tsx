import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { decideModerationItem, getPendingModerationItems, type ModerationItem } from '@/features/community/moderation-api';
import { getMyProfile } from '@/features/profile/api';

const TYPE_LABEL = { POST: '게시글', COMMENT: '댓글', REVIEW: '후기', USER: '사용자' } as const;

export default function ModerationAdminScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingKey, setProcessingKey] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) {
      router.replace('/auth');
      return;
    }
    const profile = await getMyProfile(token, signal);
    if (!profile.admin) {
      Alert.alert('접근 불가', '관리자만 신고함을 확인할 수 있습니다.', [{ text: '확인', onPress: () => router.back() }]);
      return;
    }
    setItems(await getPendingModerationItems(token, signal));
  }, [router, token]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'AbortError') return;
      Alert.alert('불러오기 실패', error instanceof Error ? error.message : '신고함을 불러오지 못했습니다.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [load]));

  const decide = async (item: ModerationItem, decision: 'KEEP' | 'REMOVE') => {
    if (!token || processingKey) return;
    const key = `${item.type}-${item.targetId}`;
    setProcessingKey(key);
    try {
      await decideModerationItem(item, decision, token);
      setItems((current) => current.filter((candidate) => `${candidate.type}-${candidate.targetId}` !== key));
    } catch (error) {
      Alert.alert('처리 실패', error instanceof Error ? error.message : '신고를 처리하지 못했습니다.');
    } finally {
      setProcessingKey(null);
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '신고 관리' }} />
      {loading ? (
        <View style={styles.state}><ActivityIndicator color={colors.accent} /><Text style={styles.stateText}>신고를 불러오는 중입니다.</Text></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/service-requests-admin')} style={styles.inboxLink}>
            <Text style={styles.inboxLinkText}>개인정보 문의·계정 삭제 요청 관리 ›</Text>
          </Pressable>
          <Text style={styles.count}>처리 대기 {items.length}건</Text>
          {items.map((item) => {
            const key = `${item.type}-${item.targetId}`;
            const busy = processingKey === key;
            return (
              <View key={key} style={styles.item}>
                <View style={styles.itemHeader}>
                  <Text style={styles.type}>[{TYPE_LABEL[item.type]}]</Text>
                  <Text numberOfLines={1} style={styles.author}>{item.authorName}</Text>
                  <Text style={styles.reportCount}>신고 {item.reportCount}</Text>
                </View>
                <Text numberOfLines={3} style={styles.preview}>{item.preview}</Text>
                <Text style={styles.reason}>사유 {item.reason}</Text>
                {item.details ? <Text selectable style={styles.preview}>추가 설명: {item.details}</Text> : null}
                <View style={styles.actions}>
                  <Pressable disabled={busy} onPress={() => void decide(item, 'KEEP')} style={styles.keepButton}>
                    <Text style={styles.keepText}>유지</Text>
                  </Pressable>
                  <Pressable disabled={busy} onPress={() => void decide(item, 'REMOVE')} style={styles.removeButton}>
                    <Text style={styles.removeText}>{item.type === 'USER' ? '7일 정지' : '삭제'}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
          {items.length === 0 && <Text style={styles.empty}>처리할 신고가 없습니다.</Text>}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  state: { alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center' },
  stateText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  content: { gap: 10, padding: spacing.md, paddingBottom: 36 },
  inboxLink: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 8, borderWidth: 1, justifyContent: 'center', minHeight: 48, paddingHorizontal: 12 },
  inboxLinkText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  count: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  item: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 10, borderWidth: 1, padding: 12 },
  itemHeader: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  type: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  author: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  reportCount: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  preview: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 20, marginTop: 10 },
  reason: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 7 },
  actions: { flexDirection: 'row', gap: 7, marginTop: 11 },
  keepButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 6, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 38 },
  keepText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  removeButton: { alignItems: 'center', backgroundColor: 'rgba(255,107,107,0.12)', borderColor: colors.danger, borderRadius: 6, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 38 },
  removeText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, paddingVertical: 40, textAlign: 'center' },
});
