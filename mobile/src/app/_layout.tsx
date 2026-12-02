import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { colors } from '@/constants/theme';
import { AdLayout } from '@/components/ad-layout';
import { AdsProvider } from '@/features/ads/ads-context';
import { AuthProvider } from '@/features/auth/auth-context';
import { SquadProvider } from '@/features/squad/squad-context';
import { ThemeProvider, useTheme } from '@/features/theme/theme-context';

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: '#111315', justifyContent: 'center', padding: 28 }}>
      <Text accessibilityRole="header" style={{ color: '#FFFFFF', fontSize: 21, fontWeight: '600' }}>화면을 불러오지 못했습니다</Text>
      <Text style={{ color: '#CDD1D5', fontSize: 15, lineHeight: 23, marginTop: 12 }}>잠시 후 다시 시도해주세요. 문제가 계속되면 앱을 다시 실행해주세요.</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry().catch(() => undefined)} style={{ backgroundColor: '#BBF246', borderRadius: 8, marginTop: 22, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#111315', fontSize: 16, fontWeight: '600' }}>다시 시도</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'FCOAllSans-Bold': require('../../assets/fonts/FCOAllSans-Bold.ttf'),
    'FCOAllSans-Regular': require('../../assets/fonts/FCOAllSans-Regular.ttf'),
    'NotoSansKR-Medium': require('../../assets/fonts/NotoSansKR-Medium.ttf'),
  });

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider><AppNavigator fontsLoaded={fontsLoaded} /></ThemeProvider>
    </GestureHandlerRootView>
  );
}

function AppNavigator({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { mode } = useTheme();

  return (
    <AuthProvider>
      <AdsProvider>
        <SquadProvider>
      <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
      <AdLayout>
      <Stack
        key={mode}
        screenOptions={{
          animation: 'none',
          contentStyle: { backgroundColor: colors.background },
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.chrome },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fontsLoaded ? 'FCOAllSans-Bold' : undefined },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="search" options={{ headerShown: false }} />
        <Stack.Screen name="community" options={{ headerShown: false }} />
        <Stack.Screen name="community/forum/[forum]" options={{ headerShown: false }} />
        <Stack.Screen name="community/search" options={{ headerShown: false }} />
        <Stack.Screen name="community/write" options={{ title: '글쓰기' }} />
        <Stack.Screen name="community/[id]" options={{ title: '게시글' }} />
        <Stack.Screen name="more" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ title: '계정' }} />
        <Stack.Screen name="settings" options={{ title: '설정' }} />
        <Stack.Screen name="legal/[document]" options={{ title: '정책' }} />
        <Stack.Screen name="profile/[userId]" options={{ title: '프로필' }} />
        <Stack.Screen name="public-squad" options={{ title: '공개 스쿼드' }} />
        <Stack.Screen name="squad" options={{ title: '내 스쿼드' }} />
        <Stack.Screen name="evolution" options={{ title: '진화 시뮬레이터' }} />
        <Stack.Screen name="fee-calculator" options={{ title: '수수료 계산기' }} />
        <Stack.Screen name="prime-exchange" options={{ title: '프라임 교환 효율' }} />
        <Stack.Screen name="price-movers" options={{ title: '가격 변동' }} />
        <Stack.Screen name="coupons" options={{ title: '쿠폰 알림' }} />
        <Stack.Screen name="coupon-admin" options={{ title: '쿠폰 관리' }} />
        <Stack.Screen name="moderation-admin" options={{ title: '신고 관리' }} />
        <Stack.Screen name="service-requests-admin" options={{ title: '계정 삭제·개인정보 문의' }} />
        <Stack.Screen name="blocked-users" options={{ title: '차단한 사용자' }} />
        <Stack.Screen name="compare" options={{ title: '선수 비교' }} />
        <Stack.Screen name="player/[cid]" options={{ title: '선수 상세' }} />
      </Stack>
      </AdLayout>
        </SquadProvider>
      </AdsProvider>
    </AuthProvider>
  );
}
