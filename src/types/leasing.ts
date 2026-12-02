export type BillingTier = 'A_LA_CARTE' | 'FULL_ECOSYSTEM';

export type StaffRole = 'ADMIN' | 'LEASING_AGENT';

export type ApplicationStatus =
  | 'SUBMITTED'
  | 'SCREENED_PASS'
  | 'PENDING_HUMAN_REVIEW'
  | 'CONDITIONALLY_APPROVED'
  | 'APPROVED'
  | 'ADVERSE_ACTION_ISSUED'
  | 'LEASE_EXECUTED';

export type RecommendedOutcome = 'MATCH_PASSED' | 'CONDITIONAL' | 'DENIAL';

export type ActionType =
  | 'SCREENING_QUERY'
  | 'CRITERIA_MATCH_EVAL'
  | 'HUMAN_SIGNOFF'
  | 'ADVERSE_ACTION_ISSUED'
  | 'LEASE_EXECUTED'
  | 'FAIR_HOUSING_BLOCK';

export interface PropertyListing {
  propertyId: string;
  name: string;
  address: string;
  cityState: string;
  yearBuilt: number;
  totalUnits: number;
  availableUnits: number;
  baseRentMin: number;
  baseRentMax: number;
  rentStabilized: boolean;
  maxAnnualIncreasePct: number;
  depositCapMultiplier: number;
  leadPaintRequired: boolean;
  imageUrl: string;
  floorPlans: Array<{
    unitNumber: string;
    label: string;
    beds: number;
    baths: number;
    sqft: number;
    monthlyRent: number;
  }>;
  amenities: string[];
  tourSlots: string[];
}

export interface TenantOrganization {
  tenantId: string;
  name: string;
  ownerUid: string;
  billingTier: BillingTier;
  unitCount: number;
  tspMinCreditScore: number;
  tspMinIncomeRatio: number;
  tspMaxEvictions: number;
  allowGuarantor: boolean;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeasingModuleConfig {
  tenantId: string;
  tenantOwnerUid: string;
  moduleScope: 'davi_leasing';
  governanceVersion: string;
  ragToursJson: string;
  ragScreeningJson: string;
  ragLeaseJson: string;
  ragSupervisorJson: string;
  updatedAt?: unknown;
}

export interface ChatTurn {
  id: string;
  sender: 'PROSPECT' | 'DAVI_AI';
  text: string;
  timestampIso: string;
  ragStoreUsed?: string;
  guardrailTriggered?: boolean;
}

export interface ProspectConversation {
  conversationId: string;
  tenantId: string;
  tenantOwnerUid: string;
  applicantUid: string;
  prospectName: string;
  propertyId: string;
  channel: 'WEB_PORTAL' | 'SMS' | 'EMAIL' | 'VOICE';
  guardrailTriggered: boolean;
  lastMessageSummary: string;
  ragStoreUsed: string;
  messages: ChatTurn[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduledTour {
  tourId: string;
  tenantId: string;
  tenantOwnerUid: string;
  applicantUid: string;
  prospectName: string;
  prospectEmail: string;
  propertyId: string;
  propertyName: string;
  unitType: string;
  scheduledSlot: string;
  tourType: 'SELF_GUIDED' | 'AGENT_LED' | 'VIRTUAL_3D';
  status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeasingApplication {
  applicationId: string;
  tenantId: string;
  tenantOwnerUid: string;
  applicantUid: string;
  applicantName: string;
  applicantEmail: string;
  propertyId: string;
  propertyName: string;
  unitNumber: string;
  monthlyRent: number;
  securityDeposit: number;
  propertyYearBuilt: number;
  maskedSsn: string;
  idProvider: 'PERSONA' | 'ID_ME';
  idVerificationStatus: 'VERIFIED_HSM' | 'PENDING';
  documentSha256: string;
  monthlyGrossIncome: number;
  creditScore: number;
  evictionCount: number;
  objectiveScore: number;
  recommendedOutcome: RecommendedOutcome;
  status: ApplicationStatus;
  humanReviewerUid?: string;
  humanReviewerEmail?: string;
  humanSignOffNote?: string;
  adverseActionNoticeText?: string;
  leadPaintAcknowledged: boolean;
  leaseSignatureBlock?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationAuditLog {
  eventId: string;
  tenantId: string;
  tenantOwnerUid: string;
  applicantUid: string;
  applicationId?: string;
  actionType: ActionType;
  timestampIso: string;
  ipAddress: string;
  payloadHash: string;
  signatureBlock: string;
  summary: string;
  createdAt?: unknown;
}
