import { createContext, type PropsWithChildren, useContext } from 'react';

interface AdsState {
  privacyOptionsRequired: boolean;
  ready: boolean;
  showPrivacyOptions(): Promise<void>;
}

const EMPTY_ADS_STATE: AdsState = {
  privacyOptionsRequired: false,
  ready: false,
  showPrivacyOptions: async () => undefined,
};
const AdsContext = createContext<AdsState>(EMPTY_ADS_STATE);

export function AdsProvider({ children }: PropsWithChildren) {
  return <AdsContext.Provider value={EMPTY_ADS_STATE}>{children}</AdsContext.Provider>;
}

export function useAdsReady() {
  return useContext(AdsContext).ready;
}

export function useAds() {
  return useContext(AdsContext);
}
