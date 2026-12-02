const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');

function fixture() {
  const calls = [];
  const api = load('src/features/community/service-requests-api.ts', {
    '@/services/api': { requestJson: async (url, options) => { calls.push({ url, options }); return { status: options.body?.status }; } },
  });
  const item = { requestId: 'request/with space', requestType: 'ACCOUNT_DELETION', status: 'PENDING' };
  return { api, calls, item };
}

test('admin inbox reads pass authentication and caller cancellation to a bounded endpoint', async () => {
  const { api, calls } = fixture();
  const controller = new AbortController();
  await api.getOpenServiceRequests('admin-token', controller.signal);
  assert.equal(calls[0].url, '/api/admin/moderation/public-requests?limit=100');
  assert.equal(calls[0].options.token, 'admin-token');
  assert.equal(calls[0].options.signal, controller.signal);
});

test('processing records send the expected status and trimmed note without requesting account deletion', async () => {
  const { api, calls, item } = fixture();
  await api.updateServiceRequest(item, 'VERIFYING', ' 본인 확인 진행 ', false, 'admin-token');
  assert.equal(calls[0].url, '/api/admin/moderation/public-requests/request%2Fwith%20space');
  assert.equal(calls[0].options.method, 'PUT');
  assert.deepEqual(calls[0].options.body, { expectedStatus: 'PENDING', status: 'VERIFYING', resolutionNote: '본인 확인 진행', accountDeletionConfirmed: false });
  assert.equal(calls[0].options.token, 'admin-token');
});

test('deletion completion requires verification state, an actual processing note and explicit confirmation', async () => {
  const { api, calls, item } = fixture();
  await assert.rejects(api.updateServiceRequest(item, 'COMPLETED', '처리 완료', true, 'token'));
  const verifying = { ...item, status: 'VERIFYING' };
  await assert.rejects(api.updateServiceRequest(verifying, 'COMPLETED', ' ', true, 'token'));
  await assert.rejects(api.updateServiceRequest(verifying, 'COMPLETED', '처리 완료', false, 'token'));
  assert.equal(calls.length, 0);
  await api.updateServiceRequest(verifying, 'COMPLETED', '본인 확인 후 실제 계정 삭제 완료', true, 'token');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.body.expectedStatus, 'VERIFYING');
});

test('privacy inquiry completion needs a note but no account deletion attestation', async () => {
  const { api, calls, item } = fixture();
  await api.updateServiceRequest({ ...item, requestType: 'PRIVACY_INQUIRY', status: 'VERIFYING' }, 'COMPLETED', '답변 완료', false, 'token');
  assert.equal(calls[0].options.body.accountDeletionConfirmed, false);
});

test('rejecting needs a reason, note length is bounded, and closed or unchanged states are not resubmitted', async () => {
  const { api, calls, item } = fixture();
  await assert.rejects(api.updateServiceRequest(item, 'REJECTED', '', false, 'token'));
  await assert.rejects(api.updateServiceRequest(item, 'VERIFYING', '가'.repeat(501), false, 'token'));
  await assert.rejects(api.updateServiceRequest({ ...item, status: 'COMPLETED' }, 'REJECTED', '변경', false, 'token'));
  await assert.rejects(api.updateServiceRequest({ ...item, status: 'VERIFYING' }, 'VERIFYING', '처리 중', false, 'token'));
  assert.equal(calls.length, 0);
  await api.updateServiceRequest(item, 'REJECTED', '본인 확인 불가', false, 'token');
  assert.equal(calls[0].options.body.status, 'REJECTED');
});
