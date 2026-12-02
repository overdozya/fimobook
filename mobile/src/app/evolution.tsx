import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MpPrice } from '@/components/mp-price';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { colors, spacing } from '@/constants/theme';
import { getPlayerDetail } from '@/features/players/api';
import {
  EVOLUTION_FULL_GAUGE_SUCCESS_RATES,
  EVOLUTION_INCREASES,
  EVOLUTION_MATERIAL_SLOTS,
  EVOLUTION_STAGE_INCREASES,
  type EvolutionLevel,
} from '@/features/players/evolution';
import type { PlayerDetail } from '@/features/players/types';

interface AttemptResult {
  message: string;
  type: 'success' | 'failure';
}

interface AttemptStats {
  attempts: number;
  failures: number;
  successes: number;
}

function materialContribution(targetOvr: number, materialOvr: number, nextStage: number) {
  const slotCount = EVOLUTION_MATERIAL_SLOTS[nextStage];
  const basePerSlot = 100 / slotCount;
  return Math.max(0, basePerSlot + (materialOvr - targetOvr) * (basePerSlot / 5));
}

function stagePrice(player: PlayerDetail | null, level: number) {
  if (!player) return 0;
  const value = player[`n8Price${level}`];
  return typeof value === 'number' ? value : Number(value) || 0;
}

