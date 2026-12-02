import React, { useState } from 'react';
import { Building2, Calendar, ArrowUpRight, Check, X } from 'lucide-react';
import { DEFAULT_PROPERTIES } from '../data/defaultGovernanceData';
import type {
  LeasingApplication,
  PropertyListing,
  ScheduledTour,
  TenantOrganization,
} from '../types/leasing';

interface OverviewViewProps {
  tenant: TenantOrganization;
  applications: LeasingApplication[];
  tours: ScheduledTour[];
  loading: boolean;
  onStartLeasingChat: (property: PropertyListing) => void;
  onStartApplication: (property: PropertyListing) => void;
  onUpdateTourStatus: (tourId: string, status: 'COMPLETED' | 'CANCELLED') => Promise<void>;
}

function PropertyImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-48 bg-slate-100 flex flex-col items-center justify-center text-slate-400 border-b border-slate-200">
        <Building2 className="w-8 h-8 mb-2" />
        <span className="text-xs font-medium text-slate-500">{alt}</span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-48 overflow-hidden border-b border-slate-200 bg-slate-100">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  tenant,
  applications,
  tours,
  loading,
  onStartLeasingChat,
  onStartApplication,
  onUpdateTourStatus,
}) => {
  const [tourFilter, setTourFilter] = useState<'ALL' | 'CONFIRMED' | 'COMPLETED'>('ALL');
  const [updatingTourId, setUpdatingTourId] = useState<string | null>(null);

  const pendingHumanReviews = applications.filter((a) => a.status === 'PENDING_HUMAN_REVIEW').length;
  const executedLeases = applications.filter((a) => a.status === 'LEASE_EXECUTED').length;
  const activeTours = tours.filter((t) => t.status === 'CONFIRMED').length;

  const filteredTours = tours.filter((t) => {
    if (tourFilter === 'ALL') return true;
    return t.status === tourFilter;
  });

  const handleTourAction = async (tourId: string, status: 'COMPLETED' | 'CANCELLED') => {
    setUpdatingTourId(tourId);
    try {
      await onUpdateTourStatus(tourId, status);
    } finally {
      setUpdatingTourId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Portfolio KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Managed Portfolio Units</p>
          <p className="text-2xl font-semibold font-display text-slate-900 tabular-nums">
            {tenant.unitCount.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {tenant.billingTier === 'FULL_ECOSYSTEM' ? 'Full Ecosystem SLA' : 'A-la-Carte $0.50 PUPM'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Confirmed Property Tours</p>
          <p className="text-2xl font-semibold font-display text-slate-900 tabular-nums">
            {loading ? '—' : activeTours}
          </p>
          <p className="text-xs text-slate-500 mt-2">Self-guided &amp; agent-led bookings</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Pending Human Sign-Off</p>
          <p
            className={`text-2xl font-semibold font-display tabular-nums ${
              pendingHumanReviews > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {loading ? '—' : pendingHumanReviews}
          </p>
          <p className="text-xs text-slate-500 mt-2">FCRA mandatory officer review</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Executed Leases</p>
          <p className="text-2xl font-semibold font-display text-emerald-700 tabular-nums">
            {loading ? '—' : executedLeases}
          </p>
          <p className="text-xs text-slate-500 mt-2">ESIGN / UETA cryptographic seal</p>
        </div>
      </section>

      {/* Active Residential Properties */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold font-display text-slate-900">
              Portfolio Assets &amp; Municipal Guardrails
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Each property inherits uniform Fair Housing TSP rules alongside local rent control, deposit cap, and lead disclosure checks.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            3 Active Properties · 20 Available Units
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {DEFAULT_PROPERTIES.map((property) => (
            <article
              key={property.propertyId}
              className="group bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col justify-between"
            >
              <div>
                <PropertyImage src={property.imageUrl} alt={property.name} />
                <div className="p-5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                    <span>{property.cityState}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Built {property.yearBuilt}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{property.availableUnits} open</span>
                  </div>

                  <h3 className="text-base font-semibold font-display text-slate-900">
                    {property.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">{property.address}</p>

                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Base Rent Range</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        ${property.baseRentMin.toLocaleString()} – ${property.baseRentMax.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Deposit Cap Limit</span>
                      <span className="font-mono text-slate-800 tabular-nums">
                        {property.depositCapMultiplier.toFixed(1)}x monthly rent
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Statutory Regime</span>
                      <span className="text-slate-800 font-medium">
                        {property.leadPaintRequired
                          ? 'Pre-1978 EPA Lead Notice'
                          : property.rentStabilized
                          ? `Rent Cap ${property.maxAnnualIncreasePct}%`
                          : 'Standard Municipal'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onStartLeasingChat(property)}
                  className="text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Open Leasing Agent
                </button>
                <button
                  type="button"
                  onClick={() => onStartApplication(property)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Screen Applicant
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Scheduled Tours Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold font-display text-slate-900">
              Autonomous Tour Schedule
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time tour reservations persisted to tenant-isolated Firestore storage.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start sm:self-auto">
            {(['ALL', 'CONFIRMED', 'COMPLETED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTourFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  tourFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All Tours' : tab === 'CONFIRMED' ? 'Confirmed' : 'Completed'}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredTours.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">No tours scheduled yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Start a prospect inquiry in the Autonomous Leasing Agent to book a self-guided or agent-led tour slot.
            </p>
            <button
              type="button"
              onClick={() => onStartLeasingChat(DEFAULT_PROPERTIES[0])}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Open Leasing Agent
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Prospect</th>
                  <th className="py-2.5 px-4">Property &amp; Unit</th>
                  <th className="py-2.5 px-4">Slot</th>
                  <th className="py-2.5 px-4">Format</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTours.map((tour) => (
                  <tr key={tour.tourId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{tour.prospectName}</div>
                      <div className="text-xs text-slate-500">{tour.prospectEmail}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900">{tour.propertyName}</div>
                      <div className="text-xs text-slate-500">{tour.unitType}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {tour.scheduledSlot}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {tour.tourType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span
                        className={
                          tour.status === 'CONFIRMED'
                            ? 'text-blue-700'
                            : tour.status === 'COMPLETED'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }
                      >
                        {tour.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {tour.status === 'CONFIRMED' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={updatingTourId === tour.tourId}
                            onClick={() => handleTourAction(tour.tourId, 'COMPLETED')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors whitespace-nowrap"
                          >
                            <Check className="w-3 h-3" />
                            Complete
                          </button>
                          <button
                            type="button"
                            disabled={updatingTourId === tour.tourId}
                            onClick={() => handleTourAction(tour.tourId, 'CANCELLED')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            <X className="w-3 h-3" />
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Closed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
