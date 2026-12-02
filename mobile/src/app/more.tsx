import { Image, type ImageSource } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { UserLevelBadge } from '@/components/user-level-badge';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { useAds } from '@/features/ads/ads-context';
import { getCoupons, getMyProfile } from '@/features/profile/api';
import { userLevelTier } from '@/features/profile/level-tiers';
import type { Coupon, MyProfile } from '@/features/profile/types';

const TOOLS = [
  { icon: require('../../assets/ui/tools/evolution.svg'), label: '진화 시뮬', route: '/evolution' },
  { icon: require('../../assets/ui/tools/fee.svg'), label: '수수료 계산기', route: '/fee-calculator' },
  { icon: require('../../assets/ui/tools/prime.svg'), label: '프라임 교환 효율', route: '/prime-exchange' },
] as const;

export default function MoreScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { privacyOptionsRequired, showPrivacyOptions } = useAds();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const openPrivacyOptions = async () => {
    if (privacyBusy) return;
    setPrivacyBusy(true);
    setPrivacyError(null);
    try { await showPrivacyOptions(); }
    catch { setPrivacyError('광고 개인정보 설정을 열지 못했습니다. 잠시 후 다시 시도해주세요.'); }
    finally { setPrivacyBusy(false); }
  };

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    const profileRequest = token && user
      ? getMyProfile(token, controller.signal).catch(() => null)
      : Promise.resolve(null);
    Promise.all([
      profileRequest,
      getCoupons(1, controller.signal).catch(() => []),
    ]).then(([loadedProfile, loadedCoupons]) => {
      setProfile(loadedProfile);
      setCoupons(loadedCoupons);
    }).finally(() => setLoading(false));
    return () => controller.abort();
  }, [token, user]));

  const progress = profile
    ? Math.min(100, Math.max(0, profile.levelExperience / profile.nextLevelExperience * 100))
    : 0;
  const tier = userLevelTier(profile?.level ?? 1);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>더보기</Text>
          <Pressable
            accessibilityLabel="설정"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}
          >
            <Text style={styles.settingsGlyph}>⚙︎</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/auth')}
          style={({ pressed }) => [styles.profileCard, pressed && styles.pressed]}
        >
          <View style={styles.profileGlowLarge} />
          <View style={styles.profileGlowSmall} />
          <View style={styles.profileTopLine}>
            <UserLevelBadge level={profile?.level ?? 1} size="medium" />
            <View style={styles.profileCopy}>
              <View style={styles.profileNameLine}>
                <Text numberOfLines={1} style={styles.profileName}>{user?.displayName ?? '로그인'}</Text>
                {profile && <Text style={styles.levelText}>Lv.{profile.level}</Text>}
              </View>
              <Text style={styles.profileCaption}>
                {user ? tier.name : '로그인하고 스쿼드와 활동을 저장하세요'}
              </Text>
            </View>
            {loading && token ? <ActivityIndicator color={colors.accent} size="small" /> : <Text style={styles.chevron}>›</Text>}
          </View>
          {user && (
            <>
              <View style={styles.levelLine}>
                <View style={styles.levelTrack}><View style={[styles.levelFill, { width: `${progress}%` }]} /></View>
                <Text style={styles.levelProgress}>{profile?.levelExperience ?? 0}/{profile?.nextLevelExperience ?? 100}</Text>
              </View>
              <View style={styles.profileCounts}>
                <ProfileCount label="게시글" value={profile?.postCount ?? 0} />
                <ProfileCount label="후기" value={profile?.reviewCount ?? 0} />
                <ProfileCount label="받은 공감" value={profile?.receivedLikes ?? 0} />
              </View>
            </>
          )}
        </Pressable>

        <View>
          <Text style={styles.sectionTitle}>도구</Text>
          <View style={styles.toolGrid}>
            {TOOLS.map((tool) => (
              <Pressable
                key={tool.route}
                onPress={() => router.push(tool.route)}
                style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
              >
                <View style={styles.toolIconWrap}>
                  <Image contentFit="contain" source={tool.icon as ImageSource} style={styles.toolIcon} tintColor={colors.accent} />
                </View>
                <Text numberOfLines={1} style={styles.toolLabel}>{tool.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <SectionHeader
            actionLabel={profile?.admin ? '등록' : undefined}
            icon={require('../../assets/ui/tools/coupon.svg')}
            onAction={profile?.admin ? () => router.push('/coupon-admin') : undefined}
            onPress={() => router.push('/coupons')}
            title="쿠폰 알림"
          />
          {coupons.length > 0 ? coupons.map((coupon) => (
            <CouponRow coupon={coupon} key={coupon.id} onPress={() => router.push('/coupons')} />
          )) : (
            <Pressable onPress={() => router.push('/coupons')} style={styles.emptyRow}>
              <Text style={styles.emptyTitle}>등록된 쿠폰이 없습니다</Text>
              <Text style={styles.emptyCaption}>새 쿠폰이 등록되면 이곳에 표시됩니다.</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.support}>
          <Text style={styles.sectionTitle}>안내</Text>
          <View style={styles.supportMenu}>
            <SupportRow label="설정" onPress={() => router.push('/settings')} />
            {user && <SupportRow label="차단한 사용자" onPress={() => router.push('/blocked-users')} />}
            {privacyOptionsRequired && <SupportRow label={privacyBusy ? "광고 개인정보 설정 여는 중…" : "광고 개인정보 설정"} onPress={() => void openPrivacyOptions()} />}
            <SupportRow label="커뮤니티 운영정책" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'community' } })} />
            <SupportRow label="이용약관" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'terms' } })} />
            <SupportRow last label="개인정보처리방침" onPress={() => router.push({ pathname: '/legal/[document]', params: { document: 'privacy' } })} />
          </View>
        </View>

        {privacyError && <Text accessibilityRole="alert" style={{ color: colors.danger, padding: spacing.md }}>{privacyError}</Text>}

        {profile?.admin && (
          <View style={styles.support}>
            <Text style={styles.sectionTitle}>운영</Text>
            <View style={styles.supportMenu}>
              <SupportRow label="신고 관리" onPress={() => router.push('/moderation-admin')} />
              <SupportRow last label="쿠폰 관리" onPress={() => router.push('/coupon-admin')} />
            </View>
          </View>
        )}
      </ScrollView>
      <BottomNavigation active="more" />
    </SafeAreaView>
  );
}

