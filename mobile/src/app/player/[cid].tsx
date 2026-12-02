import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector } from 'react-native-gesture-handler';

import { colors, radii, spacing } from '@/constants/theme';
import { EvolutionBadge } from '@/components/evolution-badge';
import { FootRatings } from '@/components/foot-ratings';
import { MpPrice } from '@/components/mp-price';
import { CompactPlayerCard } from '@/components/compact-player-card';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { resolveApiResourceUrl } from '@/services/api';
import { getAttachablePlayStyles, getPlayerDetail, getPlayerPriceHistory, getSimilarPlayers } from '@/features/players/api';
import { getStoredCompareSlots, saveStoredCompareSlots, type StoredCompareSlots } from '@/features/players/compare-storage';
import { EVOLUTION_INCREASES, getEvolvedOvr, getEvolvedStat, type EvolutionLevel } from '@/features/players/evolution';
import { getPrice, STAT_GROUPS } from '@/features/players/format';
import { getSkillStatBoost, initialSkillLevels, isSkillUnlocked, normalizeSkillPrerequisites, skillMaxLevel, skillPointsUsed, trimSkillLevelsToBudget, type SkillLevelSelection } from '@/features/players/skills';
import { getTrainingStatBoost, normalizeTrainingLevel, trainingIconUrl, type TrainingLevel } from '@/features/players/training';
import type { FilterOption, PlayerDetail, PlayerPlayStyle, PlayerPriceHistoryPoint, PlayerStatKey, PlayerSummary } from '@/features/players/types';
import { AddToSquad } from '@/features/squad/add-to-squad';
import { useSquad } from '@/features/squad/squad-context';
import { ReviewSection } from '@/features/reviews/review-section';
import { useAuth } from '@/features/auth/auth-context';
import { getFavoriteStatus, setFavoritePlayer } from '@/features/profile/api';
import { useTabSwipe } from '@/hooks/use-tab-swipe';

type DetailTab = 'info' | 'stats' | 'reviews';

const DETAIL_TABS = ['info', 'stats', 'reviews'] as const satisfies readonly DetailTab[];

function IdentityItem({ imageUrl, label, value }: { imageUrl?: string; label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={styles.identityItem}>
      <View style={styles.identityHeading}>
        <View style={styles.identityImageBox}>
          {imageUrl ? <Image cachePolicy="memory-disk" contentFit="contain" source={{ uri: resolveApiResourceUrl(imageUrl) }} style={styles.identityImage} /> : null}
        </View>
        <Text numberOfLines={1} style={styles.identityLabel}>{label}</Text>
      </View>
      <Text ellipsizeMode="tail" numberOfLines={1} style={styles.identityValue}>{value}</Text>
    </View>
  );
}

function CompareCardsIcon() {
  return (
    <View style={styles.compareVsBadge}>
      <Text style={styles.compareVsText}>VS</Text>
    </View>
  );
}

function ToggleTriangle({ compact = false, expanded }: { compact?: boolean; expanded: boolean }) {
  const halfWidth = compact ? 4 : 6;
  const triangleHeight = compact ? 7 : 10;
  return (
    <View
      aria-hidden
      style={[
        styles.toggleTriangle,
        { borderLeftWidth: halfWidth, borderRightWidth: halfWidth },
        expanded
          ? { borderBottomColor: colors.accent, borderBottomWidth: triangleHeight }
          : { borderTopColor: colors.accent, borderTopWidth: triangleHeight },
      ]}
    />
  );
}

const STAT_LABELS = Object.fromEntries(
  STAT_GROUPS.flatMap((group) => group.stats.map((stat) => [stat.key, stat.label])),
) as Partial<Record<PlayerStatKey, string>>;
const EMPTY_PLAY_STYLE_URL = '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/playstyle_empty.png';
const OUTFIELD_SUMMARY = [
  { keys: ['ACC', 'SPD'], label: '페이스' },
  { keys: ['FIN', 'SHO', 'LSA', 'POS', 'VOL', 'PEN'], label: '슈팅' },
  { keys: ['SPA', 'LPA', 'VIS', 'CRO', 'CUR', 'FRK'], label: '패스' },
  { keys: ['DRI', 'BAC', 'AGI', 'REA'], label: '드리블' },
  { keys: ['MRK', 'STT', 'SLT', 'AWR'], label: '수비' },
  { keys: ['STR', 'AGG', 'JMP'], label: '피지컬' },
] satisfies { keys: PlayerStatKey[]; label: string }[];
const GK_SUMMARY = [
  { keys: ['GKD', 'GKP', 'REF', 'HAN', 'GKK'], label: 'GK' },
  ...OUTFIELD_SUMMARY.slice(0, 1),
  { keys: ['PEN'], label: '슈팅' },
  ...OUTFIELD_SUMMARY.slice(2),
] satisfies { keys: PlayerStatKey[]; label: string }[];
const GK_DETAIL_GROUP = {
  title: '골키퍼',
  stats: [
    { key: 'GKD', label: '다이빙' },
    { key: 'GKP', label: 'GK 위치 선정' },
    { key: 'REF', label: '반사 신경' },
    { key: 'HAN', label: '핸들링' },
    { key: 'GKK', label: '킥' },
  ],
} satisfies { title: string; stats: { key: PlayerStatKey; label: string }[] };

function statValueColor(value: unknown) {
  if (typeof value !== 'number') return colors.text;
  if (value >= 320) return colors.statElite;
  if (value >= 300) return colors.statGreat;
  if (value >= 280) return colors.statHigh;
  return colors.text;
}

function workRateName(value: number | undefined) {
  return value === 2 ? '높음' : value === 1 ? '낮음' : '보통';
}

function staminaStars(stamina: unknown) {
  const value = typeof stamina === 'number' ? stamina : 0;
  return value >= 91 ? 5 : value >= 81 ? 4.5 : value >= 71 ? 4 : value >= 61 ? 3.5 : 3;
}

