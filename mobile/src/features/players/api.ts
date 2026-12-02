import { requestJson } from '@/services/api';

import type { FilterOption, PlayerDetail, PlayerFilterMetadata, PlayerPriceHistoryPoint, PlayerPriceRiser, PlayerSearchFilters, PlayerSearchPage, PlayerSummary } from './types';

interface SearchPlayersRequest {
  filters?: PlayerSearchFilters;
  name: string;
  page: number;
  size?: number;
  signal?: AbortSignal;
}

export function searchPlayers({ filters, name, page, size = 20, signal }: SearchPlayersRequest) {
  const query = new URLSearchParams({
    name,
    page: String(page),
    size: String(size),
    sort: filters?.sort ?? 'ovrDesc',
    tradeable: 'true',
  });
  const setMany = (key: string, values: string[] | undefined) => {
    if (values?.length) query.set(key, values.join(','));
  };
  setMany('position', filters?.position);
  setMany('classId', filters?.classId);
  setMany('leagueId', filters?.leagueId);
  setMany('nationId', filters?.nationId);
  if (filters?.foot) query.set('foot', filters.foot);
  if (filters?.weakFoot) query.set('weakFoot', filters.weakFoot);
  setMany('workRate', filters?.workRate);
  setMany('staminaGrade', filters?.staminaGrade);
  setMany('skillMovesGrade', filters?.skillMovesGrade);
  setMany('skillMoveName', filters?.skillMoveName);
  setMany('bodyType', filters?.bodyType);
  setMany('skillBoostId', filters?.skillBoostId);
  if (filters?.minOvr) query.set('minOvr', filters.minOvr);
  if (filters?.maxOvr) query.set('maxOvr', filters.maxOvr);
  if (filters?.minHeight) query.set('minHeight', filters.minHeight);
  if (filters?.maxHeight) query.set('maxHeight', filters.maxHeight);
  if (filters?.minWeight) query.set('minWeight', filters.minWeight);
  if (filters?.maxWeight) query.set('maxWeight', filters.maxWeight);
  setMany('teamId', filters?.teamId);
  setMany('traitId', filters?.traitId);
  setMany('playStyleId', filters?.playStyleId);
  if (filters?.priceLevel) query.set('priceLevel', filters.priceLevel);
  if (filters?.minPrice) query.set('minPrice', filters.minPrice);
  if (filters?.maxPrice) query.set('maxPrice', filters.maxPrice);
  return requestJson<PlayerSearchPage>(`/api/players/search?${query.toString()}`, signal);
}

export function getPlayerDetail(cid: number, signal?: AbortSignal) {
  return requestJson<PlayerDetail>(`/api/players/${cid}`, signal);
}

export function getPlayerPriceHistory(cid: number, level: number, signal?: AbortSignal) {
  return requestJson<PlayerPriceHistoryPoint[]>(`/api/players/${cid}/price-history?level=${level}`, signal);
}

export function getPriceRisers(limit = 8, signal?: AbortSignal) {
  return requestJson<PlayerPriceRiser[]>(`/api/players/price-risers?level=0&limit=${limit}`, signal);
}

export function getPriceFallers(limit = 10, signal?: AbortSignal) {
  return requestJson<PlayerPriceRiser[]>(`/api/players/price-fallers?level=0&limit=${limit}`, signal);
}

export function getPopularPlayers(limit = 6, signal?: AbortSignal) {
  return requestJson<PlayerSummary[]>(
    `/api/players/popular?hours=24&limit=${limit}`,
    signal,
  );
}

export function getSimilarPlayers(cid: number, level: number, limit = 10, signal?: AbortSignal) {
  return requestJson<PlayerSearchPage['players']>(
    `/api/players/${cid}/similar?level=${level}&limit=${limit}`,
    signal,
  );
}

export function recordPlayerSearchClick(cid: number) {
  return requestJson<void>(`/api/players/${cid}/search-click`, { method: 'POST' });
}

export function getPlayerFilterMetadata(signal?: AbortSignal) {
  return requestJson<PlayerFilterMetadata>('/api/player-metadata', signal);
}

export function getAttachablePlayStyles(signal?: AbortSignal) {
  return requestJson<FilterOption[]>('/api/player-metadata/play-styles/attachable', signal);
}

export function getTeamOptions(leagueId: string | undefined, name: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '100', name });
  if (leagueId) query.set('leagueId', leagueId);
  return requestJson<FilterOption[]>(`/api/player-metadata/teams?${query.toString()}`, signal);
}
