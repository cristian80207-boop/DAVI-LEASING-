import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_RAG_LEASE,
  DEFAULT_RAG_SCREENING,
  DEFAULT_RAG_SUPERVISOR,
  DEFAULT_RAG_TOURS,
} from '../data/defaultGovernanceData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  ApplicationStatus,
  BillingTier,
  EvaluationAuditLog,
  LeasingApplication,
  LeasingModuleConfig,
  ProspectConversation,
  ScheduledTour,
  TenantOrganization,
} from '../types/leasing';

export function deriveTenantIdForUser(user: User): string {
  if (user.email === 'crisis80215@gmail.com') {
    return 'rollero-portfolio-hq';
  }
  const cleanUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  return `rollero-${cleanUid}`;
}

function clampString(value: string, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

export async function ensureTenantProvisioned(user: User): Promise<{
  tenant: TenantOrganization;
  moduleConfig: LeasingModuleConfig;
}> {
  const tenantId = deriveTenantIdForUser(user);
  const tenantPath = `tenants/${tenantId}`;
  const tenantRef = doc(db, 'tenants', tenantId);

  let tenantSnap;
  try {
    tenantSnap = await getDoc(tenantRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, tenantPath);
  }

  let tenantData: TenantOrganization;

  if (!tenantSnap.exists()) {
    const newTenant: TenantOrganization = {
      tenantId,
      name: user.email === 'crisis80215@gmail.com' ? 'ROLLERO Assets LLC — Flagship Portfolio' : `${user.displayName || 'Portfolio'} Organization`,
      ownerUid: user.uid,
      billingTier: 'FULL_ECOSYSTEM',
      unitCount: 402,
      tspMinCreditScore: 660,
      tspMinIncomeRatio: 3.0,
      tspMaxEvictions: 0,
      allowGuarantor: true,
      staffUids: [user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(tenantRef, newTenant);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, tenantPath);
    }

    const memberPath = `tenants/${tenantId}/members/${user.uid}`;
    try {
      await setDoc(doc(db, 'tenants', tenantId, 'members', user.uid), {
        uid: user.uid,
        email: clampString(user.email || 'staff@rollero.local', 254),
        displayName: clampString(user.displayName || 'Portfolio Manager', 120),
        role: 'ADMIN',
        addedBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, memberPath);
    }

    tenantData = newTenant;
  } else {
    tenantData = tenantSnap.data() as TenantOrganization;
  }

  const modulePath = `tenants/${tenantId}/davi_ai_modules/leasing`;
  const moduleRef = doc(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing');
  let moduleSnap;
  try {
    moduleSnap = await getDoc(moduleRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, modulePath);
  }

  let moduleData: LeasingModuleConfig;
  if (!moduleSnap.exists()) {
    const newModuleConfig: LeasingModuleConfig = {
      tenantId,
      tenantOwnerUid: tenantData.ownerUid,
      moduleScope: 'davi_leasing',
      governanceVersion: '2.4.0',
      ragToursJson: JSON.stringify(DEFAULT_RAG_TOURS, null, 2),
      ragScreeningJson: JSON.stringify(DEFAULT_RAG_SCREENING, null, 2),
      ragLeaseJson: JSON.stringify(DEFAULT_RAG_LEASE, null, 2),
      ragSupervisorJson: JSON.stringify(DEFAULT_RAG_SUPERVISOR, null, 2),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(moduleRef, newModuleConfig);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, modulePath);
    }
    moduleData = newModuleConfig;
  } else {
    moduleData = moduleSnap.data() as LeasingModuleConfig;
  }

  return { tenant: tenantData, moduleConfig: moduleData };
}

export function subscribeTenantWorkspace(
  tenantId: string,
  tenantOwnerUid: string,
  callbacks: {
    onTenant: (tenant: TenantOrganization) => void;
    onModuleConfig: (config: LeasingModuleConfig) => void;
    onApplications: (apps: LeasingApplication[]) => void;
    onTours: (tours: ScheduledTour[]) => void;
    onConversations: (convs: ProspectConversation[]) => void;
    onAuditLogs: (logs: EvaluationAuditLog[]) => void;
  }
): () => void {
  const unsubTenant = onSnapshot(
    doc(db, 'tenants', tenantId),
    (snap) => {
      if (snap.exists()) {
        callbacks.onTenant(snap.data() as TenantOrganization);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}`)
  );

  const unsubModule = onSnapshot(
    doc(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing'),
    (snap) => {
      if (snap.exists()) {
        callbacks.onModuleConfig(snap.data() as LeasingModuleConfig);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}/davi_ai_modules/leasing`)
  );

  const appsPath = `tenants/${tenantId}/davi_ai_modules/leasing/applications`;
  const appsQuery = query(
    collection(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing', 'applications'),
    where('tenantOwnerUid', '==', tenantOwnerUid),
    orderBy('createdAt', 'desc')
  );
  const unsubApps = onSnapshot(
    appsQuery,
    (snap) => {
      callbacks.onApplications(snap.docs.map((d) => d.data() as LeasingApplication));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, appsPath)
  );

  const toursPath = `tenants/${tenantId}/davi_ai_modules/leasing/scheduled_tours`;
  const toursQuery = query(
    collection(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing', 'scheduled_tours'),
    where('tenantOwnerUid', '==', tenantOwnerUid),
    orderBy('createdAt', 'desc')
  );
  const unsubTours = onSnapshot(
    toursQuery,
    (snap) => {
      callbacks.onTours(snap.docs.map((d) => d.data() as ScheduledTour));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, toursPath)
  );

  const convsPath = `tenants/${tenantId}/davi_ai_modules/leasing/prospect_conversations`;
  const convsQuery = query(
    collection(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing', 'prospect_conversations'),
    where('tenantOwnerUid', '==', tenantOwnerUid),
    orderBy('updatedAt', 'desc')
  );
  const unsubConvs = onSnapshot(
    convsQuery,
    (snap) => {
      callbacks.onConversations(snap.docs.map((d) => d.data() as ProspectConversation));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, convsPath)
  );

  const logsPath = `tenants/${tenantId}/davi_ai_modules/leasing/evaluation_logs`;
  const logsQuery = query(
    collection(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing', 'evaluation_logs'),
    where('tenantOwnerUid', '==', tenantOwnerUid),
    orderBy('createdAt', 'desc')
  );
  const unsubLogs = onSnapshot(
    logsQuery,
    (snap) => {
      callbacks.onAuditLogs(snap.docs.map((d) => d.data() as EvaluationAuditLog));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, logsPath)
  );

  return () => {
    unsubTenant();
    unsubModule();
    unsubApps();
    unsubTours();
    unsubConvs();
    unsubLogs();
  };
}

export async function updateTenantTspAndTier(
  tenantId: string,
  updates: {
    billingTier: BillingTier;
    unitCount: number;
    tspMinCreditScore: number;
    tspMinIncomeRatio: number;
    tspMaxEvictions: number;
    allowGuarantor: boolean;
  }
) {
  const path = `tenants/${tenantId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId), {
      billingTier: updates.billingTier,
      unitCount: Math.max(1, Math.min(500000, Math.round(updates.unitCount))),
      tspMinCreditScore: Math.max(300, Math.min(850, Math.round(updates.tspMinCreditScore))),
      tspMinIncomeRatio: Math.max(1, Math.min(10, Number(updates.tspMinIncomeRatio))),
      tspMaxEvictions: Math.max(0, Math.min(10, Math.round(updates.tspMaxEvictions))),
      allowGuarantor: Boolean(updates.allowGuarantor),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateRagStores(
  tenantId: string,
  stores: {
    ragToursJson: string;
    ragScreeningJson: string;
    ragLeaseJson: string;
    ragSupervisorJson: string;
  }
) {
  const path = `tenants/${tenantId}/davi_ai_modules/leasing`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing'), {
      ragToursJson: clampString(stores.ragToursJson, 50000),
      ragScreeningJson: clampString(stores.ragScreeningJson, 50000),
      ragLeaseJson: clampString(stores.ragLeaseJson, 50000),
      ragSupervisorJson: clampString(stores.ragSupervisorJson, 50000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveConversationRecord(conv: Omit<ProspectConversation, 'createdAt' | 'updatedAt'>, isNew: boolean) {
  const path = `tenants/${conv.tenantId}/davi_ai_modules/leasing/prospect_conversations/${conv.conversationId}`;
  const ref = doc(db, 'tenants', conv.tenantId, 'davi_ai_modules', 'leasing', 'prospect_conversations', conv.conversationId);
  try {
    if (isNew) {
      await setDoc(ref, {
        ...conv,
        lastMessageSummary: clampString(conv.lastMessageSummary, 1000) || 'Inquiry started',
        messages: conv.messages.slice(-50),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        guardrailTriggered: conv.guardrailTriggered,
        lastMessageSummary: clampString(conv.lastMessageSummary, 1000) || 'Updated',
        ragStoreUsed: clampString(conv.ragStoreUsed, 128),
        messages: conv.messages.slice(-50),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function createScheduledTour(tour: Omit<ScheduledTour, 'createdAt' | 'updatedAt'>) {
  const path = `tenants/${tour.tenantId}/davi_ai_modules/leasing/scheduled_tours/${tour.tourId}`;
  try {
    await setDoc(doc(db, 'tenants', tour.tenantId, 'davi_ai_modules', 'leasing', 'scheduled_tours', tour.tourId), {
      ...tour,
      prospectName: clampString(tour.prospectName, 120),
      prospectEmail: clampString(tour.prospectEmail, 254),
      propertyName: clampString(tour.propertyName, 140),
      unitType: clampString(tour.unitType, 80),
      scheduledSlot: clampString(tour.scheduledSlot, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTourStatus(
  tenantId: string,
  tourId: string,
  status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED'
) {
  const path = `tenants/${tenantId}/davi_ai_modules/leasing/scheduled_tours/${tourId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'davi_ai_modules', 'leasing', 'scheduled_tours', tourId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createLeasingApplication(app: Omit<LeasingApplication, 'createdAt' | 'updatedAt'>) {
  const path = `tenants/${app.tenantId}/davi_ai_modules/leasing/applications/${app.applicationId}`;
  try {
    await setDoc(doc(db, 'tenants', app.tenantId, 'davi_ai_modules', 'leasing', 'applications', app.applicationId), {
      ...app,
      applicantName: clampString(app.applicantName, 120),
      applicantEmail: clampString(app.applicantEmail, 254),
      propertyName: clampString(app.propertyName, 140),
      unitNumber: clampString(app.unitNumber, 32),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordHumanSignOff(params: {
  tenantId: string;
  applicationId: string;
  status: ApplicationStatus;
  humanReviewerUid: string;
  humanReviewerEmail: string;
  humanSignOffNote: string;
  adverseActionNoticeText?: string;
}) {
  const path = `tenants/${params.tenantId}/davi_ai_modules/leasing/applications/${params.applicationId}`;
  try {
    const payload: Record<string, unknown> = {
      status: params.status,
      humanReviewerUid: clampString(params.humanReviewerUid, 128),
      humanReviewerEmail: clampString(params.humanReviewerEmail, 254),
      humanSignOffNote: clampString(params.humanSignOffNote, 1000),
      updatedAt: serverTimestamp(),
    };
    if (params.adverseActionNoticeText !== undefined) {
      payload.adverseActionNoticeText = clampString(params.adverseActionNoticeText, 8000);
    }
    await updateDoc(
      doc(db, 'tenants', params.tenantId, 'davi_ai_modules', 'leasing', 'applications', params.applicationId),
      payload
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function executeApplicantLease(params: {
  tenantId: string;
  applicationId: string;
  leadPaintAcknowledged: boolean;
  leaseSignatureBlock: string;
}) {
  const path = `tenants/${params.tenantId}/davi_ai_modules/leasing/applications/${params.applicationId}`;
  try {
    await updateDoc(
      doc(db, 'tenants', params.tenantId, 'davi_ai_modules', 'leasing', 'applications', params.applicationId),
      {
        status: 'LEASE_EXECUTED',
        leadPaintAcknowledged: params.leadPaintAcknowledged,
        leaseSignatureBlock: clampString(params.leaseSignatureBlock, 512),
        updatedAt: serverTimestamp(),
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function appendEvaluationAuditLog(log: Omit<EvaluationAuditLog, 'createdAt'>) {
  const evalDocId = log.eventId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const path = `tenants/${log.tenantId}/davi_ai_modules/leasing/evaluation_logs/${evalDocId}`;
  try {
    await setDoc(doc(db, 'tenants', log.tenantId, 'davi_ai_modules', 'leasing', 'evaluation_logs', evalDocId), {
      ...log,
      summary: clampString(log.summary, 500),
      signatureBlock: clampString(log.signatureBlock, 512),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
