import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MpPrice } from '@/components/mp-price';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { colors } from '@/constants/theme';
import type { CardVisualTheme, PlayerAssets, PlayerClass } from '@/features/players/types';
import { resolveApiResourceUrl } from '@/services/api';

export interface PlayerListRowPlayer {
  assets?: PlayerAssets;
  bimage?: string | null;
  bodyType?: string | null;
  cardTheme?: CardVisualTheme;
  cid: number;
  classes?: PlayerClass[];
  height?: number | null;
  league?: string | null;
  mainFoot?: number | null;
  n8Price0?: number;
  nation?: string | null;
  ovr: number;
  pimage?: string | null;
  playerKor: string;
  playStyleSlotMaxLevels?: number[] | number;
  position: string;
  price?: number;
  priceLevel?: number;
  skillMovesName?: string | null;
  staticPlayStyles?: string[];
  staticPlayStyles_org?: string[];
  staticPlayStylesOrg?: string[];
  subPositions?: string[];
  team?: string | null;
  weakFoot?: number | null;
  weight?: number | null;
}

interface PlayerListRowProps {
  assignedPosition?: string;
  cardOvr?: number;
  cardPosition?: string;
  evolutionLevel?: number;
  mainPosition?: string;
  metaText?: string;
  onLongPress?(): void;
  onPress(): void;
  player: PlayerListRowPlayer;
  rightAccessory?: ReactNode;
  subPositions?: string[];
}

export function playerPositionColor(position: string) {
  if (position === 'GK') return colors.warning;
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(position)) return colors.accentBlue;
  if (['CDM', 'CM', 'CAM', 'LM', 'RM'].includes(position)) return colors.accent;
  return colors.danger;
}

function footRatings(player: PlayerListRowPlayer) {
  const weak = player.weakFoot ?? 0;
  if (player.mainFoot === 1) return { left: weak, right: 5 };
  if (player.mainFoot === 2) return { left: 5, right: weak };
  return { left: weak, right: weak };
}

function normalizePositions(primary: string, positions: string[]) {
  const values = positions.flatMap((position) => position.trim().split(/[\s,/]+/));
  return [...new Set(values.filter((position) => position && position !== primary))];
}

export function PlayerListRow({
  assignedPosition,
  cardOvr,
  cardPosition,
  evolutionLevel,
  mainPosition,
  metaText,
  onLongPress,
  onPress,
  player,
  rightAccessory,
  subPositions,
}: PlayerListRowProps) {
  const primaryPosition = (mainPosition ?? player.position).trim();
  const secondaryPositions = normalizePositions(
    primaryPosition,
    subPositions ?? player.subPositions ?? [],
  );
  const positions = [primaryPosition, ...secondaryPositions];
  const feet = footRatings(player);
  const classLogo = player.classes?.[0]?.imageUrl;
  const profile = metaText ?? [
    player.height ? `${player.height}cm` : null,
    player.weight ? `${player.weight}kg` : null,
    player.bodyType,
  ].filter(Boolean).join(' · ');
  const selectedEvolution = evolutionLevel ?? player.priceLevel ?? 0;
  const cardPlayer = {
    ...player,
    ovr: cardOvr ?? player.ovr,
    position: cardPosition ?? player.position,
  };

  return (
    <Pressable
      accessibilityHint={onLongPress ? '한 번 누르면 상세 보기, 길게 누르면 비교함에 추가합니다' : '선수 카드 상세 화면을 엽니다'}
      accessibilityLabel={`${player.playerKor} 선수 카드`}
      delayLongPress={360}
      onLongPress={onLongPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      {assignedPosition ? (
        <View style={styles.assignedPosition}>
          <Text style={[styles.assignedPositionText, { color: playerPositionColor(assignedPosition) }]}>{assignedPosition}</Text>
        </View>
      ) : null}
      <PlayerCardVisual evolutionLevel={selectedEvolution} player={cardPlayer} size={96} />
      <View style={styles.info}>
        <View style={styles.nameRow}>
          {classLogo ? (
            <Image
              cachePolicy="memory-disk"
              contentFit="contain"
              source={{ uri: resolveApiResourceUrl(classLogo) }}
              style={styles.classLogo}
            />
          ) : null}
          <Text numberOfLines={1} style={styles.name}>{player.playerKor}</Text>
        </View>
        <View style={styles.positionRow}>
          {positions.slice(0, 5).map((position, index) => (
            <Text
              key={position}
              style={[styles.position, { color: index === 0 ? playerPositionColor(position) : colors.text }]}
            >
              {position}
            </Text>
          ))}
        </View>
        <View style={styles.metaRow}>
          <MpPrice iconSize={14} price={player.price || player.n8Price0 || 0} textStyle={styles.price} />
          {player.skillMovesName ? <Text numberOfLines={1} style={styles.skillMove}>· {player.skillMovesName}</Text> : null}
        </View>
        {profile ? <Text numberOfLines={1} style={styles.profile}>{profile}</Text> : null}
        {(feet.left > 0 || feet.right > 0) ? (
          <Text style={styles.feet}>
            왼발 <Text style={feet.left === 5 ? styles.footFive : undefined}>{feet.left || '-'}</Text>
            {'  '}오른발 <Text style={feet.right === 5 ? styles.footFive : undefined}>{feet.right || '-'}</Text>
          </Text>
        ) : null}
      </View>
      {rightAccessory}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    backgroundColor: 'rgba(24, 28, 33, 0.82)',
    borderBottomColor: 'rgba(255,255,255,0.09)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    minHeight: 116,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  rowPressed: { backgroundColor: 'rgba(47, 53, 60, 0.9)' },
  assignedPosition: { alignItems: 'center', alignSelf: 'stretch', justifyContent: 'center', width: 42 },
  assignedPositionText: { fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  info: { flex: 1, gap: 3, minWidth: 0, paddingLeft: 5, paddingRight: 3 },
  nameRow: { alignItems: 'center', flexDirection: 'row', gap: 6, minWidth: 0 },
  classLogo: { height: 20, width: 25 },
  name: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  positionRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 18 },
  position: { fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 5, minWidth: 0 },
  price: { fontSize: 13 },
  skillMove: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  profile: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  feet: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  footFive: { color: colors.accent, fontFamily: 'FCOAllSans-Bold' },
});
