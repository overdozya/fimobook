import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EvolutionBadge } from '@/components/evolution-badge';
import { FootRatings } from '@/components/foot-ratings';
import { MpPrice } from '@/components/mp-price';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { colors, spacing } from '@/constants/theme';
import { getPlayerDetail } from '@/features/players/api';
import { saveStoredCompareSlots } from '@/features/players/compare-storage';
import { EVOLUTION_INCREASES, getEvolvedOvr, getEvolvedStat, type EvolutionLevel } from '@/features/players/evolution';
import { getPrice, STAT_GROUPS } from '@/features/players/format';
import { getSkillStatBoost, initialSkillLevels, isSkillUnlocked, normalizeSkillPrerequisites, skillMaxLevel, skillPointsUsed, trimSkillLevelsToBudget, type SkillLevelSelection } from '@/features/players/skills';
import { getTrainingStatBoost, normalizeTrainingLevel, trainingIconUrl, type TrainingLevel } from '@/features/players/training';
import type { PlayerDetail, PlayerStatKey } from '@/features/players/types';
import { resolveApiResourceUrl } from '@/services/api';

type ComparePlayers = [PlayerDetail | null, PlayerDetail | null];
type CompareSlot = 0 | 1;
type CompareSkillLevels = [SkillLevelSelection, SkillLevelSelection];
type CompareTrainingLevels = [TrainingLevel, TrainingLevel];

const STAT_LABELS = Object.fromEntries(
  STAT_GROUPS.flatMap((group) => group.stats.map((stat) => [stat.key, stat.label])),
) as Partial<Record<PlayerStatKey, string>>;

function parseSkillLevels(value: string | undefined): SkillLevelSelection | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return Object.fromEntries(
      Object.entries(parsed).map(([id, level]) => [id, Math.max(0, Math.round(Number(level) || 0))]),
    );
  } catch {
    return null;
  }
}

function workRateName(value: number | undefined) {
  return value === 2 ? '높음' : value === 1 ? '낮음' : '보통';
}

function staminaGrade(stamina: unknown) {
  const value = typeof stamina === 'number' ? stamina : 0;
  return value >= 91 ? 5 : value >= 81 ? 4.5 : value >= 71 ? 4 : value >= 61 ? 3.5 : 3;
}

