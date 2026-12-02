import { requestJson } from '@/services/api';

import type { CommunityReportReason, ReportResult } from '@/features/community/types';

import type { RecentReview, Review, ReviewInput } from './types';

export function getReviews(cid: number, signal?: AbortSignal, token?: string | null) {
  return requestJson<Review[]>(`/api/players/${cid}/reviews`, { signal, token });
}

export function getRecentReviews(limit = 4, signal?: AbortSignal, token?: string | null) {
  return requestJson<RecentReview[]>(`/api/reviews/recent?limit=${limit}`, { signal, token });
}

export function createReview(cid: number, input: ReviewInput, token: string) {
  return requestJson<Review>(`/api/players/${cid}/reviews`, { body: input, method: 'POST', token });
}

export function updateReview(id: number, input: ReviewInput, token: string) {
  return requestJson<Review>(`/api/reviews/${id}`, { body: input, method: 'PUT', token });
}

export function deleteReview(id: number, token: string) {
  return requestJson<void>(`/api/reviews/${id}`, { method: 'DELETE', token });
}

export function reactToReview(id: number, reaction: 'like' | 'dislike', token: string) {
  return requestJson<Review>(`/api/reviews/${id}/${reaction}`, { method: 'POST', token });
}

export function reportReview(id: number, reason: CommunityReportReason, token: string, details?: string) {
  return requestJson<ReportResult>(`/api/reviews/${id}/report`, {
    body: { reason, details }, method: 'POST', token,
  });
}