function ProfileCount({ label, value }: { label: string; value: number }) {
  return <View style={styles.profileCount}><Text style={styles.profileCountValue}>{value}</Text><Text style={styles.profileCountLabel}>{label}</Text></View>;
}

function SectionHeader({ actionLabel, icon, onAction, onPress, title }: { actionLabel?: string; icon: ImageSource; onAction?(): void; onPress(): void; title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Image contentFit="contain" source={icon} style={styles.sectionIcon} tintColor={colors.accent} />
      <Text style={styles.sectionHeaderTitle}>{title}</Text>
      {actionLabel && onAction && <Pressable hitSlop={8} onPress={onAction}><Text style={styles.sectionAction}>{actionLabel}</Text></Pressable>}
      <Pressable hitSlop={8} onPress={onPress} style={styles.sectionLink}>
        <Text style={styles.sectionMore}>전체보기</Text>
        <Text style={styles.smallChevron}>›</Text>
      </Pressable>
    </View>
  );
}

function CouponRow({ coupon, onPress }: { coupon: Coupon; onPress(): void }) {
  const description = coupon.description || expiryLabel(coupon.expiresAt);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.couponRow, pressed && styles.pressed]}
    >
      <View style={styles.couponCopy}>
        <Text numberOfLines={1} style={styles.couponTitle}>{coupon.title}</Text>
        {description ? <Text numberOfLines={1} style={styles.couponDescription}>{description}</Text> : null}
      </View>
      <View style={styles.codeBox}><Text numberOfLines={1} style={styles.code}>{coupon.code}</Text></View>
    </Pressable>
  );
}

