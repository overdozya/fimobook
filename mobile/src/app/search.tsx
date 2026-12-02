import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GestureDetector } from 'react-native-gesture-handler';

import { PlayerCardVisual } from '@/components/player-card-visual';
import { PlayerListRow } from '@/components/player-list-row';
import { colors, radii, spacing } from '@/constants/theme';
import { getPlayerDetail, getPlayerFilterMetadata, getTeamOptions, recordPlayerSearchClick, searchPlayers } from '@/features/players/api';
import { getStoredCompareSlots, saveStoredCompareSlots, type StoredCompareSlots } from '@/features/players/compare-storage';
import { PlayerFilterModal } from '@/features/players/player-filter-modal';
import {
  clearStoredPlayerSearchFilters,
  defaultPlayerSearchFilters,
  getStoredPlayerSearchFilters,
  saveStoredPlayerSearchFilters,
} from '@/features/players/search-filter-storage';
import type { FilterOption, PlayerDetail, PlayerFilterMetadata, PlayerSearchFilters, PlayerSearchPage, PlayerSummary } from '@/features/players/types';
import { resolveApiResourceUrl } from '@/services/api';
import { useTabSwipe } from '@/hooks/use-tab-swipe';

const PAGE_SIZE = 20;
const SEARCH_VIEWS = ['conditions', 'results'] as const;
const RESULT_SORTS: { id: PlayerSearchFilters['sort']; label: string }[] = [
  { id: 'ovrDesc', label: 'OVR 높은순' },
  { id: 'ovrAsc', label: 'OVR 낮은순' },
  { id: 'priceDesc', label: '가격 높은순' },
  { id: 'priceAsc', label: '가격 낮은순' },
  { id: 'nameAsc', label: '이름순' },
];
const SEARCH_BACKGROUND = resolveApiResourceUrl(
  '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/screenshot.jpg',
);

function mergeByCid(current: PlayerSummary[], incoming: PlayerSummary[]) {
  const players = new Map(current.map((player) => [player.cid, player]));
  incoming.forEach((player) => players.set(player.cid, player));
  return [...players.values()];
}

type CompareTrayPlayer = PlayerSummary | PlayerDetail;
type CompareTrayPlayers = [CompareTrayPlayer | null, CompareTrayPlayer | null];

