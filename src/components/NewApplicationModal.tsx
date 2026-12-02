import React, { useState } from 'react';
import { X, Shield } from 'lucide-react';
import { DEFAULT_PROPERTIES } from '../data/defaultGovernanceData';
import type {
  EvaluationAuditLog,
  LeasingApplication,
  PropertyListing,
  TenantOrganization,
} from '../types/leasing';

interface NewApplicationModalProps {
  tenant: TenantOrganization;
  initialProperty: PropertyListing;
  currentUserUid: string;
  currentUserName: string;
  currentUserEmail: string;
  onClose: () => void;
  onCreatedApplication: (app: Omit<LeasingApplication, 'createdAt' | 'updatedAt'>) => Promise<void>;
  onAppendAuditLog: (log: Omit<EvaluationAuditLog, 'createdAt'>) => Promise<void>;
}

export const NewApplicationModal: React.FC<NewApplicationModalProps> = ({
  tenant,
  initialProperty,
  currentUserUid,
  currentUserName,
  currentUserEmail,
  onClose,
  onCreatedApplication,
  onAppendAuditLog,
}) => {
  const [propertyId, setPropertyId] = useState(initialProperty.propertyId);
  const selectedProperty =
    DEFAULT_PROPERTIES.find((p) => p.propertyId === propertyId) || DEFAULT_PROPERTIES[0];

  const [unitNumber, setUnitNumber] = useState(selectedProperty.floorPlans[0]?.unitNumber || '204B');
  const selectedFloorPlan =
    selectedProperty.floorPlans.find((f) => f.unitNumber === unitNumber) || selectedProperty.floorPlans[0];

  const [applicantName, setApplicantName] = useState(currentUserName || 'Jordan Vance');
  const [applicantEmail, setApplicantEmail] = useState(currentUserEmail || 'applicant@rollero.local');
  const [rawSsn, setRawSsn] = useState('000-42-8814');
  const [idProvider, setIdProvider] = useState<'PERSONA' | 'ID_ME'>('PERSONA');
  const [monthlyGrossIncome, setMonthlyGrossIncome] = useState(7400);
  const [creditScore, setCreditScore] = useState(715);
  const [evictionCount, setEvictionCount] = useState(0);
  const [securityDeposit, setSecurityDeposit] = useState(
    Math.round((selectedFloorPlan?.monthlyRent || 1850) * selectedProperty.depositCapMultiplier)
  );
  const [documentMetaText, setDocumentMetaText] = useState('W2_2025_Verified_Payroll.pdf');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyPreset = (preset: 'PASS' | 'CONDITIONAL' | 'DENIAL') => {
    const rent = selectedFloorPlan?.monthlyRent || 1850;
    if (preset === 'PASS') {
      setMonthlyGrossIncome(Math.round(rent * 3.8));
      setCreditScore(742);
      setEvictionCount(0);
    } else if (preset === 'CONDITIONAL') {
      setMonthlyGrossIncome(Math.round(rent * 2.6));
      setCreditScore(645);
      setEvictionCount(0);
    } else {
      setMonthlyGrossIncome(Math.round(rent * 1.9));
      setCreditScore(555);
      setEvictionCount(1);
    }
  };

  const handlePropertyChange = (nextPropId: string) => {
    setPropertyId(nextPropId);
    const nextProp = DEFAULT_PROPERTIES.find((p) => p.propertyId === nextPropId) || DEFAULT_PROPERTIES[0];
    const nextPlan = nextProp.floorPlans[0];
    setUnitNumber(nextPlan.unitNumber);
    setSecurityDeposit(Math.round(nextPlan.monthlyRent * nextProp.depositCapMultiplier));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const monthlyRent = selectedFloorPlan?.monthlyRent || 1850;
      const evalResp = await fetch('/api/screening/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: tenant.tenantId,
          applicantUid: currentUserUid,
          applicantName,
          propertyName: selectedProperty.name,
          propertyYearBuilt: selectedProperty.yearBuilt,
          monthlyRent,
          securityDeposit,
          depositCapMultiplier: selectedProperty.depositCapMultiplier,
          rawSsn,
          documentMetaText,
          monthlyGrossIncome,
          creditScore,
          evictionCount,
          tspRules: {
            tspMinCreditScore: tenant.tspMinCreditScore,
            tspMinIncomeRatio: tenant.tspMinIncomeRatio,
            tspMaxEvictions: tenant.tspMaxEvictions,
          },
        }),
      });

      const evalData = await evalResp.json();
      if (!evalResp.ok) {
        throw new Error(evalData.error || 'Screening evaluation failed.');
      }

      if (!evalData.municipalCompliance?.depositCapCompliant) {
        throw new Error(
          `Security deposit ($${securityDeposit}) exceeds local statutory cap of $${evalData.municipalCompliance.maxAllowedDeposit} (${selectedProperty.depositCapMultiplier}x rent).`
        );
      }

      const applicationId = `app-${Date.now()}`;
      await onCreatedApplication({
        applicationId,
        tenantId: tenant.tenantId,
        tenantOwnerUid: tenant.ownerUid,
        applicantUid: currentUserUid,
        applicantName: applicantName.trim(),
        applicantEmail: applicantEmail.trim(),
        propertyId: selectedProperty.propertyId,
        propertyName: selectedProperty.name,
        unitNumber,
        monthlyRent,
        securityDeposit,
        propertyYearBuilt: selectedProperty.yearBuilt,
        maskedSsn: evalData.maskedSsn,
        idProvider,
        idVerificationStatus: 'VERIFIED_HSM',
        documentSha256: evalData.documentSha256,
        monthlyGrossIncome: Number(monthlyGrossIncome),
        creditScore: Number(creditScore),
        evictionCount: Number(evictionCount),
        objectiveScore: evalData.objectiveScore,
        recommendedOutcome: evalData.recommendedOutcome,
        status: evalData.initialStatus,
        leadPaintAcknowledged: !selectedProperty.leadPaintRequired,
      });

      if (evalData.auditEnvelope) {
        await onAppendAuditLog({
          eventId: evalData.auditEnvelope.eventId,
          tenantId: tenant.tenantId,
          tenantOwnerUid: tenant.ownerUid,
          applicantUid: currentUserUid,
          applicationId,
          actionType: 'CRITERIA_MATCH_EVAL',
          timestampIso: evalData.auditEnvelope.timestampIso,
          ipAddress: evalData.auditEnvelope.ipAddress,
          payloadHash: evalData.auditEnvelope.payloadHash,
          signatureBlock: evalData.auditEnvelope.signatureBlock,
          summary: `Objective score ${evalData.objectiveScore}% (${evalData.recommendedOutcome}) computed with SSN masked (${evalData.maskedSsn})`,
        });
      }

      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold font-display text-slate-900">
              Submit Tenant Screening Application
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Raw SSN is held in volatile server memory only, masked to XXX-XX-1234 prior to Firestore write.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Quick Test Scenario Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-md">
            <span className="text-xs font-medium text-slate-600">Load Screening Profile:</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyPreset('PASS')}
                className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
              >
                Match Passed
              </button>
              <button
                type="button"
                onClick={() => applyPreset('CONDITIONAL')}
                className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100"
              >
                Conditional (Human Review)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('DENIAL')}
                className="px-2.5 py-1 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded hover:bg-red-100"
              >
                Denial (FCRA Pipeline)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Applicant Legal Name</label>
              <input
                required
                type="text"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                className="w-full text-sm bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Applicant Email</label>
              <input
                required
                type="email"
                value={applicantEmail}
                onChange={(e) => setApplicantEmail(e.target.value)}
                className="w-full text-sm bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Property</label>
              <select
                value={propertyId}
                onChange={(e) => handlePropertyChange(e.target.value)}
                className="w-full text-sm bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {DEFAULT_PROPERTIES.map((prop) => (
                  <option key={prop.propertyId} value={prop.propertyId}>
                    {prop.name} (Built {prop.yearBuilt})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit &amp; Rent</label>
              <select
                value={unitNumber}
                onChange={(e) => {
                  setUnitNumber(e.target.value);
                  const fp = selectedProperty.floorPlans.find((f) => f.unitNumber === e.target.value);
                  if (fp) {
                    setSecurityDeposit(Math.round(fp.monthlyRent * selectedProperty.depositCapMultiplier));
                  }
                }}
                className="w-full text-sm bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {selectedProperty.floorPlans.map((fp) => (
                  <option key={fp.unitNumber} value={fp.unitNumber}>
                    Unit {fp.unitNumber} — ${fp.monthlyRent}/mo ({fp.label})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SSN (Volatile Transit Only — Masked Instantly)
              </label>
              <input
                required
                type="text"
                value={rawSsn}
                onChange={(e) => setRawSsn(e.target.value)}
                placeholder="XXX-XX-XXXX"
                className="w-full text-sm font-mono bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HSM Identity Provider
              </label>
              <select
                value={idProvider}
                onChange={(e) => setIdProvider(e.target.value as 'PERSONA' | 'ID_ME')}
                className="w-full text-sm bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="PERSONA">Persona HSM Enclave</option>
                <option value="ID_ME">ID.me Verified Enclave</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Gross Income ($)</label>
              <input
                required
                type="number"
                min={0}
                value={monthlyGrossIncome}
                onChange={(e) => setMonthlyGrossIncome(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Credit Score (300–850)</label>
              <input
                required
                type="number"
                min={300}
                max={850}
                value={creditScore}
                onChange={(e) => setCreditScore(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prior Eviction Filings</label>
              <input
                required
                type="number"
                min={0}
                max={20}
                value={evictionCount}
                onChange={(e) => setEvictionCount(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Security Deposit ($) · Max {selectedProperty.depositCapMultiplier}x
              </label>
              <input
                required
                type="number"
                min={0}
                value={securityDeposit}
                onChange={(e) => setSecurityDeposit(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Income Artifact Reference (Hashed with SHA-256 on Ingress)
            </label>
            <input
              required
              type="text"
              value={documentMetaText}
              onChange={(e) => setDocumentMetaText(e.target.value)}
              className="w-full text-xs font-mono bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Shield className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>FHA Uniform TSP · NIST SP 800-53</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                {submitting ? 'Masking & Evaluating...' : 'Run Screening Engine'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
