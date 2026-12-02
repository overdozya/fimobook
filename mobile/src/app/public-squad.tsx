import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlayerCardVisual } from '@/components/player-card-visual';
import { PlayerListRow } from '@/components/player-list-row';
import { colors, spacing } from '@/constants/theme';
import { EVOLUTION_INCREASES } from '@/features/players/evolution';
import { getPublicProfile } from '@/features/profile/api';
import { getFormationById, getPositionAdjustedBaseOvr } from '@/features/squad/formations';
import { useSquad } from '@/features/squad/squad-context';
import type { SavedSquad, SquadEntry, SquadNumber } from '@/features/squad/types';
import { resolveApiResourceUrl } from '@/services/api';

const PITCH_BACKGROUND = resolveApiResourceUrl(
  '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/screenshot.jpg',
);

type ViewMode = 'formation' | 'players';

const POSITION_GROUP: Record<string, number> = {
  ST: 0, CF: 0, LF: 0, RF: 0, LW: 0, RW: 0,
  CAM: 1, LM: 1, CM: 1, RM: 1, CDM: 1,
  LWB: 2, LB: 2, CB: 2, RB: 2, RWB: 2, SW: 2,
  GK: 3,
};

function sortedLineup(squad: SavedSquad) {
  const formation = getFormationById(squad.formationId);
  const slotById = new Map(formation.slots.map((slot) => [slot.slotId, slot]));
  return squad.entries
    .map((entry) => ({ entry, slot: slotById.get(entry.slotId) }))
    .filter((item): item is { entry: SquadEntry; slot: NonNullable<typeof item.slot> } => Boolean(item.slot))
    .sort((left, right) => {
      const groupDifference = (POSITION_GROUP[left.slot.label] ?? 9) - (POSITION_GROUP[right.slot.label] ?? 9);
      if (groupDifference !== 0) return groupDifference;
      if (left.slot.y !== right.slot.y) return left.slot.y - right.slot.y;
      return left.slot.x - right.slot.x;
    });
}

