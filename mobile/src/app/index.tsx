import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';

import { BottomNavigation } from '@/components/bottom-navigation';
import { CompactPlayerCard } from '@/components/compact-player-card';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getLatestCommunityPolls, voteCommunityPoll } from '@/features/community/api';
import { COMMUNITY_CATEGORY_COLOR, COMMUNITY_CATEGORY_LABEL } from '@/features/community/config';
import type { FeaturedCommunityPoll } from '@/features/community/types';
import { getPopularPlayers, getPriceFallers, getPriceRisers } from '@/features/players/api';
import type { PlayerPriceRiser, PlayerSummary } from '@/features/players/types';
import { getRecentReviews } from '@/features/reviews/api';
import type { RecentReview } from '@/features/reviews/types';
import { resolveApiResourceUrl } from '@/services/api';

function relativeReviewDate(value: string) {
  const date = new Date(value);
  const elapsed = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

function positionColor(position: string) {
  if (position === 'GK') return colors.warning;
  if (['ST', 'CF', 'LW', 'RW', 'LF', 'RF', 'FW'].includes(position)) return colors.danger;
  if (['CB', 'LB', 'RB', 'LWB', 'RWB', 'SW'].includes(position)) return colors.accentBlue;
  return colors.accent;
}

export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { token } = useAuth();
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [priceRisers, setPriceRisers] = useState<PlayerPriceRiser[]>([]);
  const [priceFallers, setPriceFallers] = useState<PlayerPriceRiser[]>([]);
  const [featuredPolls, setFeaturedPolls] = useState<FeaturedCommunityPoll[]>([]);
  const [reviews, setReviews] = useState<RecentReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePollIndex, setActivePollIndex] = useState(0);
  const [votedOptionIds, setVotedOptionIds] = useState<Record<number, number>>({});
  const voteCardWidth = Math.min(430, Math.max(270, width - spacing.md * 2 - 28));

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.allSettled([
      getPopularPlayers(15, controller.signal),
      getRecentReviews(10, controller.signal, token),
      getLatestCommunityPolls(4, controller.signal, token),
      getPriceRisers(10, controller.signal),
      getPriceFallers(10, controller.signal),
    ]).then(([popularPlayers, recentReviews, communityPolls, actualPriceRisers, actualPriceFallers]) => {
      if (controller.signal.aborted) return;
      setPlayers(popularPlayers.status === 'fulfilled' ? popularPlayers.value : []);
      setReviews(recentReviews.status === 'fulfilled' ? recentReviews.value : []);
      setFeaturedPolls(communityPolls.status === 'fulfilled' ? communityPolls.value : []);
      setPriceRisers(actualPriceRisers.status === 'fulfilled' ? actualPriceRisers.value : []);
      setPriceFallers(actualPriceFallers.status === 'fulfilled' ? actualPriceFallers.value : []);
    }).finally(() => setLoading(false));
    return () => controller.abort();
  }, [token]));

  const castVote = async (postId: number, optionId: number) => {
    if (!token) {
      router.push('/auth');
      return;
    }
    try {
      const updated = await voteCommunityPoll(postId, optionId, token);
      setVotedOptionIds((current) => ({ ...current, [postId]: updated.selectedOptionId ?? optionId }));
      setFeaturedPolls((current) => current.map((poll) => poll.postId === postId
        ? { ...poll, options: updated.options, totalVotes: updated.totalVotes }
        : poll));
    } catch {
      router.push({ pathname: '/community/[id]', params: { id: String(postId) } });
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.brandLockup}>
          <Image contentFit="contain" source={require('../../assets/ui/brand/header-mark.png')} style={styles.brandMark} />
          <Text style={styles.logo}>엪모북</Text>
        </View>
        <Pressable onPress={() => router.push('/auth')} style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}>
          <View style={styles.profileDot}><Text style={styles.profileDotText}>●</Text></View>
          <Text style={styles.headerActionText}>내 정보</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.quickActions}>
          <Pressable
            accessibilityHint="상세 선수 검색 화면으로 이동합니다"
            accessibilityRole="button"
            onPress={() => router.push('/search')}
            style={({ pressed }) => [styles.searchEntry, pressed && styles.pressed]}
          >
            <Text style={styles.searchTitle}>선수 검색</Text>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.searchIcon}>
              <View style={styles.searchLens} />
              <View style={styles.searchHandle} />
            </View>
          </Pressable>
          <Pressable
            accessibilityHint="선수 두 장을 비교합니다"
            accessibilityRole="button"
            onPress={() => router.push('/compare')}
            style={({ pressed }) => [styles.compareEntry, pressed && styles.pressed]}>
            <Text style={styles.compareTitle}>선수 비교</Text>
            <Text style={styles.compareMark}>VS</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>실시간 인기 검색 선수</Text>
          </View>
          {loading ? (
            <View style={styles.loadingRow}><ActivityIndicator color={colors.accent} /></View>
          ) : players.length ? (
            <ScrollView
              contentContainerStyle={styles.playerRail}
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
            >
              {players.map((player) => <CompactPlayerCard key={player.cid} player={player} showPrice size={88} />)}
            </ScrollView>
          ) : (
            <Text style={styles.emptyText}>선수 데이터를 불러오지 못했습니다.</Text>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>가격 급상승 선수 TOP 10</Text>
            <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/price-movers', params: { type: 'rise' } })}>
              <Text style={styles.sectionLink}>더보기</Text>
            </Pressable>
          </View>
          {priceRisers.length ? (
            <ScrollView contentContainerStyle={styles.playerRail} horizontal showsHorizontalScrollIndicator={false}>
              {priceRisers.map((riser) => (
                <View key={riser.player.cid} style={styles.priceCard}>
                  <CompactPlayerCard player={riser.player} showPrice size={88} />
                  <Text style={styles.priceChange}>+{riser.changeRate.toFixed(1)}%</Text>
                </View>
              ))}
            </ScrollView>
          ) : <Text style={styles.emptyText}>최근 가격 상승 카드가 없습니다.</Text>}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>가격 급하락 선수 TOP 10</Text>
            <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/price-movers', params: { type: 'fall' } })}>
              <Text style={styles.sectionLink}>더보기</Text>
            </Pressable>
          </View>
          {priceFallers.length ? (
            <ScrollView contentContainerStyle={styles.playerRail} horizontal showsHorizontalScrollIndicator={false}>
              {priceFallers.map((faller) => (
                <View key={faller.player.cid} style={styles.priceCard}>
                  <CompactPlayerCard player={faller.player} showPrice size={88} />
                  <Text style={styles.priceFallChange}>{faller.changeRate.toFixed(1)}%</Text>
                </View>
              ))}
            </ScrollView>
          ) : <Text style={styles.emptyText}>최근 가격 하락 카드가 없습니다.</Text>}
        </View>


        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>최신 투표</Text>
            <Text style={styles.sectionCaption}>{featuredPolls.length ? `${activePollIndex + 1} / ${featuredPolls.length}` : '0 / 0'}</Text>
          </View>
          {featuredPolls.length ? (
            <>
              <ScrollView
                contentContainerStyle={styles.voteRail}
                decelerationRate="fast"
                horizontal
                nestedScrollEnabled
                onMomentumScrollEnd={(event) => {
                  const nextIndex = Math.round(event.nativeEvent.contentOffset.x / (voteCardWidth + 8));
                  setActivePollIndex(Math.min(featuredPolls.length - 1, Math.max(0, nextIndex)));
                }}
                showsHorizontalScrollIndicator={false}
                snapToInterval={voteCardWidth + 8}
                snapToAlignment="start">
                {featuredPolls.map((poll) => {
                  const votePercent = (votes: number) => poll.totalVotes > 0 ? Math.round(votes / poll.totalVotes * 100) : 0;
                  return (
                    <View key={poll.postId} style={[styles.voteCard, { width: voteCardWidth }]}>
                      <Pressable
                        onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(poll.postId) } })}
                        style={styles.votePostHeader}>
                        <Text style={[styles.voteCategory, { color: COMMUNITY_CATEGORY_COLOR[poll.category] }]}>[{COMMUNITY_CATEGORY_LABEL[poll.category]}]</Text>
                        <Text numberOfLines={1} style={styles.votePostTitle}>{poll.title}</Text>
                        <Text style={styles.votePostCount}>{poll.totalVotes.toLocaleString()}표</Text>
                        <Text style={styles.rowArrow}>›</Text>
                      </Pressable>
                      <View style={styles.votePanel}>
                        {poll.options[0]?.player ? (
                          <View style={[styles.voteSide, votedOptionIds[poll.postId] === poll.options[0].id && styles.voteSelected]}>
                            <CompactPlayerCard onPress={() => void castVote(poll.postId, poll.options[0].id)} player={poll.options[0].player} size={88} />
                            <Text style={styles.votePercent}>{votePercent(poll.options[0].votes)}%</Text>
                          </View>
                        ) : <View style={styles.voteEmpty} />}
                        <View style={styles.voteVs}><Text style={styles.voteVsText}>VS</Text></View>
                        {poll.options[1]?.player ? (
                          <View style={[styles.voteSide, votedOptionIds[poll.postId] === poll.options[1].id && styles.voteSelected]}>
                            <CompactPlayerCard onPress={() => void castVote(poll.postId, poll.options[1].id)} player={poll.options[1].player} size={88} />
                            <Text style={styles.votePercent}>{votePercent(poll.options[1].votes)}%</Text>
                          </View>
                        ) : <View style={styles.voteEmpty} />}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
              <View style={styles.voteDots}>
                {featuredPolls.map((poll, index) => <View key={poll.postId} style={[styles.voteDot, index === activePollIndex && styles.voteDotActive]} />)}
              </View>
            </>
          ) : <Text style={styles.emptyText}>진행 중인 투표가 없습니다.</Text>}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>최근 한줄평</Text>
          </View>
          {reviews.length ? (
            <View style={styles.reviewList}>
              {reviews.map((review) => (
                <Pressable
                  accessibilityLabel={`${review.playerName}, 평점 ${review.rating}, ${review.content}`}
                  key={review.id}
                  onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(review.cid) } })}
                  style={({ pressed }) => [styles.reviewRow, pressed && styles.pressed]}>
                  <View style={styles.reviewContent}>
                    <View style={styles.reviewHeading}>
                      {review.classImageUrl ? (
                        <Image cachePolicy="memory-disk" contentFit="contain" source={{ uri: resolveApiResourceUrl(review.classImageUrl) }} style={styles.reviewClassImage} />
                      ) : null}
                      <Text style={[styles.reviewCardMeta, { color: positionColor(review.position) }]}>{review.position} {review.ovr}</Text>
                      <Text numberOfLines={1} style={styles.reviewName}>{review.playerName}</Text>
                      <View style={styles.reviewRating}>
                        <Text style={styles.reviewRatingStar}>★</Text>
                        <Text style={styles.reviewRatingValue}>{review.rating}</Text>
                      </View>
                    </View>
                    <View style={styles.reviewDetailLine}>
                      <Text numberOfLines={1} style={styles.reviewText}>{review.content}</Text>
                      <Text style={styles.reviewMeta}>{relativeReviewDate(review.createdAt)}</Text>
                      <Text style={styles.reviewMeta}>공감 {review.likes}</Text>
                    </View>
                  </View>
                  <Text style={styles.reviewArrow}>›</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.emptyPanel}>
              <Text style={styles.emptyTitle}>한줄평 없음</Text>
            </View>
          )}
        </View>

      </ScrollView>
      <BottomNavigation active="players" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 25, padding: spacing.md, paddingBottom: 32, paddingTop: 14 },
  pressed: { opacity: 0.72 },
  header: { alignItems: 'center', backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: 7 },
  brandLockup: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  brandMark: { borderRadius: 7, height: 32, width: 32 },
  logo: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 26, letterSpacing: -1.1 },
  headerAction: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: 18, flexDirection: 'row', gap: 6, minHeight: 34, paddingHorizontal: 11 },
  profileDot: { alignItems: 'center', borderColor: colors.textMuted, borderRadius: 10, borderWidth: 1, height: 18, justifyContent: 'center', width: 18 },
  profileDotText: { color: colors.textSecondary, fontSize: 6 },
  headerActionText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  quickActions: { flexDirection: 'row', gap: 8 },
  searchEntry: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 19, borderWidth: 1, flex: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 47, paddingHorizontal: 15 },
  searchTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  searchIcon: { height: 25, position: 'relative', width: 25 },
  searchLens: { borderColor: colors.accent, borderRadius: 8, borderWidth: 2, height: 15, left: 2, position: 'absolute', top: 2, width: 15 },
  searchHandle: { backgroundColor: colors.accent, height: 2, left: 14, position: 'absolute', top: 16, transform: [{ rotate: '45deg' }], width: 9 },
  compareEntry: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 19, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 47, paddingHorizontal: 12, width: 112 },
  compareTitle: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  compareMark: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  section: { gap: 10 },
  sectionHeader: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between' },
  sectionTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  sectionCaption: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12, letterSpacing: 1 },
  sectionLink: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  loadingRow: { alignItems: 'center', minHeight: 136, justifyContent: 'center' },
  playerRail: { gap: 0, paddingRight: spacing.md },
  reviewList: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  reviewRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 53, paddingVertical: 6 },
  reviewContent: { flex: 1, minWidth: 0, paddingRight: 7 },
  reviewHeading: { alignItems: 'center', flexDirection: 'row', minWidth: 0 },
  reviewName: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginLeft: 7, minWidth: 0 },
  reviewClassImage: { height: 20, marginRight: 5, width: 25 },
  reviewCardMeta: { fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  reviewRating: { alignItems: 'center', flexDirection: 'row', gap: 3, justifyContent: 'flex-end', marginLeft: 7, minWidth: 31 },
  reviewRatingStar: { color: colors.warning, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  reviewRatingValue: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  reviewDetailLine: { alignItems: 'center', flexDirection: 'row', marginTop: 4, minWidth: 0 },
  reviewText: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginRight: 8 },
  reviewMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginLeft: 7 },
  reviewArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 19 },
  rowArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 22 },
  emptyPanel: { backgroundColor: colors.surface, borderRadius: 14, minHeight: 86, justifyContent: 'center', padding: 12 },
  emptyTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  emptyText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginTop: 4 },
  priceCard: { alignItems: 'center', width: 90 },
  priceChange: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 3 },
  priceFallChange: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 3 },
  voteCard: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 17, borderWidth: 1, overflow: 'hidden' },
  voteRail: { gap: 8, paddingRight: 28 },
  votePostHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 45, paddingHorizontal: 12 },
  voteCategory: { fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginRight: 6 },
  votePostTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  votePostCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginLeft: 6 },
  votePanel: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-around', minHeight: 128, padding: 7 },
  voteEmpty: { height: 84, width: 84 },
  voteSide: { alignItems: 'center', borderColor: 'transparent', borderWidth: 1, padding: 3, width: 100 },
  voteSelected: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent, borderRadius: 11 },
  votePercent: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15, marginTop: 2 },
  voteVs: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: 21, height: 42, justifyContent: 'center', width: 42 },
  voteVsText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  voteDots: { alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center' },
  voteDot: { backgroundColor: colors.border, borderRadius: 2, height: 3, width: 14 },
  voteDotActive: { backgroundColor: colors.accent, width: 24 },
});
