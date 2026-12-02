import { requestJson } from '@/services/api';

export type ModerationTargetType = 'POST' | 'COMMENT' | 'REVIEW' | 'USER';

export interface ModerationItem {
  type: ModerationTargetType;
  targetId: number;
  authorName: string;
  preview: string;
  reason: string;
  details?: string;
  reportCount: number;
  reportedAt: string;
}

export function getPendingModerationItems(token: string, signal?: AbortSignal) {
  return requestJson<ModerationItem[]>('/api/admin/moderation?limit=200', { signal, token });
}

export function decideModerationItem(
  item: Pick<ModerationItem, 'targetId' | 'type'>,
  decision: 'KEEP' | 'REMOVE',
  token: string,
) {
  return requestJson<void>(`/api/admin/moderation/${item.type}/${item.targetId}`, {
    body: { decision },
    method: 'POST',
    token,
  });
}
