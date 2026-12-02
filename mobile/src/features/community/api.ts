import { requestJson } from '@/services/api';
import { toEntry, type ServerSquadPlayer } from '@/features/squad/api';

import type { CommunityCategory, CommunityComment, CommunityPoll, CommunityPostDetail, CommunityPostResponse, CommunityPostSummary, CommunityReportReason, ReportResult, CommunitySort, CreateCommunityPostInput, FeaturedCommunityPoll } from './types';

interface ServerCommunityPostResponse {
  post: CommunityPostDetail;
  squad: ServerSquadPlayer[];
  poll?: CommunityPoll;
}

export function getCommunityPosts(category: CommunityCategory, sort: CommunitySort, signal?: AbortSignal, token?: string | null, keyword?: string, page = 0, size = 50) {
  const query = new URLSearchParams({ category, sort, page: String(page), size: String(size) });
  if (keyword?.trim()) query.set('q', keyword.trim());
  return requestJson<CommunityPostSummary[]>(`/api/community/posts?${query}`, { signal, token: token ?? undefined });
}

export async function getCommunityPost(id: number, signal?: AbortSignal, token?: string | null): Promise<CommunityPostResponse> {
  const response = await requestJson<ServerCommunityPostResponse>(`/api/community/posts/${id}`, { signal, token: token ?? undefined });
  return { poll: response.poll, post: response.post, squad: response.squad.map(toEntry) };
}

export function getCommunityComments(id: number, signal?: AbortSignal, token?: string | null) {
  return requestJson<CommunityComment[]>(`/api/community/posts/${id}/comments`, { signal, token: token ?? undefined });
}

export async function createCommunityPost(input: CreateCommunityPostInput, token: string) {
  const response = await requestJson<ServerCommunityPostResponse>('/api/community/posts', {
    body: {
      category: input.category,
      content: input.content,
      formationId: input.formationId,
      poll: input.poll,
      squad: input.squad?.map((entry) => ({
        cid: entry.player.cid,
        configuredPlayStyles: entry.configuredPlayStyles,
        evolutionLevel: entry.evolutionLevel,
        skillLevels: entry.skillLevels,
        slotId: entry.slotId,
        trainingLevel: entry.trainingLevel,
      })) ?? [],
      title: input.title,
    },
    method: 'POST',
    token,
  });
  return { poll: response.poll, post: response.post, squad: response.squad.map(toEntry) };
}

export function createCommunityComment(id: number, content: string, token: string) {
  return requestJson<CommunityComment>(`/api/community/posts/${id}/comments`, { body: { content }, method: 'POST', token });
}

export function toggleCommunityLike(id: number, token: string) {
  return requestJson<CommunityPostDetail>(`/api/community/posts/${id}/like`, { method: 'POST', token });
}

export function getCommunityBookmark(id: number, token?: string | null, signal?: AbortSignal) {
  return requestJson<{ bookmarked: boolean }>(`/api/community/posts/${id}/bookmark`, { signal, token: token ?? undefined });
}

export function toggleCommunityBookmark(id: number, token: string) {
  return requestJson<{ bookmarked: boolean }>(`/api/community/posts/${id}/bookmark`, { method: 'POST', token });
}

export function reportCommunityPost(id: number, reason: CommunityReportReason, token: string, details?: string) {
  return requestJson<ReportResult>(`/api/community/posts/${id}/report`, {
    body: { reason, details }, method: 'POST', token,
  });
}

export function reportCommunityComment(id: number, reason: CommunityReportReason, token: string, details?: string) {
  return requestJson<ReportResult>(`/api/community/comments/${id}/report`, {
    body: { reason, details }, method: 'POST', token,
  });
}

export function reportCommunityUser(userId: number, reason: CommunityReportReason, token: string, details?: string) {
  return requestJson<ReportResult>(`/api/community/users/${userId}/report`, {
    body: { reason, details }, method: 'POST', token,
  });
}

export function blockCommunityUser(userId: number, token: string) {
  return requestJson<{ blocked: boolean }>(`/api/community/users/${userId}/block`, { method: 'POST', token });
}

export interface BlockedCommunityUser {
  blockedAt: string;
  displayName: string;
  level: number;
  userId: number;
}

export function getBlockedCommunityUsers(token: string, signal?: AbortSignal) {
  return requestJson<BlockedCommunityUser[]>('/api/community/users/blocked', { signal, token });
}

export function unblockCommunityUser(userId: number, token: string) {
  return requestJson<{ blocked: boolean }>(`/api/community/users/${userId}/block`, { method: 'DELETE', token });
}

export function voteCommunityPoll(postId: number, optionId: number, token: string) {
  return requestJson<CommunityPoll>(`/api/community/posts/${postId}/poll/${optionId}`, { method: 'POST', token });
}

export function getLatestCommunityPolls(limit = 3, signal?: AbortSignal, token?: string | null) {
  return requestJson<FeaturedCommunityPoll[]>(`/api/community/polls/latest?limit=${limit}`, { signal, token: token ?? undefined });
}

export function deleteCommunityPost(id: number, token: string) {
  return requestJson<void>(`/api/community/posts/${id}`, { method: 'DELETE', token });
}

export function deleteCommunityComment(id: number, token: string) {
  return requestJson<void>(`/api/community/comments/${id}`, { method: 'DELETE', token });
}
