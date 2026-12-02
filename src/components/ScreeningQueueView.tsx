import React, { useState } from 'react';
import {
  FileCheck2,
  ShieldAlert,
  Search,
  UserCheck,
  FileSignature,
  Plus,
} from 'lucide-react';
import type {
  ApplicationStatus,
  EvaluationAuditLog,
  LeasingApplication,
  TenantOrganization,
} from '../types/leasing';

interface ScreeningQueueViewProps {
  tenant: TenantOrganization;
  applications: LeasingApplication[];
  loading: boolean;
  workspaceMode: 'STAFF' | 'APPLICANT';
  currentUserUid: string;
  currentUserEmail: string;
  onOpenNewApplication: () => void;
  onHumanSignOff: (params: {
    tenantId: string;
    applicationId: string;
    status: ApplicationStatus;
    humanReviewerUid: string;
    humanReviewerEmail: string;
    humanSignOffNote: string;
    adverseActionNoticeText?: string;
  }) => Promise<void>;
  onExecuteLease: (params: {
    tenantId: string;
    applicationId: string;
    leadPaintAcknowledged: boolean;
    leaseSignatureBlock: string;
  }) => Promise<void>;
  onAppendAuditLog: (log: Omit<EvaluationAuditLog, 'createdAt'>) => Promise<void>;
}

function statusLabel(status: ApplicationStatus): string {
  switch (status) {
    case 'SCREENED_PASS':
      return 'Match Passed';
    case 'PENDING_HUMAN_REVIEW':
      return 'Pending Human Review';
    case 'CONDITIONALLY_APPROVED':
      return 'Conditionally Approved';
    case 'APPROVED':
      return 'Manager Approved';
    case 'ADVERSE_ACTION_ISSUED':
      return 'Adverse Action Issued';
    case 'LEASE_EXECUTED':
      return 'Lease Executed';
    default:
      return 'Submitted';
  }
}

function statusColorClass(status: ApplicationStatus): string {
  if (status === 'LEASE_EXECUTED' || status === 'APPROVED' || status === 'SCREENED_PASS') {
    return 'text-emerald-700';
  }
  if (status === 'PENDING_HUMAN_REVIEW' || status === 'CONDITIONALLY_APPROVED') {
    return 'text-amber-700';
  }
  if (status === 'ADVERSE_ACTION_ISSUED') {
    return 'text-red-700';
  }
  return 'text-slate-700';
}

