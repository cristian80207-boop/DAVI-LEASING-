import React, { useState } from 'react';
import { Save, Lock, Database, CheckCircle2 } from 'lucide-react';
import type { BillingTier, LeasingModuleConfig, TenantOrganization } from '../types/leasing';

interface ComplianceRagViewProps {
  tenant: TenantOrganization;
  moduleConfig: LeasingModuleConfig;
  onUpdateTenantTsp: (updates: {
    billingTier: BillingTier;
    unitCount: number;
    tspMinCreditScore: number;
    tspMinIncomeRatio: number;
    tspMaxEvictions: number;
    allowGuarantor: boolean;
  }) => Promise<void>;
  onUpdateRagStores: (stores: {
    ragToursJson: string;
    ragScreeningJson: string;
    ragLeaseJson: string;
    ragSupervisorJson: string;
  }) => Promise<void>;
}

type RagStoreKey = 'ragSupervisorJson' | 'ragToursJson' | 'ragScreeningJson' | 'ragLeaseJson';

const RAG_STORE_TABS: Array<{ key: RagStoreKey; label: string }> = [
  { key: 'ragSupervisorJson', label: 'davi_leasing_supervisor_rag.json' },
  { key: 'ragToursJson', label: 'rag_leasing_tours.json' },
  { key: 'ragScreeningJson', label: 'rag_tenant_screening.json' },
  { key: 'ragLeaseJson', label: 'rag_lease_agreements.json' },
];

