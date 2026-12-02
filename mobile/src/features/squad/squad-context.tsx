import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import type { PlayerDetail } from '@/features/players/types';
import type { EvolutionLevel } from '@/features/players/evolution';
import { normalizeSkillPrerequisites, trimSkillLevelsToBudget } from '@/features/players/skills';

import { loadServerSquads, saveServerSquad } from './api';
import { DEFAULT_FORMATION_ID, getFormationById } from './formations';
import { snapshotPlayer, type SavedSquad, type SquadEntry, type SquadNumber, type SquadSlotId } from './types';

import { squadStorageKey } from './storage-key';
import { squadCache } from './squad-storage';
import { createSquadSyncManager, type SquadCache, type SquadSyncState } from './squad-sync';

interface SquadMutationResult {
  message?: string;
  ok: boolean;
}

interface PendingSquadPlayer {
  configuredPlayStyles: string[];
  evolutionLevel: EvolutionLevel;
  player: PlayerDetail;
  skillLevels: Record<string, number>;
  trainingLevel: number;
}

interface SquadContextValue {
  activeSquad: SavedSquad;
  activeSquadNumber: SquadNumber;
  addPlayer(slotId: SquadSlotId, player: PlayerDetail, evolutionLevel?: EvolutionLevel, skillLevels?: Record<string, number>, configuredPlayStyles?: string[], trainingLevel?: number): SquadMutationResult;
  clear(): void;
  clearPendingPlayer(): void;
  entries: SquadEntry[];
  formationId: string;
  hydrated: boolean;
  movePlayer(fromSlotId: SquadSlotId, toSlotId: SquadSlotId): void;
  pendingPlayer: PendingSquadPlayer | null;
  removePlayer(slotId: SquadSlotId): void;
  replace(entries: SquadEntry[]): SquadMutationResult;
  replaceAll(squads: SavedSquad[]): void;
  replaceSquad(slotNumber: SquadNumber, entries: SquadEntry[], formationId?: string, name?: string): SquadMutationResult;
  renameSquad(name: string, slotNumber?: SquadNumber): SquadMutationResult;
  selectSquad(slotNumber: SquadNumber): void;
  setEvolutionLevel(slotId: SquadSlotId, level: EvolutionLevel): void;
  setSkillLevel(slotId: SquadSlotId, skillId: string, level: number): void;
  setFormationId(formationId: string): void;
  setSquadVisibility(visibility: 'PRIVATE' | 'PUBLIC', slotNumber?: SquadNumber): Promise<void>;
  syncError: string | null;
  syncing: boolean;
  syncConflicts: SquadNumber[];
  retrySync(replaceSlot?: SquadNumber): Promise<void>;
  stagePlayer(player: PlayerDetail, evolutionLevel?: EvolutionLevel, skillLevels?: Record<string, number>, configuredPlayStyles?: string[], trainingLevel?: number): void;
  squads: SavedSquad[];
}

const SquadContext = createContext<SquadContextValue | null>(null);

function validateEntries(entries: SquadEntry[]): SquadMutationResult {
  if (entries.length > 11) return { message: '스쿼드는 최대 11명입니다.', ok: false };
  if (new Set(entries.map((entry) => entry.slotId)).size !== entries.length) return { message: '같은 슬롯이 중복되었습니다.', ok: false };
  if (new Set(entries.map((entry) => entry.player.pid)).size !== entries.length) return { message: '같은 실제 선수는 한 명만 등록할 수 있습니다.', ok: false };
  return { ok: true };
}

function normalizeEntries(entries: SquadEntry[]) {
  return entries.map((entry) => ({
    ...entry,
    evolutionLevel: Number.isInteger(entry.evolutionLevel) && entry.evolutionLevel >= 0 && entry.evolutionLevel <= 15
      ? entry.evolutionLevel
      : 0,
    configuredPlayStyles: Array.isArray(entry.configuredPlayStyles) ? entry.configuredPlayStyles : [],
    skillLevels: entry.skillLevels && typeof entry.skillLevels === 'object' ? entry.skillLevels : {},
    trainingLevel: Number.isInteger(entry.trainingLevel) && entry.trainingLevel >= 0 && entry.trainingLevel <= 10 ? entry.trainingLevel : 0,
  } as SquadEntry));
}

function emptySquads(): SavedSquad[] {
  return ([1, 2, 3, 4] as SquadNumber[]).map((slotNumber) => ({
    entries: [],
    formationId: DEFAULT_FORMATION_ID,
    name: `스쿼드 ${slotNumber}`,
    slotNumber,
    visibility: 'PUBLIC',
  }));
}

