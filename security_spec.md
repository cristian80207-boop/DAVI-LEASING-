# Security Specification — Davi AI Leasing & Screening (Rollero OS)

## 1. Data Invariants
1. **Multi-Tenant Isolation**: Every document in `prospect_conversations`, `scheduled_tours`, `applications`, and `evaluation_logs` is partitioned under `/tenants/{tenantId}/davi_ai_modules/leasing/...` and must reference an existing parent `/tenants/{tenantId}` document.
2. **PII Masking Invariant**: `maskedSsn` must strictly match `^XXX-XX-[0-9]{4}$`. Raw 9-digit SSNs are prohibited from persistence in Firestore.
3. **Human-in-the-Loop Terminal State Integrity**: Applications reaching `ADVERSE_ACTION_ISSUED` or `LEASE_EXECUTED` are locked from applicant tampering; only authorized tenant staff or platform admins may record human sign-offs.
4. **Immutable Audit Ledger**: Records in `evaluation_logs` are strictly append-only (`update` and `delete` unconditionally denied) and must contain a 64-char SHA-256 `payloadHash`.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Any operation with `request.auth == null`.
2. **Unverified Email Write**: Operation with `request.auth.token.email_verified == false` attempting to create an application or tenant.
3. **Raw SSN Injection**: Creating an application with `maskedSsn: "123-45-6789"` instead of `XXX-XX-6789`.
4. **Shadow Field / Ghost Field Injection**: Updating an application with an extra field `{ "isVerifiedOverride": true }`.
5. **Identity Spoofing on Application**: User `uid_attacker` creating an application with `applicantUid: "uid_victim"`.
6. **Privilege Escalation on Member Role**: Non-admin user writing `/tenants/t1/members/uid_attacker` with `role: "ADMIN"`.
7. **Applicant Self-Approval State Shortcutting**: Applicant updating their own application `status` from `PENDING_HUMAN_REVIEW` to `APPROVED` or `CONDITIONALLY_APPROVED`.
8. **Audit Log Tampering**: Staff or applicant attempting `update` or `delete` on `/tenants/t1/davi_ai_modules/leasing/evaluation_logs/log1`.
9. **Path Variable ID Poisoning**: Document ID > 128 chars or containing `/` or `$` characters.
10. **Denial-of-Wallet Oversized String**: Submitting a `lastMessageSummary` > 1000 chars or `adverseActionNoticeText` > 8000 chars.
11. **Client Timestamp Forgery**: Creating an application with a forged backdated `createdAt` timestamp not equal to `request.time`.
12. **Blanket Cross-Tenant Query**: Attempting to `list` applications where `resource.data.tenantOwnerUid` and `resource.data.applicantUid` do not match the caller.
