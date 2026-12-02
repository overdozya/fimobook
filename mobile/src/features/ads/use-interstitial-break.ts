export function useInterstitialBreak() {
  return {
    showAtNaturalBreak: async (continuation: () => void) => {
      continuation();
      return false;
    },
  };
}