function normalizeSquads(value: SavedSquad[] | undefined): SavedSquad[] {
  const byNumber = new Map((value ?? []).map((squad) => [squad.slotNumber, squad]));
  return emptySquads().map((fallback) => {
    const stored = byNumber.get(fallback.slotNumber);
    if (!stored || !validateEntries(stored.entries ?? []).ok) return fallback;
    return {
      revision: stored.revision,
      entries: normalizeEntries(stored.entries ?? []),
      formationId: getFormationById(stored.formationId).id,
      name: stored.name?.trim().slice(0, 40) || fallback.name,
      slotNumber: fallback.slotNumber,
      visibility: stored.visibility === 'PRIVATE' ? 'PRIVATE' as const : 'PUBLIC' as const,
    };
  });
}

function isPristineSquad(squad: SavedSquad) {
  return squad.entries.length === 0
    && squad.formationId === DEFAULT_FORMATION_ID
    && squad.name === `스쿼드 ${squad.slotNumber}`
    && squad.visibility === 'PUBLIC';
}

export function SquadProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  return <ScopedSquadProvider key={user?.userId ?? 'guest'}>{children}</ScopedSquadProvider>;
}

function ScopedSquadProvider({ children }: PropsWithChildren) {
  const { isReady: authReady, token, user } = useAuth();
  const userId = user?.userId ?? null;
  const storageKey = squadStorageKey(userId);
  const [snapshot, setSnapshot] = useState<SquadSyncState>({ squads: emptySquads(), hydrated: false, syncing: false, error: null, conflicts: [] });
  const [activeSquadNumber, setActiveSquadNumber] = useState<SquadNumber>(1);
  const [pendingPlayer, setPendingPlayer] = useState<PendingSquadPlayer | null>(null);
  const [manager] = useState(() => createSquadSyncManager({
    initial: emptySquads, normalize: normalizeSquads, pristine: isPristineSquad,
    async load() {
      const stored = await squadCache.read(storageKey);
      return stored ? JSON.parse(stored) as SquadCache : null;
    },
    persist: (cache) => squadCache.write(storageKey, JSON.stringify(cache)),
    loadServer: (credential) => loadServerSquads(credential),
    saveServer: (squad, revision, credential) => saveServerSquad(squad, credential, revision),
    changed: setSnapshot,
  }));
  const { squads, hydrated, syncing, error: syncError, conflicts: syncConflicts } = snapshot;
  const setSquads = useCallback((updater: (current: SavedSquad[]) => SavedSquad[]) => manager.edit(updater), [manager]);

  useEffect(() => {
    manager.activate();
    let active = true;
    void manager.start().then(() => { if (active) setActiveSquadNumber(manager.activeSlot()); });
    return () => { active = false; manager.dispose(); };
  }, [manager]);

  useEffect(() => {
    manager.connect(authReady ? token : null);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && authReady && token) void manager.retry().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [authReady, manager, token]);

  const activeSquad = squads.find((squad) => squad.slotNumber === activeSquadNumber) ?? squads[0];
  const entries = activeSquad.entries;
  const formationId = activeSquad.formationId;
  const updateActiveEntries = useCallback((updater: (entries: SquadEntry[]) => SquadEntry[]) => {
    setSquads((current) => current.map((squad) => squad.slotNumber === activeSquadNumber
      ? { ...squad, entries: updater(squad.entries) }
      : squad));
  }, [activeSquadNumber, setSquads]);

  const addPlayer = useCallback((slotId: SquadSlotId, player: PlayerDetail, evolutionLevel: EvolutionLevel = 0, skillLevels: Record<string, number> = {}, configuredPlayStyles: string[] = [], trainingLevel = 0) => {
    const duplicate = entries.find((entry) => entry.player.pid === player.pid && entry.slotId !== slotId);
    if (duplicate) return { message: `${player.playerKor}의 다른 카드가 이미 등록되어 있습니다.`, ok: false };
    updateActiveEntries((current) => [...current.filter((entry) => entry.slotId !== slotId), { configuredPlayStyles, evolutionLevel, player: snapshotPlayer(player), skillLevels, slotId, trainingLevel }]);
    return { ok: true };
  }, [entries, updateActiveEntries]);

  const removePlayer = useCallback((slotId: SquadSlotId) => {
    updateActiveEntries((current) => current.filter((entry) => entry.slotId !== slotId));
  }, [updateActiveEntries]);
  const movePlayer = useCallback((fromSlotId: SquadSlotId, toSlotId: SquadSlotId) => {
    if (fromSlotId === toSlotId) return;
    updateActiveEntries((current) => {
      const moving = current.find((entry) => entry.slotId === fromSlotId);
      if (!moving) return current;
      const target = current.find((entry) => entry.slotId === toSlotId);
      return current.map((entry) => {
        if (entry.slotId === fromSlotId) return { ...entry, slotId: toSlotId };
        if (target && entry.slotId === toSlotId) return { ...entry, slotId: fromSlotId };
        return entry;
      });
    });
  }, [updateActiveEntries]);

  const clear = useCallback(() => {
    setSquads((current) => current.map((squad) => squad.slotNumber === activeSquadNumber
      ? { ...squad, entries: [], formationId: DEFAULT_FORMATION_ID }
      : squad));
    setPendingPlayer(null);
  }, [activeSquadNumber, setSquads]);
  const clearPendingPlayer = useCallback(() => setPendingPlayer(null), []);
  const replace = useCallback((nextEntries: SquadEntry[]) => {
    const result = validateEntries(nextEntries);
    if (result.ok) updateActiveEntries(() => normalizeEntries(nextEntries));
    return result;
  }, [updateActiveEntries]);
  const replaceSquad = useCallback((slotNumber: SquadNumber, nextEntries: SquadEntry[], nextFormationId?: string, name?: string) => {
    const result = validateEntries(nextEntries);
    if (!result.ok) return result;
    setSquads((current) => current.map((squad) => squad.slotNumber === slotNumber ? {
      ...squad,
      entries: normalizeEntries(nextEntries),
      formationId: getFormationById(nextFormationId ?? squad.formationId).id,
      name: name?.trim().slice(0, 40) || squad.name,
    } : squad));
    return result;
  }, [setSquads]);
  const replaceAll = useCallback((nextSquads: SavedSquad[]) => setSquads(() => normalizeSquads(nextSquads)), [setSquads]);
  const renameSquad = useCallback((name: string, slotNumber = activeSquadNumber) => {
    const normalized = name.trim().slice(0, 40);
    if (!normalized) return { message: '스쿼드 이름을 입력해주세요.', ok: false };
    setSquads((current) => current.map((squad) => squad.slotNumber === slotNumber ? { ...squad, name: normalized } : squad));
    return { ok: true };
  }, [activeSquadNumber, setSquads]);
  const selectSquad = useCallback((slotNumber: SquadNumber) => { setActiveSquadNumber(slotNumber); manager.select(slotNumber); }, [manager]);
  const setEvolutionLevel = useCallback((slotId: SquadSlotId, level: EvolutionLevel) => {
    updateActiveEntries((current) => current.map((entry) => entry.slotId === slotId ? {
      ...entry,
      evolutionLevel: level,
      skillLevels: trimSkillLevelsToBudget(entry.player.skillBoosts ?? [], entry.skillLevels, level),
    } : entry));
  }, [updateActiveEntries]);
  const setSkillLevel = useCallback((slotId: SquadSlotId, skillId: string, level: number) => {
    updateActiveEntries((current) => current.map((entry) => entry.slotId === slotId
      ? { ...entry, skillLevels: normalizeSkillPrerequisites(entry.player.skillBoosts ?? [], { ...entry.skillLevels, [skillId]: Math.max(0, Math.round(level)) }) }
      : entry));
  }, [updateActiveEntries]);
  const setFormationId = useCallback((nextFormationId: string) => {
    setSquads((current) => current.map((squad) => squad.slotNumber === activeSquadNumber
      ? { ...squad, formationId: getFormationById(nextFormationId).id }
      : squad));
  }, [activeSquadNumber, setSquads]);
  const setSquadVisibility = useCallback((visibility: 'PRIVATE' | 'PUBLIC', slotNumber = activeSquadNumber) => {
    return manager.setVisibility(slotNumber, visibility);
  }, [activeSquadNumber, manager]);
  const retrySync = useCallback((replaceSlot?: SquadNumber) => manager.retry(replaceSlot), [manager]);
  const stagePlayer = useCallback((player: PlayerDetail, evolutionLevel: EvolutionLevel = 0, skillLevels: Record<string, number> = {}, configuredPlayStyles: string[] = [], trainingLevel = 0) => {
    setPendingPlayer({ configuredPlayStyles, evolutionLevel, player, skillLevels, trainingLevel });
  }, []);

  const value = useMemo(() => ({ syncError, syncing, syncConflicts, retrySync, activeSquad, activeSquadNumber, addPlayer, clear, clearPendingPlayer, entries, formationId, hydrated, movePlayer, pendingPlayer, removePlayer, renameSquad, replace, replaceAll, replaceSquad, selectSquad, setEvolutionLevel, setFormationId, setSkillLevel, setSquadVisibility, squads, stagePlayer }), [syncError, syncing, syncConflicts, retrySync, activeSquad, activeSquadNumber, addPlayer, clear, clearPendingPlayer, entries, formationId, hydrated, movePlayer, pendingPlayer, removePlayer, renameSquad, replace, replaceAll, replaceSquad, selectSquad, setEvolutionLevel, setFormationId, setSkillLevel, setSquadVisibility, squads, stagePlayer]);
  return <SquadContext.Provider value={value}>{children}</SquadContext.Provider>;
}

export function useSquad() {
  const context = useContext(SquadContext);
  if (!context) throw new Error('useSquad must be used inside SquadProvider');
  return context;
}