function SupportRow({ label, last = false, onPress }: { label: string; last?: boolean; onPress(): void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.supportRow, !last && styles.supportBorder, pressed && styles.pressed]}>
      <Text style={styles.supportLabel}>{label}</Text><Text style={styles.supportArrow}>›</Text>
    </Pressable>
  );
}

function expiryLabel(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}월 ${date.getDate()}일까지`;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 24, paddingBottom: 24, paddingHorizontal: spacing.md, paddingTop: 10 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 27, letterSpacing: -1 },
  settingsButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  settingsGlyph: { color: colors.text, fontSize: 25, lineHeight: 29 },
  profileCard: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden', padding: 16, position: 'relative' },
  profileGlowLarge: { backgroundColor: 'rgba(98,229,139,0.12)', borderRadius: 90, height: 150, position: 'absolute', right: -58, top: -73, width: 150 },
  profileGlowSmall: { backgroundColor: 'rgba(120,167,255,0.08)', borderRadius: 42, bottom: -30, height: 82, left: -20, position: 'absolute', width: 82 },
  pressed: { opacity: 0.62 },
  profileTopLine: { alignItems: 'center', flexDirection: 'row' },
  profileCopy: { flex: 1, minWidth: 0, paddingHorizontal: 11 },
  profileNameLine: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  profileName: { color: colors.text, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  levelText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  profileCaption: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  chevron: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 26 },
  levelLine: { alignItems: 'center', flexDirection: 'row', gap: 9, marginTop: 13 },
  levelTrack: { backgroundColor: colors.surfaceRaised, borderRadius: 3, flex: 1, height: 5, overflow: 'hidden' },
  levelFill: { backgroundColor: colors.accent, borderRadius: 3, height: '100%' },
  levelProgress: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10 },
  profileCounts: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', marginTop: 14, paddingTop: 12 },
  profileCount: { alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 34 },
  profileCountValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  profileCountLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 2 },
  sectionTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, marginBottom: 10 },
  toolGrid: { flexDirection: 'row', justifyContent: 'space-around' },
  tool: { alignItems: 'center', flex: 1, minWidth: 0, paddingVertical: 4 },
  toolIconWrap: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: 25, height: 50, justifyContent: 'center', width: 50 },
  toolIcon: { height: 32, width: 32 },
  toolLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginTop: 7, maxWidth: '96%' },
  section: { gap: 5 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', minHeight: 36 },
  sectionIcon: { height: 22, width: 22 },
  sectionHeaderTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 16, marginLeft: 9 },
  sectionMore: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  sectionAction: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginRight: 12 },
  sectionLink: { alignItems: 'center', flexDirection: 'row' },
  smallChevron: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 19, marginLeft: 5 },
  couponRow: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: 14, flexDirection: 'row', minHeight: 62, paddingHorizontal: 12, paddingVertical: 9 },
  couponCopy: { flex: 1, minWidth: 0, paddingRight: 10 },
  couponTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  couponDescription: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 4 },
  codeBox: { backgroundColor: colors.accentSoft, borderRadius: 9, maxWidth: '43%', paddingHorizontal: 9, paddingVertical: 6 },
  code: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  emptyRow: { backgroundColor: colors.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 15 },
  emptyTitle: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  emptyCaption: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 4 },
  support: { marginBottom: 2 },
  supportMenu: { borderRadius: 14, overflow: 'hidden' },
  supportRow: { alignItems: 'center', backgroundColor: colors.surface, flexDirection: 'row', minHeight: 48, paddingHorizontal: 13 },
  supportBorder: { borderBottomColor: colors.border, borderBottomWidth: 1 },
  supportLabel: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  supportArrow: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 20 },
});