export const ScreeningQueueView: React.FC<ScreeningQueueViewProps> = ({
  tenant,
  applications,
  loading,
  workspaceMode,
  currentUserUid,
  currentUserEmail,
  onOpenNewApplication,
  onHumanSignOff,
  onExecuteLease,
  onAppendAuditLog,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'READY' | 'EXECUTED' | 'ADVERSE'>('ALL');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [reviewerNote, setReviewerNote] = useState('');
  const [processingAction, setProcessingAction] = useState(false);
  const [leadPaintChecked, setLeadPaintChecked] = useState(false);
  const [signerName, setSignerName] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const visibleApplications = applications.filter((app) => {
    if (workspaceMode === 'APPLICANT' && app.applicantUid !== currentUserUid) {
      return false;
    }
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      app.applicantName.toLowerCase().includes(q) ||
      app.propertyName.toLowerCase().includes(q) ||
      app.unitNumber.toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (statusFilter === 'PENDING') return app.status === 'PENDING_HUMAN_REVIEW';
    if (statusFilter === 'READY') {
      return app.status === 'SCREENED_PASS' || app.status === 'APPROVED' || app.status === 'CONDITIONALLY_APPROVED';
    }
    if (statusFilter === 'EXECUTED') return app.status === 'LEASE_EXECUTED';
    if (statusFilter === 'ADVERSE') return app.status === 'ADVERSE_ACTION_ISSUED';
    return true;
  });

  const selectedApp =
    visibleApplications.find((a) => a.applicationId === selectedAppId) || visibleApplications[0] || null;

  const handleManagerDecision = async (
    decision: 'APPROVED' | 'CONDITIONALLY_APPROVED' | 'ADVERSE_ACTION_ISSUED'
  ) => {
    if (!selectedApp || processingAction) return;
    setProcessingAction(true);
    setActionError(null);

    try {
      let adverseNoticeText = '';
      if (decision === 'ADVERSE_ACTION_ISSUED' || decision === 'CONDITIONALLY_APPROVED') {
        const resp = await fetch('/api/ai/adverse-action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: tenant.tenantId,
            applicantUid: selectedApp.applicantUid,
            applicantName: selectedApp.applicantName,
            propertyName: selectedApp.propertyName,
            unitNumber: selectedApp.unitNumber,
            objectiveScore: selectedApp.objectiveScore,
            creditScore: selectedApp.creditScore,
            monthlyGrossIncome: selectedApp.monthlyGrossIncome,
            monthlyRent: selectedApp.monthlyRent,
            evictionCount: selectedApp.evictionCount,
            decisionType: decision === 'ADVERSE_ACTION_ISSUED' ? 'DENIAL' : 'CONDITIONAL_APPROVAL',
            reviewerEmail: currentUserEmail,
            reviewerNote,
            tspRules: {
              tspMinCreditScore: tenant.tspMinCreditScore,
              tspMinIncomeRatio: tenant.tspMinIncomeRatio,
              tspMaxEvictions: tenant.tspMaxEvictions,
            },
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Failed to generate FCRA Adverse Action Notice.');
        }
        adverseNoticeText = data.noticeText;

        if (data.auditEnvelope) {
          await onAppendAuditLog({
            eventId: data.auditEnvelope.eventId,
            tenantId: tenant.tenantId,
            tenantOwnerUid: tenant.ownerUid,
            applicantUid: selectedApp.applicantUid,
            applicationId: selectedApp.applicationId,
            actionType: 'ADVERSE_ACTION_ISSUED',
            timestampIso: data.auditEnvelope.timestampIso,
            ipAddress: data.auditEnvelope.ipAddress,
            payloadHash: data.auditEnvelope.payloadHash,
            signatureBlock: data.auditEnvelope.signatureBlock,
            summary: `FCRA notice generated under human sign-off (${currentUserEmail}) for ${selectedApp.applicantName}`,
          });
        }
      } else {
        const signResp = await fetch('/api/audit/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: tenant.tenantId,
            applicantUid: selectedApp.applicantUid,
            actionType: 'HUMAN_SIGNOFF',
            payload: { applicationId: selectedApp.applicationId, decision, reviewerEmail: currentUserEmail },
          }),
        });
        const signData = await signResp.json();
        if (signResp.ok) {
          await onAppendAuditLog({
            eventId: signData.eventId,
            tenantId: tenant.tenantId,
            tenantOwnerUid: tenant.ownerUid,
            applicantUid: selectedApp.applicantUid,
            applicationId: selectedApp.applicationId,
            actionType: 'HUMAN_SIGNOFF',
            timestampIso: signData.timestampIso,
            ipAddress: signData.ipAddress,
            payloadHash: signData.payloadHash,
            signatureBlock: signData.signatureBlock,
            summary: `Human officer ${currentUserEmail} approved application ${selectedApp.applicationId}`,
          });
        }
      }

      await onHumanSignOff({
        tenantId: tenant.tenantId,
        applicationId: selectedApp.applicationId,
        status: decision,
        humanReviewerUid: currentUserUid,
        humanReviewerEmail: currentUserEmail,
        humanSignOffNote: reviewerNote || `Reviewed by ${currentUserEmail}`,
        adverseActionNoticeText: adverseNoticeText || undefined,
      });

      setReviewerNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to complete human sign-off.');
    } finally {
      setProcessingAction(false);
    }
  };

  const handleLeaseESign = async () => {
    if (!selectedApp || processingAction) return;
    if (selectedApp.propertyYearBuilt < 1978 && !leadPaintChecked) {
      setActionError('EPA Lead-Based Paint Disclosure acknowledgment is mandatory for pre-1978 buildings.');
      return;
    }
    if (!signerName.trim()) {
      setActionError('Enter full legal name to execute ESIGN / UETA digital signature.');
      return;
    }

    setProcessingAction(true);
    setActionError(null);
    try {
      const signResp = await fetch('/api/audit/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: tenant.tenantId,
          applicantUid: selectedApp.applicantUid,
          actionType: 'LEASE_EXECUTED',
          payload: {
            applicationId: selectedApp.applicationId,
            signerName: signerName.trim(),
            propertyName: selectedApp.propertyName,
            unitNumber: selectedApp.unitNumber,
          },
        }),
      });
      const signData = await signResp.json();
      if (!signResp.ok) {
        throw new Error(signData.error || 'Failed to compute ESIGN signature block.');
      }

      await onExecuteLease({
        tenantId: tenant.tenantId,
        applicationId: selectedApp.applicationId,
        leadPaintAcknowledged: true,
        leaseSignatureBlock: `${signData.signatureBlock} (${signerName.trim()})`,
      });

      await onAppendAuditLog({
        eventId: signData.eventId,
        tenantId: tenant.tenantId,
        tenantOwnerUid: tenant.ownerUid,
        applicantUid: selectedApp.applicantUid,
        applicationId: selectedApp.applicationId,
        actionType: 'LEASE_EXECUTED',
        timestampIso: signData.timestampIso,
        ipAddress: signData.ipAddress,
        payloadHash: signData.payloadHash,
        signatureBlock: signData.signatureBlock,
        summary: `Lease executed via ESIGN/UETA for ${selectedApp.propertyName} Unit ${selectedApp.unitNumber}`,
      });

      setSignerName('');
      setLeadPaintChecked(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Lease execution failed.');
    } finally {
      setProcessingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search applicant or property..."
              className="pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'PENDING', label: 'Human Review' },
                { id: 'READY', label: 'Lease Ready' },
                { id: 'ADVERSE', label: 'FCRA Notice' },
                { id: 'EXECUTED', label: 'Executed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewApplication}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New Screening Application
        </button>
      </div>

      {/* Main Split: Table + Underwriting Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : visibleApplications.length === 0 ? (
            <div className="p-10 text-center">
              <FileCheck2 className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">No screening applications in queue</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Submit an application to test volatile SSN masking, SHA-256 document verification, objective scoring, and Human-in-the-Loop sign-off.
              </p>
              <button
                type="button"
                onClick={onOpenNewApplication}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Submit First Application
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Applicant</th>
                    <th className="py-2.5 px-4">Unit</th>
                    <th className="py-2.5 px-4 text-right">Objective Score</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {visibleApplications.map((app) => {
                    const isSelected = selectedApp?.applicationId === app.applicationId;
                    return (
                      <tr
                        key={app.applicationId}
                        onClick={() => {
                          setSelectedAppId(app.applicationId);
                          setActionError(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{app.applicantName}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            SSN {app.maskedSsn} · {app.idProvider}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900">{app.propertyName}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            Unit {app.unitNumber} · ${app.monthlyRent.toLocaleString()}/mo
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {app.objectiveScore}%
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span className={statusColorClass(app.status)}>{statusLabel(app.status)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detail Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          {!selectedApp ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Select an application row to inspect objective scoring, PII masking, and sign-off controls.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="border-b border-slate-200 pb-4">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                  <span className="font-mono">{selectedApp.applicationId}</span>
                  <span className={`font-semibold ${statusColorClass(selectedApp.status)}`}>
                    {statusLabel(selectedApp.status)}
                  </span>
                </div>
                <h3 className="text-base font-semibold font-display text-slate-900">
                  {selectedApp.applicantName}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedApp.propertyName} · Unit {selectedApp.unitNumber} · Built {selectedApp.propertyYearBuilt}
                </p>
              </div>

              {/* Objective TSP Criteria Metrics */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <span className="text-slate-500 block">Objective Criteria Score</span>
                  <span className="text-lg font-semibold font-mono text-slate-900 tabular-nums">
                    {selectedApp.objectiveScore}% ({selectedApp.recommendedOutcome})
                  </span>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <span className="text-slate-500 block">Income-to-Rent Ratio</span>
                  <span className="text-lg font-semibold font-mono text-slate-900 tabular-nums">
                    {(selectedApp.monthlyGrossIncome / selectedApp.monthlyRent).toFixed(2)}x
                  </span>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <span className="text-slate-500 block">Credit &amp; Evictions</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {selectedApp.creditScore} FICO · {selectedApp.evictionCount} Evictions
                  </span>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <span className="text-slate-500 block">Masked PII &amp; HSM ID</span>
                  <span className="font-mono font-medium text-slate-900">
                    {selectedApp.maskedSsn} · {selectedApp.idProvider}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
                <span className="text-slate-500 block mb-1">Ingress Document SHA-256 Digest</span>
                <code className="text-[11px] text-slate-800 break-all">{selectedApp.documentSha256}</code>
              </div>

              {/* Mandatory Human Officer Review (Staff Mode) */}
              {workspaceMode === 'STAFF' &&
                (selectedApp.status === 'PENDING_HUMAN_REVIEW' || selectedApp.status === 'SUBMITTED') && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      Mandatory Human Officer Sign-Off Required (FCRA)
                    </div>
                    <p className="text-xs text-amber-900 leading-relaxed">
                      Davi AI is prohibited from issuing autonomous conditional or denial decisions. Review the objective score and record formal Leasing Manager sign-off.
                    </p>
                    <textarea
                      rows={2}
                      value={reviewerNote}
                      onChange={(e) => setReviewerNote(e.target.value)}
                      placeholder="Enter underwriting sign-off rationale or guarantor requirement..."
                      className="w-full text-xs bg-white border border-amber-200 rounded-md p-2.5 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={processingAction}
                        onClick={() => handleManagerDecision('APPROVED')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors whitespace-nowrap"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={processingAction}
                        onClick={() => handleManagerDecision('CONDITIONALLY_APPROVED')}
                        className="px-3 py-1.5 text-xs font-medium text-amber-950 bg-amber-200 rounded hover:bg-amber-300 transition-colors whitespace-nowrap"
                      >
                        Conditional + Notice
                      </button>
                      <button
                        type="button"
                        disabled={processingAction}
                        onClick={() => handleManagerDecision('ADVERSE_ACTION_ISSUED')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 rounded hover:bg-red-800 transition-colors whitespace-nowrap"
                      >
                        Deny &amp; Issue FCRA Notice
                      </button>
                    </div>
                  </div>
                )}

              {/* FCRA Adverse Action Notice Display */}
              {selectedApp.adverseActionNoticeText && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                    <span>FCRA Adverse Action Disclosure (15 U.S.C. § 1681m)</span>
                    <span className="font-mono text-slate-500">{selectedApp.humanReviewerEmail}</span>
                  </div>
                  <pre className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto font-sans">
                    {selectedApp.adverseActionNoticeText}
                  </pre>
                </div>
              )}

              {/* ESIGN / UETA Lease Execution Pipeline */}
              {(selectedApp.status === 'SCREENED_PASS' ||
                selectedApp.status === 'APPROVED' ||
                selectedApp.status === 'CONDITIONALLY_APPROVED') && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <FileSignature className="w-4 h-4 text-blue-700 shrink-0" />
                    Lease Package &amp; ESIGN / UETA Execution
                  </div>
                  <div className="text-xs text-slate-600 space-y-1">
                    <p>
                      Monthly Rent: <span className="font-mono font-medium text-slate-900">${selectedApp.monthlyRent.toLocaleString()}</span> · Security Deposit: <span className="font-mono font-medium text-slate-900">${selectedApp.securityDeposit.toLocaleString()}</span>
                    </p>
                    {selectedApp.propertyYearBuilt < 1978 && (
                      <label className="flex items-start gap-2 pt-2 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={leadPaintChecked}
                          onChange={(e) => setLeadPaintChecked(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          Mandatory Pre-1978 EPA Lead-Based Paint Disclosure (Form 747-K-12-001) reviewed and acknowledged.
                        </span>
                      </label>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Type full legal name to sign..."
                      className="flex-1 text-xs bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={handleLeaseESign}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {processingAction ? 'Signing...' : 'Execute Lease'}
                    </button>
                  </div>
                </div>
              )}

              {selectedApp.status === 'LEASE_EXECUTED' && selectedApp.leaseSignatureBlock && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900">
                  <span className="font-semibold block mb-1">ESIGN / UETA Cryptographic Seal</span>
                  <code className="text-[11px] break-all">{selectedApp.leaseSignatureBlock}</code>
                </div>
              )}

              {actionError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  {actionError}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