function StarRating({ value }: { value: number }) {
  return (
    <View accessibilityLabel={`${value}성`} style={styles.starRating}>
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.min(1, Math.max(0, value - index));
        return (
          <View key={index} style={styles.starSlot}>
            <Text style={styles.starBase}>★</Text>
            {fill > 0 && (
              <View style={[styles.starFillClip, fill < 1 && styles.starFillHalf]}>
                <Text style={styles.starFill}>★</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function playStyleIconUrl(option: FilterOption | PlayerPlayStyle | undefined) {
  if (!option) return undefined;
  return 'imageUrl' in option ? option.imageUrl ?? undefined : option.iconUrl;
}

function compactPrice(price: number) {
  if (price >= 100_000_000) {
    const value = price / 100_000_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1)}억`;
  }
  if (price >= 10_000) {
    const value = price / 10_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1)}만`;
  }
  return price.toLocaleString('ko-KR');
}

function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

function PriceHistoryGraph({ level, points }: { level: EvolutionLevel; points: PlayerPriceHistoryPoint[] }) {
  const [chartWidth, setChartWidth] = useState(0);
  if (points.length === 0) return null;
  const chartPoints = points;
  const prices = chartPoints.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min;
  const first = chartPoints[0];
  const last = chartPoints[chartPoints.length - 1];
  const change = last.price - first.price;
  const changeRate = first.price > 0 ? (change / first.price) * 100 : 0;
  const chartHeight = 68;
  const chartPadding = 5;
  const plotPoints = chartPoints.map((point, index) => ({
    x: chartPoints.length === 1 ? chartWidth / 2 : (index / (chartPoints.length - 1)) * chartWidth,
    y: range === 0
      ? chartHeight / 2
      : chartPadding + (1 - ((point.price - min) / range)) * (chartHeight - chartPadding * 2),
  }));

  return (
    <View style={styles.priceHistorySection}>
      <View style={styles.priceHistoryHeader}>
        <Text style={styles.priceChartEdgePrice}>{compactPrice(first.price)}</Text>
        <View style={styles.priceHistoryCurrent}>
          <Text style={styles.priceChartCurrent}>{compactPrice(last.price)} MP</Text>
          <Text style={[
            styles.priceHistoryChange,
            change > 0 ? styles.priceHistoryUp : change < 0 ? styles.priceHistoryDown : null,
          ]}>{change === 0 ? '0%' : `${change > 0 ? '+' : ''}${changeRate.toFixed(1)}%`}</Text>
        </View>
      </View>
      <View
        onLayout={(event) => setChartWidth(Math.floor(event.nativeEvent.layout.width))}
        style={[styles.priceChart, { height: chartHeight }]}>
        {chartWidth > 0 && plotPoints.slice(0, -1).map((point, index) => {
          const next = plotPoints[index + 1];
          const deltaX = next.x - point.x;
          const deltaY = next.y - point.y;
          const length = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
          return (
            <View
              key={`line-${chartPoints[index].observedAt}-${index}`}
              style={[
                styles.priceChartLine,
                {
                  left: (point.x + next.x) / 2 - length / 2,
                  top: (point.y + next.y) / 2 - 1,
                  transform: [{ rotateZ: `${Math.atan2(deltaY, deltaX)}rad` }],
                  width: length,
                },
              ]}
            />
          );
        })}
        {chartWidth > 0 && plotPoints.length === 1 ? <View style={styles.priceChartFlatLine} /> : null}
        {chartWidth > 0 && plotPoints.length > 0 ? (
          <View style={[styles.priceChartLastDot, { left: plotPoints[plotPoints.length - 1].x - 3, top: plotPoints[plotPoints.length - 1].y - 3 }]} />
        ) : null}
      </View>
      <View style={styles.priceChartDates}>
        <Text style={styles.priceChartDate}>{shortDate(first.observedAt)}</Text>
        <Text style={styles.priceChartDate}>{level}진</Text>
        <Text style={styles.priceChartDate}>{shortDate(last.observedAt)}</Text>
      </View>
    </View>
  );
}

export default function PlayerDetailScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const detailScrollRef = useRef<ScrollView>(null);
  const { entries, hydrated } = useSquad();
  const initializedSettings = useRef<string | null>(null);
  const params = useLocalSearchParams<{ cid: string; evolutionLevel?: string; squadSlotId?: string; trainingLevel?: string }>();
  const cid = Number(params.cid);
  const squadEntry = entries.find((entry) => entry.slotId === params.squadSlotId && entry.player.cid === cid);
  const requestedEvolutionLevel = Math.min(15, Math.max(0, Number(params.evolutionLevel) || 0)) as EvolutionLevel;
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const [evolutionLevel, setEvolutionLevel] = useState<EvolutionLevel>(requestedEvolutionLevel);
  const [evolutionPickerOpen, setEvolutionPickerOpen] = useState(false);
  const [priceLevelPickerOpen, setPriceLevelPickerOpen] = useState(false);
  const [priceGraphVisible, setPriceGraphVisible] = useState(false);
  const [skillPickerOpen, setSkillPickerOpen] = useState(false);
  const [trainingLevel, setTrainingLevel] = useState<TrainingLevel>(0);
  const [trainingPickerOpen, setTrainingPickerOpen] = useState(false);
  const [skillLevels, setSkillLevels] = useState<SkillLevelSelection>({});
  const [priceHistory, setPriceHistory] = useState<PlayerPriceHistoryPoint[]>([]);
  const [similarPlayers, setSimilarPlayers] = useState<PlayerSummary[]>([]);
  const [configuredPlayStyles, setConfiguredPlayStyles] = useState<string[]>([]);
  const [playStyleCatalog, setPlayStyleCatalog] = useState<FilterOption[]>([]);
  const [editingPlayStyleSlot, setEditingPlayStyleSlot] = useState<number | null>(null);
  const [requestError, setRequestError] = useState<{ cid: number; message: string } | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [favorite, setFavorite] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const favoriteBusyRef = useRef(false);
  const [detailSlide] = useState(() => new Animated.Value(0));
  const [detailOpacity] = useState(() => new Animated.Value(1));
  const invalidCid = !Number.isSafeInteger(cid) || cid <= 0;
  const visiblePlayer = player?.cid === cid ? player : null;
  const error = invalidCid
    ? '올바르지 않은 카드 ID입니다.'
    : requestError?.cid === cid
      ? requestError.message
      : null;
  const selectDetailTab = useCallback((tab: DetailTab) => {
    if (tab === activeTab) {
      detailScrollRef.current?.scrollTo({ animated: false, y: 0 });
      return;
    }

    const currentIndex = DETAIL_TABS.indexOf(activeTab);
    const nextIndex = DETAIL_TABS.indexOf(tab);
    detailSlide.stopAnimation();
    detailOpacity.stopAnimation();
    detailSlide.setValue(nextIndex > currentIndex ? 34 : -34);
    detailOpacity.setValue(0.82);
    setActiveTab(tab);
    requestAnimationFrame(() => {
      detailScrollRef.current?.scrollTo({ animated: false, y: 0 });
      Animated.parallel([
        Animated.timing(detailSlide, {
          duration: 190,
          toValue: 0,
          useNativeDriver: true,
        }),
        Animated.timing(detailOpacity, {
          duration: 150,
          toValue: 1,
          useNativeDriver: true,
        }),
      ]).start();
    });
  }, [activeTab, detailOpacity, detailSlide]);
  const detailSwipe = useTabSwipe({
    active: activeTab,
    onChange: selectDetailTab,
    order: DETAIL_TABS,
  });

  useEffect(() => {
    if (invalidCid) return;
    void retryCount;

    const controller = new AbortController();
    getPlayerDetail(cid, controller.signal)
      .then((loadedPlayer) => {
        if (controller.signal.aborted) return;
        setPlayer(loadedPlayer);
        setRequestError(null);
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setRequestError({
          cid,
          message: requestError instanceof Error ? requestError.message : '선수 상세를 불러오지 못했습니다.',
        });
      });
    return () => controller.abort();
  }, [cid, invalidCid, retryCount]);

  useEffect(() => {
    if (!visiblePlayer || (params.squadSlotId && !hydrated)) return;
    const settingsKey = JSON.stringify([cid, requestedEvolutionLevel, params.squadSlotId, params.trainingLevel]);
    if (initializedSettings.current === settingsKey) return;
    initializedSettings.current = settingsKey;
    // Initialize once per opened card; returning from placement keeps the user's settings.
    setEvolutionLevel(squadEntry?.evolutionLevel ?? requestedEvolutionLevel);
    setTrainingLevel(normalizeTrainingLevel(squadEntry?.trainingLevel ?? params.trainingLevel));
    setSkillLevels(squadEntry?.skillLevels ?? initialSkillLevels(visiblePlayer));
    const innate = visiblePlayer.staticPlayStyles_org ?? [];
    setConfiguredPlayStyles(squadEntry?.configuredPlayStyles ?? (visiblePlayer.staticPlayStyles ?? []).filter((id) => !innate.includes(id)));
  }, [cid, hydrated, params.squadSlotId, params.trainingLevel, requestedEvolutionLevel, squadEntry, visiblePlayer]);

  useFocusEffect(useCallback(() => {
    if (invalidCid || !token) {
      setFavorite(false);
      return;
    }
    const controller = new AbortController();
    getFavoriteStatus(cid, token, controller.signal)
      .then((status) => setFavorite(status.favorite))
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setFavorite(false);
      });
    return () => controller.abort();
  }, [cid, invalidCid, token]));

  useEffect(() => {
    const controller = new AbortController();
    getAttachablePlayStyles(controller.signal)
      .then(setPlayStyleCatalog)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useFocusEffect(useCallback(() => {
    if (invalidCid || !visiblePlayer) return;
    const controller = new AbortController();
    getPlayerPriceHistory(cid, evolutionLevel, controller.signal)
      .then(setPriceHistory)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setPriceHistory([]);
      });
    return () => controller.abort();
  }, [cid, evolutionLevel, invalidCid, visiblePlayer]));

  useEffect(() => {
    if (invalidCid || !visiblePlayer) return;
    const controller = new AbortController();
    void getSimilarPlayers(cid, evolutionLevel, 10, controller.signal)
      .then(setSimilarPlayers)
      .catch((requestError: unknown) => {
      if (requestError instanceof Error && requestError.name === 'AbortError') return;
      setSimilarPlayers([]);
    });

    return () => controller.abort();
  }, [cid, evolutionLevel, invalidCid, visiblePlayer]);

  const visibleStatGroups = useMemo(
    () =>
      visiblePlayer
        ? (visiblePlayer.position === 'GK' ? [GK_DETAIL_GROUP, ...STAT_GROUPS] : STAT_GROUPS).map((group) => ({
            ...group,
            stats: group.stats
              .map((stat) => {
                const evolved = getEvolvedStat(visiblePlayer, stat.key, evolutionLevel);
                return {
                  ...stat,
                  value: evolved === null ? null : evolved
                    + getTrainingStatBoost(visiblePlayer, stat.key, trainingLevel)
                    + getSkillStatBoost(visiblePlayer.skillBoosts ?? [], skillLevels, stat.key),
                };
              })
              .filter((stat) => stat.value !== null),
          })).filter((group) => group.stats.length > 0)
        : [],
    [evolutionLevel, skillLevels, trainingLevel, visiblePlayer],
  );
  const summaryMetrics = useMemo(() => {
    if (!visiblePlayer) return [];
    const groups = visiblePlayer.position === 'GK' ? GK_SUMMARY : OUTFIELD_SUMMARY;
    return groups.map((group) => {
      const values = group.keys
        .map((key) => {
          const evolved = getEvolvedStat(visiblePlayer, key, evolutionLevel);
          return evolved === null
            ? null
            : evolved
              + getTrainingStatBoost(visiblePlayer, key, trainingLevel)
              + getSkillStatBoost(visiblePlayer.skillBoosts ?? [], skillLevels, key);
        })
        .filter((value): value is number => value !== null);
      return {
        label: group.label,
        value: values.length
          ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
          : '—',
      };
    });
  }, [evolutionLevel, skillLevels, trainingLevel, visiblePlayer]);

  if (!visiblePlayer) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.stateScreen}>
        {error ? (
          <>
            <Text style={styles.errorTitle}>상세 정보를 열 수 없습니다</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => {
                setRequestError(null);
                setRetryCount((value) => value + 1);
              }}
              style={styles.retryButton}>
              <Text style={styles.retryText}>다시 시도</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text style={styles.errorText}>선수 상세를 불러오는 중</Text>
          </>
        )}
      </SafeAreaView>
    );
  }

  const playerDetail = visiblePlayer;
  const displayPlayer = { ...playerDetail, ovr: getEvolvedOvr(playerDetail, evolutionLevel) };
  const traits = Array.isArray(playerDetail.Trait) ? playerDetail.Trait : [];
  const playStyles = Array.isArray(playerDetail.playStyles) ? playerDetail.playStyles : [];
  const innatePlayStyles = playerDetail.staticPlayStyles_org ?? [];
  const playStyleSlotCount = Array.isArray(playerDetail.playStyleSlotMaxLevels)
    ? playerDetail.playStyleSlotMaxLevels.filter((level) => Number(level) > 0).length
    : Math.max(0, Number(playerDetail.playStyleSlotMaxLevels) || 0);
  const configurableSlotCount = Math.max(0, playStyleSlotCount - innatePlayStyles.length);
  const skillBoosts = playerDetail.skillBoosts ?? [];
  const usedSkillPoints = skillPointsUsed(skillLevels);
  const selectEvolutionLevel = (level: EvolutionLevel) => {
    setSkillLevels((current) => trimSkillLevelsToBudget(playerDetail.skillBoosts ?? [], current, level));
    setEvolutionLevel(level);
    if (level === 0) setSkillPickerOpen(false);
    setEvolutionPickerOpen(false);
    setPriceLevelPickerOpen(false);
  };
  const toggleFavorite = async () => {
    if (!token) {
      Alert.alert('로그인이 필요합니다', '관심 선수는 로그인 후 저장할 수 있습니다.', [
        { style: 'cancel', text: '취소' },
        { onPress: () => router.push('/auth'), text: '로그인' },
      ]);
      return;
    }
    if (favoriteBusyRef.current) return;
    favoriteBusyRef.current = true;
    const previousFavorite = favorite;
    setFavorite(!previousFavorite);
    setFavoriteBusy(true);
    try {
      const status = await setFavoritePlayer(cid, !previousFavorite, token);
      setFavorite(status.favorite);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (requestError) {
      setFavorite(previousFavorite);
      Alert.alert('관심 선수', requestError instanceof Error ? requestError.message : '관심 선수를 변경하지 못했습니다.');
    } finally {
      favoriteBusyRef.current = false;
      setFavoriteBusy(false);
    }
  };
  const openCompareWithSlot = (slot: 0 | 1, storedSlots: StoredCompareSlots) => {
    const nextSlots: StoredCompareSlots = [...storedSlots];
    nextSlots[slot] = {
      cid: playerDetail.cid,
      evolutionLevel,
      playerName: playerDetail.playerKor,
      skillLevels,
      trainingLevel,
    };
    const otherSlot = slot === 0 ? 1 : 0;
    if (nextSlots[otherSlot]?.cid === playerDetail.cid) nextSlots[otherSlot] = null;
    void saveStoredCompareSlots(nextSlots).catch(() => undefined);
    router.push({
      pathname: '/compare',
      params: {
        activeSlot: String(nextSlots[otherSlot] ? slot : otherSlot),
        ...(nextSlots[0] ? {
          leftCid: String(nextSlots[0].cid),
          leftLevel: String(nextSlots[0].evolutionLevel),
          leftSkills: JSON.stringify(nextSlots[0].skillLevels),
          leftTraining: String(nextSlots[0].trainingLevel),
        } : {}),
        ...(nextSlots[1] ? {
          rightCid: String(nextSlots[1].cid),
          rightLevel: String(nextSlots[1].evolutionLevel),
          rightSkills: JSON.stringify(nextSlots[1].skillLevels),
          rightTraining: String(nextSlots[1].trainingLevel),
        } : {}),
      },
    });
  };
  const chooseComparePlayer = async () => {
    const storedSlots = await getStoredCompareSlots();
    if (!storedSlots.some(Boolean)) {
      openCompareWithSlot(0, storedSlots);
      return;
    }
    router.push({
      pathname: '/compare',
      params: {
        pendingCid: String(playerDetail.cid),
        pendingLevel: String(evolutionLevel),
        pendingName: playerDetail.playerKor,
        pendingSkills: JSON.stringify(skillLevels),
        pendingTraining: String(trainingLevel),
        ...(storedSlots[0] ? {
          leftCid: String(storedSlots[0].cid),
          leftLevel: String(storedSlots[0].evolutionLevel),
          leftSkills: JSON.stringify(storedSlots[0].skillLevels),
          leftTraining: String(storedSlots[0].trainingLevel),
        } : {}),
        ...(storedSlots[1] ? {
          rightCid: String(storedSlots[1].cid),
          rightLevel: String(storedSlots[1].evolutionLevel),
          rightSkills: JSON.stringify(storedSlots[1].skillLevels),
          rightTraining: String(storedSlots[1].trainingLevel),
        } : {}),
      },
    });
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{
        headerRight: () => (
          <View style={styles.headerActions}>
            {!params.squadSlotId && (
              <AddToSquad
                configuredPlayStyles={configuredPlayStyles}
                evolutionLevel={evolutionLevel}
                player={playerDetail}
                skillLevels={skillLevels}
                trainingLevel={trainingLevel}
                variant="header"
              />
            )}
          </View>
        ),
        title: playerDetail.playerKor,
      }} />
      <View accessibilityRole="tablist" style={styles.topDetailTabs}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'info' }}
          onPress={() => selectDetailTab('info')}
          style={[styles.detailTab, activeTab === 'info' && styles.detailTabActive]}>
          <Text style={[styles.detailTabText, activeTab === 'info' && styles.detailTabTextActive]}>선수정보</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'stats' }}
          onPress={() => selectDetailTab('stats')}
          style={[styles.detailTab, activeTab === 'stats' && styles.detailTabActive]}>
          <Text style={[styles.detailTabText, activeTab === 'stats' && styles.detailTabTextActive]}>능력치</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'reviews' }}
          onPress={() => selectDetailTab('reviews')}
          style={[styles.detailTab, activeTab === 'reviews' && styles.detailTabActive]}>
          <Text style={[styles.detailTabText, activeTab === 'reviews' && styles.detailTabTextActive]}>후기</Text>
        </Pressable>
      </View>
      <Animated.View
        style={[
          styles.detailPager,
          { opacity: detailOpacity, transform: [{ translateX: detailSlide }] },
        ]}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, activeTab === 'reviews' && styles.reviewScrollContent]}
          ref={detailScrollRef}
          showsVerticalScrollIndicator={false}>
          <GestureDetector gesture={detailSwipe}>
            <View style={styles.detailSwipeContent}>
        {activeTab === 'info' && <View style={styles.profileCard}>
          <Pressable
            accessibilityLabel={favorite ? '관심 선수에서 삭제' : '관심 선수로 등록'}
            accessibilityRole="switch"
            accessibilityState={{ checked: favorite, disabled: favoriteBusy }}
            disabled={favoriteBusy}
            hitSlop={8}
            onPress={() => void toggleFavorite()}
            style={({ pressed }) => [
              styles.favoriteSwitch,
              favorite && styles.favoriteSwitchActive,
              (pressed || favoriteBusy) && styles.favoriteButtonPressed,
            ]}>
            <View style={[styles.favoriteSwitchThumb, favorite && styles.favoriteSwitchThumbActive]}>
              <Text style={[styles.favoriteSwitchStar, favorite && styles.favoriteIconActive]}>{favorite ? '★' : '☆'}</Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityLabel="비교할 선수 선택"
            hitSlop={8}
            onPress={() => void chooseComparePlayer()}
            style={({ pressed }) => [styles.profileCompareButton, pressed && styles.favoriteButtonPressed]}>
            <CompareCardsIcon />
          </Pressable>
          <View style={styles.cardVisual}>
            <PlayerCardVisual configuredPlayStyles={configuredPlayStyles} evolutionLevel={evolutionLevel} player={displayPlayer} size={153} />
          </View>
          <View style={styles.profilePricePill}>
            <MpPrice iconSize={14} price={getPrice(playerDetail, evolutionLevel)} textStyle={styles.profilePriceText} />
          </View>
          {playerDetail.classes.length > 0 && (
            <Text numberOfLines={1} style={styles.classLine}>{playerDetail.classes.map((playerClass) => playerClass.name).join(' · ')}</Text>
          )}

          <View style={styles.profileCore}>
            <View style={styles.profileCoreRow}>
              <Text style={styles.profileCoreLabel}>고유 개인기:</Text>
              <Text numberOfLines={1} style={styles.profileCoreValue}>{playerDetail.skillMovesName || '—'}</Text>
            </View>
            <View style={styles.profileRatingRow}>
              <View style={styles.profileRatingItem}>
                <Text style={styles.profileCoreLabel}>개인기</Text>
                <StarRating value={Math.min(5, Math.max(1, (playerDetail.skillMovesLevel ?? 0) + 1))} />
              </View>
              <View style={styles.profileRatingItem}>
                <Text style={styles.profileCoreLabel}>체력</Text>
                <StarRating value={staminaStars(playerDetail.STA)} />
              </View>
            </View>
          </View>

          <View style={styles.profileFootRow}>
            <FootRatings footL={playerDetail.footL} footR={playerDetail.footR} mainFoot={playerDetail.mainFoot} weakFoot={playerDetail.WFA} />
          </View>
          {traits.length > 0 && (
            <View style={styles.profileTraits}>
              {traits.map((trait) => (
                <View accessibilityLabel={trait.name} key={String(trait.id)} style={styles.profileTraitIconBox}>
                  {trait.iconUrl ? (
                    <Image cachePolicy="memory-disk" contentFit="contain" source={{ uri: resolveApiResourceUrl(trait.iconUrl) }} style={styles.profileTraitIcon} />
                  ) : (
                    <Text numberOfLines={1} style={styles.profileTraitFallback}>{trait.name}</Text>
                  )}
                </View>
              ))}
            </View>
          )}
          <Text style={styles.profilePhysical}>
            {playerDetail.height ?? '—'}cm　·　{playerDetail.weight ?? '—'}kg　·　{playerDetail.bodyType || '체형 정보 없음'}
          </Text>
          <View style={styles.profileWorkRates}>
            <View style={styles.profileWorkRateRow}>
              <Text style={styles.profileWorkRate}>공격 활동량:</Text>
              <Text style={styles.profileWorkRateValue}>{workRateName(playerDetail.attWorkRate)}</Text>
            </View>
            <View style={styles.profileWorkRateRow}>
              <Text style={styles.profileWorkRate}>수비 활동량:</Text>
              <Text style={styles.profileWorkRateValue}>{workRateName(playerDetail.defWorkRate)}</Text>
            </View>
          </View>
          <View style={styles.identityGrid}>
            <IdentityItem imageUrl={playerDetail.assets?.team} label="클럽" value={playerDetail.team} />
            <IdentityItem imageUrl={playerDetail.assets?.league} label="리그" value={playerDetail.league} />
            <IdentityItem imageUrl={playerDetail.assets?.flag} label="국가" value={playerDetail.nation} />
          </View>
        </View>}

        {activeTab === 'info' ? <>
          <View style={styles.evolutionSelector}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: priceLevelPickerOpen }}
              onPress={() => setPriceLevelPickerOpen((current) => !current)}
              style={[styles.evolutionHeading, priceLevelPickerOpen && styles.evolutionHeadingOpen]}>
              <View style={styles.evolutionStage}>
                <EvolutionBadge level={evolutionLevel} size={34} />
                <Text style={styles.selectedPriceLevel}>{evolutionLevel}진</Text>
              </View>
              <MpPrice iconSize={16} price={getPrice(playerDetail, evolutionLevel)} style={styles.selectedPriceRow} textStyle={styles.selectedPrice} />
              <ToggleTriangle expanded={priceLevelPickerOpen} />
            </Pressable>
            {priceLevelPickerOpen && (
              <ScrollView nestedScrollEnabled showsVerticalScrollIndicator style={styles.evolutionLevels}>
                {EVOLUTION_INCREASES.map((_, index) => {
                  const selected = evolutionLevel === index;
                  return (
                    <Pressable key={index} onPress={() => selectEvolutionLevel(index as EvolutionLevel)} style={[styles.evolutionLevel, selected && styles.evolutionLevelSelected]}>
                      <EvolutionBadge level={index} size={36} />
                      <Text style={[styles.evolutionLevelText, selected && styles.evolutionLevelTextSelected]}>{index}진</Text>
                      <MpPrice iconSize={14} price={getPrice(playerDetail, index)} style={styles.evolutionPriceRow} textStyle={[styles.evolutionPrice, selected && styles.evolutionPriceSelected]} />
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: priceGraphVisible }}
              onPress={() => setPriceGraphVisible((current) => !current)}
              style={styles.marketLink}>
              <Text style={styles.marketLinkLabel}>최근 시세</Text>
              <View style={styles.marketLinkActionRow}>
                <Text style={styles.marketLinkAction}>그래프 보기</Text>
                <ToggleTriangle compact expanded={priceGraphVisible} />
              </View>
            </Pressable>
          </View>
          {priceGraphVisible && <PriceHistoryGraph level={evolutionLevel} points={priceHistory} />}
        </> : null}

        {activeTab === 'stats' ? <>
          <View style={styles.evolutionSelector}>
            <View style={styles.abilityControls}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: evolutionPickerOpen }}
                onPress={() => {
                  setEvolutionPickerOpen((current) => !current);
                  setTrainingPickerOpen(false);
                  setSkillPickerOpen(false);
                }}
                style={[styles.abilityControl, evolutionPickerOpen && styles.abilityControlActive]}>
                <EvolutionBadge level={evolutionLevel} size={25} />
                <View style={styles.abilityControlCopy}>
                  <Text style={styles.abilityControlLabel}>진화</Text>
                  <Text style={styles.abilityControlValue}>{evolutionLevel}진</Text>
                </View>
                <Text style={styles.abilityArrow}>{evolutionPickerOpen ? '▴' : '▾'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: trainingPickerOpen }}
                onPress={() => {
                  setTrainingPickerOpen((current) => !current);
                  setEvolutionPickerOpen(false);
                  setSkillPickerOpen(false);
                }}
                style={[styles.abilityControl, trainingPickerOpen && styles.abilityControlActive]}>
                <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(trainingIconUrl(playerDetail, trainingLevel)) }} style={styles.trainingControlIcon} />
                <View style={styles.abilityControlCopy}>
                  <Text style={styles.abilityControlLabel}>훈련</Text>
                  <Text style={styles.abilityControlValue}>{trainingLevel}</Text>
                </View>
                <Text style={styles.abilityArrow}>{trainingPickerOpen ? '▴' : '▾'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: evolutionLevel === 0, expanded: skillPickerOpen }}
                disabled={evolutionLevel === 0 || skillBoosts.length === 0}
                onPress={() => {
                  setSkillPickerOpen((current) => !current);
                  setEvolutionPickerOpen(false);
                  setTrainingPickerOpen(false);
                }}
                style={[styles.abilityControl, skillPickerOpen && styles.abilityControlActive, (evolutionLevel === 0 || skillBoosts.length === 0) && styles.abilityControlDisabled]}>
                {skillBoosts[0]?.iconUrl ? <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(skillBoosts[0].iconUrl) }} style={styles.trainingControlIcon} /> : null}
                <View style={styles.abilityControlCopy}>
                  <Text style={styles.abilityControlLabel}>스킬부스트</Text>
                  <Text style={styles.abilityControlValue}>{usedSkillPoints}/{evolutionLevel}P</Text>
                </View>
                <Text style={styles.abilityArrow}>{skillPickerOpen ? '▴' : '▾'}</Text>
              </Pressable>
            </View>
            {evolutionPickerOpen && (
              <View style={styles.abilityEvolutionGrid}>
                {EVOLUTION_INCREASES.map((_, index) => {
                  const selected = evolutionLevel === index;
                  return (
                    <Pressable key={index} onPress={() => selectEvolutionLevel(index as EvolutionLevel)} style={[styles.abilityEvolutionOption, selected && styles.trainingOptionSelected]}>
                      <EvolutionBadge level={index} size={28} />
                      <Text style={[styles.trainingOptionText, selected && styles.trainingOptionTextSelected]}>{index}진</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {trainingPickerOpen && (
              <View style={styles.trainingGrid}>
                {Array.from({ length: 11 }, (_, index) => {
                  const selected = trainingLevel === index;
                  return (
                    <Pressable
                      key={index}
                      onPress={() => {
                        setTrainingLevel(index as TrainingLevel);
                        setTrainingPickerOpen(false);
                      }}
                      style={[styles.trainingOption, selected && styles.trainingOptionSelected]}>
                      <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(trainingIconUrl(playerDetail, index)) }} style={styles.trainingOptionIcon} />
                      <Text style={[styles.trainingOptionText, selected && styles.trainingOptionTextSelected]}>{index}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {skillBoosts.length > 0 && skillPickerOpen && (
            <View style={styles.skillSection}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: evolutionLevel === 0, expanded: skillPickerOpen }}
                disabled={evolutionLevel === 0}
                onPress={() => setSkillPickerOpen((current) => !current)}
                style={[styles.skillToggle, evolutionLevel === 0 && styles.skillToggleDisabled]}>
                <Text style={styles.skillToggleTitle}>스킬부스트</Text>
                <Text style={styles.skillBudget}>{usedSkillPoints} / {evolutionLevel} P</Text>
                <Text style={[styles.evolutionArrow, evolutionLevel === 0 && styles.skillToggleArrowDisabled]}>{skillPickerOpen ? '▴' : '▾'}</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="스킬부스트 펼치기"
                accessibilityRole="button"
                accessibilityState={{ disabled: evolutionLevel === 0, expanded: skillPickerOpen }}
                disabled={evolutionLevel === 0}
                onPress={() => setSkillPickerOpen((current) => !current)}
                style={({ pressed }) => [styles.skillSummaryList, pressed && styles.skillSummaryPressed]}>
                {skillBoosts.map((skill) => (
                  <View key={`summary-${skill.id}`} style={styles.skillSummaryItem}>
                    {skill.iconUrl ? <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(skill.iconUrl) }} style={styles.skillSummaryIcon} /> : null}
                    <Text numberOfLines={1} style={styles.skillSummaryName}>{skill.name}</Text>
                    <Text style={styles.skillSummaryLevel}>Lv.{skillLevels[skill.id] ?? 0}</Text>
                  </View>
                ))}
              </Pressable>
              {skillPickerOpen && (
                <View style={styles.skillList}>
                  {skillBoosts.map((skill) => {
                    const selectedLevel = skillLevels[skill.id] ?? 0;
                    const maxLevel = skillMaxLevel(skill);
                    const unlocked = isSkillUnlocked(skill, skillLevels);
                    const stats = Array.from(new Set(skill.levels.flatMap((level) => Object.keys(level.stats)))) as PlayerStatKey[];
                    return (
                      <View key={skill.id} style={styles.skillRow}>
                        {skill.iconUrl ? <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(skill.iconUrl) }} style={styles.skillIcon} /> : null}
                        <View style={styles.skillCopy}>
                          <View style={styles.skillNameRow}>
                            <Text numberOfLines={1} style={styles.skillName}>{skill.name}</Text>
                            <Text style={[
                              styles.skillType,
                              skill.category === 'ULTIMATE'
                                ? styles.skillTypeUltimate
                                : skill.category === 'LEGACY'
                                  ? styles.skillTypeLegacy
                                  : styles.skillTypeBase,
                            ]}>{skill.category === 'ULTIMATE' ? 'ULTIMATE' : skill.category === 'LEGACY' ? 'LEGACY' : 'BASE'}</Text>
                          </View>
                          <Text numberOfLines={2} style={styles.skillStats}>
                            {stats.map((stat) => `${STAT_LABELS[stat] ?? stat} +${getSkillStatBoost([skill], skillLevels, stat)}`).join(' · ')}
                          </Text>
                          {skill.category === 'ULTIMATE' && playerDetail.potentialPosition ? (
                            <Text style={styles.positionUnlock}>부포지션 {playerDetail.potentialPosition}</Text>
                          ) : null}
                          {!unlocked && skill.prerequisite ? (
                            <Text style={styles.skillLocked}>선행 스킬 Lv.{skill.prerequisite.level} 필요</Text>
                          ) : null}
                        </View>
                        <View style={styles.skillStepper}>
                          <Pressable
                            disabled={selectedLevel <= 0}
                            onPress={() => setSkillLevels((current) => normalizeSkillPrerequisites(skillBoosts, { ...current, [skill.id]: Math.max(0, selectedLevel - 1) }))}
                            style={[styles.stepButton, selectedLevel <= 0 && styles.stepButtonDisabled]}>
                            <Text style={styles.stepButtonText}>−</Text>
                          </Pressable>
                          <Text style={styles.skillLevel}>{selectedLevel}/{maxLevel}</Text>
                          <Pressable
                            disabled={!unlocked || selectedLevel >= maxLevel || usedSkillPoints >= evolutionLevel}
                            onPress={() => setSkillLevels((current) => ({ ...current, [skill.id]: selectedLevel + 1 }))}
                            style={[styles.stepButton, (!unlocked || selectedLevel >= maxLevel || usedSkillPoints >= evolutionLevel) && styles.stepButtonDisabled]}>
                            <Text style={styles.stepButtonText}>＋</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

        {(playStyleSlotCount > 0 || innatePlayStyles.length > 0) && (
          <View style={[styles.section, styles.playStyleSection]}>
            <View style={styles.playStyleSlots}>
              {innatePlayStyles.map((id) => {
                const metadata = playStyles.find((style) => style.id === id) ?? playStyleCatalog.find((style) => style.id === id);
                const iconUrl = playStyleIconUrl(metadata) ?? `/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/playstyle/playstyle_64/${id}.png`;
                return (
                  <View key={`innate-${id}`} style={styles.playStyleSlot}>
                    <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(iconUrl) }} style={styles.playStyleSlotIcon} />
                    <View style={styles.lockBadge}><Text style={styles.lockText}>고유</Text></View>
                    <Text numberOfLines={1} style={styles.playStyleSlotName}>{metadata?.name ?? id}</Text>
                  </View>
                );
              })}
              {Array.from({ length: configurableSlotCount }, (_, index) => {
                const id = configuredPlayStyles[index];
                const metadata = playStyleCatalog.find((style) => style.id === id) ?? playStyles.find((style) => style.id === id);
                const iconUrl = id
                  ? playStyleIconUrl(metadata) ?? `/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/playstyle/playstyle_64/${id}.png`
                  : EMPTY_PLAY_STYLE_URL;
                return (
                  <Pressable key={`slot-${index}`} onPress={() => setEditingPlayStyleSlot(index)} style={styles.playStyleSlot}>
                    <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(iconUrl) }} style={styles.playStyleSlotIcon} />
                    <Text numberOfLines={1} style={styles.playStyleSlotName}>{metadata?.name ?? (id ? id : '추가')}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={[styles.section, styles.statsSection]}>
          <View style={styles.summaryBand}>
            {summaryMetrics.map((metric) => (
              <View key={metric.label} style={styles.summaryMetric}>
                <Text style={styles.summaryMetricLabel}>{metric.label}</Text>
                <Text style={[styles.summaryStatValue, { color: statValueColor(metric.value) }]}>{metric.value}</Text>
              </View>
            ))}
          </View>
          <View style={styles.statsDivider} />
          <View style={styles.statsGrid}>
            {visibleStatGroups.map((group) => (
              <View key={group.title} style={styles.statGroup}>
                <Text style={styles.statGroupTitle}>{group.title}</Text>
                {group.stats.map((stat) => (
                  <View key={stat.key} style={styles.statRow}>
                    <Text style={styles.statLabel}>{stat.label}</Text>
                    <Text style={[styles.statValue, { color: statValueColor(stat.value) }]}>{stat.value}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
          </View>

        </> : activeTab === 'reviews' ? <ReviewSection cid={playerDetail.cid} /> : null}
            </View>
          </GestureDetector>
          {activeTab === 'info' && similarPlayers.length > 0 ? (
          <View style={styles.similarSection}>
            <View style={styles.similarHeader}>
              <Text style={styles.similarTitle}>비슷한 선수</Text>
            </View>
            <ScrollView
              contentContainerStyle={styles.similarRail}
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}>
              {similarPlayers.map((similarPlayer) => (
                <CompactPlayerCard key={similarPlayer.cid} player={similarPlayer} showPrice size={88} />
              ))}
            </ScrollView>
          </View>
        ) : null}
        </ScrollView>
      </Animated.View>
      <Modal animationType="fade" onRequestClose={() => setEditingPlayStyleSlot(null)} transparent visible={editingPlayStyleSlot !== null}>
        <Pressable onPress={() => setEditingPlayStyleSlot(null)} style={styles.playStyleOverlay}>
          <Pressable onPress={() => undefined} style={styles.playStylePicker}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>플레이스타일 선택</Text>
              <Pressable onPress={() => setEditingPlayStyleSlot(null)}><Text style={styles.modalClose}>닫기</Text></Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.playStyleCatalog}>
              {editingPlayStyleSlot !== null && configuredPlayStyles[editingPlayStyleSlot] && (
                <Pressable
                  onPress={() => {
                    setConfiguredPlayStyles((current) => current.filter((_, index) => index !== editingPlayStyleSlot));
                    setEditingPlayStyleSlot(null);
                  }}
                  style={styles.removePlayStyle}>
                  <Text style={styles.removePlayStyleText}>이 슬롯 비우기</Text>
                </Pressable>
              )}
              {playStyleCatalog.filter((option) => (
                !innatePlayStyles.includes(option.id)
                && !configuredPlayStyles.some((id, index) => id === option.id && index !== editingPlayStyleSlot)
              )).map((option) => (
                <Pressable
                  key={option.id}
                  onPress={() => {
                    if (editingPlayStyleSlot === null) return;
                    setConfiguredPlayStyles((current) => {
                      const next = [...current];
                      next[editingPlayStyleSlot] = option.id;
                      return next.filter(Boolean).slice(0, configurableSlotCount);
                    });
                    setEditingPlayStyleSlot(null);
                  }}
                  style={styles.catalogOption}>
                  {option.imageUrl && <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(option.imageUrl) }} style={styles.catalogIcon} />}
                  <Text style={styles.catalogName}>{option.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      {params.squadSlotId && (
        <SafeAreaView edges={['bottom']} style={styles.footerSafeArea}>
          <View style={styles.contextualRegister}>
            <AddToSquad configuredPlayStyles={configuredPlayStyles} evolutionLevel={evolutionLevel} player={playerDetail} skillLevels={skillLevels} targetSlotId={params.squadSlotId} trainingLevel={trainingLevel} variant="footer" />
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  detailPager: { flex: 1 },
  detailSwipeContent: { gap: spacing.md },
  stateScreen: { alignItems: 'center', backgroundColor: colors.background, flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.xl },
  errorTitle: { color: colors.text, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  errorText: { color: colors.textSecondary, lineHeight: 21, textAlign: 'center' },
  retryButton: { borderColor: colors.accent, borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  retryText: { color: colors.accent, fontWeight: '800' },
  scrollContent: { backgroundColor: colors.background, gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xs },
  reviewScrollContent: { gap: 0, paddingHorizontal: 0, paddingTop: 0 },
  profileCard: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 4, borderWidth: 1, overflow: 'hidden', paddingHorizontal: 14, paddingTop: 6, position: 'relative' },
  headerActions: { alignItems: 'center', flexDirection: 'row', marginRight: 9 },
  compareVsBadge: { alignItems: 'center', backgroundColor: colors.background, borderColor: colors.accent, borderRadius: 12, borderWidth: 1, height: 24, justifyContent: 'center', minWidth: 36, paddingHorizontal: 7 },
  compareVsText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  favoriteButtonPressed: { opacity: 0.55 },
  favoriteSwitch: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 13, borderWidth: 1, height: 26, left: 8, padding: 2, position: 'absolute', top: 8, width: 48, zIndex: 4 },
  favoriteSwitchActive: { backgroundColor: 'rgba(50, 156, 255, 0.2)', borderColor: colors.accentBlue },
  favoriteSwitchThumb: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: 10, height: 20, justifyContent: 'center', width: 20 },
  favoriteSwitchThumbActive: { transform: [{ translateX: 21 }] },
  favoriteSwitchStar: { color: colors.textSecondary, fontFamily: 'System', fontSize: 14, lineHeight: 17 },
  favoriteIconActive: { color: colors.accentBlue },
  profileCompareButton: { alignItems: 'center', height: 34, justifyContent: 'center', position: 'absolute', right: 8, top: 4, width: 40, zIndex: 4 },
  profileHero: { alignItems: 'center', flexDirection: 'row', minHeight: 176 },
  cardVisual: { alignItems: 'center', justifyContent: 'center' },
  cardPrice: { justifyContent: 'center', marginTop: 4, maxWidth: 162 },
  cardPriceText: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 12, textAlign: 'center' },
  profileSummary: { flex: 1, minWidth: 0, paddingLeft: 5, paddingRight: 25, paddingTop: 10 },
  profileHeadline: { alignItems: 'baseline', flexDirection: 'row', gap: 6, marginTop: 2 },
  profilePosition: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  profileOvr: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  profileBody: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 9, minWidth: 0 },
  profileBodyText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  profileBodyDivider: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  profileBodyType: { flexShrink: 1 },
  profileActivityGroup: { marginBottom: 2, marginTop: 4 },
  profileActivityRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 21 },
  profileActivityLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  profileActivityValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  profileInfoLine: { alignItems: 'center', flexDirection: 'row', minHeight: 27 },
  profileRatingLine: { minHeight: 18 },
  profileInfoLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, width: 43 },
  profileInfoValue: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13, minWidth: 0 },
  ovrRow: { alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm },
  ovr: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 27, letterSpacing: -1 },
  position: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  name: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 20, letterSpacing: -0.5 },
  englishName: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 1 },
  classLine: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13, maxWidth: '94%', textAlign: 'center' },
  profilePricePill: { alignItems: 'center', justifyContent: 'center', marginTop: 1, minHeight: 21 },
  profilePriceText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  profileCore: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 6, maxWidth: 320, paddingVertical: 4, width: '100%' },
  profileCoreRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', minHeight: 26 },
  profileCoreLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginRight: 8 },
  profileCoreValue: { color: colors.text, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  profileRatingRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', minHeight: 28 },
  profileRatingItem: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', paddingHorizontal: 8 },
  profileFootRow: { alignItems: 'center', justifyContent: 'center', marginTop: 4, minHeight: 29 },
  profilePhysical: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginTop: 5, textAlign: 'center' },
  profileWorkRates: { alignItems: 'center', marginTop: 2 },
  profileWorkRateRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 20 },
  profileWorkRate: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  profileWorkRateValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, lineHeight: 21 },
  trade: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  untradeable: { color: colors.textMuted },
  heroFacts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 7 },
  heroFact: { borderLeftColor: colors.border, borderLeftWidth: 1, marginBottom: 4, paddingLeft: 6, width: '50%' },
  heroFactLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  heroFactValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginTop: 1 },
  footRatings: { marginTop: 5 },
  profileDivider: { backgroundColor: colors.border, height: StyleSheet.hairlineWidth, marginVertical: 8 },
  summaryBand: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 8, borderWidth: 1, flexDirection: 'row', overflow: 'hidden', padding: 3 },
  summaryMetric: { alignItems: 'center', backgroundColor: colors.background, borderRadius: 5, flex: 1, justifyContent: 'center', marginHorizontal: 1, minHeight: 52, minWidth: 0, paddingHorizontal: 1 },
  summaryMetricValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 24 },
  summaryStatValue: { fontFamily: 'FCOAllSans-Bold', fontSize: 18, marginTop: 2 },
  summaryMetricLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 10 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  quickItem: { minHeight: 50, paddingHorizontal: 9, paddingVertical: 7 },
  quickItemThird: { width: '33.333%' },
  quickItemHalf: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, width: '50%' },
  quickLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  quickValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginTop: 3 },
  starRating: { flexDirection: 'row', gap: 1 },
  starSlot: { height: 14, position: 'relative', width: 13 },
  starBase: { color: '#4C4D58', fontFamily: 'System', fontSize: 13, left: 0, lineHeight: 14, position: 'absolute', top: 0 },
  starFillClip: { height: 14, left: 0, overflow: 'hidden', position: 'absolute', top: 0, width: '100%' },
  starFillHalf: { width: '50%' },
  starFill: { color: colors.warning, fontFamily: 'System', fontSize: 13, left: 0, lineHeight: 14, position: 'absolute', top: 0, width: 13 },
  footerSafeArea: { backgroundColor: colors.chrome, borderTopColor: colors.border, borderTopWidth: 1, elevation: 12, shadowColor: '#000', shadowOffset: { height: -3, width: 0 }, shadowOpacity: 0.28, shadowRadius: 6 },
  contextualRegister: { minHeight: 54, paddingHorizontal: 12, paddingVertical: 6 },
  stickyActions: { flexDirection: 'row', gap: 7, paddingHorizontal: 10, paddingTop: 7 },
  stickyCompareButton: { alignItems: 'center', borderColor: colors.accent, borderRadius: radii.sm, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 40 },
  stickyCompareText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  stickyRegisterButton: { flex: 1 },
  topDetailTabs: { backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row' },
  detailTab: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 3, flex: 1, justifyContent: 'center', minHeight: 48 },
  detailTabActive: { borderBottomColor: colors.accent },
  detailTabText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  detailTabTextActive: { color: colors.text },
  evolutionSelector: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 12, borderWidth: 1, overflow: 'hidden', padding: 6 },
  abilityControls: { flexDirection: 'row', gap: 5 },
  abilityControl: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, flex: 1, flexDirection: 'row', minHeight: 45, minWidth: 0, paddingHorizontal: 5 },
  abilityControlActive: { borderColor: colors.accent },
  abilityControlDisabled: { opacity: 0.4 },
  abilityControlCopy: { flex: 1, minWidth: 0, paddingLeft: 4 },
  abilityControlLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10 },
  abilityControlValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginTop: 1 },
  abilityArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 10 },
  abilityEvolutionGrid: { borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, paddingTop: 4 },
  abilityEvolutionOption: { alignItems: 'center', borderColor: 'transparent', borderWidth: 1, justifyContent: 'center', minHeight: 52, width: '16.6667%' },
  trainingControlIcon: { height: 25, width: 25 },
  trainingGrid: { borderColor: colors.border, borderTopWidth: 0, borderWidth: 1, flexDirection: 'row', flexWrap: 'wrap', marginTop: 5, padding: 4 },
  trainingOption: { alignItems: 'center', borderColor: 'transparent', borderWidth: 1, flexDirection: 'row', justifyContent: 'center', minHeight: 38, width: '16.666%' },
  trainingOptionSelected: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  trainingOptionIcon: { height: 23, width: 23 },
  trainingOptionText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginLeft: 2 },
  trainingOptionTextSelected: { color: colors.text },
  evolutionHeading: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', minHeight: 52, paddingHorizontal: 10 },
  evolutionHeadingOpen: { borderBottomColor: colors.border },
  evolutionStage: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  selectedPriceLevel: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  selectedPrice: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 14, textAlign: 'right' },
  selectedPriceRow: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 10 },
  evolutionArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 15, textAlign: 'center', width: 22 },
  toggleTriangle: { borderLeftColor: 'transparent', borderRightColor: 'transparent', height: 0, marginHorizontal: 4, width: 0 },
  evolutionLevels: { borderBottomColor: colors.border, borderLeftColor: colors.border, borderRightColor: colors.border, borderWidth: 1, borderTopWidth: 0, maxHeight: 232 },
  marketLink: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 35, paddingHorizontal: 10 },
  marketLinkLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  marketLinkAction: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  marketLinkActionRow: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  evolutionLevel: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 58, paddingHorizontal: 10 },
  evolutionLevelSelected: { backgroundColor: colors.surfaceRaised },
  evolutionLevelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginLeft: 7 },
  evolutionLevelTextSelected: { color: colors.text },
  evolutionPrice: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, textAlign: 'right' },
  evolutionPriceRow: { flex: 1, justifyContent: 'flex-end', paddingLeft: 8 },
  evolutionPriceSelected: { color: colors.warning },
  classRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  classChip: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, flexDirection: 'row', gap: spacing.sm, paddingHorizontal: 10, paddingVertical: 6 },
  classImage: { height: 20, width: 20 },
  classText: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  section: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 12, borderWidth: 1, gap: spacing.md, padding: spacing.md },
  statsSection: { gap: 7, padding: 9 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  sectionTitleRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sectionCount: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  sectionDescriptionStandalone: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  identityGrid: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', marginTop: 3, overflow: 'hidden', paddingTop: 6, width: '100%' },
  identityItem: { minHeight: 43, minWidth: 0, overflow: 'hidden', paddingHorizontal: 5, width: '33.333%' },
  identityHeading: { alignItems: 'center', flexDirection: 'row', minWidth: 0 },
  identityImageBox: { alignItems: 'center', flexShrink: 0, height: 20, justifyContent: 'center', width: 20 },
  identityImage: { height: 18, width: 18 },
  identityLabel: { color: colors.textMuted, flexShrink: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginLeft: 3 },
  identityValue: { alignSelf: 'stretch', color: colors.textSecondary, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginTop: 2, overflow: 'hidden', textAlign: 'center', width: '100%' },
  profileTraits: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 4, paddingTop: 5 },
  profileTraitIconBox: { alignItems: 'center', backgroundColor: colors.background, borderRadius: 8, height: 40, justifyContent: 'center', width: 40 },
  profileTraitIcon: { height: 34, width: 34 },
  profileTraitFallback: { color: colors.textSecondary, fontSize: 8, paddingHorizontal: 2, textAlign: 'center' },
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  infoItem: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4, paddingVertical: 10, width: '50%' },
  infoLabel: { color: colors.textMuted, fontSize: 13 },
  infoValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  priceRow: { flexDirection: 'row', gap: spacing.sm, paddingBottom: spacing.xs },
  priceCard: { backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, gap: 6, minWidth: 122, padding: 12 },
  priceCardSelected: { borderColor: colors.accent, borderWidth: 1 },
  priceLevel: { color: colors.textSecondary, fontSize: 13, fontWeight: '900' },
  priceValue: { color: colors.warning, fontSize: 13, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  traitChip: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, flexDirection: 'row', gap: 7, paddingHorizontal: 12, paddingVertical: 8 },
  traitIcon: { height: 24, width: 24 },
  traitText: { color: colors.textSecondary, fontSize: 14, fontWeight: '700' },
  playStyleSection: { padding: 7 },
  playStyleSlots: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  playStyleSlot: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 6, borderWidth: 1, justifyContent: 'center', minHeight: 62, padding: 4, position: 'relative', width: 64 },
  playStyleSlotIcon: { height: 32, width: 32 },
  playStyleSlotName: { color: colors.textSecondary, fontSize: 10, fontWeight: '700', marginTop: 2, textAlign: 'center', width: '100%' },
  lockBadge: { backgroundColor: 'rgba(5,10,16,0.9)', borderColor: colors.warning, borderWidth: 1, paddingHorizontal: 3, paddingVertical: 1, position: 'absolute', right: 3, top: 3 },
  lockText: { color: colors.warning, fontSize: 9, fontWeight: '900' },
  skillSection: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  skillToggle: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 50, paddingHorizontal: 12 },
  skillToggleDisabled: { opacity: 0.55 },
  skillToggleArrowDisabled: { color: colors.textMuted },
  skillToggleTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  skillBudget: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  skillSummaryList: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingVertical: 7 },
  skillSummaryPressed: { backgroundColor: colors.surfaceRaised, opacity: 0.82 },
  statsDivider: { backgroundColor: colors.border, height: StyleSheet.hairlineWidth },
  skillSummaryItem: { alignItems: 'center', flexDirection: 'row', minHeight: 38, paddingHorizontal: 5, width: '50%' },
  skillSummaryIcon: { height: 29, width: 29 },
  skillSummaryName: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginLeft: 5 },
  skillSummaryLevel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginLeft: 3 },
  skillList: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, gap: 6, padding: 8 },
  skillRow: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 8, borderWidth: 1, flexDirection: 'row', minHeight: 76, padding: 8 },
  skillIcon: { height: 46, width: 46 },
  skillCopy: { flex: 1, gap: 3, minWidth: 0, paddingHorizontal: 8 },
  skillNameRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  skillName: { color: colors.text, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  skillType: { fontSize: 10, fontWeight: '900' },
  skillTypeBase: { color: colors.textMuted },
  skillTypeLegacy: { color: colors.accent },
  skillTypeUltimate: { color: colors.danger },
  skillStats: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  positionUnlock: { color: colors.warning, fontSize: 11, fontWeight: '700' },
  skillLocked: { color: colors.danger, fontSize: 11, fontWeight: '700' },
  skillStepper: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  stepButton: { alignItems: 'center', backgroundColor: colors.accentBlue, height: 30, justifyContent: 'center', width: 30 },
  stepButtonDisabled: { opacity: 0.25 },
  stepButtonText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  skillLevel: { color: colors.text, fontSize: 12, fontWeight: '900', minWidth: 28, textAlign: 'center' },
  priceHistorySection: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  priceHistoryHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  priceHistoryCurrent: { alignItems: 'flex-end', flexDirection: 'row', gap: 7 },
  priceHistoryChange: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  priceHistoryUp: { color: colors.accent },
  priceHistoryDown: { color: colors.danger },
  priceChartEdgePrice: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  priceChartCurrent: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  priceChart: { borderBottomColor: colors.border, borderBottomWidth: 1, marginTop: 3, position: 'relative' },
  priceChartLine: { backgroundColor: colors.accent, height: 2, position: 'absolute' },
  priceChartFlatLine: { backgroundColor: colors.accent, height: 2, left: 0, position: 'absolute', right: 0, top: 33 },
  priceChartLastDot: { backgroundColor: colors.accent, borderRadius: 3, height: 6, position: 'absolute', width: 6 },
  priceChartDates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 },
  priceChartDate: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10 },
  playStyleOverlay: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.76)', flex: 1, justifyContent: 'center', padding: spacing.md },
  playStylePicker: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxHeight: '78%', maxWidth: 430, padding: spacing.md, width: '100%' },
  modalClose: { color: colors.accent, fontSize: 14, fontWeight: '900' },
  playStyleCatalog: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: spacing.md },
  catalogOption: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, minHeight: 82, padding: 7, width: '31.8%' },
  catalogIcon: { height: 42, width: 42 },
  catalogName: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  removePlayStyle: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, justifyContent: 'center', minHeight: 82, padding: 7, width: '31.8%' },
  removePlayStyleText: { color: colors.danger, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  statGroup: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingVertical: 6, width: '50%' },
  statGroupTitle: { color: colors.text, fontSize: 14, fontWeight: '900', marginBottom: 2 },
  statRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 21 },
  statLabel: { color: colors.textSecondary, fontSize: 14 },
  statValue: { color: colors.text, fontSize: 14, fontWeight: '900' },
  similarSection: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, gap: 9, marginTop: 5, paddingBottom: 14, paddingTop: 14 },
  similarHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  similarTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  similarCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  similarRail: { gap: 2, paddingRight: spacing.md },
});
