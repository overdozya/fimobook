import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { UserLevelBadge } from '@/components/user-level-badge';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getBlockedCommunityUsers, type BlockedCommunityUser, unblockCommunityUser } from '@/features/community/api';

export default function BlockedUsersScreen() {
  const { token } = useAuth();
  const [users, setUsers] = useState<BlockedCommunityUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    if (!token) {
      setUsers([]);
      setLoading(false);
      return () => controller.abort();
    }
    getBlockedCommunityUsers(token, controller.signal)
      .then(setUsers)
      .catch((error) => {
        if (!controller.signal.aborted) Alert.alert('불러오기 실패', error instanceof Error ? error.message : '차단 목록을 불러오지 못했습니다.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]));

  const unblock = async (user: BlockedCommunityUser) => {
    if (!token || pendingId !== null) return;
    setPendingId(user.userId);
    try {
      await unblockCommunityUser(user.userId, token);
      setUsers((current) => current.filter((entry) => entry.userId !== user.userId));
    } catch (error) {
      Alert.alert('차단 해제 실패', error instanceof Error ? error.message : '잠시 후 다시 시도해주세요.');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      {loading ? (
        <ActivityIndicator color={colors.accent} style={styles.loader} />
      ) : users.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>차단한 사용자가 없습니다</Text>
          <Text style={styles.emptyCopy}>차단을 해제하면 해당 사용자의 게시글과 댓글이 다시 표시됩니다.</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {users.map((user) => (
            <View key={user.userId} style={styles.row}>
              <UserLevelBadge level={user.level} size="small" />
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.name}>{user.displayName}</Text>
                <Text style={styles.level}>Lv.{user.level}</Text>
              </View>
              <Pressable
                disabled={pendingId !== null}
                onPress={() => void unblock(user)}
                style={({ pressed }) => [styles.button, pressed && styles.pressed]}
              >
                <Text style={styles.buttonText}>{pendingId === user.userId ? '처리 중' : '차단 해제'}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  button: { borderColor: colors.border, borderRadius: 8, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 7 },
  buttonText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  copy: { flex: 1, minWidth: 0 },
  empty: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 40 },
  emptyCopy: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 19, marginTop: 7, textAlign: 'center' },
  emptyTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  level: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 2 },
  list: { paddingHorizontal: spacing.md, paddingTop: 10 },
  loader: { flex: 1 },
  name: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  pressed: { opacity: 0.58 },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 64 },
  screen: { backgroundColor: colors.background, flex: 1 },
});