export default function PlayerSearchScreen() {
  const router = useRouter();
  const { width: viewportWidth } = useWindowDimensions();
  const {
    compareLeftCid,
    compareLeftLevel,
    compareLeftSkills,
    compareLeftTraining,
    compareRightCid,
    compareRightLevel,
    compareRightSkills,
    compareRightTraining,
    compareSlot,
    selectFor,
    squadSlotId,
  } = useLocalSearchParams<{
    compareLeftCid?: string;
    compareLeftLevel?: string;
    compareLeftSkills?: string;
    compareLeftTraining?: string;
    compareRightCid?: string;
    compareRightLevel?: string;
    compareRightSkills?: string;
    compareRightTraining?: string;
    compareSlot?: string;
    selectFor?: string;
    squadSlotId?: string;
  }>();
  const [input, setInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [filters, setFilters] = useState<PlayerSearchFilters>(defaultPlayerSearchFilters);
  const [submittedFilters, setSubmittedFilters] = useState<PlayerSearchFilters>(defaultPlayerSearchFilters);
  const [filterMetadata, setFilterMetadata] = useState<PlayerFilterMetadata | null>(null);
  const [activeView, setActiveView] = useState<'conditions' | 'results'>('conditions');
  const [hasSearched, setHasSearched] = useState(false);
  const [teamOptions, setTeamOptions] = useState<FilterOption[]>([]);
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [pageInfo, setPageInfo] = useState<Pick<
    PlayerSearchPage,
    'page' | 'totalElements' | 'totalPages'
  > | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [resultSortOpen, setResultSortOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compareSlots, setCompareSlots] = useState<StoredCompareSlots>([null, null]);
  const [compareTrayPlayers, setCompareTrayPlayers] = useState<CompareTrayPlayers>([null, null]);
  const compareCount = Number(Boolean(compareSlots[0])) + Number(Boolean(compareSlots[1]));
  const activeRequest = useRef<AbortController | null>(null);
  const loadingMore = useRef(false);
  const longPressedCid = useRef<number | null>(null);
  const [pagerOffset] = useState(() => new Animated.Value(0));

  const pagerSwipe = useTabSwipe({
    active: activeView,
    onChange: setActiveView,
    order: SEARCH_VIEWS,
  });

  useEffect(() => {
    Animated.timing(pagerOffset, {
      duration: 220,
      toValue: activeView === 'results' ? -viewportWidth : 0,
      useNativeDriver: true,
    }).start();
  }, [activeView, pagerOffset, viewportWidth]);

  const loadFirstPage = useCallback(async (query: string, nextFilters: PlayerSearchFilters) => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setIsInitialLoading(true);
    setError(null);

    try {
      const result = await searchPlayers({
        name: query,
        filters: nextFilters,
        page: 0,
        size: PAGE_SIZE,
        signal: controller.signal,
      });
      if (activeRequest.current !== controller) return;
      setPlayers(result.players);
      setPageInfo(result);
    } catch (requestError) {
      if (requestError instanceof Error && requestError.name === 'AbortError') return;
      if (activeRequest.current !== controller) return;
      setPlayers([]);
      setPageInfo(null);
      setError(requestError instanceof Error ? requestError.message : '선수 검색에 실패했습니다.');
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsInitialLoading(false);
      }
    }
  }, []);

  useEffect(() => () => activeRequest.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    getPlayerFilterMetadata(controller.signal).then(setFilterMetadata).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    getStoredPlayerSearchFilters().then((storedFilters) => {
      if (!active) return;
      setFilters(storedFilters);
      setSubmittedFilters(storedFilters);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (compareSlot === '0' || compareSlot === '1') return;
    let active = true;
    getStoredCompareSlots().then(async (stored) => {
      if (!active) return;
      setCompareSlots(stored);
      const loaded = await Promise.all(stored.map((slot) => (
        slot ? getPlayerDetail(slot.cid).catch(() => null) : Promise.resolve(null)
      )));
      if (active) setCompareTrayPlayers(loaded as CompareTrayPlayers);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [compareSlot]);

  const submitSearch = useCallback(() => {
    const query = input.trim();
    Keyboard.dismiss();
    setHasSearched(true);
    setActiveView('results');
    setSubmittedQuery(query);
    setSubmittedFilters(filters);
    void loadFirstPage(query, filters);
  }, [filters, input, loadFirstPage]);

  const loadNextPage = useCallback(async () => {
    if (
      isInitialLoading ||
      loadingMore.current ||
      !pageInfo ||
      pageInfo.page + 1 >= pageInfo.totalPages
    ) {
      return;
    }

    loadingMore.current = true;
    setIsLoadingMore(true);
    setError(null);
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const result = await searchPlayers({
        name: submittedQuery,
        filters: submittedFilters,
        page: pageInfo.page + 1,
        size: PAGE_SIZE,
        signal: controller.signal,
      });
      if (activeRequest.current !== controller) return;
      setPlayers((current) => mergeByCid(current, result.players));
      setPageInfo(result);
    } catch (requestError) {
      if (requestError instanceof Error && requestError.name === 'AbortError') return;
      if (activeRequest.current !== controller) return;
      setError(requestError instanceof Error ? requestError.message : '다음 선수를 불러오지 못했습니다.');
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
      loadingMore.current = false;
      setIsLoadingMore(false);
    }
  }, [isInitialLoading, pageInfo, submittedFilters, submittedQuery]);

  const changeResultSort = useCallback((sort: PlayerSearchFilters['sort']) => {
    const nextFilters = { ...submittedFilters, sort };
    setFilters((current) => ({ ...current, sort }));
    setSubmittedFilters(nextFilters);
    setResultSortOpen(false);
    void saveStoredPlayerSearchFilters(nextFilters).catch(() => undefined);
    void loadFirstPage(submittedQuery, nextFilters);
  }, [loadFirstPage, submittedFilters, submittedQuery]);

  const resetFilters = useCallback(() => {
    setFilters(defaultPlayerSearchFilters());
    void clearStoredPlayerSearchFilters().catch(() => undefined);
  }, []);

  const addToCompareTray = useCallback((player: PlayerSummary) => {
    if (compareSlot === '0' || compareSlot === '1') return;
    longPressedCid.current = player.cid;
    setTimeout(() => {
      if (longPressedCid.current === player.cid) longPressedCid.current = null;
    }, 700);
    void recordPlayerSearchClick(player.cid).catch(() => undefined);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (compareSlots.some((slot) => slot?.cid === player.cid)) return;
    const target: 0 | 1 | null = compareSlots[0] ? (compareSlots[1] ? null : 1) : 0;
    if (target === null) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      return;
    }
    const next: StoredCompareSlots = [...compareSlots];
    next[target] = {
      cid: player.cid,
      evolutionLevel: Math.min(15, Math.max(0, player.priceLevel)) as import('@/features/players/evolution').EvolutionLevel,
      playerName: player.playerKor,
      skillLevels: {},
      trainingLevel: 0,
    };
    const nextPlayers: CompareTrayPlayers = [...compareTrayPlayers];
    nextPlayers[target] = player;
    setCompareSlots(next);
    setCompareTrayPlayers(nextPlayers);
    void saveStoredCompareSlots(next).catch(() => undefined);
  }, [compareSlot, compareSlots, compareTrayPlayers]);

  const removeFromCompareTray = useCallback((slot: 0 | 1) => {
    const next: StoredCompareSlots = [...compareSlots];
    const nextPlayers: CompareTrayPlayers = [...compareTrayPlayers];
    next[slot] = null;
    nextPlayers[slot] = null;
    setCompareSlots(next);
    setCompareTrayPlayers(nextPlayers);
    void Haptics.selectionAsync().catch(() => undefined);
    void saveStoredCompareSlots(next).catch(() => undefined);
  }, [compareSlots, compareTrayPlayers]);

  const openCompareTray = useCallback(() => {
    if (!compareSlots[0] && !compareSlots[1]) return;
    router.push({
      pathname: '/compare',
      params: {
        activeSlot: compareSlots[0] ? '1' : '0',
        ...(compareSlots[0] ? {
          leftCid: String(compareSlots[0].cid),
          leftLevel: String(compareSlots[0].evolutionLevel),
          leftSkills: JSON.stringify(compareSlots[0].skillLevels),
          leftTraining: String(compareSlots[0].trainingLevel),
        } : {}),
        ...(compareSlots[1] ? {
          rightCid: String(compareSlots[1].cid),
          rightLevel: String(compareSlots[1].evolutionLevel),
          rightSkills: JSON.stringify(compareSlots[1].skillLevels),
          rightTraining: String(compareSlots[1].trainingLevel),
        } : {}),
      },
    });
  }, [compareSlots, router]);

  const selectPlayer = useCallback((player: PlayerSummary) => {
    void recordPlayerSearchClick(player.cid).catch(() => undefined);
    if (selectFor === 'evolution') {
      router.dismissTo({ pathname: '/evolution', params: { cid: String(player.cid) } });
      return;
    }
    if (compareSlot === '0' || compareSlot === '1') {
      const slot = compareSlot === '1' ? 1 : 0;
      const otherCid = Number(slot === 0 ? compareRightCid : compareLeftCid);
      if (Number.isSafeInteger(otherCid) && otherCid === player.cid) {
        setError('서로 다른 카드 두 장을 선택하세요.');
        return;
      }

      const leftCid = slot === 0 ? player.cid : Number(compareLeftCid);
      const rightCid = slot === 1 ? player.cid : Number(compareRightCid);
      const leftLevel = slot === 0 ? player.priceLevel : Number(compareLeftLevel) || 0;
      const rightLevel = slot === 1 ? player.priceLevel : Number(compareRightLevel) || 0;
      router.replace({
        pathname: '/compare',
        params: {
          activeSlot: String(slot === 0 && !Number.isSafeInteger(rightCid) ? 1 : slot === 1 && !Number.isSafeInteger(leftCid) ? 0 : slot),
          leftLevel: String(Math.min(15, Math.max(0, leftLevel))),
          rightLevel: String(Math.min(15, Math.max(0, rightLevel))),
          ...(Number.isSafeInteger(leftCid) && leftCid > 0 ? { leftCid: String(leftCid) } : {}),
          ...(slot !== 0 && compareLeftSkills ? { leftSkills: compareLeftSkills } : {}),
          leftTraining: slot === 0 ? '0' : compareLeftTraining ?? '0',
          ...(Number.isSafeInteger(rightCid) && rightCid > 0 ? { rightCid: String(rightCid) } : {}),
          ...(slot !== 1 && compareRightSkills ? { rightSkills: compareRightSkills } : {}),
          rightTraining: slot === 1 ? '0' : compareRightTraining ?? '0',
        },
      });
      return;
    }

    router.push({
      pathname: '/player/[cid]',
      params: {
        cid: String(player.cid),
        evolutionLevel: String(player.priceLevel),
        ...(squadSlotId ? { squadSlotId } : {}),
      },
    });
  }, [compareLeftCid, compareLeftLevel, compareLeftSkills, compareLeftTraining, compareRightCid, compareRightLevel, compareRightSkills, compareRightTraining, compareSlot, router, selectFor, squadSlotId]);

  const renderCompareTraySlot = (slot: 0 | 1) => {
    const stored = compareSlots[slot];
    const trayPlayer = compareTrayPlayers[slot];
    return (
      <Pressable
        accessibilityHint={stored ? '비교함에서 삭제합니다' : '검색 결과를 길게 눌러 추가하세요'}
        accessibilityLabel={stored ? stored.playerName + ' 비교함에서 삭제' : '빈 비교 슬롯'}
        disabled={!stored}
        onPress={() => removeFromCompareTray(slot)}
        style={[styles.compareTraySlot, stored && styles.compareTraySlotFilled]}
      >
        {trayPlayer ? (
          <PlayerCardVisual
            evolutionLevel={stored?.evolutionLevel ?? 0}
            player={trayPlayer}
            size={50}
          />
        ) : <Text style={styles.compareTrayPlus}>＋</Text>}
        <View style={styles.compareTraySlotCopy}>
          <Text numberOfLines={1} style={[styles.compareTrayName, !stored && styles.compareTrayEmpty]}>
            {stored?.playerName ?? (slot === 0 ? '첫 번째 선수' : '두 번째 선수')}
          </Text>
          <Text style={styles.compareTrayHint}>{stored ? '터치해서 삭제' : '길게 눌러 추가'}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <View style={styles.searchTitleBlock}>
          <Text style={styles.title}>{selectFor === 'evolution' ? '진화 선수 선택' : '선수 검색'}</Text>
        </View>
        <View style={styles.headerSide} />
      </View>

      <View style={styles.viewTabs}>
        <Pressable onPress={() => setActiveView('conditions')} style={styles.viewTab}>
          <Text style={[styles.viewTabText, activeView === 'conditions' && styles.viewTabTextActive]}>조회조건</Text>
          {activeView === 'conditions' ? <View style={styles.viewTabIndicator} /> : null}
        </Pressable>
        <Pressable onPress={() => setActiveView('results')} style={styles.viewTab}>
          <Text style={[styles.viewTabText, activeView === 'results' && styles.viewTabTextActive]}>조회결과</Text>
          {activeView === 'results' ? <View style={styles.viewTabIndicator} /> : null}
        </Pressable>
      </View>

      <GestureDetector gesture={pagerSwipe}>
        <View style={styles.pagerViewport}>
          <Animated.View style={[styles.pagerTrack, { transform: [{ translateX: pagerOffset }], width: viewportWidth * 2 }]}>
          <View style={[styles.pagerPage, { width: viewportWidth }]}>
            <PlayerFilterModal
              embedded
              filters={filters}
              key={JSON.stringify(filters)}
              metadata={filterMetadata}
              name={input}
              onApply={(nextFilters) => {
                const query = input.trim();
                setFilters(nextFilters);
                setSubmittedFilters(nextFilters);
                setSubmittedQuery(query);
                setHasSearched(true);
                setActiveView('results');
                void saveStoredPlayerSearchFilters(nextFilters).catch(() => undefined);
                void loadFirstPage(query, nextFilters);
              }}
              onChangeName={setInput}
              onClose={() => setActiveView('results')}
              onReset={resetFilters}
              onTeamSearch={(name, leagueId) => {
                void getTeamOptions(leagueId, name).then(setTeamOptions).catch(() => setTeamOptions([]));
              }}
              teamOptions={teamOptions}
              visible
            />
          </View>

          <View style={[styles.pagerPage, { width: viewportWidth }]}>
            {hasSearched ? (
              <View style={styles.resultStage}>
                {SEARCH_BACKGROUND && (
                  <Image
                    accessibilityIgnoresInvertColors
                    cachePolicy="memory-disk"
                    contentFit="cover"
                    contentPosition="top"
                    source={{ uri: SEARCH_BACKGROUND }}
                    style={StyleSheet.absoluteFill}
                    transition={180}
                  />
                )}
                <View style={styles.resultBackdrop} />
                <View style={styles.resultHeader}>
                  <Text style={styles.resultTitle}>{submittedQuery ? `‘${submittedQuery}’ 검색 결과` : '전체 선수'}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: resultSortOpen }}
                    hitSlop={8}
                    onPress={() => setResultSortOpen((current) => !current)}
                    style={styles.resultSortTrigger}
                  >
                    <Text style={styles.resultSortText}>
                      {RESULT_SORTS.find((option) => option.id === submittedFilters.sort)?.label ?? 'OVR 높은순'}
                    </Text>
                    <Text style={styles.resultSortChevron}>{resultSortOpen ? '▴' : '▾'}</Text>
                  </Pressable>
                  {resultSortOpen ? (
                    <View style={styles.resultSortMenu}>
                      {RESULT_SORTS.map((option) => {
                        const selected = option.id === submittedFilters.sort;
                        return (
                          <Pressable
                            key={option.id}
                            onPress={() => changeResultSort(option.id)}
                            style={styles.resultSortOption}
                          >
                            <Text style={[styles.resultSortOptionText, selected && styles.resultSortOptionTextSelected]}>
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                {isInitialLoading ? (
                  <View style={styles.centerState}>
                    <ActivityIndicator color={colors.accent} size="large" />
                    <Text style={styles.stateText}>선수 카드를 불러오는 중</Text>
                  </View>
                ) : (
                  <FlatList
                    contentContainerStyle={players.length === 0 ? styles.emptyList : styles.list}
                    data={players}
                    keyboardDismissMode="on-drag"
                    keyboardShouldPersistTaps="handled"
                    keyExtractor={(player) => String(player.cid)}
                    ListEmptyComponent={
                      <View style={styles.centerState}>
                        <Text style={styles.emptyTitle}>{error ? '서버에 연결할 수 없습니다' : '검색 결과가 없습니다'}</Text>
                        <Text style={styles.stateText}>{error ?? '조회조건을 변경해보세요.'}</Text>
                        <Pressable onPress={submitSearch} style={styles.retryButton}>
                          <Text style={styles.retryText}>다시 시도</Text>
                        </Pressable>
                      </View>
                    }
                    ListFooterComponent={players.length > 0 ? (
                      <View style={styles.footer}>
                        {isLoadingMore ? <ActivityIndicator color={colors.accent} />
                          : pageInfo && pageInfo.page + 1 >= pageInfo.totalPages ? <Text style={styles.footerText}>모든 카드를 불러왔습니다</Text>
                            : error ? <Pressable onPress={loadNextPage} style={styles.retryButton}><Text style={styles.retryText}>다음 페이지 다시 불러오기</Text></Pressable>
                              : null}
                      </View>
                    ) : null}
                    onEndReached={loadNextPage}
                    onEndReachedThreshold={0.45}
                    renderItem={({ item }) => (
                      <PlayerListRow
                        onLongPress={selectFor === 'evolution' ? undefined : () => addToCompareTray(item)}
                        onPress={() => {
                          if (longPressedCid.current === item.cid) {
                            longPressedCid.current = null;
                            return;
                          }
                          selectPlayer(item);
                        }}
                        player={item}
                      />
                    )}
                    showsVerticalScrollIndicator={false}
                    style={styles.resultList}
                  />
                )}
                {players.length > 0 && compareSlot !== '0' && compareSlot !== '1' && selectFor !== 'evolution' ? (
                  <View style={styles.compareTray}>
                    {renderCompareTraySlot(0)}
                    <Pressable
                      accessibilityHint={compareCount === 1 ? '한 선수만으로도 비교 화면을 열 수 있습니다' : undefined}
                      accessibilityLabel={compareCount === 2 ? '두 선수 비교 시작' : '선수 비교 화면 열기'}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: compareCount === 0 }}
                      disabled={compareCount === 0}
                      onPress={openCompareTray}
                      style={({ pressed }) => [
                        styles.compareTrayVs,
                        compareCount === 0 && styles.compareTrayVsDisabled,
                        compareCount === 1 && styles.compareTrayVsPartial,
                        compareCount === 2 && styles.compareTrayVsReady,
                        pressed && styles.compareTrayVsPressed,
                      ]}
                    >
                      <Text style={[styles.compareTrayVsText, compareCount === 2 && styles.compareTrayVsTextReady]}>
                        {compareCount === 2 ? '비교' : 'VS'}
                      </Text>
                      {compareCount > 0 && <Text style={[styles.compareTrayVsHint, compareCount === 2 && styles.compareTrayVsHintReady]}>
                        {compareCount === 2 ? '시작 ›' : '1/2'}
                      </Text>}
                    </Pressable>
                    {renderCompareTraySlot(1)}
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.noResultYet}>
                <Text style={styles.noResultTitle}>조회결과가 없습니다</Text>
                <Text style={styles.stateText}>조회조건을 설정하고 선수 검색을 눌러주세요.</Text>
                <Pressable onPress={() => setActiveView('conditions')} style={styles.retryButton}>
                  <Text style={styles.retryText}>조회조건 설정</Text>
                </Pressable>
              </View>
            )}
          </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: { alignItems: 'center', flexDirection: 'row', minHeight: 47, paddingHorizontal: 10, paddingVertical: 2 },
  backButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  backText: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 32, lineHeight: 34 },
  searchTitleBlock: { flex: 1 },
  headerSide: { width: 40 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21, letterSpacing: -0.6, textAlign: 'center' },
  viewTabs: { borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', height: 52 },
  viewTab: { alignItems: 'center', flex: 1, justifyContent: 'center', position: 'relative' },
  viewTabText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  viewTabTextActive: { color: colors.text },
  viewTabIndicator: { backgroundColor: colors.accent, bottom: -1, height: 3, left: 0, position: 'absolute', right: 0 },
  pagerViewport: { flex: 1, overflow: 'hidden' },
  pagerTrack: { flex: 1, flexDirection: 'row' },
  pagerPage: { flex: 1 },
  noResultYet: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.xl },
  noResultTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, marginBottom: 7 },
  searchBar: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    marginHorizontal: 12,
    minHeight: 42,
    overflow: 'hidden',
  },
  input: { color: colors.text, flex: 1, fontSize: 14, paddingHorizontal: 12, paddingVertical: 8 },
  clearButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 34 },
  clearButtonText: { color: colors.textSecondary, fontSize: 23, fontWeight: '300' },
  searchButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.accent,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  searchButtonText: { color: colors.accentForeground, fontSize: 14, fontWeight: '900' },
  buttonPressed: { opacity: 0.72 },
  resultStage: {
    borderTopColor: 'rgba(255,255,255,0.08)',
    borderTopWidth: StyleSheet.hairlineWidth,
    flex: 1,
    marginTop: 0,
    overflow: 'hidden',
    position: 'relative',
  },
  resultBackdrop: {
    backgroundColor: 'rgba(8, 12, 17, 0.72)',
    bottom: 0,
    left: 0,
    pointerEvents: 'none',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  resultHeader: {
    alignItems: 'center',
    backgroundColor: 'rgba(10, 13, 18, 0.76)',
    borderBottomColor: 'rgba(255,255,255,0.09)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 39,
    paddingHorizontal: 12,
    paddingVertical: 5,
    position: 'relative',
    zIndex: 20,
  },
  resultTitle: { color: colors.text, flex: 1, fontSize: 14, fontWeight: '800' },
  resultSortTrigger: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 28, paddingLeft: 10 },
  resultSortText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  resultSortChevron: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  resultSortMenu: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.border,
    borderWidth: 1,
    elevation: 20,
    position: 'absolute',
    right: 8,
    top: 35,
    width: 132,
    zIndex: 30,
  },
  resultSortOption: { justifyContent: 'center', minHeight: 38, paddingHorizontal: 11 },
  resultSortOptionText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  resultSortOptionTextSelected: { color: colors.accent, fontFamily: 'FCOAllSans-Bold' },
  resultList: { flex: 1 },
  list: { paddingBottom: 98 },
  compareTray: {
    alignItems: 'center',
    backgroundColor: colors.chrome,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    bottom: 0,
    elevation: 30,
    flexDirection: 'row',
    gap: 5,
    left: 0,
    minHeight: 76,
    paddingHorizontal: 8,
    paddingVertical: 6,
    position: 'absolute',
    right: 0,
    zIndex: 50,
  },
  compareTraySlot: {
    alignItems: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    height: 62,
    minWidth: 0,
    paddingHorizontal: 5,
  },
  compareTraySlotFilled: { backgroundColor: colors.surfaceRaised },
  compareTrayPlus: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 24, textAlign: 'center', width: 38 },
  compareTraySlotCopy: { flex: 1, minWidth: 0, paddingLeft: 3 },
  compareTrayName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  compareTrayEmpty: { color: colors.textSecondary },
  compareTrayHint: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 9, marginTop: 2 },
  compareTrayVs: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 7, borderWidth: 1, height: 62, justifyContent: 'center', width: 55 },
  compareTrayVsDisabled: { opacity: 0.5 },
  compareTrayVsPartial: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  compareTrayVsReady: { backgroundColor: colors.accent, borderColor: colors.accent, elevation: 5 },
  compareTrayVsPressed: { opacity: 0.7 },
  compareTrayVsText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  compareTrayVsTextReady: { color: colors.accentForeground },
  compareTrayVsHint: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 10, marginTop: 2 },
  compareTrayVsHintReady: { color: colors.accentForeground },
  emptyList: { flexGrow: 1, paddingHorizontal: spacing.lg },
  centerState: { alignItems: 'center', flex: 1, gap: spacing.sm, justifyContent: 'center', padding: spacing.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  stateText: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  footer: { alignItems: 'center', minHeight: 76, justifyContent: 'center' },
  footerText: { color: colors.textMuted, fontSize: 14 },
  retryButton: { borderColor: colors.accent, borderRadius: radii.pill, borderWidth: 1, marginTop: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  retryText: { color: colors.accent, fontSize: 13, fontWeight: '800' },
});
