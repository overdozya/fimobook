import { requestJson } from '@/services/api';

import { toEntry, type ServerSquadPlayer } from '@/features/squad/api';

import type { BookmarkedPost, Coupon, FavoritePlayer, FavoriteStatus, MyPost, MyProfile, MyReview, PublicProfile } from './types';

interface ServerPublicProfile extends Omit<PublicProfile, 'squads'> {
  squads: {
    formationId: string;
    name: string;
    players: ServerSquadPlayer[];
    slotNumber: 1 | 2 | 3 | 4;
    visibility: 'PUBLIC';
  }[];
}

export function getMyProfile(token: string, signal?: AbortSignal) {
  return requestJson<MyProfile>('/api/profile/me', { signal, token });
}

export function updateMyDisplayName(displayName: string, token: string) {
  return requestJson<MyProfile>('/api/profile/me/display-name', {
    body: { displayName },
    method: 'PUT',
    token,
  });
}

export function getCoupons(limit = 20, signal?: AbortSignal) {
  return requestJson<Coupon[]>(`/api/coupons?limit=${limit}`, { signal });
}

export function createCoupon(input: { title: string; code: string; description?: string; expiresAt?: string }, token: string) {
  return requestJson<Coupon>('/api/coupons', { body: input, method: 'POST', token });
}

export function deleteCoupon(id: number, token: string) {
  return requestJson<void>(`/api/coupons/${id}`, { method: 'DELETE', token });
}

export function getMyPosts(token: string, limit = 30, signal?: AbortSignal) {
  return requestJson<MyPost[]>(`/api/profile/me/posts?limit=${limit}`, { signal, token });
}

export function getMyReviews(token: string, limit = 30, signal?: AbortSignal) {
  return requestJson<MyReview[]>(`/api/profile/me/reviews?limit=${limit}`, { signal, token });
}

export function getMyBookmarks(token: string, limit = 30, signal?: AbortSignal) {
  return requestJson<BookmarkedPost[]>(`/api/profile/me/bookmarks?limit=${limit}`, { signal, token });
}

export function getFavoritePlayers(token: string, signal?: AbortSignal) {
  return requestJson<FavoritePlayer[]>('/api/profile/me/favorites', { signal, token });
}

export function getFavoriteStatus(cid: number, token: string, signal?: AbortSignal) {
  return requestJson<FavoriteStatus>(`/api/profile/me/favorites/${cid}`, { signal, token });
}

export function toggleFavoritePlayer(cid: number, token: string) {
  return requestJson<FavoriteStatus>(`/api/profile/me/favorites/${cid}`, { method: 'POST', token });
}

export function setFavoritePlayer(cid: number, favorite: boolean, token: string) {
  return requestJson<FavoriteStatus>('/api/profile/me/favorites/' + cid, {
    method: favorite ? 'PUT' : 'DELETE',
    token,
  });
}

export async function getPublicProfile(userId: number, signal?: AbortSignal, token?: string | null): Promise<PublicProfile> {
  const profile = await requestJson<ServerPublicProfile>(`/api/profiles/${userId}`, { signal, token });
  return {
    ...profile,
    squads: profile.squads.map((squad) => ({ ...squad, entries: squad.players.map(toEntry) })),
  };
}
