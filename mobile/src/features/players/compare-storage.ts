import AsyncStorage from '@react-native-async-storage/async-storage';

import type { EvolutionLevel } from './evolution';
import type { SkillLevelSelection } from './skills';
import type { TrainingLevel } from './training';

const STORAGE_KEY = '@fimobook:player-compare';

export interface StoredComparePlayer {
  cid: number;
  evolutionLevel: EvolutionLevel;
  playerName: string;
  skillLevels: SkillLevelSelection;
  trainingLevel: TrainingLevel;
}

export type StoredCompareSlots = [StoredComparePlayer | null, StoredComparePlayer | null];

const EMPTY_SLOTS: StoredCompareSlots = [null, null];

function validSlot(value: unknown): value is StoredComparePlayer {
  if (!value || typeof value !== 'object') return false;
  const slot = value as Partial<StoredComparePlayer>;
  return Number.isSafeInteger(slot.cid) && Number(slot.cid) > 0 && typeof slot.playerName === 'string';
}

export async function getStoredCompareSlots(): Promise<StoredCompareSlots> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [...EMPTY_SLOTS];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) return [...EMPTY_SLOTS];
    return [validSlot(parsed[0]) ? parsed[0] : null, validSlot(parsed[1]) ? parsed[1] : null];
  } catch {
    return [...EMPTY_SLOTS];
  }
}

export async function saveStoredCompareSlots(slots: StoredCompareSlots) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
}
