export interface ConsentInfo {
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

export interface ConsentState {
  ready: boolean;
  privacyOptionsRequired: boolean;
}

interface Dependencies {
  gather(): Promise<ConsentInfo>;
  current(): Promise<ConsentInfo>;
  showPrivacyOptions(): Promise<ConsentInfo>;
  initialize(): Promise<void>;
  changed(state: ConsentState): void;
}

/** A newer consent operation always invalidates an older SDK initialization result. */
export function createConsentCoordinator(deps: Dependencies) {
  let active = false;
  let generation = 0;
  let state: ConsentState = { ready: false, privacyOptionsRequired: false };
  let gatherWork: Promise<ConsentInfo> | null = null;
  let initialization: Promise<void> | null = null;
  let privacyWork: Promise<void> | null = null;

  const isCurrent = (expected: number) => active && expected === generation;
  const publish = (next: ConsentState) => {
    state = next;
    if (active) deps.changed(next);
  };
  const pauseRequests = () => publish({ ...state, ready: false });

  const initialize = () => {
    if (!initialization) {
      const work = Promise.resolve().then(deps.initialize).catch((error) => {
        if (initialization === work) initialization = null;
        throw error;
      });
      initialization = work;
    }
    return initialization;
  };

  const apply = async (info: ConsentInfo, expected: number) => {
    if (!isCurrent(expected)) return;
    publish({ privacyOptionsRequired: info.privacyOptionsRequired, ready: false });
    if (!info.canRequestAds) return;
    await initialize();
    if (isCurrent(expected)) publish({ privacyOptionsRequired: info.privacyOptionsRequired, ready: true });
  };

  const gather = () => {
    if (!gatherWork) {
      const work = Promise.resolve().then(deps.gather).catch(() => deps.current()).finally(() => {
        if (gatherWork === work) gatherWork = null;
      });
      gatherWork = work;
    }
    return gatherWork;
  };

  return {
    async start() {
      active = true;
      const expected = ++generation;
      pauseRequests();
      try {
        // Effect replay must not open a second consent form. If a settings form
        // is already open, read its final state instead of reusing startup consent.
        const info = privacyWork
          ? await privacyWork.catch(() => undefined).then(deps.current)
          : await gather();
        await apply(info, expected);
      } catch {
        if (isCurrent(expected)) pauseRequests();
      }
    },
    stop() {
      active = false;
      generation += 1;
    },
    showPrivacyOptions() {
      if (!active) return Promise.resolve();
      if (privacyWork) return privacyWork;
      const expected = ++generation;
      pauseRequests();
      const work = Promise.resolve().then(deps.showPrivacyOptions).then((info) => apply(info, expected)).catch(async (error) => {
        if (isCurrent(expected)) {
          await deps.current().then((info) => apply(info, expected)).catch(() => {
            if (isCurrent(expected)) pauseRequests();
          });
        }
        throw error;
      }).finally(() => { if (privacyWork === work) privacyWork = null; });
      privacyWork = work;
      return work;
    },
  };
}