export default function CompareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    activeSlot?: string;
    cid?: string;
    evolutionLevel?: string;
    leftCid?: string;
    leftLevel?: string;
    leftSkills?: string;
    leftTraining?: string;
    pendingCid?: string;
    pendingLevel?: string;
    pendingName?: string;
    pendingSkills?: string;
    pendingTraining?: string;
    rightCid?: string;
    rightLevel?: string;
    rightSkills?: string;
    rightTraining?: string;
  }>();
  const leftCid = Number(params.leftCid ?? params.cid);
  const rightCid = Number(params.rightCid);
  const pendingCid = Number(params.pendingCid);
  const initialLeftLevel = Math.min(15, Math.max(0, Number(params.leftLevel ?? params.evolutionLevel) || 0)) as EvolutionLevel;
  const initialRightLevel = Math.min(15, Math.max(0, Number(params.rightLevel) || 0)) as EvolutionLevel;
  const pendingLevel = Math.min(15, Math.max(0, Number(params.pendingLevel) || 0)) as EvolutionLevel;
  const { width } = useWindowDimensions();
  const [players, setPlayers] = useState<ComparePlayers>([null, null]);
  const [levels, setLevels] = useState<[EvolutionLevel, EvolutionLevel]>([initialLeftLevel, initialRightLevel]);
  const [skillLevels, setSkillLevels] = useState<CompareSkillLevels>([
    parseSkillLevels(params.leftSkills) ?? {},
    parseSkillLevels(params.rightSkills) ?? {},
  ]);
  const [trainingLevels, setTrainingLevels] = useState<CompareTrainingLevels>([
    normalizeTrainingLevel(params.leftTraining),
    normalizeTrainingLevel(params.rightTraining),
  ]);
  const [activeSlot, setActiveSlot] = useState<CompareSlot>(params.activeSlot === '1' ? 1 : 0);
  const [openLevelSlot, setOpenLevelSlot] = useState<CompareSlot | null>(null);
  const [openSkillSlot, setOpenSkillSlot] = useState<CompareSlot | null>(null);
  const [openTrainingSlot, setOpenTrainingSlot] = useState<CompareSlot | null>(null);
  const [pendingPlayer, setPendingPlayer] = useState<PlayerDetail | null>(null);
  const [slotPickerVisible, setSlotPickerVisible] = useState(false);
  const [loadingPlayer, setLoadingPlayer] = useState(
    (Number.isSafeInteger(leftCid) && leftCid > 0)
      || (Number.isSafeInteger(rightCid) && rightCid > 0)
      || (Number.isSafeInteger(pendingCid) && pendingCid > 0),
  );
  const [error, setError] = useState<string | null>(null);
  const [comparisonInitialized, setComparisonInitialized] = useState(false);
  const cardSize = 88;
  const playerPanelWidth = Math.min(172, (width - spacing.md * 2 - 8) / 2);

  useEffect(() => {
    const validLeftCid = Number.isSafeInteger(leftCid) && leftCid > 0;
    const validRightCid = Number.isSafeInteger(rightCid) && rightCid > 0;
    const validPendingCid = Number.isSafeInteger(pendingCid) && pendingCid > 0;
    if (!validLeftCid && !validRightCid && !validPendingCid) return;
    const controller = new AbortController();
    Promise.all([
      validLeftCid ? getPlayerDetail(leftCid, controller.signal) : Promise.resolve(null),
      validRightCid ? getPlayerDetail(rightCid, controller.signal) : Promise.resolve(null),
      validPendingCid ? getPlayerDetail(pendingCid, controller.signal) : Promise.resolve(null),
    ])
      .then(([leftPlayer, rightPlayer, loadedPendingPlayer]) => {
        setPlayers([leftPlayer, rightPlayer]);
        setSkillLevels([
          parseSkillLevels(params.leftSkills) ?? (leftPlayer ? initialSkillLevels(leftPlayer) : {}),
          parseSkillLevels(params.rightSkills) ?? (rightPlayer ? initialSkillLevels(rightPlayer) : {}),
        ]);
        if (!leftPlayer) setActiveSlot(0);
        else if (!rightPlayer) setActiveSlot(1);
        else setActiveSlot(params.activeSlot === '1' ? 1 : 0);
        setPendingPlayer(loadedPendingPlayer);
        setSlotPickerVisible(Boolean(loadedPendingPlayer));
        setComparisonInitialized(true);
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : '선수를 불러오지 못했습니다.'))
      .finally(() => setLoadingPlayer(false));
    return () => controller.abort();
  }, [leftCid, params.activeSlot, params.leftSkills, params.rightSkills, pendingCid, rightCid]);

  useEffect(() => {
    if (!comparisonInitialized) return;
    void saveStoredCompareSlots([
      players[0] ? {
        cid: players[0].cid,
        evolutionLevel: levels[0],
        playerName: players[0].playerKor,
        skillLevels: skillLevels[0],
        trainingLevel: trainingLevels[0],
      } : null,
      players[1] ? {
        cid: players[1].cid,
        evolutionLevel: levels[1],
        playerName: players[1].playerKor,
        skillLevels: skillLevels[1],
        trainingLevel: trainingLevels[1],
      } : null,
    ]).catch(() => undefined);
  }, [comparisonInitialized, levels, players, skillLevels, trainingLevels]);

  const statGroups = useMemo(() => {
    if (!players[0] || !players[1]) return [];
    return STAT_GROUPS.map((group) => ({
      ...group,
      stats: group.stats.map((stat) => ({
        ...stat,
        left: getEvolvedStat(players[0]!, stat.key, levels[0]),
        right: getEvolvedStat(players[1]!, stat.key, levels[1]),
      })).map((stat) => ({
        ...stat,
        left: stat.left === null ? null : stat.left
          + getTrainingStatBoost(players[0]!, stat.key, trainingLevels[0])
          + getSkillStatBoost(players[0]!.skillBoosts ?? [], skillLevels[0], stat.key),
        right: stat.right === null ? null : stat.right
          + getTrainingStatBoost(players[1]!, stat.key, trainingLevels[1])
          + getSkillStatBoost(players[1]!.skillBoosts ?? [], skillLevels[1], stat.key),
      })).filter((stat) => stat.left !== null || stat.right !== null),
    })).filter((group) => group.stats.length > 0);
  }, [levels, players, skillLevels, trainingLevels]);

  const bothSelected = Boolean(players[0] && players[1]);
  const placePendingPlayer = (slot: CompareSlot) => {
    if (!pendingPlayer) return;
    const otherSlot = slot === 0 ? 1 : 0;
    const duplicateOther = players[otherSlot]?.cid === pendingPlayer.cid;
    setPlayers((current) => {
      const next: ComparePlayers = [...current];
      next[slot] = pendingPlayer;
      if (next[otherSlot]?.cid === pendingPlayer.cid) next[otherSlot] = null;
      return next;
    });
    setLevels((current) => slot === 0
      ? [pendingLevel, duplicateOther ? 0 : current[1]]
      : [duplicateOther ? 0 : current[0], pendingLevel]);
    const pendingSkills = parseSkillLevels(params.pendingSkills) ?? initialSkillLevels(pendingPlayer);
    setSkillLevels((current) => slot === 0
      ? [pendingSkills, duplicateOther ? {} : current[1]]
      : [duplicateOther ? {} : current[0], pendingSkills]);
    const pendingTraining = normalizeTrainingLevel(params.pendingTraining);
    setTrainingLevels((current) => slot === 0
      ? [pendingTraining, duplicateOther ? 0 : current[1]]
      : [duplicateOther ? 0 : current[0], pendingTraining]);
    setActiveSlot(otherSlot);
    setSlotPickerVisible(false);
  };
  const clearPlayer = (slot: CompareSlot) => {
    setPlayers((current) => slot === 0 ? [null, current[1]] : [current[0], null]);
    setLevels((current) => slot === 0 ? [0, current[1]] : [current[0], 0]);
    setSkillLevels((current) => slot === 0 ? [{}, current[1]] : [current[0], {}]);
    setTrainingLevels((current) => slot === 0 ? [0, current[1]] : [current[0], 0]);
    setOpenLevelSlot((current) => current === slot ? null : current);
    setOpenSkillSlot((current) => current === slot ? null : current);
    setOpenTrainingSlot((current) => current === slot ? null : current);
    setActiveSlot(slot);
  };
  const openDetailedSearch = (slot: CompareSlot) => {
    setActiveSlot(slot);
    setOpenLevelSlot(null);
    setOpenSkillSlot(null);
    setOpenTrainingSlot(null);
    router.push({
      pathname: '/search',
      params: {
        compareSlot: String(slot),
        compareLeftLevel: String(levels[0]),
        compareRightLevel: String(levels[1]),
        compareLeftSkills: JSON.stringify(skillLevels[0]),
        compareLeftTraining: String(trainingLevels[0]),
        compareRightSkills: JSON.stringify(skillLevels[1]),
        compareRightTraining: String(trainingLevels[1]),
        ...(players[0] ? { compareLeftCid: String(players[0].cid) } : {}),
        ...(players[1] ? { compareRightCid: String(players[1].cid) } : {}),
      },
    });
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '선수 비교' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View>
          <Text style={styles.title}>선수 비교</Text>
        </View>

        <Pressable onPress={() => openDetailedSearch(activeSlot)} style={styles.searchEntry}>
          <View style={styles.searchEntryIcon}><Text style={styles.searchEntryIconText}>⌕</Text></View>
          <View style={styles.searchEntryCopy}>
            <Text style={styles.searchEntryTitle}>선수 검색</Text>
            <Text style={styles.searchEntryTarget}>{activeSlot === 0 ? '왼쪽' : '오른쪽'} 선수 선택</Text>
          </View>
          <Text style={styles.searchEntryArrow}>›</Text>
        </Pressable>

        <View style={styles.cardsRow}>
          {players.map((player, index) => {
            const slot = index as CompareSlot;
            const level = levels[slot];
            return (
              <View key={index} style={[styles.playerPanel, { width: playerPanelWidth }, activeSlot === slot && styles.playerPanelActive]}>
                {player && (
                  <Pressable accessibilityLabel={`${player.playerKor} 비교에서 삭제`} hitSlop={7} onPress={() => clearPlayer(slot)} style={styles.removePlayer}>
                    <Text style={styles.removePlayerText}>×</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => player ? setActiveSlot(slot) : openDetailedSearch(slot)} style={styles.cardPressable}>
                  {player ? (
                    <PlayerCardVisual evolutionLevel={level} player={{ ...player, ovr: getEvolvedOvr(player, level) }} size={cardSize} />
                  ) : (
                    <View style={[styles.emptyCard, { height: cardSize, width: cardSize }]}>
                      <Text style={styles.emptyPlus}>＋</Text>
                      <Text style={styles.emptyLabel}>{slot === 0 ? '왼쪽' : '오른쪽'} 선수</Text>
                    </View>
                  )}
                </Pressable>
                <Text numberOfLines={1} style={styles.cardName}>{player?.playerKor ?? '선수 선택'}</Text>
                <Text style={styles.cardMeta}>{player ? `${player.position} · OVR ${getEvolvedOvr(player, level)}` : '카드를 선택하세요'}</Text>
                <Pressable
                  disabled={!player}
                  onPress={() => {
                    setActiveSlot(slot);
                    setOpenSkillSlot(null);
                    setOpenTrainingSlot(null);
                    setOpenLevelSlot((current) => current === slot ? null : slot);
                  }}
                  style={[styles.levelToggle, !player && styles.disabled]}>
                  <EvolutionBadge level={level} size={27} />
                  <View style={styles.levelToggleCopy}>
                    <Text style={styles.levelToggleText}>{level}진 · +{EVOLUTION_INCREASES[level]}</Text>
                    {player ? <MpPrice iconSize={13} price={getPrice(player, level)} style={styles.levelTogglePriceRow} textStyle={styles.levelTogglePrice} /> : <Text style={styles.levelTogglePrice}>-</Text>}
                  </View>
                  <Text style={styles.levelArrow}>{openLevelSlot === slot ? '▴' : '▾'}</Text>
                </Pressable>
                <Pressable
                  disabled={!player}
                  onPress={() => {
                    setActiveSlot(slot);
                    setOpenLevelSlot(null);
                    setOpenSkillSlot(null);
                    setOpenTrainingSlot((current) => current === slot ? null : slot);
                  }}
                  style={[styles.trainingToggle, !player && styles.disabled]}>
                  {player ? <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(trainingIconUrl(player, trainingLevels[slot])) }} style={styles.trainingToggleIcon} /> : null}
                  <Text style={styles.trainingToggleLabel}>훈련</Text>
                  <Text style={styles.trainingToggleValue}>{trainingLevels[slot]}</Text>
                  <Text style={styles.levelArrow}>{openTrainingSlot === slot ? '▴' : '▾'}</Text>
                </Pressable>
                <Pressable
                  disabled={!player || !(player.skillBoosts?.length)}
                  onPress={() => {
                    setActiveSlot(slot);
                    setOpenLevelSlot(null);
                    setOpenTrainingSlot(null);
                    setOpenSkillSlot((current) => current === slot ? null : slot);
                  }}
                  style={[styles.skillToggle, (!player || !(player.skillBoosts?.length)) && styles.disabled]}>
                  <Text style={styles.skillToggleLabel}>스킬부스트</Text>
                  <Text style={styles.skillToggleBudget}>{skillPointsUsed(skillLevels[slot])}/{level}P</Text>
                  <Text style={styles.levelArrow}>{openSkillSlot === slot ? '▴' : '▾'}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        {openLevelSlot !== null && players[openLevelSlot] && (
          <View style={styles.levelPicker}>
            <View style={styles.levelPickerHeader}>
              <Text style={styles.levelPickerTitle}>{players[openLevelSlot]?.playerKor}</Text>
              <Text style={styles.levelPickerCurrent}>{levels[openLevelSlot]}진</Text>
            </View>
            <View style={styles.levelGrid}>
              {EVOLUTION_INCREASES.map((_, index) => {
                const selected = levels[openLevelSlot] === index;
                return (
                  <Pressable
                    key={index}
                    onPress={() => {
                      setSkillLevels((current) => openLevelSlot === 0
                        ? [trimSkillLevelsToBudget(players[0]?.skillBoosts ?? [], current[0], index), current[1]]
                        : [current[0], trimSkillLevelsToBudget(players[1]?.skillBoosts ?? [], current[1], index)]);
                      setLevels((current) => openLevelSlot === 0 ? [index as EvolutionLevel, current[1]] : [current[0], index as EvolutionLevel]);
                      setOpenLevelSlot(null);
                    }}
                    style={[styles.levelOption, selected && styles.levelOptionSelected]}>
                    <EvolutionBadge level={index} size={24} />
                    <Text style={[styles.levelOptionText, selected && styles.levelOptionTextSelected]}>{index}진</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {openTrainingSlot !== null && players[openTrainingSlot] && (
          <View style={styles.trainingPicker}>
            <View style={styles.levelPickerHeader}>
              <Text style={styles.levelPickerTitle}>{players[openTrainingSlot]?.playerKor} 훈련</Text>
              <Text style={styles.levelPickerCurrent}>{trainingLevels[openTrainingSlot]}</Text>
            </View>
            <View style={styles.trainingGrid}>
              {Array.from({ length: 11 }, (_, index) => {
                const selected = trainingLevels[openTrainingSlot] === index;
                return (
                  <Pressable
                    key={index}
                    onPress={() => {
                      setTrainingLevels((current) => openTrainingSlot === 0
                        ? [index as TrainingLevel, current[1]]
                        : [current[0], index as TrainingLevel]);
                      setOpenTrainingSlot(null);
                    }}
                    style={[styles.trainingOption, selected && styles.trainingOptionSelected]}>
                    <Image
                      contentFit="contain"
                      source={{ uri: resolveApiResourceUrl(trainingIconUrl(players[openTrainingSlot]!, index)) }}
                      style={styles.trainingOptionIcon}
                    />
                    <Text style={[styles.trainingOptionText, selected && styles.trainingOptionTextSelected]}>{index}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {openSkillSlot !== null && players[openSkillSlot] && (
          <View style={styles.skillPicker}>
            <View style={styles.skillPickerHeader}>
              <Text numberOfLines={1} style={styles.skillPickerTitle}>{players[openSkillSlot]?.playerKor} 스킬부스트</Text>
              <Text style={styles.skillPickerBudget}>{skillPointsUsed(skillLevels[openSkillSlot])} / {levels[openSkillSlot]} P</Text>
            </View>
            {(players[openSkillSlot]?.skillBoosts ?? []).map((skill) => {
              const selectedLevel = skillLevels[openSkillSlot][skill.id] ?? 0;
              const maxLevel = skillMaxLevel(skill);
              const unlocked = isSkillUnlocked(skill, skillLevels[openSkillSlot]);
              const statKeys = Array.from(new Set(skill.levels.flatMap((level) => Object.keys(level.stats)))) as PlayerStatKey[];
              return (
                <View key={skill.id} style={styles.skillRow}>
                  {skill.iconUrl ? <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(skill.iconUrl) }} style={styles.skillIcon} /> : <View style={styles.skillIcon} />}
                  <View style={styles.skillCopy}>
                    <Text numberOfLines={1} style={styles.skillName}>{skill.name}</Text>
                    <Text numberOfLines={1} style={styles.skillStats}>
                      {statKeys.map((stat) => `${STAT_LABELS[stat] ?? stat} +${getSkillStatBoost([skill], skillLevels[openSkillSlot], stat)}`).join(' · ')}
                    </Text>
                    {skill.category === 'ULTIMATE' && players[openSkillSlot]?.potentialPosition ? (
                      <Text style={styles.positionUnlock}>부포지션 {players[openSkillSlot]?.potentialPosition}</Text>
                    ) : null}
                  </View>
                  <View style={styles.skillStepper}>
                    <Pressable
                      disabled={selectedLevel <= 0}
                      onPress={() => setSkillLevels((current) => {
                        const next = normalizeSkillPrerequisites(players[openSkillSlot]?.skillBoosts ?? [], {
                          ...current[openSkillSlot],
                          [skill.id]: Math.max(0, selectedLevel - 1),
                        });
                        return openSkillSlot === 0 ? [next, current[1]] : [current[0], next];
                      })}
                      style={[styles.skillStepButton, selectedLevel <= 0 && styles.disabled]}>
                      <Text style={styles.skillStepText}>−</Text>
                    </Pressable>
                    <Text style={styles.skillLevel}>{selectedLevel}/{maxLevel}</Text>
                    <Pressable
                      disabled={!unlocked || selectedLevel >= maxLevel || skillPointsUsed(skillLevels[openSkillSlot]) >= levels[openSkillSlot]}
                      onPress={() => setSkillLevels((current) => {
                        const next = { ...current[openSkillSlot], [skill.id]: selectedLevel + 1 };
                        return openSkillSlot === 0 ? [next, current[1]] : [current[0], next];
                      })}
                      style={[styles.skillStepButton, (!unlocked || selectedLevel >= maxLevel || skillPointsUsed(skillLevels[openSkillSlot]) >= levels[openSkillSlot]) && styles.disabled]}>
                      <Text style={styles.skillStepText}>＋</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}
        {loadingPlayer && <ActivityIndicator color={colors.accent} />}

        {bothSelected && players[0] && players[1] && (
          <>
            <View style={styles.infoSection}>
              <Text style={styles.infoSectionTitle}>선수 정보</Text>
              <InfoCompareRow
                label="포지션"
                left={<PositionValue main={players[0].position} potential={players[0].potentialPosition} />}
                right={<PositionValue main={players[1].position} potential={players[1].potentialPosition} />}
              />
              <InfoCompareRow label="활동량" left={`${workRateName(players[0].attWorkRate)} / ${workRateName(players[0].defWorkRate)}`} right={`${workRateName(players[1].attWorkRate)} / ${workRateName(players[1].defWorkRate)}`} />
              <InfoCompareRow label="고유 개인기" left={players[0].skillMovesName ?? '-'} right={players[1].skillMovesName ?? '-'} />
              <InfoCompareRow
                label="주발 / 약발"
                left={<FootRatings footL={players[0].footL} footR={players[0].footR} mainFoot={players[0].mainFoot} weakFoot={players[0].WFA} />}
                right={<FootRatings footL={players[1].footL} footR={players[1].footR} mainFoot={players[1].mainFoot} weakFoot={players[1].WFA} />}
              />
              <InfoCompareRow label="키 / 몸무게" left={`${players[0].height ?? '-'}cm · ${players[0].weight ?? '-'}kg`} right={`${players[1].height ?? '-'}cm · ${players[1].weight ?? '-'}kg`} />
              <InfoCompareRow label="체형" left={players[0].bodyType || '-'} right={players[1].bodyType || '-'} />
              <InfoCompareRow
                label="가격"
                left={<MpPrice iconSize={14} price={getPrice(players[0], levels[0])} style={styles.comparePriceLeft} />}
                right={<MpPrice iconSize={14} price={getPrice(players[1], levels[1])} style={styles.comparePriceRight} />}
              />
              <InfoCompareRow label="체력" left={<CompactStarRating value={staminaGrade(players[0].STA)} />} right={<CompactStarRating value={staminaGrade(players[1].STA)} />} />
              <InfoCompareRow label="개인기" left={<CompactStarRating value={Math.min(5, (players[0].skillMovesLevel ?? 0) + 1)} />} right={<CompactStarRating value={Math.min(5, (players[1].skillMovesLevel ?? 0) + 1)} />} />
            </View>

            <View style={styles.statTableHeader}>
              <Text numberOfLines={1} style={styles.statHeaderPlayer}>{players[0].playerKor}</Text>
              <Text style={styles.statHeaderLabel}>능력치</Text>
              <Text numberOfLines={1} style={styles.statHeaderPlayer}>{players[1].playerKor}</Text>
            </View>

            {statGroups.map((group) => (
              <StatGroup key={group.title} title={group.title}>
                {group.stats.map((stat) => (
                  <StatCompareRow key={stat.key} label={stat.label} left={stat.left} right={stat.right} />
                ))}
              </StatGroup>
            ))}

          </>
        )}
      </ScrollView>
      <Modal animationType="fade" onRequestClose={() => setSlotPickerVisible(false)} transparent visible={slotPickerVisible}>
        <View style={styles.slotPickerOverlay}>
          <View style={styles.slotPicker}>
            <Text style={styles.slotPickerTitle}>비교 선수 추가·교체</Text>
            <Text numberOfLines={1} style={styles.slotPickerPlayer}>
              {pendingPlayer?.playerKor ?? params.pendingName} 카드를 넣을 위치를 선택하세요
            </Text>
            <View style={styles.slotPickerOptions}>
              {([0, 1] as const).map((slot) => (
                <Pressable key={slot} onPress={() => placePendingPlayer(slot)} style={styles.slotPickerOption}>
                  <Text style={styles.slotPickerSide}>
                    {slot === 0 ? '왼쪽' : '오른쪽'} 선수 {players[slot] ? '교체' : '추가'}
                  </Text>
                  <Text numberOfLines={1} style={[styles.slotPickerExisting, !players[slot] && styles.slotPickerEmpty]}>
                    {players[slot]?.playerKor ?? '비어 있음'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setSlotPickerVisible(false)} style={styles.slotPickerCancel}>
              <Text style={styles.slotPickerCancelText}>취소</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function StatGroup({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={styles.statGroup}>
      <View style={styles.statGroupHeading}>
        <Text style={styles.statGroupTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function PositionValue({ main, potential }: { main: string; potential?: string }) {
  const normalizedPotential = potential?.trim();
  return (
    <View style={styles.positionValue}>
      <Text style={styles.positionMain}>{main}</Text>
      {normalizedPotential && normalizedPotential !== main ? (
        <Text numberOfLines={1} style={styles.positionPotential}>부 {normalizedPotential}</Text>
      ) : null}
    </View>
  );
}

function StatCompareRow({ label, left, right }: { label: string; left: number | null; right: number | null }) {
  const difference = left !== null && right !== null ? Math.abs(left - right) : 0;
  const leftWins = left !== null && right !== null && left > right;
  const rightWins = left !== null && right !== null && right > left;
  return (
    <View style={styles.statRow}>
      <View style={styles.leftStatValue}>
        {leftWins && <StatDifference value={difference} />}
        <Text style={styles.statValue}>{left ?? '-'}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={styles.rightStatValue}>
        <Text style={styles.statValue}>{right ?? '-'}</Text>
        {rightWins && <StatDifference value={difference} />}
      </View>
    </View>
  );
}

function CompactStarRating({ value }: { value: number }) {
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

function StatDifference({ value }: { value: number }) {
  return (
    <View style={styles.statDifference}>
      <Text style={styles.statDifferenceArrow}>▲</Text>
      <Text numberOfLines={1} style={styles.statDifferenceValue}>{value}</Text>
    </View>
  );
}

function InfoCompareValue({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.infoValueBox}>
      {typeof children === 'string' || typeof children === 'number'
        ? <Text numberOfLines={2} style={styles.infoValueText}>{children}</Text>
        : children}
    </View>
  );
}

function InfoCompareRow({ label, left, right }: { label: string; left: React.ReactNode; right: React.ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <InfoCompareValue>{left}</InfoCompareValue>
      <Text style={styles.infoLabel}>{label}</Text>
      <InfoCompareValue>{right}</InfoCompareValue>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 10, padding: spacing.md, paddingBottom: 36 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 25, letterSpacing: -0.8 },
  searchEntry: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', minHeight: 58, paddingHorizontal: 12 },
  searchEntryIcon: { alignItems: 'center', borderColor: colors.accent, borderWidth: 1, height: 34, justifyContent: 'center', width: 34 },
  searchEntryIconText: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 24, lineHeight: 27 },
  searchEntryCopy: { flex: 1, minWidth: 0, paddingHorizontal: 11 },
  searchEntryTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  searchEntryTarget: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 2 },
  searchEntryArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 27 },
  cardsRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  playerPanel: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, minWidth: 0, padding: 5, position: 'relative' },
  playerPanelActive: { borderColor: colors.accent },
  removePlayer: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, height: 25, justifyContent: 'center', position: 'absolute', right: 5, top: 5, width: 25, zIndex: 5 },
  removePlayerText: { color: colors.textSecondary, fontFamily: 'System', fontSize: 22, fontWeight: '300', lineHeight: 23 },
  cardPressable: { alignItems: 'center' },
  cardName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: -4, maxWidth: '96%' },
  cardMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 1 },
  emptyCard: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, justifyContent: 'center' },
  emptyPlus: { color: colors.accent, fontSize: 34, fontWeight: '300' },
  emptyLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 4 },
  levelToggle: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', marginTop: 6, minHeight: 42, paddingHorizontal: 6, width: '100%' },
  levelToggleCopy: { flex: 1, minWidth: 0, paddingHorizontal: 5 },
  levelToggleText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  levelTogglePrice: { color: colors.warning, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 2 },
  levelTogglePriceRow: { maxWidth: '100%' },
  comparePriceLeft: { justifyContent: 'flex-start', maxWidth: '100%' },
  comparePriceRight: { justifyContent: 'flex-end', maxWidth: '100%' },
  levelArrow: { color: colors.accent, fontSize: 13 },
  skillToggle: { alignItems: 'center', borderColor: colors.border, borderTopWidth: 0, borderWidth: 1, flexDirection: 'row', minHeight: 34, paddingHorizontal: 7, width: '100%' },
  skillToggleLabel: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  skillToggleBudget: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginRight: 5 },
  trainingToggle: { alignItems: 'center', borderColor: colors.border, borderTopWidth: 0, borderWidth: 1, flexDirection: 'row', minHeight: 34, paddingHorizontal: 7, width: '100%' },
  trainingToggleIcon: { height: 21, marginRight: 4, width: 21 },
  trainingToggleLabel: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  trainingToggleValue: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginRight: 5 },
  disabled: { opacity: 0.35 },
  levelPicker: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 1, padding: 8 },
  levelPickerHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 7 },
  levelPickerTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  levelPickerCurrent: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  levelGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  levelOption: { alignItems: 'center', borderColor: 'transparent', borderWidth: 1, justifyContent: 'center', minHeight: 48, width: '12.5%' },
  levelOptionSelected: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  levelOptionText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 10 },
  levelOptionTextSelected: { color: colors.text },
  trainingPicker: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 1, padding: 8 },
  trainingGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  trainingOption: { alignItems: 'center', borderColor: 'transparent', borderWidth: 1, justifyContent: 'center', minHeight: 54, width: '16.6667%' },
  trainingOptionSelected: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  trainingOptionIcon: { height: 27, width: 27 },
  trainingOptionText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 10 },
  trainingOptionTextSelected: { color: colors.text },
  skillPicker: { borderColor: colors.border, borderWidth: 1, padding: 8 },
  skillPickerHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 38 },
  skillPickerTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  skillPickerBudget: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  skillRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 62, paddingVertical: 6 },
  skillIcon: { height: 36, width: 36 },
  skillCopy: { flex: 1, minWidth: 0, paddingHorizontal: 7 },
  skillName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  skillStats: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 2 },
  positionUnlock: { color: colors.warning, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 2 },
  skillStepper: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  skillStepButton: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, height: 30, justifyContent: 'center', width: 30 },
  skillStepText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  skillLevel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, minWidth: 28, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 13 },
  statTableHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 31 },
  statHeaderPlayer: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14, paddingHorizontal: 5, textAlign: 'center' },
  statHeaderLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, textAlign: 'center', width: 104 },
  statGroup: { marginTop: -2 },
  statGroupHeading: { alignItems: 'center', height: 23, justifyContent: 'center' },
  statGroupTitle: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  statRow: { alignItems: 'center', flexDirection: 'row', minHeight: 24 },
  leftStatValue: { alignItems: 'center', flex: 1, flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 4 },
  rightStatValue: { alignItems: 'center', flex: 1, flexDirection: 'row', justifyContent: 'flex-start', paddingHorizontal: 4 },
  statValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, minWidth: 28, textAlign: 'center' },
  statDifference: { alignItems: 'center', flexDirection: 'row', marginHorizontal: 5 },
  statDifferenceArrow: { color: colors.danger, fontFamily: 'System', fontSize: 9, lineHeight: 12, marginRight: 3 },
  statDifferenceValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 10, lineHeight: 12 },
  statLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, textAlign: 'center', width: 104 },
  infoSection: { borderTopColor: colors.border, borderTopWidth: 1, marginTop: 1, paddingTop: 3 },
  infoSectionTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginBottom: 1, textAlign: 'center' },
  infoRow: { alignItems: 'center', flexDirection: 'row', minHeight: 27 },
  infoValueBox: { alignItems: 'center', flex: 1, justifyContent: 'center', minWidth: 0, paddingHorizontal: 2 },
  infoValueText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12, textAlign: 'center' },
  infoLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, textAlign: 'center', width: 88 },
  positionValue: { alignItems: 'center', justifyContent: 'center' },
  positionMain: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  positionPotential: { color: colors.accentBlue, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginTop: 1, maxWidth: 98, textAlign: 'center' },
  slotPickerOverlay: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: spacing.md },
  slotPicker: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxWidth: 390, padding: 15, width: '100%' },
  slotPickerTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, textAlign: 'center' },
  slotPickerPlayer: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginTop: 4, textAlign: 'center' },
  slotPickerOptions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  slotPickerOption: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, flex: 1, minHeight: 68, padding: 10 },
  slotPickerSide: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  slotPickerExisting: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 8 },
  slotPickerEmpty: { color: colors.textMuted },
  slotPickerCancel: { alignItems: 'center', justifyContent: 'center', marginTop: 8, minHeight: 38 },
  slotPickerCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  starRating: { flexDirection: 'row', gap: 1 },
  starSlot: { height: 15, position: 'relative', width: 14 },
  starBase: { color: '#4C4D58', fontFamily: 'System', fontSize: 14, left: 0, lineHeight: 15, position: 'absolute', top: 0 },
  starFillClip: { height: 15, left: 0, overflow: 'hidden', position: 'absolute', top: 0, width: '100%' },
  starFillHalf: { width: '50%' },
  starFill: { color: colors.warning, fontFamily: 'System', fontSize: 14, left: 0, lineHeight: 15, position: 'absolute', top: 0, width: 14 },
});