export default function EvolutionSimulatorScreen() {
  const router = useRouter();
  const { cid } = useLocalSearchParams<{ cid?: string }>();
  const selectedCid = Number(cid);
  const [loadedPlayer, setLoadedPlayer] = useState<PlayerDetail | null>(null);
  const [playerError, setPlayerError] = useState<{ cid: number; message: string } | null>(null);
  const [stage, setStage] = useState<EvolutionLevel>(0);
  const [materials, setMaterials] = useState<number[]>([]);
  const [manualOvr, setManualOvr] = useState('');
  const [manualVisible, setManualVisible] = useState(false);
  const [protectDowngrade, setProtectDowngrade] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [stats, setStats] = useState<AttemptStats>({ attempts: 0, failures: 0, successes: 0 });
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    if (!Number.isSafeInteger(selectedCid) || selectedCid <= 0) {
      return;
    }
    const controller = new AbortController();
    getPlayerDetail(selectedCid, controller.signal)
      .then((detail) => {
        setLoadedPlayer(detail);
        setPlayerError(null);
        setStage(0);
        setMaterials([]);
        setManualOvr('');
        setManualVisible(false);
        setResult(null);
        setStats({ attempts: 0, failures: 0, successes: 0 });
      })
      .catch((error) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        setLoadedPlayer(null);
        setPlayerError({ cid: selectedCid, message: '선수 카드를 불러오지 못했습니다.' });
      });
    return () => controller.abort();
  }, [selectedCid]);

  const currentPlayerError = playerError?.cid === selectedCid ? playerError.message : null;
  const player = loadedPlayer?.cid === selectedCid ? loadedPlayer : null;
  const loadingPlayer = Number.isSafeInteger(selectedCid) && selectedCid > 0
    && !player && !currentPlayerError;

  const targetOvr = player?.ovr ?? 0;
  const nextStage = Math.min(15, stage + 1);
  const slotCount = EVOLUTION_MATERIAL_SLOTS[nextStage];
  const materialOptions = targetOvr
    ? Array.from({ length: 7 }, (_, index) => targetOvr - 3 + index)
    : [];
  const activeMaterials = materials.slice(0, slotCount);
  const contributions = activeMaterials.map((material) => materialContribution(targetOvr, material, nextStage));
  const gauge = Math.min(100, contributions.reduce((sum, value) => sum + value, 0));
  const fullGaugeRate = EVOLUTION_FULL_GAUGE_SUCCESS_RATES[nextStage];
  const expectedRate = gauge / 100 * fullGaugeRate;
  const currentOvr = targetOvr + EVOLUTION_INCREASES[stage];
  const successOvr = targetOvr + EVOLUTION_INCREASES[nextStage];
  const actualRate = stats.attempts ? stats.successes / stats.attempts * 100 : 0;
  const gaugeColor = gauge >= 100
    ? colors.accent
    : gauge >= 60 ? colors.accentBlue : gauge >= 30 ? colors.warning : colors.danger;
  const filledSlots = useMemo(
    () => Array.from({ length: slotCount }, (_, index) => activeMaterials[index] ?? null),
    [activeMaterials, slotCount],
  );
  const usableHeight = viewportHeight - insets.bottom;
  const compact = viewportHeight > 0 && usableHeight < 575;
  const tight = viewportHeight > 0 && usableHeight < 500;
  const ultra = viewportHeight > 0 && usableHeight < 415;
  const cardSize = tight ? 82 : compact ? 96 : 110;
  const materialSlotWidth = Math.max(22, Math.min(44, Math.floor((screenWidth - 44 - (slotCount - 1) * 4) / slotCount)));

  const resetSimulation = () => {
    setStage(0);
    setMaterials([]);
    setManualOvr('');
    setManualVisible(false);
    setProtectDowngrade(false);
    setResult(null);
    setStats({ attempts: 0, failures: 0, successes: 0 });
  };

  const changeStage = (difference: number) => {
    const next = Math.min(15, Math.max(0, stage + difference)) as EvolutionLevel;
    const nextSlotCount = EVOLUTION_MATERIAL_SLOTS[Math.min(15, next + 1)];
    setStage(next);
    setMaterials((current) => current.slice(0, nextSlotCount));
    setResult(null);
  };

  const addMaterial = (ovr: number) => {
    if (!player || materials.length >= slotCount || ovr <= 0) return;
    setMaterials((current) => [...current, ovr]);
    setResult(null);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const addManualMaterial = () => {
    const ovr = Number.parseInt(manualOvr, 10);
    if (!Number.isSafeInteger(ovr) || ovr < 1 || ovr > 250) return;
    addMaterial(ovr);
    setManualOvr('');
    setManualVisible(false);
  };

  const runAttempt = () => {
    if (!player || stage >= 15 || activeMaterials.length === 0) return;
    const success = Math.random() * 100 < expectedRate;
    const resolvedStage = success
      ? nextStage
      : protectDowngrade ? stage : Math.max(0, stage - 1);
    const normalizedStage = resolvedStage as EvolutionLevel;
    const nextSlotCount = EVOLUTION_MATERIAL_SLOTS[Math.min(15, normalizedStage + 1)];

    setStage(normalizedStage);
    setMaterials((current) => current.slice(0, nextSlotCount));
    setResult(success
      ? { message: `${nextStage}진 성공 · OVR ${successOvr}`, type: 'success' }
      : protectDowngrade
        ? { message: `진화 실패 · 하락 방지로 ${stage}진 유지`, type: 'failure' }
        : { message: stage > 0 ? `진화 실패 · ${stage}진 → ${normalizedStage}진` : '진화 실패 · 0진 유지', type: 'failure' });
    setStats((current) => ({
      attempts: current.attempts + 1,
      failures: current.failures + (success ? 0 : 1),
      successes: current.successes + (success ? 1 : 0),
    }));
    void Haptics.notificationAsync(
      success ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => undefined);
  };

  const canAttempt = Boolean(player && stage < 15 && activeMaterials.length > 0);
  const parsedManualOvr = Number(manualOvr);
  const validManualOvr = manualOvr.length > 0 && Number.isSafeInteger(parsedManualOvr) && parsedManualOvr >= 1 && parsedManualOvr <= 250;

  return (
    <SafeAreaView
      edges={['bottom']}
      onLayout={(event) => setViewportHeight(Math.round(event.nativeEvent.layout.height))}
      style={styles.screen}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityLabel="시뮬레이션 초기화" hitSlop={10} onPress={resetSimulation}>
              <Text style={styles.headerReset}>↻</Text>
            </Pressable>
          ),
          title: '진화 시뮬레이터',
        }}
      />
      <View style={[styles.content, compact && styles.contentCompact, tight && styles.contentTight, ultra && styles.contentUltra]}>
        <View style={[styles.playerPanel, compact && styles.playerPanelCompact, tight && styles.playerPanelTight, ultra && styles.playerPanelUltra]}>
          <View style={styles.panelAccent} />
          <Pressable
            accessibilityLabel={player ? '진화할 선수 변경' : '진화할 선수 선택'}
            onPress={() => router.push({ pathname: '/search', params: { selectFor: 'evolution' } })}
            style={[styles.playerCardArea, { width: cardSize + 8 }]}
          >
            {loadingPlayer ? <ActivityIndicator color={colors.accent} size="large" /> : player ? (
              <PlayerCardVisual
                evolutionLevel={stage}
                player={{ ...player, ovr: currentOvr }}
                size={cardSize}
              />
            ) : (
              <View style={[styles.emptyCard, { height: cardSize, width: cardSize * 0.82 }]}>
                <Text style={styles.emptyCardPlus}>＋</Text>
                <Text style={styles.emptyCardText}>{currentPlayerError ?? '선수 선택'}</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.playerSummary}>
            <Text numberOfLines={1} style={[styles.playerName, compact && styles.playerNameCompact]}>{player?.playerKor ?? '진화할 선수'}</Text>
            <Text numberOfLines={1} style={[styles.playerMeta, compact && styles.playerMetaCompact]}>{player ? `${player.position} · 기본 OVR ${targetOvr}` : '카드를 먼저 선택하세요'}</Text>

            <View style={[styles.stageControl, compact && styles.stageControlCompact]}>
              <Pressable accessibilityLabel="진화 단계 낮추기" accessibilityRole="button" disabled={!player || stage === 0} onPress={() => changeStage(-1)} style={[styles.stageStep, compact && styles.stageStepCompact, (!player || stage === 0) && styles.disabled]}>
                <Text style={styles.stageStepText}>−</Text>
              </Pressable>
              <View style={styles.stageValue}>
                <Text style={[styles.stageValueText, compact && styles.stageValueTextCompact]}>{stage}진</Text>
                <Text style={styles.stageArrow}>→ {nextStage}진</Text>
              </View>
              <Pressable accessibilityLabel="진화 단계 높이기" accessibilityRole="button" disabled={!player || stage === 15} onPress={() => changeStage(1)} style={[styles.stageStep, compact && styles.stageStepCompact, (!player || stage === 15) && styles.disabled]}>
                <Text style={styles.stageStepText}>＋</Text>
              </Pressable>
            </View>

            {tight ? (
              <View style={[styles.summaryRow, styles.summaryRowCompact]}>
                <Text style={styles.summaryLabel}>성공 OVR {player && stage < 15 ? successOvr : '-'}</Text>
                <MpPrice compact iconSize={10} price={player && stage < 15 ? stagePrice(player, nextStage) : 0} textStyle={styles.summaryPrice} />
              </View>
            ) : (
              <>
                <SummaryRow compact={compact} label="성공 시 OVR" value={player && stage < 15 ? String(successOvr) : '-'} />
                <View style={[styles.summaryRow, compact && styles.summaryRowCompact]}>
                  <Text style={styles.summaryLabel}>성공 시 가치</Text>
                  <MpPrice compact iconSize={compact ? 11 : 14} price={player && stage < 15 ? stagePrice(player, nextStage) : 0} textStyle={styles.summaryPrice} />
                </View>
              </>
            )}
          </View>
        </View>

        <View style={[styles.materialPanel, compact && styles.materialPanelCompact, tight && styles.materialPanelTight, ultra && styles.materialPanelUltra]}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>제물 선택</Text>
            <Text style={styles.sectionCount}>{activeMaterials.length}/{slotCount}</Text>
          </View>

          <View style={styles.slotRow}>
            {filledSlots.map((material, index) => (
              <Pressable
                accessibilityLabel={material === null ? '빈 제물 슬롯' : `OVR ${material} 제물 제거`}
                key={index}
                disabled={material === null}
                onPress={() => setMaterials((current) => current.filter((_, materialIndex) => materialIndex !== index))}
                style={[styles.materialSlot, { width: materialSlotWidth }, compact && styles.materialSlotCompact, tight && styles.materialSlotTight, ultra && styles.materialSlotUltra, material === null && styles.materialSlotEmpty]}
              >
                <Text style={[styles.materialSlotOvr, tight && styles.materialSlotOvrTight, material === null && styles.materialSlotEmptyText]}>{material ?? '＋'}</Text>
                {material !== null && <Text style={styles.materialRemove}>×</Text>}
              </Pressable>
            ))}
          </View>

          {player ? (
            <View style={styles.materialOptions}>
              {materialOptions.map((ovr) => {
                const count = activeMaterials.filter((value) => value === ovr).length;
                return (
                  <Pressable
                    accessibilityLabel={`OVR ${ovr} 제물 추가`}
                    key={ovr}
                    disabled={activeMaterials.length >= slotCount}
                    onPress={() => addMaterial(ovr)}
                    style={[styles.materialOption, compact && styles.materialOptionCompact, tight && styles.materialOptionTight, ultra && styles.materialOptionUltra, activeMaterials.length >= slotCount && styles.disabled]}
                  >
                    <Text style={styles.materialOptionOvr}>{ovr}</Text>
                    <Text style={styles.materialOptionDelta}>{ovr === targetOvr ? '기준' : `${ovr > targetOvr ? '+' : ''}${ovr - targetOvr}`}</Text>
                    {count > 0 ? <Text style={styles.materialOptionCount}>×{count}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={!player || activeMaterials.length >= slotCount}
            onPress={() => setManualVisible(true)}
            style={[styles.manualTrigger, compact && styles.manualTriggerCompact, ultra && styles.manualTriggerUltra, (!player || activeMaterials.length >= slotCount) && styles.disabled]}
          >
            <Text style={styles.manualTriggerText}>OVR 직접 입력</Text>
            <Text style={styles.manualTriggerPlus}>＋</Text>
          </Pressable>

          <View style={styles.probabilitySection}>
            <View style={styles.probabilityHeader}>
              <Text style={styles.gaugeLabel}>진화 게이지 {gauge.toFixed(0)}%</Text>
              <Text style={styles.attemptRate}>예상 성공률 {expectedRate.toFixed(1)}%</Text>
            </View>
            <View style={styles.gaugeTrack}>
              <View style={[styles.gaugeFill, { backgroundColor: gaugeColor, width: `${gauge}%` }]} />
            </View>
          </View>

          <View style={[styles.attemptSummary, compact && styles.attemptSummaryCompact, ultra && styles.attemptSummaryUltra]}>
            <Text style={styles.statIncrease}>성공 시 능력치 +{EVOLUTION_STAGE_INCREASES[nextStage]}</Text>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: protectDowngrade }}
              onPress={() => setProtectDowngrade((current) => !current)}
              style={styles.protectionToggle}
            >
              <View style={[styles.checkbox, protectDowngrade && styles.checkboxChecked]}>
                {protectDowngrade ? <Text style={styles.checkmark}>✓</Text> : null}
              </View>
              <Text style={styles.protectionText}>하락 방지</Text>
            </Pressable>
          </View>

          <View style={[styles.resultLine, tight && styles.resultLineTight, result?.type === 'success' ? styles.resultSuccess : result?.type === 'failure' ? styles.resultFailure : null]}>
            <Text numberOfLines={2} style={styles.resultText}>{result?.message ?? (player ? '제물을 선택하고 진화를 시작하세요' : '진화할 선수를 선택하세요')}</Text>
          </View>

          <Pressable disabled={!canAttempt} onPress={runAttempt} style={[styles.attemptButton, compact && styles.attemptButtonCompact, tight && styles.attemptButtonTight, !canAttempt && styles.attemptButtonDisabled]}>
            <Text style={[styles.attemptButtonText, !canAttempt && styles.attemptButtonTextDisabled]}>{stage >= 15 ? '최대 진화 달성' : `${stage}진 → ${nextStage}진 진화 시도`}</Text>
          </Pressable>
        </View>

        {!ultra && <View style={[styles.statsBar, compact && styles.statsBarCompact, tight && styles.statsBarTight]}>
          <Text style={styles.statsText}>시도 {stats.attempts}</Text>
          <Text style={[styles.statsText, styles.successText]}>성공 {stats.successes}</Text>
          <Text style={[styles.statsText, styles.failureText]}>실패 {stats.failures}</Text>
          <Text style={styles.statsRate}>성공률 {actualRate.toFixed(1)}%</Text>
        </View>}
        <Text numberOfLines={1} style={styles.disclaimer}>성공률은 공개 자료를 바탕으로 한 시뮬레이션 값입니다.</Text>
      </View>
      <Modal animationType="fade" onRequestClose={() => setManualVisible(false)} transparent visible={manualVisible}>
        <KeyboardAvoidingView behavior="padding" style={styles.manualBackdrop}>
          <View style={styles.manualDialog}>
            <Text style={styles.manualDialogTitle}>제물 OVR 직접 입력</Text>
            <TextInput
              autoFocus
              inputMode="numeric"
              maxLength={3}
              onChangeText={(value) => setManualOvr(value.replace(/[^0-9]/g, ''))}
              onSubmitEditing={addManualMaterial}
              placeholder="1~250"
              placeholderTextColor={colors.textMuted}
              style={styles.manualInput}
              value={manualOvr}
            />
            <View style={styles.manualActions}>
              <Pressable onPress={() => setManualVisible(false)} style={styles.manualCancel}><Text style={styles.manualCancelText}>취소</Text></Pressable>
              <Pressable disabled={!validManualOvr} onPress={addManualMaterial} style={[styles.manualAdd, !validManualOvr && styles.disabled]}><Text style={styles.manualAddText}>추가</Text></Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function SummaryRow({ compact, label, value }: { compact: boolean; label: string; value: string }) {
  return (
    <View style={[styles.summaryRow, compact && styles.summaryRowCompact]}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { flex: 1, gap: 8, paddingHorizontal: spacing.sm, paddingVertical: 8 },
  contentCompact: { gap: 5, paddingVertical: 5 },
  contentTight: { gap: 4, paddingVertical: 4 },
  contentUltra: { gap: 3, paddingVertical: 3 },
  headerReset: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 29, lineHeight: 32 },
  playerPanel: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 13, borderWidth: 1, flexDirection: 'row', height: 132, overflow: 'hidden', padding: 8, position: 'relative' },
  playerPanelCompact: { height: 112, padding: 5 },
  playerPanelTight: { height: 94, padding: 4 },
  playerPanelUltra: { height: 90 },
  panelAccent: { backgroundColor: '#8A714C', height: 2, left: 0, position: 'absolute', right: 0, top: 0 },
  playerCardArea: { alignItems: 'center', justifyContent: 'center' },
  emptyCard: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 9, borderWidth: 1, justifyContent: 'center' },
  emptyCardPlus: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 28 },
  emptyCardText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginTop: 4, paddingHorizontal: 5, textAlign: 'center' },
  playerSummary: { flex: 1, justifyContent: 'center', minWidth: 0, paddingLeft: 8 },
  playerName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, lineHeight: 21 },
  playerNameCompact: { fontSize: 16, lineHeight: 18 },
  playerMeta: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 15, marginTop: 1 },
  playerMetaCompact: { fontSize: 11, lineHeight: 12 },
  stageControl: { alignItems: 'center', flexDirection: 'row', marginVertical: 3 },
  stageControlCompact: { marginVertical: 3 },
  stageStep: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 6, borderWidth: 1, height: 32, justifyContent: 'center', width: 32 },
  stageStepCompact: { height: 28, width: 28 },
  stageStepText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 20 },
  stageValue: { alignItems: 'center', flex: 1 },
  stageValueText: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 17, lineHeight: 20 },
  stageValueTextCompact: { fontSize: 15, lineHeight: 17 },
  stageArrow: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 10, lineHeight: 12 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 18 },
  summaryRowCompact: { minHeight: 18 },
  summaryLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  summaryValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  summaryPrice: { fontSize: 11 },
  materialPanel: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 13, borderWidth: 1, flex: 1, gap: 5, justifyContent: 'space-between', minHeight: 0, padding: 10 },
  materialPanelCompact: { gap: 4, padding: 7 },
  materialPanelTight: { gap: 3, padding: 6 },
  materialPanelUltra: { gap: 2, padding: 5 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sectionTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  sectionCount: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  slotRow: { flexDirection: 'row', gap: 4, justifyContent: 'center' },
  materialSlot: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: '#8A714C', borderRadius: 5, borderTopWidth: 3, borderWidth: 1, height: 42, justifyContent: 'center', position: 'relative' },
  materialSlotCompact: { height: 38 },
  materialSlotTight: { height: 32 },
  materialSlotUltra: { height: 30 },
  materialSlotEmpty: { backgroundColor: 'transparent', borderColor: colors.border, borderStyle: 'dashed', borderTopWidth: 1 },
  materialSlotOvr: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  materialSlotOvrTight: { fontSize: 11 },
  materialSlotEmptyText: { color: colors.textMuted },
  materialRemove: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 9, position: 'absolute', right: 2, top: 0 },
  materialOptions: { flexDirection: 'row', gap: 4 },
  materialOption: { alignItems: 'center', backgroundColor: colors.chrome, borderColor: colors.border, borderRadius: 5, borderTopColor: '#8A714C', borderTopWidth: 3, borderWidth: 1, flex: 1, height: 52, justifyContent: 'center', minWidth: 0, position: 'relative' },
  materialOptionCompact: { height: 46 },
  materialOptionTight: { height: 40 },
  materialOptionUltra: { height: 36 },
  materialOptionOvr: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  materialOptionDelta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 9, marginTop: 2 },
  materialOptionCount: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 9, position: 'absolute', right: 3, top: 2 },
  disabled: { opacity: 0.35 },
  manualTrigger: { alignItems: 'center', backgroundColor: colors.chrome, borderColor: colors.border, borderRadius: 6, borderWidth: 1, flexDirection: 'row', height: 32, justifyContent: 'space-between', paddingHorizontal: 10 },
  manualTriggerCompact: { height: 28 },
  manualTriggerUltra: { height: 26 },
  manualTriggerText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  manualTriggerPlus: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  probabilitySection: { gap: 5 },
  probabilityHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  gaugeLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  attemptRate: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  gaugeTrack: { backgroundColor: colors.surfaceRaised, borderRadius: 3, height: 7, overflow: 'hidden' },
  gaugeFill: { borderRadius: 3, height: '100%' },
  attemptSummary: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 36, paddingTop: 4 },
  attemptSummaryCompact: { minHeight: 29, paddingTop: 2 },
  attemptSummaryUltra: { minHeight: 26 },
  statIncrease: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  protectionToggle: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 28 },
  checkbox: { alignItems: 'center', borderColor: colors.textMuted, borderRadius: 5, borderWidth: 1, height: 20, justifyContent: 'center', width: 20 },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkmark: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  protectionText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  resultLine: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderRadius: 6, justifyContent: 'center', minHeight: 32, paddingHorizontal: 8 },
  resultLineCompact: { minHeight: 28 },
  resultLineTight: { minHeight: 26 },
  resultSuccess: { backgroundColor: colors.accentSoft },
  resultFailure: { backgroundColor: 'rgba(255,115,115,0.10)' },
  resultText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 11, textAlign: 'center' },
  attemptButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 8, height: 44, justifyContent: 'center' },
  attemptButtonCompact: { height: 40 },
  attemptButtonTight: { height: 36 },
  attemptButtonDisabled: { backgroundColor: colors.surfaceRaised, opacity: 0.55 },
  attemptButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  attemptButtonTextDisabled: { color: colors.textSecondary },
  statsBar: { alignItems: 'center', backgroundColor: colors.chrome, borderColor: colors.border, borderRadius: 7, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 34, paddingHorizontal: 9 },
  statsBarCompact: { minHeight: 28 },
  statsBarTight: { minHeight: 21 },
  statsText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  successText: { color: colors.accent },
  failureText: { color: colors.danger },
  statsRate: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginLeft: 'auto' },
  disclaimer: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, textAlign: 'center' },
  manualBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.75)', flex: 1, justifyContent: 'center', padding: 20 },
  manualDialog: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 12, borderWidth: 1, maxWidth: 340, padding: 18, width: '100%' },
  manualDialogTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, marginBottom: 14 },
  manualInput: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 7, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18, height: 48, paddingHorizontal: 12 },
  manualActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 18 },
  manualCancel: { alignItems: 'center', justifyContent: 'center', minHeight: 42, minWidth: 64 },
  manualCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  manualAdd: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 7, justifyContent: 'center', minHeight: 42, minWidth: 70 },
  manualAddText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
