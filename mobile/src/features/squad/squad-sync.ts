import type { SavedSquad, SquadNumber } from './types';

export interface SquadCache {
  squads: SavedSquad[];
  confirmed?: SavedSquad[];
  activeSquadNumber?: SquadNumber;
}

export interface SquadSyncState {
  squads: SavedSquad[];
  hydrated: boolean;
  syncing: boolean;
  error: string | null;
  conflicts: SquadNumber[];
}

interface Dependencies {
  initial(): SavedSquad[];
  normalize(squads?: SavedSquad[]): SavedSquad[];
  pristine(squad: SavedSquad): boolean;
  load(): Promise<SquadCache | null>;
  persist(cache: SquadCache): Promise<void>;
  loadServer(token: string): Promise<SavedSquad[]>;
  saveServer(squad: SavedSquad, expectedRevision: number, token: string): Promise<SavedSquad>;
  changed(state: SquadSyncState): void;
}

export function squadFingerprint(squad: SavedSquad) {
  return JSON.stringify({
    entries: [...squad.entries].sort((a, b) => a.slotId.localeCompare(b.slotId)).map((entry) => ({
      cid: entry.player.cid, configuredPlayStyles: entry.configuredPlayStyles,
      evolutionLevel: entry.evolutionLevel,
      skillLevels: Object.fromEntries(Object.entries(entry.skillLevels).sort(([a], [b]) => a.localeCompare(b))),
      slotId: entry.slotId, trainingLevel: entry.trainingLevel,
    })),
    formationId: squad.formationId, name: squad.name,
    slotNumber: squad.slotNumber, visibility: squad.visibility,
  });
}

const same = (left: SavedSquad, right: SavedSquad) => squadFingerprint(left) === squadFingerprint(right);
const failureMessage = '서버에 저장하지 못했습니다. 이 기기에는 보관되어 있습니다. 연결을 확인하고 다시 시도해주세요.';
const versionMessage = '서버 업데이트가 필요해 스쿼드 저장을 잠시 멈췄습니다. 이 기기의 편집 내용은 유지됩니다.';

function requireRevision(squad: SavedSquad) {
  if (!Number.isSafeInteger(squad.revision) || squad.revision! < 0) {
    throw Object.assign(new Error(versionMessage), { code: 'SQUAD_VERSION_UNAVAILABLE' });
  }
}

