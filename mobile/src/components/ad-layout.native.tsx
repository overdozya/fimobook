import { usePathname } from 'expo-router';
import { type PropsWithChildren, useEffect, useState } from 'react';
import { AppState, Dimensions, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/ad-banner';
import { colors } from '@/constants/theme';
import { useAdsReady } from '@/features/ads/ads-context';
import { showsBottomBanner } from '@/features/ads/banner-placement';

export function AdLayout({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const adsReady = useAdsReady();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  const [foreground, setForeground] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    const appState = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state === 'active') setKeyboardVisible(Keyboard.isVisible());
    });
    return () => { show.remove(); hide.remove(); appState.remove(); };
  }, []);

  const testAds = process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true';
  const configuredId = Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID?.trim()
    : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID?.trim();
  // Older Android versions may resize the window without emitting keyboard events.
  const keyboardResizedWindow = Platform.OS === 'android'
    && Dimensions.get('screen').height - insets.top - insets.bottom - height > 120;
  const visible = process.env.EXPO_PUBLIC_ADS_ENABLED === 'true'
    && (testAds || Boolean(configuredId))
    && adsReady
    && showsBottomBanner(pathname)
    && width - insets.left - insets.right >= 320
    && !keyboardVisible && !keyboardResizedWindow;

  return (
    <View style={styles.frame}>
      <SafeAreaProvider style={styles.content}>
        <KeyboardAvoidingView behavior="padding" style={styles.content}>{children}</KeyboardAvoidingView>
      </SafeAreaProvider>
      {visible ? (
        <View style={{ paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
          <AdBanner active={foreground} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: colors.chrome, flex: 1 },
  content: { flex: 1, minHeight: 0 },
});
