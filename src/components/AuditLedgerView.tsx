import React, { useState } from 'react';
import { Download, ShieldCheck, Search } from 'lucide-react';
import type { ActionType, EvaluationAuditLog } from '../types/leasing';

interface AuditLedgerViewProps {
  logs: EvaluationAuditLog[];
  loading: boolean;
}

export const AuditLedgerView: React.FC<AuditLedgerViewProps> = ({ logs, loading }) => {
  const [actionFilter, setActionFilter] = useState<'ALL' | ActionType>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredLogs = logs.filter((log) => {
    if (actionFilter !== 'ALL' && log.actionType !== actionFilter) return false;
    const q = searchTerm.toLowerCase();
    return (
      !q ||
      log.eventId.toLowerCase().includes(q) ||
      log.summary.toLowerCase().includes(q) ||
      log.payloadHash.toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const headers = [
      'event_id',
      'tenant_id',
      'applicant_uid',
      'action_type',
      'timestamp',
      'ip_address',
      'payload_hash',
      'signature_block',
      'summary',
    ];
    const rows = filteredLogs.map((l) => [
      l.eventId,
      l.tenantId,
      l.applicantUid,
      l.actionType,
      l.timestampIso,
      l.ipAddress,
      l.payloadHash,
      l.signatureBlock,
      `"${l.summary.replace(/"/g, '""')}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rollero-audit-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold font-display text-slate-900">
              Immutable Cryptographic Audit Trail Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Append-only evaluation_logs collection enforcing ESIGN Act / UETA non-repudiation. Updates and deletions are blocked at the security rules boundary.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={filteredLogs.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export Audit CSV
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by Event UUID, SHA-256 hash, or summary..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          aria-label="Filter by Action Type"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'ALL' | ActionType)}
          className="text-xs font-medium bg-white border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="ALL">All Action Codes</option>
          <option value="SCREENING_QUERY">SCREENING_QUERY</option>
          <option value="FAIR_HOUSING_BLOCK">FAIR_HOUSING_BLOCK</option>
          <option value="CRITERIA_MATCH_EVAL">CRITERIA_MATCH_EVAL</option>
          <option value="HUMAN_SIGNOFF">HUMAN_SIGNOFF</option>
          <option value="ADVERSE_ACTION_ISSUED">ADVERSE_ACTION_ISSUED</option>
          <option value="LEASE_EXECUTED">LEASE_EXECUTED</option>
        </select>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No cryptographic audit events recorded yet. Interactions with Davi AI, screenings, sign-offs, and lease executions append tamper-evident records here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">UTC Timestamp</th>
                  <th className="py-2.5 px-4">Action Code</th>
                  <th className="py-2.5 px-4">Summary &amp; Event ID</th>
                  <th className="py-2.5 px-4">SHA-256 Payload Digest</th>
                  <th className="py-2.5 px-4">Signature Envelope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLogs.map((log) => (
                  <tr key={log.eventId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                      {log.timestampIso}
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {log.actionType}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="text-slate-900 font-medium">{log.summary}</p>
                      <p className="font-mono text-[11px] text-slate-500 truncate">
                        {log.eventId} · IP {log.ipAddress}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-[180px] truncate" title={log.payloadHash}>
                      {log.payloadHash}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-emerald-800 max-w-[200px] truncate" title={log.signatureBlock}>
                      {log.signatureBlock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