export default function PublicSquadScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ slotNumber?: string; userId?: string }>();
  const userId = Number(params.userId);
  const slotNumber = Number(params.slotNumber);
  const validParams = Number.isSafeInteger(userId) && userId > 0 && [1, 2, 3, 4].includes(slotNumber);
  const { replaceSquad, selectSquad, squads } = useSquad();
  const [squad, setSquad] = useState<SavedSquad | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [mode, setMode] = useState<ViewMode>('formation');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<SquadNumber | null>(null);

  useEffect(() => {
    if (!validParams) return;
    const controller = new AbortController();
    getPublicProfile(userId, controller.signal)
      .then((profile) => {
        const found = profile.squads.find((item) => item.slotNumber === slotNumber);
        if (!found) throw new Error('비공개이거나 삭제된 스쿼드입니다.');
        setOwnerName(profile.displayName);
        setSquad(found);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setError(requestError instanceof Error ? requestError.message : '공개 스쿼드를 불러오지 못했습니다.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [slotNumber, userId, validParams]);

  const formation = getFormationById(squad?.formationId);
  const lineup = useMemo(() => squad ? sortedLineup(squad) : [], [squad]);
  const pitchWidth = Math.min(720, Math.max(300, width - spacing.md * 2));
  const pitchHeight = Math.min(Math.max(height - 255, 430), pitchWidth * 1.27, 650);
  const cardSize = Math.min(82, Math.max(54, pitchWidth * 0.19));

  const completeImport = async (target: SquadNumber) => {
    if (!squad) return;
    const destination = squads.find((item) => item.slotNumber === target);
    if (!destination) return;
    const importedName = squad.name.trim() || `${ownerName}의 스쿼드`;
    const result = replaceSquad(target, squad.entries, squad.formationId, importedName);
    if (!result.ok) {
      setError(result.message ?? '스쿼드를 가져오지 못했습니다.');
      return;
    }
    selectSquad(target);
    setImportVisible(false);
    setReplaceTarget(null);
    router.replace('/squad');
  };

  if (!validParams) return <View style={styles.center}><Text style={styles.state}>공개 스쿼드를 찾을 수 없습니다.</Text></View>;
  if (loading) return <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>;
  if (error || !squad) return <View style={styles.center}><Text style={styles.state}>{error ?? '공개 스쿼드를 찾을 수 없습니다.'}</Text></View>;

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: squad.name }} />
      <View style={styles.summary}>
        <View style={styles.summaryCopy}>
          <Text numberOfLines={1} style={styles.squadName}>{squad.name}</Text>
          <Text style={styles.squadMeta}>{ownerName} · {formation.label} · {squad.entries.length}/11</Text>
        </View>
        <Pressable onPress={() => setImportVisible(true)} style={({ pressed }) => [styles.importButton, pressed && styles.pressed]}>
          <Text style={styles.importButtonText}>내 스쿼드로 가져오기</Text>
        </Pressable>
      </View>

      <View style={styles.tabs}>
        <ModeTab active={mode === 'formation'} label="스쿼드로 보기" onPress={() => setMode('formation')} />
        <ModeTab active={mode === 'players'} label="선수 명단" onPress={() => setMode('players')} />
      </View>

      {mode === 'formation' ? (
        <ScrollView contentContainerStyle={styles.formationContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.pitch, { height: pitchHeight, width: pitchWidth }]}>
            <Image cachePolicy="memory-disk" contentFit="cover" contentPosition="center" source={{ uri: PITCH_BACKGROUND }} style={StyleSheet.absoluteFill} />
            <View style={styles.pitchShade} />
            {formation.slots.map((slot) => {
              const entry = squad.entries.find((item) => item.slotId === slot.slotId);
              return (
                <View
                  key={slot.slotId}
                  style={[
                    styles.formationSlot,
                    {
                      left: `${slot.x}%`,
                      top: `${slot.y}%`,
                      transform: [{ translateX: -(cardSize + 8) / 2 }, { translateY: -cardSize / 2 }],
                      width: cardSize + 8,
                    },
                  ]}>
                  {entry ? (
                    <Pressable onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(entry.player.cid), evolutionLevel: String(entry.evolutionLevel) } })}>
                      <PlayerCardVisual
                        configuredPlayStyles={entry.configuredPlayStyles}
                        evolutionLevel={entry.evolutionLevel}
                        player={{ ...entry.player, ovr: getPositionAdjustedBaseOvr(entry, slot.label) + EVOLUTION_INCREASES[entry.evolutionLevel] }}
                        size={cardSize}
                      />
                    </Pressable>
                  ) : <View style={[styles.emptySlot, { height: cardSize * 0.92, width: cardSize * 0.68 }]} />}
                  <View style={styles.positionBadge}><Text style={styles.positionBadgeText}>{slot.label}</Text></View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.playerStage}>
          {lineup.length ? (
            <ScrollView contentContainerStyle={styles.playerList} showsVerticalScrollIndicator={false}>
              {lineup.map(({ entry, slot }) => (
                <PlayerListRow
                  assignedPosition={slot.label}
                  cardOvr={entry.player.ovr + EVOLUTION_INCREASES[entry.evolutionLevel]}
                  evolutionLevel={entry.evolutionLevel}
                  key={entry.slotId}
                  metaText={`진화 ${entry.evolutionLevel} · 훈련 ${entry.trainingLevel}`}
                  onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(entry.player.cid), evolutionLevel: String(entry.evolutionLevel) } })}
                  player={entry.player}
                />
              ))}
            </ScrollView>
          ) : <View style={styles.center}><Text style={styles.state}>등록된 선수가 없습니다.</Text></View>}
        </View>
      )}

      <Modal animationType="fade" onRequestClose={() => { setImportVisible(false); setReplaceTarget(null); }} transparent visible={importVisible}>
        <View style={styles.modalBackdrop}>
          <View style={styles.dialog}>
            <View style={styles.dialogHeader}>
              <Text style={styles.dialogTitle}>{replaceTarget ? '기존 스쿼드 교체' : '가져올 위치 선택'}</Text>
              <Pressable onPress={() => { setImportVisible(false); setReplaceTarget(null); }}><Text style={styles.dialogClose}>닫기</Text></Pressable>
            </View>
            {replaceTarget ? (
              <>
                <Text style={styles.confirmText}>{squads.find((item) => item.slotNumber === replaceTarget)?.name}에 저장된 스쿼드를 교체하시겠습니까?</Text>
                <View style={styles.confirmActions}>
                  <Pressable onPress={() => setReplaceTarget(null)} style={styles.cancelButton}><Text style={styles.cancelText}>뒤로</Text></Pressable>
                  <Pressable onPress={() => void completeImport(replaceTarget)} style={styles.replaceButton}><Text style={styles.replaceText}>교체</Text></Pressable>
                </View>
              </>
            ) : (
              <View style={styles.slotList}>
                {squads.map((savedSquad) => (
                  <Pressable
                    key={savedSquad.slotNumber}
                    onPress={() => savedSquad.entries.length ? setReplaceTarget(savedSquad.slotNumber) : void completeImport(savedSquad.slotNumber)}
                    style={({ pressed }) => [styles.slotRow, pressed && styles.pressed]}>
                    <Text style={styles.slotNumber}>{savedSquad.slotNumber}</Text>
                    <View style={styles.slotCopy}>
                      <Text numberOfLines={1} style={styles.slotName}>{savedSquad.name}</Text>
                      <Text style={styles.slotMeta}>{savedSquad.entries.length ? `${savedSquad.entries.length}명 · 교체 확인 필요` : '비어 있음'}</Text>
                    </View>
                    <Text style={styles.slotArrow}>›</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ModeTab({ active, label, onPress }: { active: boolean; label: string; onPress(): void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tab, active && styles.tabActive]}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  center: { alignItems: 'center', backgroundColor: colors.background, flex: 1, justifyContent: 'center', padding: spacing.lg },
  state: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  summary: { alignItems: 'center', backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 76, paddingHorizontal: spacing.md, paddingVertical: 10 },
  summaryCopy: { flex: 1, minWidth: 0, paddingRight: 10 },
  squadName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  squadMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 5 },
  importButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 5, justifyContent: 'center', minHeight: 38, paddingHorizontal: 11 },
  importButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  tabs: { backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row' },
  tab: { alignItems: 'center', borderBottomColor: 'transparent', borderBottomWidth: 3, flex: 1, justifyContent: 'center', minHeight: 46 },
  tabActive: { borderBottomColor: colors.accent },
  tabText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  tabTextActive: { color: colors.text },
  formationContent: { alignItems: 'center', padding: spacing.md },
  pitch: { backgroundColor: '#0B2B1D', borderColor: '#284A3C', borderRadius: 4, borderWidth: 1, maxWidth: 720, overflow: 'hidden', position: 'relative' },
  pitchShade: { backgroundColor: 'rgba(4, 13, 10, 0.18)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  formationSlot: { alignItems: 'center', position: 'absolute' },
  emptySlot: { backgroundColor: 'rgba(10, 30, 23, 0.76)', borderColor: 'rgba(98,229,139,0.65)', borderWidth: 1 },
  positionBadge: { backgroundColor: 'rgba(18, 22, 26, 0.94)', borderColor: 'rgba(255,255,255,0.14)', borderRadius: 999, borderWidth: 1, marginTop: -5, minWidth: 32, paddingHorizontal: 7, paddingVertical: 3 },
  positionBadgeText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 11, textAlign: 'center' },
  playerStage: { flex: 1, overflow: 'hidden' },
  playerList: { paddingBottom: spacing.lg },
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, maxWidth: 420, padding: spacing.md, width: '100%' },
  dialogHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  dialogTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  dialogClose: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  slotList: { gap: 6, marginTop: 15 },
  slotRow: { alignItems: 'center', backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', minHeight: 62, paddingHorizontal: 11 },
  slotNumber: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 17, width: 28 },
  slotCopy: { flex: 1, minWidth: 0 },
  slotName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  slotMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  slotArrow: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 23 },
  confirmText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 15, lineHeight: 22, marginTop: 16 },
  confirmActions: { flexDirection: 'row', gap: 7, marginTop: 18 },
  cancelButton: { alignItems: 'center', borderColor: colors.border, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  cancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  replaceButton: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  replaceText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  pressed: { opacity: 0.58 },
});