export const ComplianceRagView: React.FC<ComplianceRagViewProps> = ({
  tenant,
  moduleConfig,
  onUpdateTenantTsp,
  onUpdateRagStores,
}) => {
  const [billingTier, setBillingTier] = useState<BillingTier>(tenant.billingTier);
  const [unitCount, setUnitCount] = useState(tenant.unitCount);
  const [minCredit, setMinCredit] = useState(tenant.tspMinCreditScore);
  const [minIncomeRatio, setMinIncomeRatio] = useState(tenant.tspMinIncomeRatio);
  const [maxEvictions, setMaxEvictions] = useState(tenant.tspMaxEvictions);
  const [allowGuarantor, setAllowGuarantor] = useState(tenant.allowGuarantor);
  const [savingTsp, setSavingTsp] = useState(false);
  const [tspSaved, setTspSaved] = useState(false);

  const [activeStore, setActiveStore] = useState<RagStoreKey>('ragSupervisorJson');
  const [ragDrafts, setRagDrafts] = useState<Record<RagStoreKey, string>>({
    ragSupervisorJson: moduleConfig.ragSupervisorJson,
    ragToursJson: moduleConfig.ragToursJson,
    ragScreeningJson: moduleConfig.ragScreeningJson,
    ragLeaseJson: moduleConfig.ragLeaseJson,
  });
  const [savingRag, setSavingRag] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragSaved, setRagSaved] = useState(false);

  const monthlyPupmEstimate = billingTier === 'A_LA_CARTE' ? unitCount * 0.5 : 0;

  const handleSaveTsp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTsp(true);
    setTspSaved(false);
    try {
      await onUpdateTenantTsp({
        billingTier,
        unitCount,
        tspMinCreditScore: minCredit,
        tspMinIncomeRatio: minIncomeRatio,
        tspMaxEvictions: maxEvictions,
        allowGuarantor,
      });
      setTspSaved(true);
    } finally {
      setSavingTsp(false);
    }
  };

  const handleSaveRag = async () => {
    setRagError(null);
    setRagSaved(false);
    try {
      JSON.parse(ragDrafts[activeStore]);
    } catch {
      setRagError(`Invalid JSON syntax in ${RAG_STORE_TABS.find((t) => t.key === activeStore)?.label}.`);
      return;
    }

    setSavingRag(true);
    try {
      await onUpdateRagStores(ragDrafts);
      setRagSaved(true);
    } finally {
      setSavingRag(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Commercial Structure & Tenant Selection Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveTsp}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold font-display text-slate-900">
                Uniform Tenant Selection Plan (TSP) &amp; Tier
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Federal Fair Housing Act rule: identical objective thresholds apply uniformly to every applicant. Individual custom overrides are blocked.
              </p>
            </div>
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Commercial Provisioning Tier
              </label>
              <select
                value={billingTier}
                onChange={(e) => setBillingTier(e.target.value as BillingTier)}
                className="w-full text-sm bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              >
                <option value="A_LA_CARTE">A-la-Carte Add-On ($0.50 PUPM)</option>
                <option value="FULL_ECOSYSTEM">Full Ecosystem Tier (Enterprise SLA)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Active Portfolio Units
              </label>
              <input
                type="number"
                min={1}
                max={500000}
                value={unitCount}
                onChange={(e) => setUnitCount(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Minimum Credit Score (FICO)
              </label>
              <input
                type="number"
                min={300}
                max={850}
                value={minCredit}
                onChange={(e) => setMinCredit(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Income-to-Rent Ratio Threshold
              </label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={10}
                value={minIncomeRatio}
                onChange={(e) => setMinIncomeRatio(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Maximum Prior Evictions
              </label>
              <input
                type="number"
                min={0}
                max={10}
                value={maxEvictions}
                onChange={(e) => setMaxEvictions(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowGuarantor}
                  onChange={(e) => setAllowGuarantor(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Allow Qualified Guarantor Conditional Path
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              {billingTier === 'A_LA_CARTE' ? (
                <span>
                  Estimated Platform Fee: <span className="font-mono font-semibold text-slate-900">${monthlyPupmEstimate.toFixed(2)}/mo</span> + $15–$25 per screening check
                </span>
              ) : (
                <span>Bundled inside Rollero OS Enterprise SLA (unlimited screening &amp; renewal ML)</span>
              )}
            </div>
            <button
              type="submit"
              disabled={savingTsp}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {savingTsp ? 'Saving...' : 'Save Criteria'}
            </button>
          </div>

          {tspSaved && (
            <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Published Tenant Selection Plan updated in Firestore.
            </p>
          )}
        </form>

        {/* IP Ring-Fencing & Commercial Entitlement Matrix */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold font-display text-slate-900">
            IP Ring-Fencing &amp; Governance Standard
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Operated by Davidson AI under ROLLERO Assets LLC Governance Framework v{moduleConfig.governanceVersion}. Tenant records are partitioned at the root document boundary.
          </p>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-500">Firestore Root Partition</span>
              <span className="font-mono text-slate-900 text-right">/tenants/{tenant.tenantId}</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-500">Embedding &amp; Isolation</span>
              <span className="font-mono text-slate-900 text-right">3072-dim Cosine · $and pre-filter</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-500">SSN &amp; PII Lifecycle</span>
              <span className="text-slate-900 text-right">Volatile transit mask · 90-day artifact purge</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-500">IP Kernel Protection</span>
              <span className="text-slate-900 text-right">Non-exportable conversion &amp; pricing ML</span>
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Dynamic RAG Knowledge Stores */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-700 shrink-0" />
            <div>
              <h2 className="text-base font-semibold font-display text-slate-900">
                Tenant-Isolated Dynamic RAG Knowledge Stores
              </h2>
              <p className="text-xs text-slate-500">
                Indexed strictly with tenant_id={tenant.tenantId} and module_scope=davi_leasing.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {RAG_STORE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveStore(tab.key);
                  setRagError(null);
                  setRagSaved(false);
                }}
                className={`px-3 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeStore === tab.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 space-y-4">
          <textarea
            rows={14}
            value={ragDrafts[activeStore]}
            onChange={(e) =>
              setRagDrafts((prev) => ({
                ...prev,
                [activeStore]: e.target.value,
              }))
            }
            className="w-full font-mono text-xs leading-relaxed bg-slate-900 text-slate-100 rounded-lg p-4 border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <div className="flex items-center justify-between gap-4">
            <div className="text-xs">
              {ragError && <span className="text-red-700 font-medium">{ragError}</span>}
              {ragSaved && (
                <span className="text-emerald-700 font-medium">
                  RAG knowledge store synced to /tenants/{tenant.tenantId}/davi_ai_modules/leasing.
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={savingRag}
              onClick={handleSaveRag}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {savingRag ? 'Syncing...' : 'Sync Knowledge Store'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
