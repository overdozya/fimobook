interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const KEY = 'fimobook:last-interstitial-at:v1';
const INTERVAL = 10 * 60 * 1000;

/** One reservation across all screens, including concurrent storage reads. */
export function createInterstitialGate(storage: Storage, now = Date.now) {
  let reserved = false;
  let memoryLastShown = 0;
  return {
    async claim(): Promise<(() => void) | null> {
      if (reserved) return null;
      reserved = true;
      const stored = Number(await Promise.resolve().then(() => storage.getItem(KEY)).catch(() => null));
      const timestamp = now();
      const lastShown = Math.max(memoryLastShown, Number.isFinite(stored) && stored > 0 ? stored : 0);
      if (timestamp - lastShown < INTERVAL) {
        reserved = false;
        return null;
      }
      memoryLastShown = timestamp;
      void Promise.resolve().then(() => storage.setItem(KEY, String(timestamp))).catch(() => undefined);
      let released = false;
      return () => {
        if (!released) { released = true; reserved = false; }
      };
    },
  };
}
