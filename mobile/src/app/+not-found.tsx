import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';

export default function NotFoundScreen() {
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: '페이지를 찾을 수 없습니다' }} />
      <Text accessibilityRole="header" style={styles.title}>페이지를 찾을 수 없습니다</Text>
      <Text style={styles.body}>주소가 바뀌었거나 더 이상 제공되지 않는 화면입니다.</Text>
      <Link href="/" replace style={styles.link}>선수정보로 돌아가기</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 28 },
  title: { color: colors.text, fontSize: 21, fontWeight: '600' },
  body: { color: colors.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 12 },
  link: { color: colors.accent, fontSize: 16, paddingVertical: 16, marginTop: 12 },
});
