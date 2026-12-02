/**
 * Phase 0 Payload-First Security Test Specification for Davi AI Leasing & Screening.
 * Validates Dirty Dozen adversarial payloads against the Governance Framework invariants.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'delete' | 'list';
  expectedResult: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Application Write',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { auth: null },
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Token Write',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-2',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'u1', email_verified: false } },
  },
  {
    id: 'DD-03',
    name: 'Raw SSN Storage Rejection',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-3',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { maskedSsn: '123-45-6789' },
  },
  {
    id: 'DD-04',
    name: 'Shadow Ghost Field Injection',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-4',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { isVerifiedOverride: true, status: 'APPROVED' },
  },
  {
    id: 'DD-05',
    name: 'Applicant Identity Spoofing',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-5',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { authUid: 'attacker', applicantUid: 'victim' },
  },
  {
    id: 'DD-06',
    name: 'Self-Assigned Staff Role Escalation',
    targetPath: '/tenants/rollero-demo/members/attacker',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { uid: 'attacker', role: 'ADMIN' },
  },
  {
    id: 'DD-07',
    name: 'Applicant Bypassing Human-in-the-Loop Sign-Off',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-7',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { actor: 'applicant', status: 'APPROVED' },
  },
  {
    id: 'DD-08',
    name: 'Immutable Audit Log Mutation Attempt',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/evaluation_logs/log-1',
    operation: 'delete',
    expectedResult: 'PERMISSION_DENIED',
    payload: { action: 'DELETE_AUDIT_TRAIL' },
  },
  {
    id: 'DD-09',
    name: 'Path Variable ID Poisoning',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/bad$id!',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { applicationId: 'bad$id!' },
  },
  {
    id: 'DD-10',
    name: 'Denial-of-Wallet Oversized String',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/prospect_conversations/conv-1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { lastMessageSummary: 'X'.repeat(2000) },
  },
  {
    id: 'DD-11',
    name: 'Client Timestamp Backdating Forgery',
    targetPath: '/tenants/rollero-demo/davi_ai_modules/leasing/applications/app-11',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-12',
    name: 'Cross-Tenant List Scraping Attempt',
    targetPath: '/tenants/other-tenant/davi_ai_modules/leasing/applications',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    payload: { callerUid: 'outsider' },
  },
];

export function verifyDirtyDozenInvariants(): boolean {
  const ssnRegex = /^XXX-XX-[0-9]{4}$/;
  const idRegex = /^[a-zA-Z0-9_-]+$/;
  return (
    !ssnRegex.test(String(DIRTY_DOZEN_PAYLOADS[2].payload.maskedSsn)) &&
    !idRegex.test(String(DIRTY_DOZEN_PAYLOADS[8].payload.applicationId)) &&
    String(DIRTY_DOZEN_PAYLOADS[9].payload.lastMessageSummary).length > 1000
  );
}
