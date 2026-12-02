import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmationDialog } from '@/components/confirmation-dialog';
import { CommunityPostRow } from '@/components/community-post-row';
import { UserLevelBadge } from '@/components/user-level-badge';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { blockCommunityUser, reportCommunityUser } from '@/features/community/api';
import { ReportDialog } from '@/features/community/report-dialog';
import { ApiError } from '@/services/api';
import type { CommunityReportReason } from '@/features/community/types';
import { getPublicProfile } from '@/features/profile/api';
import type { PublicProfile } from '@/features/profile/types';
import { getFormationById } from '@/features/squad/formations';

type ProfileTab = 'posts' | 'reviews' | 'squads';

export default function PublicProfileScreen() {
  const params = useLocalSearchParams<{ userId: string }>();
  const { user } = useAuth();
  const profileUserId = Number(params.userId);
  if (!Number.isSafeInteger(profileUserId) || profileUserId <= 0) return <View style={styles.center}><Text style={styles.state}>사용자를 찾을 수 없습니다.</Text></View>;
  return <PublicProfileContent profileUserId={profileUserId} key={`${profileUserId}:${user?.userId ?? 'anonymous'}`} />;
}

function PublicProfileContent({ profileUserId }: { profileUserId: number }) {
  const router = useRouter();
  const { token, user } = useAuth();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [blockVisible, setBlockVisible] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>('posts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getPublicProfile(profileUserId, controller.signal, token)
      .then((result) => { if (!controller.signal.aborted) setProfile(result); })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        setError(requestError instanceof Error ? requestError.message : '프로필을 불러오지 못했습니다.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [profileUserId, token]);

  const requireLogin = () => {
    if (token) return true;
    router.push('/auth');
    return false;
  };

  const report = () => {
    if (!requireLogin()) return;
    setReportVisible(true);
  };

  const submitReport = async (reason: CommunityReportReason, details: string) => {
    if (!token) throw new ApiError('로그인 후 신고할 수 있습니다.', 401);
    return reportCommunityUser(profileUserId, reason, token, details);
  };

  const block = async () => {
    if (!token || blockBusy) return;
    setBlockBusy(true);
    setBlockError(null);
    try {
      await blockCommunityUser(profileUserId, token);
      setBlockVisible(false);
      router.replace('/community');
    } catch (requestError) {
      setBlockError(requestError instanceof Error ? requestError.message : '차단하지 못했습니다.');
    } finally { setBlockBusy(false); }
  };

  const openMenu = () => setMenuVisible(true);

  if (loading) return <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>;
  if (error || !profile) return <View style={styles.center}><Text style={styles.state}>{error ?? '프로필을 찾을 수 없습니다.'}</Text></View>;

  const isMine = user?.userId === profile.userId;

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{
        headerRight: isMine ? undefined : () => (
          <Pressable accessibilityLabel="프로필 메뉴" hitSlop={12} onPress={openMenu}>
            <Text style={styles.more}>•••</Text>
          </Pressable>
        ),
        title: profile.displayName,
      }} />
      <Modal animationType="fade" onRequestClose={() => setMenuVisible(false)} transparent visible={menuVisible}>
        <Pressable onPress={() => setMenuVisible(false)} style={styles.menuBackdrop}>
          <View style={styles.menuDialog}>
            <Pressable onPress={() => { setMenuVisible(false); report(); }} style={styles.menuRow}><Text style={styles.menuText}>사용자 신고</Text></Pressable>
            <Pressable onPress={() => { setMenuVisible(false); if (requireLogin()) { setBlockError(null); setBlockVisible(true); } }} style={styles.menuRow}><Text style={styles.menuText}>사용자 차단</Text></Pressable>
            <Pressable onPress={() => setMenuVisible(false)} style={styles.menuRow}><Text style={styles.menuText}>취소</Text></Pressable>
          </View>
        </Pressable>
      </Modal>
      <ConfirmationDialog busy={blockBusy} confirmLabel="차단" error={blockError}
        message={`${profile.displayName}님의 게시글, 댓글과 후기를 숨길까요?`}
        onCancel={() => setBlockVisible(false)} onConfirm={() => void block()} title="사용자 차단" visible={blockVisible} />
      <ReportDialog onClose={() => setReportVisible(false)} onSubmit={submitReport} title="사용자 신고" visible={reportVisible} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.identity}>
          <UserLevelBadge level={profile.level} size="medium" />
          <View style={styles.identityCopy}>
            <Text style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.level}>Lv.{profile.level}</Text>
          </View>
        </View>
        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{profile.postCount}</Text><Text style={styles.statLabel}>게시글</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{profile.reviewCount}</Text><Text style={styles.statLabel}>선수후기</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{profile.receivedLikes}</Text><Text style={styles.statLabel}>받은 공감</Text></View>
        </View>

        <View style={styles.tabs}>
          <ProfileTabButton active={tab === 'posts'} label={`게시글 ${profile.posts.length}`} onPress={() => setTab('posts')} />
          <ProfileTabButton active={tab === 'reviews'} label={`선수후기 ${profile.reviews.length}`} onPress={() => setTab('reviews')} />
          <ProfileTabButton active={tab === 'squads'} label={`공개 스쿼드 ${profile.squads.length}`} onPress={() => setTab('squads')} />
        </View>

        {tab === 'posts' ? (
          <View style={styles.list}>
            {profile.posts.map((post) => (
              <CommunityPostRow key={post.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(post.id) } })} post={post} />
            ))}
            {profile.posts.length === 0 && <Empty text="작성한 게시글이 없습니다." />}
          </View>
        ) : tab === 'reviews' ? (
          <View style={styles.list}>
            {profile.reviews.map((review) => (
              <Pressable key={review.id} onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(review.cid) } })} style={({ pressed }) => [styles.reviewRow, pressed && styles.pressed]}>
                <View style={styles.reviewTop}>
                  <Text style={styles.reviewCard}>{review.position} {review.ovr}</Text>
                  <Text numberOfLines={1} style={styles.reviewName}>{review.playerName}</Text>
                  <Text style={styles.reviewRating}>★ {review.rating}</Text>
                </View>
                <Text numberOfLines={2} style={styles.reviewBody}>{review.content}</Text>
                <Text style={styles.reviewReaction}>공감 {review.likes} · 비공감 {review.dislikes}</Text>
              </Pressable>
            ))}
            {profile.reviews.length === 0 && <Empty text="작성한 선수후기가 없습니다." />}
          </View>
        ) : (
          <View style={styles.squadList}>
            {profile.squads.map((squad) => (
              <Pressable
                key={squad.slotNumber}
                onPress={() => router.push({
                  pathname: '/public-squad',
                  params: { slotNumber: String(squad.slotNumber), userId: String(profile.userId) },
                })}
                style={({ pressed }) => [styles.squadCard, pressed && styles.pressed]}>
                <View style={styles.squadHeading}>
                  <View style={styles.squadCopy}>
                    <Text numberOfLines={1} style={styles.squadName}>{squad.name}</Text>
                    <Text style={styles.squadMeta}>{getFormationById(squad.formationId).label} · {squad.entries.length}/11</Text>
                  </View>
                  <Text style={styles.squadArrow}>›</Text>
                </View>
              </Pressable>
            ))}
            {profile.squads.length === 0 && <Empty text="공개한 스쿼드가 없습니다." />}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileTabButton({ active, label, onPress }: { active: boolean; label: string; onPress(): void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active && styles.tabActive]}>
      <Text numberOfLines={1} style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

const styles = StyleSheet.create({
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  menuDialog: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
  menuRow: { minHeight: 52, justifyContent: 'center', padding: spacing.md },
  menuText: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 15 },
  screen: { backgroundColor: colors.background, flex: 1 },
  center: { alignItems: 'center', backgroundColor: colors.background, flex: 1, justifyContent: 'center', padding: spacing.lg },
  state: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  content: { paddingBottom: 30 },
  more: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, letterSpacing: 2 },
  identity: { alignItems: 'center', backgroundColor: colors.chrome, flexDirection: 'row', paddingHorizontal: spacing.md, paddingVertical: 16 },
  identityCopy: { marginLeft: 12 },
  name: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  level: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  stats: { backgroundColor: colors.surface, borderBottomColor: colors.border, borderTopColor: colors.border, borderBottomWidth: 1, borderTopWidth: 1, flexDirection: 'row', paddingVertical: 12 },
  stat: { alignItems: 'center', flex: 1 },
  statValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  statLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 3 },
  tabs: { backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', paddingHorizontal: spacing.md },
  tab: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 3, flex: 1, justifyContent: 'center', minHeight: 48, paddingHorizontal: 2 },
  tabActive: { borderBottomColor: colors.accent },
  tabText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  tabTextActive: { color: colors.text },
  list: { paddingHorizontal: spacing.md },
  reviewRow: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  reviewTop: { alignItems: 'center', flexDirection: 'row' },
  reviewCard: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  reviewName: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginLeft: 7 },
  reviewRating: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  reviewBody: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 19, marginTop: 5 },
  reviewReaction: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 4 },
  squadList: { paddingHorizontal: spacing.md },
  squadCard: { backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  squadHeading: { alignItems: 'center', flexDirection: 'row', minHeight: 64, paddingHorizontal: 12 },
  squadCopy: { flex: 1, minWidth: 0 },
  squadName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  squadMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 3 },
  squadArrow: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 26, marginLeft: 12 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingVertical: 38, textAlign: 'center' },
  pressed: { opacity: 0.58 },
});
