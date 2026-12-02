import { requestJson } from '@/services/api';

export type ServiceRequestStatus = 'PENDING' | 'VERIFYING' | 'COMPLETED' | 'REJECTED';
export type ServiceRequestDecision = Exclude<ServiceRequestStatus, 'PENDING'>;

export interface ServiceRequest {
  requestId: string;
  requestType: 'ACCOUNT_DELETION' | 'PRIVACY_INQUIRY';
  provider: string | null;
  accountIdentifier: string | null;
  contactEmail: string;
  message: string | null;
  status: ServiceRequestStatus;
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export function getOpenServiceRequests(token: string, signal?: AbortSignal) {
  return requestJson<ServiceRequest[]>('/api/admin/moderation/public-requests?limit=100', { signal, token });
}

export function serviceRequestDecisionError(item: ServiceRequest, status: ServiceRequestDecision, note: string, deletionConfirmed: boolean) {
  if (item.status !== 'PENDING' && item.status !== 'VERIFYING') return '이미 처리된 요청입니다. 목록을 새로고침해주세요.';
  if (status === item.status) return '이미 처리 중인 요청입니다.';
  if (note.trim().length > 500 || (status !== 'VERIFYING' && !note.trim())) return '처리 결과를 1~500자로 기록해주세요.';
  if (status === 'COMPLETED' && item.status !== 'VERIFYING') return '먼저 처리 시작을 눌러 본인 확인과 요청 처리를 진행해주세요.';
  if (status === 'COMPLETED' && item.requestType === 'ACCOUNT_DELETION' && !deletionConfirmed) return '본인 확인과 실제 계정 삭제 완료를 확인해주세요.';
  return null;
}

export function updateServiceRequest(item: ServiceRequest, status: ServiceRequestDecision, resolutionNote: string, accountDeletionConfirmed: boolean, token: string) {
  const error = serviceRequestDecisionError(item, status, resolutionNote, accountDeletionConfirmed);
  if (error) return Promise.reject(new Error(error));
  return requestJson<ServiceRequest>(`/api/admin/moderation/public-requests/${encodeURIComponent(item.requestId)}`, {
    method: 'PUT', token,
    body: { expectedStatus: item.status, status, resolutionNote: resolutionNote.trim(), accountDeletionConfirmed },
  });
}
