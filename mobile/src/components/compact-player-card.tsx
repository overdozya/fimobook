import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PlayerCardVisual } from '@/components/player-card-visual';
import { MpPrice } from '@/components/mp-price';
import { colors } from '@/constants/theme';
import type { PlayerSummary } from '@/features/players/types';

interface CompactPlayerCardProps {
  onPress?(): void;
  player: PlayerSummary;
  showPrice?: boolean;
  size?: number;
}

export function CompactPlayerCard({ onPress, player, showPrice = false, size = 104 }: CompactPlayerCardProps) {
  const router = useRouter();

  return (
    <Pressable
      accessibilityHint="선수 카드 상세 화면을 엽니다"
      accessibilityLabel={`${player.playerKor}, OVR ${player.ovr}, ${player.position}`}
      accessibilityRole="button"
      onPress={onPress ?? (() => router.push({ pathname: '/player/[cid]', params: { cid: String(player.cid), evolutionLevel: String(player.priceLevel) } }))}
      style={({ pressed }) => [styles.card, { width: size }, pressed && styles.pressed]}
    >
      <View style={{ height: size, position: 'relative', width: size }}>
        <PlayerCardVisual evolutionLevel={player.priceLevel} player={player} size={size} />
      </View>
      <Text numberOfLines={1} style={styles.name}>{player.playerKor}</Text>
      {showPrice ? (
        <MpPrice iconSize={13} price={player.price || player.n8Price0} style={styles.priceRow} textStyle={styles.price} />
      ) : (
        <Text style={styles.meta}>{player.position} · {player.ovr}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', backgroundColor: 'transparent' },
  pressed: { opacity: 0.68, transform: [{ scale: 0.97 }] },
  name: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: -4, maxWidth: '94%', textAlign: 'center' },
  meta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 2 },
  price: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 10, marginTop: 2, maxWidth: '94%', textAlign: 'center' },
  priceRow: { justifyContent: 'center', marginTop: 2, maxWidth: '96%' },
});
