import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Building2, LogOut, ShieldCheck, ArrowRight } from 'lucide-react';
import { AuditLedgerView } from './components/AuditLedgerView';
import { ComplianceRagView } from './components/ComplianceRagView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeasingAgentView } from './components/LeasingAgentView';
import { NewApplicationModal } from './components/NewApplicationModal';
import { OverviewView } from './components/OverviewView';
import { ScreeningQueueView } from './components/ScreeningQueueView';
import { DEFAULT_PROPERTIES } from './data/defaultGovernanceData';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  appendEvaluationAuditLog,
  createLeasingApplication,
  createScheduledTour,
  ensureTenantProvisioned,
  executeApplicantLease,
  recordHumanSignOff,
  saveConversationRecord,
  subscribeTenantWorkspace,
  updateRagStores,
  updateTenantTspAndTier,
  updateTourStatus,
} from './services/leasingFirestore';
import type {
  EvaluationAuditLog,
  LeasingApplication,
  LeasingModuleConfig,
  PropertyListing,
  ProspectConversation,
  ScheduledTour,
  TenantOrganization,
} from './types/leasing';

type NavTab = 'overview' | 'agent' | 'screening' | 'compliance' | 'audit';

function WorkspaceApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tenant, setTenant] = useState<TenantOrganization | null>(null);
  const [moduleConfig, setModuleConfig] = useState<LeasingModuleConfig | null>(null);
  const [applications, setApplications] = useState<LeasingApplication[]>([]);
  const [tours, setTours] = useState<ScheduledTour[]>([]);
  const [conversations, setConversations] = useState<ProspectConversation[]>([]);
  const [auditLogs, setAuditLogs] = useState<EvaluationAuditLog[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [workspaceMode, setWorkspaceMode] = useState<'STAFF' | 'APPLICANT'>('STAFF');
  const [activeProperty, setActiveProperty] = useState<PropertyListing>(DEFAULT_PROPERTIES[0]);
  const [showApplicationModal, setShowApplicationModal] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setTenant(null);
      setModuleConfig(null);
      setApplications([]);
      setTours([]);
      setConversations([]);
      setAuditLogs([]);
      return;
    }

    let cancelled = false;
    let unsubFirestore: (() => void) | null = null;

    setWorkspaceLoading(true);
    ensureTenantProvisioned(user)
      .then(({ tenant: provisionedTenant, moduleConfig: provisionedModule }) => {
        if (cancelled) return;
        setTenant(provisionedTenant);
        setModuleConfig(provisionedModule);
        unsubFirestore = subscribeTenantWorkspace(
          provisionedTenant.tenantId,
          provisionedTenant.ownerUid,
          {
            onTenant: (t) => setTenant(t),
            onModuleConfig: (m) => setModuleConfig(m),
            onApplications: (a) => setApplications(a),
            onTours: (t) => setTours(t),
            onConversations: (c) => setConversations(c),
            onAuditLogs: (l) => setAuditLogs(l),
          }
        );
        setWorkspaceLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setWorkspaceLoading(false);
          setAuthError(err instanceof Error ? err.message : 'Unable to initialize tenant workspace.');
        }
      });

    return () => {
      cancelled = true;
      if (unsubFirestore) unsubFirestore();
    };
  }, [user]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-500">Initializing Rollero OS workspace...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold font-display tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Davi AI Leasing
          </button>

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'agent', label: 'Leasing Agent' },
                { id: 'screening', label: 'Screening' },
                { id: 'compliance', label: 'Compliance' },
                { id: 'audit', label: 'Audit Trail' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setShowApplicationModal(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                New Application
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Unauthenticated Gate */}
      {!user ? (
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-slate-500">
                Davidson AI · Subsidiary of ROLLERO Assets LLC · Rollero OS Ecosystem
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 tracking-tight leading-tight">
                Autonomous Residential Leasing &amp; Compliant Tenant Screening
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Connect your Google account to enter your multi-tenant Rollero OS workspace with Fair Housing Bias Pre-Filters, isolated RAG knowledge stores, volatile-memory SSN masking, and immutable ESIGN audit trails.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Continue with Google
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-500">
                  Governance Framework v2.4.0 · NIST SP 800-53 &amp; FCRA Compliant
                </span>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 max-w-lg">
                  {authError}
                </div>
              )}

              <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200">
                <div>
                  <p className="text-xs text-slate-500">A-la-Carte Add-On</p>
                  <p className="text-lg font-semibold font-mono text-slate-900 tabular-nums mt-1">
                    $0.50 PUPM
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Screening Execution</p>
                  <p className="text-lg font-semibold font-mono text-slate-900 tabular-nums mt-1">
                    $15 – $25
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Audit Non-Repudiation</p>
                  <p className="text-lg font-semibold font-mono text-slate-900 tabular-nums mt-1">
                    SHA-256
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <img
                src={DEFAULT_PROPERTIES[2].imageUrl}
                alt="Aurora Terraces flagship residential asset"
                referrerPolicy="no-referrer"
                className="w-full h-72 lg:h-full object-cover"
              />
            </div>
          </div>
        </main>
      ) : !tenant || !moduleConfig ? (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-12">
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              {workspaceLoading ? 'Provisioning multi-tenant Firestore partition...' : 'Loading workspace...'}
            </p>
            {authError && <p className="text-xs text-red-700 mt-2">{authError}</p>}
          </div>
        </main>
      ) : (
        <div className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 flex flex-col lg:flex-row gap-6">
          {/* Workspace Sidebar */}
          <aside className="lg:w-64 shrink-0 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Building2 className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="truncate font-medium text-slate-900">{tenant.name}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                /tenants/{tenant.tenantId}
              </div>

              {/* Workspace Perspective Switch */}
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">Active Perspective</p>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('STAFF')}
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      workspaceMode === 'STAFF'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Staff Console
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('APPLICANT')}
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      workspaceMode === 'APPLICANT'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Applicant
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile Tab Navigation */}
            <div className="flex md:hidden items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'agent', label: 'Agent' },
                  { id: 'screening', label: 'Screening' },
                  { id: 'compliance', label: 'Compliance' },
                  { id: 'audit', label: 'Audit' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                    activeTab === item.id ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-medium text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Governance Guardrails</span>
              </div>
              <div className="space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>Framework</span>
                  <span className="font-mono text-slate-900">v{moduleConfig.governanceVersion}</span>
                </div>
                <div className="flex justify-between">
                  <span>TSP Credit Min</span>
                  <span className="font-mono text-slate-900 tabular-nums">{tenant.tspMinCreditScore}</span>
                </div>
                <div className="flex justify-between">
                  <span>Income Ratio</span>
                  <span className="font-mono text-slate-900 tabular-nums">{tenant.tspMinIncomeRatio.toFixed(1)}x</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'Authorized User'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void signOutUser()}
                title="Sign out"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </aside>

          {/* Main Workspace Viewport */}
          <main className="flex-1 min-w-0 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">
                  Rollero OS / Davi AI Portfolio Manager /{' '}
                  {activeTab === 'overview'
                    ? 'Portfolio Overview'
                    : activeTab === 'agent'
                    ? 'Autonomous Leasing Agent'
                    : activeTab === 'screening'
                    ? 'Tenant Screening & Sign-Off'
                    : activeTab === 'compliance'
                    ? 'RAG & Compliance Engine'
                    : 'Cryptographic Audit Ledger'}
                </p>
                <h1 className="text-xl font-semibold font-display text-slate-900 mt-0.5">
                  {activeTab === 'overview'
                    ? 'Leasing & Portfolio Operations'
                    : activeTab === 'agent'
                    ? 'Davi AI Conversational Supervisor'
                    : activeTab === 'screening'
                    ? 'Objective Screening & Human Sign-Off Queue'
                    : activeTab === 'compliance'
                    ? 'Tenant Selection Plan & Isolated RAG Stores'
                    : 'ESIGN / UETA Immutable Audit Trail'}
                </h1>
              </div>
            </div>

            {activeTab === 'overview' && (
              <OverviewView
                tenant={tenant}
                applications={applications}
                tours={tours}
                loading={workspaceLoading}
                onStartLeasingChat={(prop) => {
                  setActiveProperty(prop);
                  setActiveTab('agent');
                }}
                onStartApplication={(prop) => {
                  setActiveProperty(prop);
                  setShowApplicationModal(true);
                }}
                onUpdateTourStatus={async (tourId, status) => {
                  await updateTourStatus(tenant.tenantId, tourId, status);
                }}
              />
            )}

            {activeTab === 'agent' && (
              <LeasingAgentView
                tenant={tenant}
                moduleConfig={moduleConfig}
                currentUserUid={user.uid}
                currentUserName={user.displayName || 'Prospective Resident'}
                currentUserEmail={user.email || 'prospect@rollero.local'}
                initialProperty={activeProperty}
                conversations={conversations}
                onSaveConversation={saveConversationRecord}
                onBookTour={createScheduledTour}
                onAppendAuditLog={appendEvaluationAuditLog}
              />
            )}

            {activeTab === 'screening' && (
              <ScreeningQueueView
                tenant={tenant}
                applications={applications}
                loading={workspaceLoading}
                workspaceMode={workspaceMode}
                currentUserUid={user.uid}
                currentUserEmail={user.email || 'manager@rollero.local'}
                onOpenNewApplication={() => setShowApplicationModal(true)}
                onHumanSignOff={recordHumanSignOff}
                onExecuteLease={executeApplicantLease}
                onAppendAuditLog={appendEvaluationAuditLog}
              />
            )}

            {activeTab === 'compliance' && (
              <ComplianceRagView
                tenant={tenant}
                moduleConfig={moduleConfig}
                onUpdateTenantTsp={(updates) => updateTenantTspAndTier(tenant.tenantId, updates)}
                onUpdateRagStores={(stores) => updateRagStores(tenant.tenantId, stores)}
              />
            )}

            {activeTab === 'audit' && (
              <AuditLedgerView logs={auditLogs} loading={workspaceLoading} />
            )}
          </main>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Davidson AI · ROLLERO Assets LLC · Davi AI Leasing &amp; Screening</span>
          <span>Governance Framework v2.4.0 · Federal FHA, FCRA &amp; ESIGN Compliant</span>
        </div>
      </footer>

      {showApplicationModal && user && tenant && (
        <NewApplicationModal
          tenant={tenant}
          initialProperty={activeProperty}
          currentUserUid={user.uid}
          currentUserName={user.displayName || 'Applicant'}
          currentUserEmail={user.email || 'applicant@rollero.local'}
          onClose={() => setShowApplicationModal(false)}
          onCreatedApplication={createLeasingApplication}
          onAppendAuditLog={appendEvaluationAuditLog}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
