import { Image, StyleSheet, Text, View } from 'react-native';

const FOOTPRINT_ACTIVE = require('../../assets/ui/footprint-active.png');
const FOOTPRINT_MUTED = require('../../assets/ui/footprint-muted.png');

function Rating({ active, side, value }: { active: boolean; side: 'left' | 'right'; value: number }) {
  return (
    <View style={[styles.item, side === 'right' && styles.rightItem, active && styles.activeItem]}>
      <Image
        source={active ? FOOTPRINT_ACTIVE : FOOTPRINT_MUTED}
        style={[
          styles.footprint,
          side === 'left' && styles.leftFoot,
          side === 'right' && styles.rightFoot,
        ]}
      />
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export function FootRatings({ footL, footR, mainFoot, weakFoot }: { footL?: number; footR?: number; mainFoot?: number; weakFoot?: number }) {
  const left = footL ?? (mainFoot === 2 ? 5 : weakFoot ?? 0);
  const right = footR ?? (mainFoot === 1 ? 5 : weakFoot ?? 0);
  return (
    <View accessibilityLabel={`왼발 ${left}, 오른발 ${right}`} style={styles.container}>
      <Rating active={mainFoot === 2} side="left" value={left} />
      <Rating active={mainFoot === 1} side="right" value={right} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', flexDirection: 'row' },
  item: { alignItems: 'center', height: 31, justifyContent: 'center', position: 'relative', width: 22 },
  activeItem: { zIndex: 2 },
  rightItem: { marginLeft: -9 },
  footprint: { height: 31, resizeMode: 'contain', width: 22 },
  leftFoot: { transform: [{ scaleX: -1 }] },
  rightFoot: {},
  value: { color: '#FFFFFF', fontFamily: 'FCOAllSans-Bold', fontSize: 13, left: 0, lineHeight: 15, position: 'absolute', right: 0, textAlign: 'center', top: 9 },
});
