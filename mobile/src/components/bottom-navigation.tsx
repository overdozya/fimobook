import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/theme';

type TabKey = 'players' | 'squad' | 'community' | 'more';

const TABS = [
  { icon: require('../../assets/ui/navigation/players.svg'), key: 'players', label: '선수정보', route: '/' },
  { icon: require('../../assets/ui/navigation/squad.svg'), key: 'squad', label: '스쿼드', route: '/squad' },
  { icon: require('../../assets/ui/navigation/community.svg'), key: 'community', label: '커뮤니티', route: '/community' },
  { icon: require('../../assets/ui/navigation/more.svg'), key: 'more', label: '더보기', route: '/more' },
] as const;

export function BottomNavigation({ active }: { active: TabKey }) {
  const router = useRouter();

  return (
    <SafeAreaView edges={['bottom']} style={styles.safeArea}>
      <View style={styles.bar}>
        {TABS.map((tab) => {
          const selected = active === tab.key;
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              key={tab.key}
              onPress={() => {
                if (!selected) router.replace(tab.route);
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <Image
                accessibilityIgnoresInvertColors
                contentFit="contain"
                source={tab.icon}
                style={[styles.icon, !selected && styles.iconMuted]}
                tintColor={selected ? colors.text : colors.textMuted}
              />
              <Text style={[styles.label, selected && styles.selected]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.chrome, borderTopColor: colors.border, borderTopWidth: 1 },
  bar: { flexDirection: 'row', height: 62 },
  tab: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  icon: { height: 28, width: 28 },
  iconMuted: { opacity: 0.42 },
  label: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginTop: 5 },
  selected: { color: colors.text },
});
