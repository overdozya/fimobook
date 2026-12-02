import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useState } from 'react';
import mobileAds, { AdsConsent, AdsConsentPrivacyOptionsRequirementStatus, MaxAdContentRating, type AdsConsentInfo } from 'react-native-google-mobile-ads';

import { createConsentCoordinator, type ConsentState } from './consent-coordinator';

interface AdsState {
  privacyOptionsRequired: boolean;
  ready: boolean;
  showPrivacyOptions(): Promise<void>;
}

const AdsContext = createContext<AdsState>({
  privacyOptionsRequired: false, ready: false, showPrivacyOptions: async () => undefined,
});
const adsEnabled = process.env.EXPO_PUBLIC_ADS_ENABLED === 'true';

function consentInfo(info: AdsConsentInfo) {
  return { canRequestAds: info.canRequestAds,
    privacyOptionsRequired: info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED };
}

export function AdsProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<ConsentState>({ ready: false, privacyOptionsRequired: false });
  const [coordinator] = useState(() => createConsentCoordinator({
    gather: () => AdsConsent.gatherConsent().then(consentInfo),
    current: () => AdsConsent.getConsentInfo().then(consentInfo),
    showPrivacyOptions: () => AdsConsent.showPrivacyOptionsForm().then(consentInfo),
    async initialize() {
      await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.PG, tagForChildDirectedTreatment: false });
      await mobileAds().initialize();
    },
    changed: setState,
  }));

  useEffect(() => {
    if (adsEnabled) void coordinator.start();
    return () => coordinator.stop();
  }, [coordinator]);

  const showPrivacyOptions = useCallback(() => {
    return adsEnabled ? coordinator.showPrivacyOptions() : Promise.resolve();
  }, [coordinator]);

  return <AdsContext.Provider value={{ ...state, showPrivacyOptions }}>{children}</AdsContext.Provider>;
}

export function useAdsReady() { return useContext(AdsContext).ready; }
export function useAds() { return useContext(AdsContext); }
