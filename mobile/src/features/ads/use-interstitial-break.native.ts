import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { AdEventType, InterstitialAd, TestIds } from 'react-native-google-mobile-ads';

import { useAdsReady } from '@/features/ads/ads-context';
import { createInterstitialGate } from './interstitial-gate';

const gate = createInterstitialGate(AsyncStorage);
const testMode = process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true';
const configured = Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID?.trim()
  : process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID?.trim();
const unitId = process.env.EXPO_PUBLIC_INTERSTITIAL_ADS_ENABLED === 'true'
  ? (testMode ? TestIds.INTERSTITIAL : configured || null) : null;

interface Pending {
  continuation(): void;
  release(): void;
  resolve(shown: boolean): void;
}

export function useInterstitialBreak() {
  const adsReady = useAdsReady();
  const ad = useRef<InterstitialAd | null>(null);
  const loaded = useRef(false);
  const active = useRef(true);
  const preparing = useRef(false);
  const pending = useRef<Pending | null>(null);

  const finish = useCallback((shown: boolean, navigate = true) => {
    const work = pending.current;
    pending.current = null;
    if (!work) return;
    work.release();
    try { if (navigate) work.continuation(); }
    finally { work.resolve(shown); }
  }, []);

  useEffect(() => {
    active.current = true;
    if (!adsReady || !unitId) return () => { active.current = false; finish(false, false); };
    const instance = InterstitialAd.createForAdRequest(unitId, { keywords: ['football', 'sports', 'mobile game'] });
    ad.current = instance;
    const reload = () => { try { instance.load(); } catch { loaded.current = false; } };
    const subscriptions = [
      instance.addAdEventListener(AdEventType.LOADED, () => { loaded.current = true; }),
      instance.addAdEventListener(AdEventType.CLOSED, () => { loaded.current = false; finish(true); if (active.current) reload(); }),
      instance.addAdEventListener(AdEventType.ERROR, () => { loaded.current = false; finish(false); }),
    ];
    reload();
    return () => {
      active.current = false;
      ad.current = null;
      loaded.current = false;
      subscriptions.forEach((unsubscribe) => unsubscribe());
      finish(false, false);
    };
  }, [adsReady, finish]);

  const showAtNaturalBreak = useCallback(async (continuation: () => void): Promise<boolean> => {
    if (preparing.current || pending.current) return false;
    if (!adsReady || !loaded.current || !ad.current) { continuation(); return false; }
    preparing.current = true;
    try {
      const release = await gate.claim();
      if (!active.current) { release?.(); return false; }
      if (!release || !loaded.current || !ad.current) { release?.(); continuation(); return false; }
      const instance = ad.current;
      loaded.current = false;
      return await new Promise<boolean>((resolve) => {
        pending.current = { continuation, release, resolve };
        // Use the SDK object directly: its hook discards show()'s Promise.
        void instance.show().catch(() => finish(false));
      });
    } catch {
      finish(false);
      return false;
    } finally { preparing.current = false; }
  }, [adsReady, finish]);

  return { showAtNaturalBreak };
}
