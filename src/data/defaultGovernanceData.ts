import type { PropertyListing } from '../types/leasing';

export const DEFAULT_PROPERTIES: PropertyListing[] = [
  {
    propertyId: 'orchard-court-1968',
    name: 'Orchard Court Residences',
    address: '412 Hawthorne Ave',
    cityState: 'Portland, OR',
    yearBuilt: 1968,
    totalUnits: 64,
    availableUnits: 4,
    baseRentMin: 1850,
    baseRentMax: 2450,
    rentStabilized: true,
    maxAnnualIncreasePct: 7.0,
    depositCapMultiplier: 1.0,
    leadPaintRequired: true,
    imageUrl: '/src/assets/images/property_hawthorne_midcentury_1796244541589.jpg',
    floorPlans: [
      { unitNumber: '204B', label: '1 Bed / 1 Bath Courtyard', beds: 1, baths: 1, sqft: 710, monthlyRent: 1850 },
      { unitNumber: '311A', label: '2 Bed / 1.5 Bath Corner', beds: 2, baths: 1.5, sqft: 980, monthlyRent: 2450 },
    ],
    amenities: ['Landscaped courtyard', 'Bike storage', 'EV Level-2 chargers', 'On-site laundry lounge'],
    tourSlots: ['Tomorrow 10:00 AM', 'Tomorrow 2:30 PM', 'Thursday 11:15 AM', 'Friday 4:00 PM'],
  },
  {
    propertyId: 'meridian-lofts-2019',
    name: 'The Meridian Lofts',
    address: '890 W Fulton Market',
    cityState: 'Chicago, IL',
    yearBuilt: 2019,
    totalUnits: 128,
    availableUnits: 7,
    baseRentMin: 2350,
    baseRentMax: 3400,
    rentStabilized: false,
    maxAnnualIncreasePct: 12.0,
    depositCapMultiplier: 1.5,
    leadPaintRequired: false,
    imageUrl: '/src/assets/images/property_meridian_lofts_1796244541728.jpg',
    floorPlans: [
      { unitNumber: '508', label: 'Studio Loft', beds: 0, baths: 1, sqft: 585, monthlyRent: 2350 },
      { unitNumber: '714', label: '2 Bed / 2 Bath Terrace', beds: 2, baths: 2, sqft: 1140, monthlyRent: 3400 },
    ],
    amenities: ['Rooftop coworking conservatory', 'Smart lock self-guided entry', 'Fitness studio', 'Package lockers'],
    tourSlots: ['Today 4:30 PM', 'Tomorrow 9:30 AM', 'Thursday 1:00 PM', 'Saturday 11:00 AM'],
  },
  {
    propertyId: 'aurora-terraces-2023',
    name: 'Aurora Terraces',
    address: '150 Waterfront Esplanade',
    cityState: 'Seattle, WA',
    yearBuilt: 2023,
    totalUnits: 210,
    availableUnits: 9,
    baseRentMin: 2790,
    baseRentMax: 4250,
    rentStabilized: true,
    maxAnnualIncreasePct: 5.5,
    depositCapMultiplier: 1.0,
    leadPaintRequired: false,
    imageUrl: '/src/assets/images/property_civic_commons_1796244542617.jpg',
    floorPlans: [
      { unitNumber: '1102', label: '1 Bed / 1 Bath Bay View', beds: 1, baths: 1, sqft: 760, monthlyRent: 2790 },
      { unitNumber: '1804', label: '2 Bed / 2 Bath Penthouse', beds: 2, baths: 2, sqft: 1310, monthlyRent: 4250 },
    ],
    amenities: ['24/7 concierge', 'Bayfront wellness spa', 'Pet wash station', 'Underground valet garage'],
    tourSlots: ['Tomorrow 11:00 AM', 'Tomorrow 3:45 PM', 'Friday 10:30 AM', 'Saturday 2:00 PM'],
  },
];

export const DEFAULT_RAG_SUPERVISOR = {
  document: 'davi_leasing_supervisor_rag.json',
  governanceVersion: '2.4.0',
  owner: 'ROLLERO Assets LLC / Davidson AI',
  tone: 'Professional, objective, transparent, strictly compliant with Federal FHA and FCRA.',
  fairHousingStandardResponse:
    'We adhere strictly to Fair Housing regulations and do not provide demographic breakdowns. I would be happy to share details regarding available floor plans, amenities, or pricing.',
  escalationRules: [
    'All Conditional Approvals and Denials require mandatory Human Leasing Manager digital sign-off.',
    'Never comment on neighborhood demographics, schools quality proxies, or protected classes.',
    'All vector queries must pass tenant_id and module_scope pre-filtering.',
  ],
};

export const DEFAULT_RAG_TOURS = {
  document: 'rag_leasing_tours.json',
  properties: DEFAULT_PROPERTIES.map((p) => ({
    propertyId: p.propertyId,
    name: p.name,
    address: `${p.address}, ${p.cityState}`,
    floorPlans: p.floorPlans,
    amenities: p.amenities,
    tourSlots: p.tourSlots,
    parking: 'Covered reserved parking available at $175/month; EV charging included on stalls 1-14.',
    utilities: 'Water and trash included; resident pays metered electric and fiber internet.',
  })),
};

export const DEFAULT_RAG_SCREENING = {
  document: 'rag_tenant_screening.json',
  tenantSelectionPlan: {
    incomeToRentRatioMinimum: 3.0,
    minimumCreditScore: 660,
    maximumPriorEvictions: 0,
    guarantorPolicy: 'Qualified guarantor accepted at 5.0x rent income if credit >= 620 and zero evictions.',
    identityVerification: 'Delegated to Persona / ID.me HSM enclave; SSNs masked immediately post-scoring.',
    antiBiasRule: 'Identical objective thresholds applied uniformly across every applicant.',
  },
};

export const DEFAULT_RAG_LEASE = {
  document: 'rag_lease_agreements.json',
  statutoryClauses: {
    leadPaintDisclosure: 'Mandatory EPA Form 747-K-12-001 attached and executed for all buildings constructed prior to 1978.',
    securityDepositCap: 'Validates municipal limit (1.0x monthly rent for Orchard Court & Aurora Terraces; 1.5x for Meridian Lofts).',
    rentControlLock: 'Locks maximum renewal increase to local statutory cap (7.0% OR / 5.5% WA).',
    petAddendum: 'Up to 2 domestic pets permitted; $35/mo pet rent, $300 refundable deposit subject to statutory cap.',
    leaseTerms: ['12-month standard', '15-month stabilized', '6-month executive'],
  },
};