/** Per-account queue. A clean cache follows the server; conflicting drafts never auto-upload. */
export function createSquadSyncManager(deps: Dependencies) {
  let squads = deps.initial();
  let confirmed = new Map<SquadNumber, SavedSquad>();
  let remote = new Map<SquadNumber, SavedSquad>();
  let conflicts = new Set<SquadNumber>();
  let activeSquadNumber: SquadNumber = 1;
  let hydrated = false;
  let syncing = false;
  let error: string | null = null;
  let token: string | null = null;
  let disposed = false;
  let queue = Promise.resolve();
  let storageQueue = Promise.resolve();
  let startWork: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const emit = () => { if (!disposed) deps.changed({ squads, hydrated, syncing, error, conflicts: [...conflicts] }); };
  const persist = () => {
    if (disposed) return storageQueue;
    const snapshot = { squads, confirmed: [...confirmed.values()], activeSquadNumber };
    storageQueue = storageQueue.catch(() => undefined).then(() => disposed ? undefined : deps.persist(snapshot)).catch(() => {
      error = '기기 저장 공간을 확인해주세요. 앱을 종료하기 전에 서버 저장을 다시 시도해주세요.';
      emit();
    });
    return storageQueue;
  };
  const start = () => {
    if (startWork) return startWork;
    startWork = (async () => {
      try {
        const cache = await deps.load();
        if (disposed) return;
        squads = deps.normalize(cache?.squads);
        confirmed = new Map((cache?.confirmed ?? []).map((squad) => [squad.slotNumber, squad]));
        if (cache?.activeSquadNumber && [1, 2, 3, 4].includes(cache.activeSquadNumber)) activeSquadNumber = cache.activeSquadNumber;
      } catch { error = '기기에 저장된 스쿼드를 불러오지 못했습니다. 저장 공간을 확인해주세요.'; }
      hydrated = true;
      emit();
    })();
    return startWork;
  };

  const reconcile = (loaded: SavedSquad[]) => {
    loaded.forEach(requireRevision);
    remote = new Map(loaded.map((squad) => [squad.slotNumber, squad]));
    const nextConflicts = new Set<SquadNumber>();
    squads = squads.map((local) => {
      const server = remote.get(local.slotNumber);
      const base = confirmed.get(local.slotNumber);
      if (!server) {
        if (base && !same(local, base)) nextConflicts.add(local.slotNumber);
        return local;
      }
      if (same(local, server) || (base && same(local, base)) || (!base && deps.pristine(local))) {
        confirmed.set(local.slotNumber, server);
        return server;
      }
      if (!base || !same(server, base)) nextConflicts.add(local.slotNumber);
      // A cached public flag must never revert a newer private setting.
      return { ...local, revision: server.revision, visibility: server.visibility };
    });
    conflicts = nextConflicts;
  };

  const enqueue = (action: () => Promise<void>) => {
    const work = queue.catch(() => undefined).then(async () => {
      await start();
      if (disposed) return;
      syncing = true;
      error = null;
      emit();
      try { await action(); }
      catch (cause) {
        error = typeof cause === 'object' && cause && 'code' in cause && cause.code === 'SQUAD_VERSION_UNAVAILABLE' ? versionMessage : failureMessage;
        throw cause;
      }
      finally { syncing = false; await persist(); emit(); }
    });
    queue = work.catch(() => undefined);
    return work;
  };

  const sync = (replaceSlot?: SquadNumber) => enqueue(async () => {
    const credential = token;
    if (!credential) return;
    reconcile(await deps.loadServer(credential));
    if (disposed) return;
    if (replaceSlot) conflicts.delete(replaceSlot);
    for (const local of squads) {
      if (disposed || !token) return;
      if (conflicts.has(local.slotNumber)) continue;
      const server = remote.get(local.slotNumber);
      if (server ? same(local, server) : deps.pristine(local)) continue;
      try {
        const saved = await deps.saveServer(local, server?.revision ?? 0, credential);
        requireRevision(saved);
        if (disposed) return;
        remote.set(local.slotNumber, saved);
        confirmed.set(local.slotNumber, saved);
        squads = squads.map((current) => current.slotNumber === local.slotNumber
          ? (same(current, local) ? saved : { ...current, revision: saved.revision }) : current);
      } catch (cause) {
        if (typeof cause === 'object' && cause && 'status' in cause && cause.status === 409) {
          conflicts.add(local.slotNumber);
          continue;
        }
        throw cause;
      }
    }
  });

  const schedule = () => {
    clearTimeout(timer);
    if (token && !disposed) timer = setTimeout(() => { void sync().catch(() => undefined); }, 1200);
  };

  return {
    activate() { disposed = false; },
    start,
    current: () => squads,
    activeSlot: () => activeSquadNumber,
    connect(credential: string | null) { token = credential; if (credential) void sync().catch(() => undefined); },
    edit(updater: (current: SavedSquad[]) => SavedSquad[]) {
      if (!hydrated || disposed) return;
      squads = updater(squads);
      void persist(); emit(); schedule();
    },
    select(slot: SquadNumber) { activeSquadNumber = slot; if (hydrated) void persist(); },
    retry: sync,
    async setVisibility(slot: SquadNumber, visibility: 'PRIVATE' | 'PUBLIC') {
      const credential = token;
      if (!credential) throw new Error('로그인과 네트워크 연결을 확인해주세요.');
      await enqueue(async () => {
        reconcile(await deps.loadServer(credential));
        if (disposed) throw new Error('로그인 상태가 변경되었습니다.');
        const local = squads.find((squad) => squad.slotNumber === slot)!;
        const server = remote.get(slot);
        // Change only the remote privacy setting, preserving any offline content draft.
        const saved = await deps.saveServer({ ...(server ?? local), visibility }, server?.revision ?? 0, credential);
        requireRevision(saved);
        if (disposed) throw new Error('로그인 상태가 변경되었습니다.');
        remote.set(slot, saved);
        const base = confirmed.get(slot);
        if (base) confirmed.set(slot, { ...base, visibility, revision: saved.revision });
        else if (!conflicts.has(slot)) confirmed.set(slot, saved);
        squads = squads.map((current) => current.slotNumber === slot ? { ...current, visibility, revision: saved.revision } : current);
      });
    },
    dispose() { disposed = true; token = null; clearTimeout(timer); },
  };
}
