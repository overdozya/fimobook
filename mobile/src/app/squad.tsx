import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { MpPrice } from '@/components/mp-price';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { PlayerListRow } from '@/components/player-list-row';
import { colors, radii, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { EVOLUTION_INCREASES } from '@/features/players/evolution';
import { calculateSquadOvr, FORMATIONS, getFormationById, getPositionAdjustedBaseOvr } from '@/features/squad/formations';
import { useSquad } from '@/features/squad/squad-context';
import type { SquadEntry } from '@/features/squad/types';
import { resolveApiResourceUrl } from '@/services/api';

const PITCH_BACKGROUND = resolveApiResourceUrl(
  '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/screenshot.jpg',
);
const EMPTY_CARD = resolveApiResourceUrl(
  '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/card_default.png',
);
const FORMATION_GROUPS = ['3', '4', '5'].map((prefix) =>
  FORMATIONS.filter((item) => item.label.startsWith(`${prefix}-`)),
);
const POSITION_BADGE_OFFSET = 19;

interface FormationSlotProps {
  actionVisible?: boolean;
  cardSize: number;
  entry?: SquadEntry;
  label: string;
  onDelete?(): void;
  onDetail?(): void;
  onOpen(): void;
}

interface DraggableSlotProps {
  active?: boolean;
  children: ReactNode;
  disabled: boolean;
  left: `${number}%`;
  onDrop(dx: number, dy: number): void;
  top: `${number}%`;
  translateX: number;
  translateY: number;
}

function DraggableSlot({ active, children, disabled, left, onDrop, top, translateX, translateY }: DraggableSlotProps) {
  const [drag] = useState(() => new Animated.ValueXY());
  const [dragging, setDragging] = useState(false);
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => !disabled && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8,
    onPanResponderGrant: () => setDragging(true),
    onPanResponderMove: (_, gesture) => drag.setValue({ x: gesture.dx, y: gesture.dy }),
    onPanResponderRelease: (_, gesture) => {
      setDragging(false);
      onDrop(gesture.dx, gesture.dy);
      Animated.spring(drag, { friction: 7, toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
    },
    onPanResponderTerminate: () => {
      setDragging(false);
      Animated.spring(drag, { friction: 7, toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
    },
  }), [disabled, drag, onDrop]);

  return (
    <Animated.View
      {...responder.panHandlers}
      style={[
        styles.slotPosition,
        { left, top, transform: [{ translateX }, { translateY }, ...drag.getTranslateTransform()], zIndex: dragging || active ? 30 : 1 },
        dragging && styles.draggingSlot,
      ]}>
      {children}
    </Animated.View>
  );
}

function FormationSlot({ actionVisible, cardSize, entry, label, onDelete, onDetail, onOpen }: FormationSlotProps) {
  const emptyCardWidth = cardSize * 0.72;
  const emptyCardHeight = cardSize * 0.99;
  const positionBadge = (
    <View style={[styles.positionBadge, label !== 'GK' && styles.positionBadgeBelow]}>
      <Text style={styles.positionText}>{label}</Text>
    </View>
  );

  return (
    <View style={[styles.formationSlot, { width: cardSize + 16 }]}>
      {entry ? (
        <View style={styles.filledSlot}>
          <Pressable
            accessibilityLabel={`${entry.player.playerKor} 상세 보기`}
            onPress={onOpen}
            style={({ pressed }) => pressed && styles.slotPressed}>
            <PlayerCardVisual
              configuredPlayStyles={entry.configuredPlayStyles}
              evolutionLevel={entry.evolutionLevel}
              player={{ ...entry.player, ovr: getPositionAdjustedBaseOvr(entry, label) + EVOLUTION_INCREASES[entry.evolutionLevel] }}
              size={cardSize}
            />
          </Pressable>
          {actionVisible && (
            <View style={[styles.cardActions, { left: -(Math.max(116, cardSize + 28) - cardSize) / 2, top: cardSize + (label === 'GK' ? -2 : POSITION_BADGE_OFFSET - 2), width: Math.max(116, cardSize + 28) }]}>
              <Pressable onPress={onDetail} style={styles.cardActionButton}>
                <Text style={styles.cardActionText}>상세보기</Text>
              </Pressable>
              <Pressable onPress={onDelete} style={[styles.cardActionButton, styles.cardDeleteButton]}>
                <Text style={styles.cardDeleteText}>삭제하기</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : (
        <Pressable
          accessibilityLabel={`${label} 포지션 선수 찾기`}
          onPress={onOpen}
          style={({ pressed }) => [
            styles.emptyCard,
            { height: emptyCardHeight, width: emptyCardWidth },
            pressed && styles.emptyCardPressed,
          ]}>
          <Image contentFit="contain" source={{ uri: EMPTY_CARD }} style={{ height: emptyCardHeight, width: emptyCardWidth }} />
        </Pressable>
      )}
      {label !== 'GK' && positionBadge}
    </View>
  );
}

export default function SquadScreen() {
  const router = useRouter();
  const { returnToPlayer } = useLocalSearchParams<{ returnToPlayer?: string }>();
  const returnPlayerCid = Number(returnToPlayer);
  const returningToPlayer = Number.isSafeInteger(returnPlayerCid) && returnPlayerCid > 0;
  const placementFinished = useRef(false);
  const { width: viewportWidth } = useWindowDimensions();
  const { token } = useAuth();
  const { activeSquad, activeSquadNumber, addPlayer, clear, clearPendingPlayer, entries, formationId, hydrated, movePlayer, pendingPlayer, removePlayer, renameSquad, retrySync, selectSquad, setFormationId, setSquadVisibility, squads, syncConflicts, syncError, syncing } = useSquad();
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formationVisible, setFormationVisible] = useState(false);
  const [rosterVisible, setRosterVisible] = useState(false);
  const [squadSelectorOpen, setSquadSelectorOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<SquadEntry['slotId'] | null>(null);
  const [clearVisible, setClearVisible] = useState(false);
  const [manageVisible, setManageVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [pitchLayout, setPitchLayout] = useState({ height: 520, width: Math.min(Math.max(viewportWidth - 16, 304), 720) });
  const formation = getFormationById(formationId);
  const totalPrice = useMemo(
    () => entries.reduce((sum, entry) => sum + entry.player.n8Price0, 0),
    [entries],
  );
  const teamOvr = useMemo(() => calculateSquadOvr(entries, formation.slots), [entries, formation.slots]);
  const rosterEntries = useMemo(() => formation.slots.flatMap((slot) => {
    const entry = entries.find((item) => item.slotId === slot.slotId);
    return entry ? [{ entry, slot }] : [];
  }), [entries, formation.slots]);
  const pitchWidth = pitchLayout.width;
  const pitchHeight = pitchLayout.height;
  const cardSize = Math.min(88, Math.max(54, Math.min(pitchWidth * 0.215, pitchHeight * 0.155)));
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(null), 1800);
    return () => clearTimeout(timeout);
  }, [message]);
  useFocusEffect(useCallback(() => {
    if (!returningToPlayer) return;
    placementFinished.current = false;
    // Hardware back and navigation away must also discard the unfinished selection.
    return () => clearPendingPlayer();
  }, [clearPendingPlayer, returningToPlayer]));
  const finishPlayerPlacement = () => {
    if (returningToPlayer && placementFinished.current) return;
    placementFinished.current = true;
    clearPendingPlayer();
    setSelectedSlotId(null);
    if (returningToPlayer) {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/player/[cid]', params: { cid: String(returnPlayerCid) } });
    }
  };
  const changeVisibility = async () => {
    if (visibilitySaving) return;
    if (!token) {
      setManageVisible(false);
      router.push('/auth');
      return;
    }
    const visibility = activeSquad.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    setVisibilitySaving(true);
    try {
      await setSquadVisibility(visibility);
      setMessage(visibility === 'PUBLIC' ? '스쿼드를 공개했습니다.' : '스쿼드를 비공개로 변경했습니다.');
    } catch {
      Alert.alert('공개 설정 변경 실패', '서버에서 공개 설정을 변경하지 못했습니다. 연결을 확인하고 다시 시도해주세요.');
    } finally { setVisibilitySaving(false); }
  };

  if (!hydrated) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.workspace}>
        <View style={styles.heading}>
          <Text numberOfLines={1} style={styles.title}>스쿼드 메이커</Text>
        </View>
        {(syncError || (token && syncConflicts.length > 0)) && (
          <View style={{ backgroundColor: colors.surface, padding: 12, gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.warning, fontSize: 12, lineHeight: 18 }}>
              {syncConflicts.length > 0
                ? `스쿼드 ${syncConflicts.join(', ')}의 서버 내용이 다릅니다. 이 기기의 편집 내용은 보관했으며 자동 저장을 멈췄습니다.`
                : syncError}
            </Text>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <Pressable disabled={syncing} onPress={() => void retrySync().catch(() => undefined)} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>{syncing ? '확인 중…' : token ? '다시 연결' : '다시 저장'}</Text>
              </Pressable>
              {syncConflicts.includes(activeSquadNumber) && (
                <Pressable disabled={syncing} onPress={() => Alert.alert('스쿼드 저장 확인', `스쿼드 ${activeSquadNumber}의 서버 내용을 이 기기의 편집 내용으로 바꿀까요? 공개 설정은 서버의 현재 설정을 유지합니다.`, [
                  { text: '취소', style: 'cancel' },
                  { text: '이 기기 내용 저장', onPress: () => void retrySync(activeSquadNumber).catch(() => undefined) },
                ])} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={{ color: colors.accent }}>이 기기 내용 저장</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        <View style={styles.squadSelector}>
          <Pressable
            accessibilityLabel="스쿼드 선택"
            accessibilityState={{ expanded: squadSelectorOpen }}
            onPress={() => setSquadSelectorOpen((current) => !current)}
            style={({ pressed }) => [styles.squadSelectorButton, pressed && styles.slotPressed]}>
            <View style={styles.squadSelectorPrimaryRow}>
              <Text style={styles.squadSelectorNumber}>스쿼드 {activeSquadNumber}</Text>
              <Text numberOfLines={1} style={styles.squadSelectorName}>{activeSquad.name}</Text>
              <Text style={styles.squadSelectorCount}>{entries.length}/11</Text>
              <View style={styles.squadSelectorChevronBox}>
                <View style={[styles.squadSelectorChevron, squadSelectorOpen && styles.squadSelectorChevronOpen]} />
              </View>
            </View>
          </Pressable>
          {squadSelectorOpen && (
            <View style={styles.squadSelectorMenu}>
              {squads.map((squad) => {
                const selected = activeSquadNumber === squad.slotNumber;
                return (
                  <Pressable
                    key={squad.slotNumber}
                    onPress={() => {
                      selectSquad(squad.slotNumber);
                      setSquadSelectorOpen(false);
                      setSelectedSlotId(null);
                      setMessage(null);
                    }}
                    style={({ pressed }) => [
                      styles.squadSelectorOption,
                      selected && styles.squadSelectorOptionActive,
                      pressed && styles.slotPressed,
                    ]}>
                    <Text style={[styles.squadSelectorOptionNumber, selected && styles.squadSelectorOptionNumberActive]}>
                      스쿼드 {squad.slotNumber}
                    </Text>
                    <Text numberOfLines={1} style={[styles.squadSelectorOptionName, selected && styles.squadSelectorOptionNameActive]}>
                      {squad.name}
                    </Text>
                    <Text style={styles.squadSelectorOptionCount}>{squad.entries.length}/11</Text>
                    {selected && <Text style={styles.squadSelectorCheck}>✓</Text>}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <View
          onLayout={(event) => {
            const { height, width } = event.nativeEvent.layout;
            if (height > 0 && width > 0 && (Math.abs(height - pitchLayout.height) > 1 || Math.abs(width - pitchLayout.width) > 1)) {
              setPitchLayout({ height, width });
            }
          }}
          style={styles.pitch}>
          {PITCH_BACKGROUND && (
            <Image
              accessibilityLabel="축구 경기장"
              cachePolicy="memory-disk"
              contentFit="cover"
              contentPosition="center"
              source={{ uri: PITCH_BACKGROUND }}
              style={StyleSheet.absoluteFill}
              transition={180}
            />
          )}
          <View style={styles.pitchShade} />
          <View pointerEvents="none" style={styles.squadHud}>
            <Text numberOfLines={1} style={styles.squadFormation}>{formation.label}</Text>
            <View style={styles.squadOvr}>
              <Text style={styles.squadOvrLabel}>OVR</Text>
              <Text style={styles.squadOvrValue}>{teamOvr ?? '—'}</Text>
            </View>
            {totalPrice > 0 ? (
              <MpPrice compact iconSize={12} price={totalPrice} style={styles.squadPrice} textStyle={styles.squadPriceText} />
            ) : (
              <Text style={styles.squadPriceEmpty}>0 MP</Text>
            )}
          </View>
          {pendingPlayer && (
            <View style={styles.pendingBar}>
              <View style={styles.pendingCopy}>
                <Text numberOfLines={1} style={styles.pendingName}>{pendingPlayer.player.playerKor}</Text>
                <Text style={styles.pendingGuide}>배치할 자리 선택</Text>
              </View>
              <Pressable onPress={finishPlayerPlacement} style={styles.pendingCancel}>
                <Text style={styles.pendingCancelText}>취소</Text>
              </Pressable>
            </View>
          )}
          {formation.slots.map((slot) => {
            const entry = entries.find((item) => item.slotId === slot.slotId);
            return (
              <DraggableSlot
                active={selectedSlotId === slot.slotId}
                disabled={!entry || Boolean(pendingPlayer)}
                key={slot.slotId}
                left={`${slot.x}%`}
                onDrop={(dx, dy) => {
                  if (!entry) return;
                  const dropX = slot.x + (dx / pitchWidth) * 100;
                  const dropY = slot.y + (dy / pitchHeight) * 100;
                  const nearest = formation.slots.reduce((best, candidate) => {
                    const distance = Math.hypot(candidate.x - dropX, (candidate.y - dropY) * (pitchHeight / pitchWidth));
                    return distance < best.distance ? { distance, slotId: candidate.slotId } : best;
                  }, { distance: Number.POSITIVE_INFINITY, slotId: slot.slotId });
                  if (nearest.distance <= 22) movePlayer(slot.slotId, nearest.slotId);
                }}
                top={`${slot.y}%`}
                translateX={-(cardSize + 16) / 2}
                translateY={-cardSize / 2 + POSITION_BADGE_OFFSET}>
                <FormationSlot
                  actionVisible={Boolean(entry && !pendingPlayer && selectedSlotId === slot.slotId)}
                  cardSize={cardSize}
                  entry={entry}
                  label={slot.label}
                  onDelete={entry ? () => {
                    removePlayer(slot.slotId);
                    setSelectedSlotId(null);
                  } : undefined}
                  onDetail={entry ? () => {
                    setSelectedSlotId(null);
                    router.push({
                      pathname: '/player/[cid]',
                      params: {
                        cid: String(entry.player.cid),
                        evolutionLevel: String(entry.evolutionLevel),
                        squadSlotId: entry.slotId,
                        trainingLevel: String(entry.trainingLevel),
                      },
                    });
                  } : undefined}
                  onOpen={() => {
                    if (pendingPlayer) {
                      if (returningToPlayer && placementFinished.current) return;
                      const result = addPlayer(
                        slot.slotId,
                        pendingPlayer.player,
                        pendingPlayer.evolutionLevel,
                        pendingPlayer.skillLevels,
                        pendingPlayer.configuredPlayStyles,
                        pendingPlayer.trainingLevel,
                      );
                      setMessage(result.ok ? `${slot.label}에 등록했습니다.` : result.message ?? '등록할 수 없습니다.');
                      if (result.ok) finishPlayerPlacement();
                      return;
                    }
                    if (entry) {
                      setSelectedSlotId((current) => current === slot.slotId ? null : slot.slotId);
                    } else {
                      router.push({ pathname: '/search', params: { squadSlotId: slot.slotId } });
                    }
                  }}
                />
              </DraggableSlot>
            );
          })}
          {message && <View pointerEvents="none" style={styles.messageToast}><Text numberOfLines={2} style={styles.message}>{message}</Text></View>}
        </View>

        <View style={styles.toolbar}>
          <Pressable onPress={() => router.push('/search')} style={styles.toolbarButton}>
            <Text style={styles.toolbarGlyph}>＋</Text>
            <Text style={styles.toolbarText}>선수 검색</Text>
          </Pressable>
          <Pressable onPress={() => setRosterVisible(true)} style={styles.toolbarButton}>
            <Text style={styles.toolbarGlyph}>☷</Text>
            <Text style={styles.toolbarText}>선수 목록</Text>
          </Pressable>
          <Pressable onPress={() => setFormationVisible(true)} style={styles.toolbarButton}>
            <Text style={styles.toolbarGlyph}>▦</Text>
            <Text style={styles.toolbarText}>포메이션</Text>
          </Pressable>
          <Pressable onPress={() => setManageVisible(true)} style={styles.toolbarButton}>
            <Text style={styles.toolbarGlyph}>•••</Text>
            <Text style={styles.toolbarText}>관리</Text>
          </Pressable>
        </View>
      </View>
      <Modal
        animationType="slide"
        onRequestClose={() => setRosterVisible(false)}
        presentationStyle="pageSheet"
        visible={rosterVisible}>
        <SafeAreaView style={styles.rosterModal}>
          <View style={styles.modalHeader}>
            <View style={styles.rosterHeaderCopy}>
              <Text style={styles.modalTitle}>선수 목록</Text>
              <Text style={styles.rosterHeaderMeta}>{formation.label} · {entries.length}/11</Text>
            </View>
            <Pressable onPress={() => setRosterVisible(false)} style={styles.modalCloseButton}>
              <Text style={styles.modalCloseText}>닫기</Text>
            </Pressable>
          </View>
          <View style={styles.rosterSummary}>
            <View style={styles.rosterSummaryItem}>
              <Text style={styles.rosterSummaryLabel}>OVR</Text>
              <Text style={styles.rosterSummaryOvr}>{teamOvr ?? '—'}</Text>
            </View>
            <View style={styles.rosterSummaryDivider} />
            <View style={[styles.rosterSummaryItem, styles.rosterSummaryPrice]}>
              <Text style={styles.rosterSummaryLabel}>구단 가치</Text>
              <MpPrice iconSize={14} price={totalPrice} textStyle={styles.rosterPriceText} />
            </View>
          </View>
          <View style={styles.rosterStage}>
            {PITCH_BACKGROUND ? (
              <Image
                cachePolicy="memory-disk"
                contentFit="cover"
                contentPosition="top"
                source={{ uri: PITCH_BACKGROUND }}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <View style={styles.rosterBackdrop} />
            {rosterEntries.length ? (
              <ScrollView contentContainerStyle={styles.rosterList} showsVerticalScrollIndicator={false}>
                {rosterEntries.map(({ entry, slot }) => {
                  const potentialUnlocked = (entry.player.skillBoosts ?? []).some((skill) => (
                    skill.levels.some((level) => level.unlocksPotentialPosition
                      && level.level <= (entry.skillLevels[skill.id] ?? 0))
                  ));
                  const unlockedPositions = potentialUnlocked && entry.player.potentialPosition
                    ? entry.player.potentialPosition.split(/[\s,/]+/).filter(Boolean)
                    : [];
                  return (
                    <PlayerListRow
                      cardOvr={entry.player.ovr + EVOLUTION_INCREASES[entry.evolutionLevel]}
                      evolutionLevel={entry.evolutionLevel}
                      key={entry.slotId}
                      metaText={`배치 ${slot.label} · 진화 ${entry.evolutionLevel} · 훈련 ${entry.trainingLevel}`}
                      onPress={() => {
                        setRosterVisible(false);
                        router.push({
                          pathname: '/player/[cid]',
                          params: {
                            cid: String(entry.player.cid),
                            evolutionLevel: String(entry.evolutionLevel),
                            squadSlotId: entry.slotId,
                            trainingLevel: String(entry.trainingLevel),
                          },
                        });
                      }}
                      player={entry.player}
                      subPositions={unlockedPositions}
                    />
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.rosterEmpty}>
                <Text style={styles.rosterEmptyTitle}>등록된 선수가 없습니다</Text>
                <Text style={styles.rosterEmptyText}>선수 검색에서 스쿼드에 등록해 보세요.</Text>
              </View>
            )}
          </View>
        </SafeAreaView>
      </Modal>
      <Modal
        animationType="slide"
        onRequestClose={() => setFormationVisible(false)}
        presentationStyle="pageSheet"
        visible={formationVisible}>
        <SafeAreaView style={styles.formationModal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>포메이션 선택</Text>
            <Pressable onPress={() => setFormationVisible(false)} style={styles.modalCloseButton}>
              <Text style={styles.modalCloseText}>닫기</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.formationGrid}>
            {FORMATION_GROUPS.map((group) => (
              <View key={group[0]?.label[0]} style={styles.formationGroup}>
                {group.map((item) => {
                  const selected = item.id === formation.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        setFormationId(item.id);
                        setFormationVisible(false);
                      }}
                      style={[styles.formationOption, selected && styles.formationOptionSelected]}>
                      <Text style={[styles.formationOptionText, selected && styles.formationOptionTextSelected]}>{item.label}</Text>
                      {selected && <Text style={styles.formationCheck}>✓</Text>}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal animationType="fade" onRequestClose={() => setManageVisible(false)} transparent visible={manageVisible}>
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialog}>
            <View style={styles.manageHeader}>
              <View style={styles.manageHeaderCopy}>
                <Text numberOfLines={1} style={styles.dialogTitle}>{activeSquad.name}</Text>
                <Text style={styles.manageMeta}>{formation.label} · {entries.length}/11</Text>
              </View>
              <Pressable onPress={() => setManageVisible(false)}><Text style={styles.manageClose}>닫기</Text></Pressable>
            </View>
            <View style={styles.manageActions}>
              <Pressable onPress={() => { setManageVisible(false); setRenameText(activeSquad.name); setRenameVisible(true); }} style={styles.manageAction}>
                <Text style={styles.manageActionText}>이름 변경</Text><Text style={styles.manageArrow}>›</Text>
              </Pressable>
              <Pressable disabled={visibilitySaving} onPress={() => void changeVisibility()} style={styles.manageAction}>
                <Text style={styles.manageActionText}>스쿼드 공개</Text>
                <Text style={[styles.visibilityText, activeSquad.visibility === 'PUBLIC' && styles.visibilityTextPublic]}>
                  {visibilitySaving ? '저장 중…' : activeSquad.visibility === 'PUBLIC' ? '공개' : '비공개'}
                </Text>
              </Pressable>
              <Pressable
                disabled={entries.length === 0}
                onPress={() => { setManageVisible(false); setClearVisible(true); }}
                style={[styles.manageAction, entries.length === 0 && styles.disabledButton]}>
                <Text style={styles.manageDangerText}>전체 초기화</Text><Text style={styles.manageArrow}>›</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal animationType="fade" onRequestClose={() => setRenameVisible(false)} transparent visible={renameVisible}>
        <KeyboardAvoidingView behavior="padding" style={styles.dialogBackdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>스쿼드 이름</Text>
            <TextInput
              autoFocus
              maxLength={40}
              onChangeText={setRenameText}
              onSubmitEditing={() => {
                const result = renameSquad(renameText);
                if (result.ok) setRenameVisible(false);
                else setMessage(result.message ?? null);
              }}
              placeholder="스쿼드 이름"
              placeholderTextColor={colors.textMuted}
              style={styles.nameInput}
              value={renameText}
            />
            <View style={styles.dialogActions}>
              <Pressable onPress={() => setRenameVisible(false)} style={styles.dialogSecondary}><Text style={styles.dialogSecondaryText}>취소</Text></Pressable>
              <Pressable onPress={() => {
                const result = renameSquad(renameText);
                if (result.ok) setRenameVisible(false);
                else setMessage(result.message ?? null);
              }} style={styles.dialogPrimary}><Text style={styles.dialogPrimaryText}>변경</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal animationType="fade" onRequestClose={() => setClearVisible(false)} transparent visible={clearVisible}>
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{activeSquad.name} 초기화</Text>
            <Text style={styles.dialogBody}>등록된 선수를 모두 비웁니다.</Text>
            <View style={styles.dialogActions}>
              <Pressable onPress={() => setClearVisible(false)} style={styles.dialogSecondary}><Text style={styles.dialogSecondaryText}>취소</Text></Pressable>
              <Pressable onPress={() => { clear(); setSelectedSlotId(null); setClearVisible(false); setMessage('스쿼드를 초기화했습니다.'); }} style={styles.dialogDanger}><Text style={styles.dialogDangerText}>초기화</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <BottomNavigation active="squad" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  loading: { alignItems: 'center', backgroundColor: colors.background, flex: 1, justifyContent: 'center' },
  workspace: { alignItems: 'center', flex: 1, gap: 5, minHeight: 0, paddingHorizontal: 8, paddingVertical: 5 },
  heading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', maxWidth: 720, minHeight: 36, width: '100%' },
  eyebrow: { color: colors.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1.8 },
  title: { color: colors.text, fontSize: 20, fontWeight: '900', letterSpacing: -0.7 },
  squadSelector: { maxWidth: 720, position: 'relative', width: '100%', zIndex: 80 },
  squadSelectorButton: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, minHeight: 43, paddingHorizontal: 11 },
  squadSelectorPrimaryRow: { alignItems: 'center', flex: 1, flexDirection: 'row' },
  squadSelectorNumber: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginRight: 10 },
  squadSelectorName: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  squadSelectorCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginLeft: 8 },
  squadSelectorChevronBox: { alignItems: 'center', height: 22, justifyContent: 'center', marginLeft: 10, width: 22 },
  squadSelectorChevron: { borderBottomColor: colors.accent, borderBottomWidth: 2.5, borderRightColor: colors.accent, borderRightWidth: 2.5, height: 9, marginTop: -4, transform: [{ rotate: '45deg' }], width: 9 },
  squadSelectorChevronOpen: { marginBottom: -4, marginTop: 0, transform: [{ rotate: '225deg' }] },
  squadFormation: { color: colors.textMuted, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  squadOvr: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'center', minWidth: 74 },
  squadOvrLabel: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginRight: 4 },
  squadOvrValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 24, lineHeight: 26 },
  squadPrice: { flex: 1, justifyContent: 'flex-end' },
  squadPriceText: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 13, textAlign: 'right' },
  squadPriceEmpty: { color: colors.warning, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13, textAlign: 'right' },
  squadSelectorMenu: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderTopWidth: 0, borderWidth: 1, elevation: 12, left: 0, position: 'absolute', right: 0, shadowColor: '#000', shadowOffset: { height: 8, width: 0 }, shadowOpacity: 0.35, shadowRadius: 12, top: 43, zIndex: 90 },
  squadSelectorOption: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 43, paddingHorizontal: 12 },
  squadSelectorOptionActive: { backgroundColor: colors.surface },
  squadSelectorOptionNumber: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginRight: 12, width: 58 },
  squadSelectorOptionNumberActive: { color: colors.accent },
  squadSelectorOptionName: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  squadSelectorOptionNameActive: { color: colors.text, fontFamily: 'FCOAllSans-Bold' },
  squadSelectorOptionCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginLeft: 8 },
  squadSelectorCheck: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginLeft: 10 },
  formationPill: { alignItems: 'flex-end', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, minWidth: 120, paddingHorizontal: 12, paddingVertical: 9 },
  formationLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '800' },
  formationValue: { color: colors.text, fontSize: 14, fontWeight: '900', marginTop: 2 },
  summary: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', maxWidth: 720, minHeight: 82, paddingHorizontal: spacing.sm, width: '100%' },
  summaryItem: { alignItems: 'center', flex: 1, justifyContent: 'center', minWidth: 72 },
  priceSummary: { flex: 1.35 },
  summaryPrice: { justifyContent: 'center', marginTop: 6, maxWidth: '100%' },
  summaryDivider: { backgroundColor: colors.border, height: 32, width: 1 },
  summaryLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  ovr: { color: colors.accent, fontSize: 29, fontWeight: '900', lineHeight: 34, textAlign: 'center' },
  summaryValue: { color: colors.text, fontSize: 14, fontWeight: '900', marginTop: 6, maxWidth: '100%', textAlign: 'center' },
  summaryUnit: { color: colors.textMuted, fontSize: 13 },
  pendingBar: { alignItems: 'center', backgroundColor: 'rgba(23,26,31,0.96)', borderColor: colors.accent, borderWidth: 1, flexDirection: 'row', left: 8, minHeight: 48, paddingHorizontal: 10, position: 'absolute', right: 8, top: 8, zIndex: 50 },
  pendingCopy: { flex: 1, minWidth: 0 },
  pendingName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  pendingGuide: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 2 },
  pendingCancel: { alignItems: 'center', borderColor: colors.border, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: 13 },
  pendingCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  pitch: { alignSelf: 'center', backgroundColor: '#0B2B1D', borderColor: '#284A3C', borderRadius: radii.md, borderWidth: 1, flex: 1, minHeight: 0, maxWidth: 720, overflow: 'hidden', position: 'relative', width: '100%' },
  pitchShade: { backgroundColor: 'rgba(2, 9, 9, 0.19)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  squadHud: { alignItems: 'center', backgroundColor: 'rgba(15, 18, 22, 0.82)', borderColor: 'rgba(255,255,255,0.14)', borderWidth: 1, flexDirection: 'row', left: 8, minHeight: 34, paddingHorizontal: 10, position: 'absolute', right: 8, top: 5, zIndex: 20 },
  pitchValue: { backgroundColor: 'rgba(5,10,17,0.74)', paddingHorizontal: 8, paddingVertical: 5, position: 'absolute', right: 7, top: 7, zIndex: 20 },
  pitchValueText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  pitchHeader: { alignItems: 'center', backgroundColor: 'rgba(5, 10, 17, 0.72)', borderColor: 'rgba(255,255,255,0.08)', borderRadius: radii.pill, borderWidth: 1, flexDirection: 'row', left: 14, paddingHorizontal: 10, paddingVertical: 6, position: 'absolute', right: 14, top: 12 },
  liveDot: { backgroundColor: colors.accent, borderRadius: 999, height: 6, marginRight: 7, width: 6 },
  pitchHeaderText: { color: colors.text, flex: 1, fontSize: 13, fontWeight: '900', letterSpacing: 1.4 },
  pitchCount: { color: colors.accent, fontSize: 14, fontWeight: '900' },
  slotPosition: { position: 'absolute' },
  draggingSlot: { opacity: 0.9 },
  formationSlot: { alignItems: 'center' },
  positionBadge: { backgroundColor: 'rgba(8, 18, 28, 0.93)', borderColor: 'rgba(255,255,255,0.12)', borderRadius: radii.pill, borderWidth: 1, marginBottom: -6, minWidth: 34, paddingHorizontal: 8, paddingVertical: 4, zIndex: 3 },
  positionBadgeBelow: { marginBottom: 0, marginTop: -6 },
  positionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  filledSlot: { alignItems: 'center', position: 'relative' },
  slotPressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
  cardActions: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', position: 'absolute', zIndex: 50 },
  cardActionButton: { alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 30, paddingHorizontal: 5 },
  cardActionText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  cardDeleteButton: { borderLeftColor: colors.border, borderLeftWidth: 1 },
  cardDeleteText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  emptyCard: { alignItems: 'center', justifyContent: 'center' },
  emptyCardPressed: { opacity: 0.72, transform: [{ scale: 0.96 }] },
  primaryButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 2, justifyContent: 'center', maxWidth: 720, minHeight: 52, width: '100%' },
  primaryButtonText: { color: colors.accentForeground, fontSize: 14, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 6, maxWidth: 720, width: '100%' },
  actionButton: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 2, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 8 },
  actionText: { color: colors.textSecondary, fontSize: 14, fontWeight: '800' },
  dangerButton: { borderColor: 'rgba(255,115,115,0.42)' },
  dangerText: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  disabledButton: { opacity: 0.35 },
  messageToast: { alignSelf: 'center', backgroundColor: 'rgba(5,10,17,0.92)', left: '10%', maxWidth: '80%', paddingHorizontal: 16, paddingVertical: 10, position: 'absolute', right: '10%', top: '48%', zIndex: 60 },
  message: { color: colors.textSecondary, fontSize: 12, textAlign: 'center' },
  toolbar: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', maxWidth: 720, minHeight: 42, width: '100%' },
  toolbarButton: { alignItems: 'center', borderRightColor: colors.border, borderRightWidth: StyleSheet.hairlineWidth, flex: 1, justifyContent: 'center', minWidth: 0, paddingVertical: 3 },
  toolbarGlyph: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, lineHeight: 15 },
  toolbarText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 10, marginTop: 1 },
  rosterModal: { backgroundColor: colors.background, flex: 1 },
  rosterHeaderCopy: { flex: 1, minWidth: 0 },
  rosterHeaderMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 2 },
  rosterSummary: { alignItems: 'center', backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 54, paddingHorizontal: spacing.md },
  rosterSummaryItem: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  rosterSummaryPrice: { flex: 1, justifyContent: 'flex-end' },
  rosterSummaryLabel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  rosterSummaryOvr: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 21 },
  rosterSummaryDivider: { backgroundColor: colors.border, height: 24, marginHorizontal: 14, width: 1 },
  rosterPriceText: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  rosterStage: { flex: 1, overflow: 'hidden', position: 'relative' },
  rosterBackdrop: { backgroundColor: 'rgba(8, 12, 17, 0.78)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  rosterList: { paddingBottom: spacing.xl },
  rosterEmpty: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.xl },
  rosterEmptyTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  rosterEmptyText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 6 },
  formationModal: { backgroundColor: colors.background, flex: 1 },
  modalHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: spacing.md },
  modalTitle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  modalCloseButton: { alignItems: 'center', borderColor: colors.border, borderRadius: radii.sm, borderWidth: 1, justifyContent: 'center', minHeight: 32, paddingHorizontal: 12 },
  modalCloseText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  formationGrid: { gap: 7, padding: spacing.md },
  formationGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, width: '100%' },
  formationOption: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.sm, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12, width: '48.5%' },
  formationOptionSelected: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  formationOptionText: { color: colors.textSecondary, fontSize: 13, fontWeight: '800' },
  formationOptionTextSelected: { color: colors.text },
  formationCheck: { color: colors.accent, fontSize: 15, fontWeight: '900' },
  dialogBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, maxWidth: 420, padding: spacing.md, width: '100%' },
  dialogTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  dialogBody: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginTop: 9 },
  nameInput: { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 15, marginTop: 14, minHeight: 48, paddingHorizontal: 12 },
  dialogActions: { flexDirection: 'row', gap: 7, marginTop: 16 },
  dialogSecondary: { alignItems: 'center', borderColor: colors.border, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  dialogSecondaryText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  dialogPrimary: { alignItems: 'center', backgroundColor: colors.accent, flex: 1, justifyContent: 'center', minHeight: 44 },
  dialogPrimaryText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  dialogDanger: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  dialogDangerText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  manageHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  manageHeaderCopy: { flex: 1, minWidth: 0, paddingRight: 12 },
  manageMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 4 },
  manageClose: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  manageActions: { borderColor: colors.border, borderWidth: 1, marginTop: 15 },
  manageAction: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 48, paddingHorizontal: 12 },
  manageActionText: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  visibilityText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  visibilityTextPublic: { color: colors.accent },
  manageDangerText: { color: colors.danger, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  manageArrow: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 21 },
});
