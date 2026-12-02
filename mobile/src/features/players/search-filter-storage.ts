import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PlayerSearchFilters } from './types';

const STORAGE_KEY = '@fimobook:player-search-filters:v1';
const SORT_VALUES: PlayerSearchFilters['sort'][] = [
  'ovrDesc',
  'ovrAsc',
  'priceDesc',
  'priceAsc',
  'nameAsc',
  'diverseDesc',
];
const ARRAY_KEYS = [
  'classId',
  'leagueId',
  'skillMovesGrade',
  'skillMoveName',
  'bodyType',
  'skillBoostId',
  'staminaGrade',
  'nationId',
  'playStyleId',
  'position',
  'teamId',
  'traitId',
  'workRate',
] as const;
const STRING_KEYS = [
  'maxHeight',
  'maxOvr',
  'maxPrice',
  'maxWeight',
  'minHeight',
  'minOvr',
  'minPrice',
  'minWeight',
  'priceLevel',
  'weakFoot',
] as const;

export function defaultPlayerSearchFilters(): PlayerSearchFilters {
  return { sort: 'ovrDesc' };
}

function parseStoredFilters(value: unknown): PlayerSearchFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return defaultPlayerSearchFilters();
  }

  const stored = value as Record<string, unknown>;
  const filters = defaultPlayerSearchFilters();

  if (typeof stored.sort === 'string' && SORT_VALUES.includes(stored.sort as PlayerSearchFilters['sort'])) {
    filters.sort = stored.sort as PlayerSearchFilters['sort'];
  }
  if (stored.foot === 'right' || stored.foot === 'left' || stored.foot === 'both') {
    filters.foot = stored.foot;
  }
  ARRAY_KEYS.forEach((key) => {
    const entries = stored[key];
    if (Array.isArray(entries) && entries.every((entry) => typeof entry === 'string')) {
      filters[key] = entries;
    }
  });
  STRING_KEYS.forEach((key) => {
    const entry = stored[key];
    if (typeof entry === 'string') filters[key] = entry;
  });

  return filters;
}

export async function getStoredPlayerSearchFilters(): Promise<PlayerSearchFilters> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? parseStoredFilters(JSON.parse(raw) as unknown) : defaultPlayerSearchFilters();
  } catch {
    return defaultPlayerSearchFilters();
  }
}

export async function saveStoredPlayerSearchFilters(filters: PlayerSearchFilters) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
}

export async function clearStoredPlayerSearchFilters() {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
