import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii } from '@/constants/theme';
import type { EvolutionLevel } from '@/features/players/evolution';
import type { PlayerDetail } from '@/features/players/types';
import { skillPointsUsed, type SkillLevelSelection } from '@/features/players/skills';

import { getFormationById } from './formations';
import { useSquad } from './squad-context';

interface AddToSquadProps {
  configuredPlayStyles?: string[];
  evolutionLevel?: EvolutionLevel;
  player: PlayerDetail;
  skillLevels?: SkillLevelSelection;
  targetSlotId?: string;
  trainingLevel?: number;
  variant?: 'default' | 'floating' | 'footer' | 'header';
}

export function AddToSquad({ configuredPlayStyles = [], evolutionLevel = 0, player, skillLevels = {}, targetSlotId, trainingLevel = 0, variant = 'default' }: AddToSquadProps) {
  const router = useRouter();
  const { addPlayer, entries, formationId, stagePlayer } = useSquad();
  const formation = getFormationById(formationId);
  const directSlot = formation.slots.find((slot) => slot.slotId === targetSlotId);
  const targetOccupied = Boolean(directSlot && entries.some((entry) => entry.slotId === directSlot.slotId));
  const [message, setMessage] = useState<string | null>(null);
  const [messageIsSuccess, setMessageIsSuccess] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const placementStarted = useRef(false);

  const register = () => {
    setMessage(null);
    setMessageIsSuccess(false);
    if (!directSlot) {
      if (placementStarted.current) return;
      placementStarted.current = true;
      stagePlayer(player, evolutionLevel, skillLevels, configuredPlayStyles, trainingLevel);
      setConfirmVisible(false);
      router.push({ pathname: '/squad', params: { returnToPlayer: String(player.cid) } });
      return;
    }
    const result = addPlayer(directSlot.slotId, player, evolutionLevel, skillLevels, configuredPlayStyles, trainingLevel);
    if (!result.ok) {
      setMessage(result.message ?? '등록할 수 없습니다.');
      return;
    }
    setMessage('스쿼드에 등록했습니다.');
    setMessageIsSuccess(true);
  };

  const beginRegister = () => {
    if (directSlot) {
      register();
      return;
    }
    placementStarted.current = false;
    setConfirmVisible(true);
  };

  const buttonLabel = variant === 'footer'
      ? targetOccupied ? '선수 교체' : '스쿼드에 등록'
      : variant === 'floating' ? '＋ 스쿼드에 등록' : '스쿼드에 등록';

  return (
    <>
      <Pressable hitSlop={6} onPress={beginRegister} style={[styles.addButton, variant === 'floating' && styles.floatingButton, variant === 'footer' && styles.footerButton, variant === 'header' && styles.headerButton]}>
        <Text style={[styles.addButtonText, variant === 'floating' && styles.floatingButtonText, variant === 'footer' && styles.footerButtonText, variant === 'header' && styles.headerButtonText]}>{buttonLabel}</Text>
      </Pressable>
      {message && <Text style={[styles.inlineMessage, messageIsSuccess && styles.successMessage]}>{message}</Text>}
      <Modal animationType="fade" onRequestClose={() => setConfirmVisible(false)} transparent visible={confirmVisible}>
        <Pressable onPress={() => setConfirmVisible(false)} style={styles.overlay}>
          <Pressable onPress={() => undefined} style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.playerName}>{player.playerKor}</Text>
            <Text numberOfLines={1} style={styles.playerClass}>{player.classes?.map((item) => item.name).join(' · ') || player.position}</Text>
            <View style={styles.settingRows}>
              <View style={styles.settingRow}><Text style={styles.settingLabel}>진화</Text><Text style={styles.settingValue}>{evolutionLevel}진</Text></View>
              <View style={styles.settingRow}><Text style={styles.settingLabel}>훈련</Text><Text style={styles.settingValue}>{trainingLevel}</Text></View>
              <View style={styles.settingRow}><Text style={styles.settingLabel}>스킬부스트</Text><Text style={styles.settingValue}>{skillPointsUsed(skillLevels)}P</Text></View>
              <View style={styles.settingRow}><Text style={styles.settingLabel}>플레이스타일</Text><Text style={styles.settingValue}>{configuredPlayStyles.length}개</Text></View>
            </View>
            <Pressable onPress={register} style={styles.confirmButton}>
              <Text style={styles.confirmButtonText}>현재 설정으로 등록</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  addButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: radii.sm, justifyContent: 'center', minHeight: 40, width: '100%' },
  addButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  floatingButton: { borderRadius: 7, minHeight: 42, paddingHorizontal: 15, shadowColor: '#000', shadowOffset: { height: 3, width: 0 }, shadowOpacity: 0.3, shadowRadius: 5, width: 'auto' },
  floatingButtonText: { fontSize: 14 },
  footerButton: { borderRadius: 4, minHeight: 42 },
  footerButtonText: { fontSize: 12 },
  headerButton: { backgroundColor: 'transparent', borderColor: colors.accent, borderRadius: 16, borderWidth: 1, minHeight: 32, paddingHorizontal: 12, width: 'auto' },
  headerButtonText: { color: colors.accent, fontSize: 12 },
  inlineMessage: { color: colors.danger, fontSize: 12, marginTop: 5, textAlign: 'center' },
  successMessage: { color: colors.accent },
  overlay: { backgroundColor: 'rgba(0,0,0,0.62)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderColor: colors.border, borderTopLeftRadius: 14, borderTopRightRadius: 14, borderWidth: 1, paddingBottom: 24, paddingHorizontal: 18, paddingTop: 9 },
  handle: { alignSelf: 'center', backgroundColor: colors.textMuted, borderRadius: 2, height: 4, marginBottom: 15, width: 38 },
  playerName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 20, textAlign: 'center' },
  playerClass: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 4, textAlign: 'center' },
  settingRows: { borderBottomColor: colors.border, borderBottomWidth: 1, borderTopColor: colors.border, borderTopWidth: 1, marginTop: 16, paddingVertical: 8 },
  settingRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 30 },
  settingLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  settingValue: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  confirmButton: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: radii.sm, justifyContent: 'center', marginTop: 14, minHeight: 46 },
  confirmButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
});
