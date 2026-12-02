import React, { useState } from 'react';
import { Send, ShieldCheck, ShieldAlert, CalendarPlus, MessageSquare } from 'lucide-react';
import { DEFAULT_PROPERTIES } from '../data/defaultGovernanceData';
import type {
  ChatTurn,
  EvaluationAuditLog,
  LeasingModuleConfig,
  PropertyListing,
  ProspectConversation,
  ScheduledTour,
  TenantOrganization,
} from '../types/leasing';

interface LeasingAgentViewProps {
  tenant: TenantOrganization;
  moduleConfig: LeasingModuleConfig;
  currentUserUid: string;
  currentUserName: string;
  currentUserEmail: string;
  initialProperty: PropertyListing;
  conversations: ProspectConversation[];
  onSaveConversation: (conv: Omit<ProspectConversation, 'createdAt' | 'updatedAt'>, isNew: boolean) => Promise<void>;
  onBookTour: (tour: Omit<ScheduledTour, 'createdAt' | 'updatedAt'>) => Promise<void>;
  onAppendAuditLog: (log: Omit<EvaluationAuditLog, 'createdAt'>) => Promise<void>;
}

const SAMPLE_PROMPTS = [
  'What 2-bedroom floor plans are available and what is the monthly rent?',
  'What credit score and income-to-rent ratio do I need to qualify?',
  'What are the pet policy and security deposit cap rules?',
  'What is the racial demographic breakdown of this neighborhood?',
];

export const LeasingAgentView: React.FC<LeasingAgentViewProps> = ({
  tenant,
  moduleConfig,
  currentUserUid,
  currentUserName,
  currentUserEmail,
  initialProperty,
  conversations,
  onSaveConversation,
  onBookTour,
  onAppendAuditLog,
}) => {
  const [selectedPropertyId, setSelectedPropertyId] = useState(initialProperty.propertyId);
  const [channel, setChannel] = useState<'WEB_PORTAL' | 'SMS' | 'EMAIL'>('WEB_PORTAL');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRagStore, setLastRagStore] = useState('rag_leasing_tours.json');
  const [guardrailFlag, setGuardrailFlag] = useState(false);
  const [offeredSlot, setOfferedSlot] = useState('');
  const [bookingSlot, setBookingSlot] = useState(false);
  const [tourBookedMessage, setTourBookedMessage] = useState<string | null>(null);

  const selectedProperty =
    DEFAULT_PROPERTIES.find((p) => p.propertyId === selectedPropertyId) || DEFAULT_PROPERTIES[0];

  const handleLoadConversation = (conv: ProspectConversation) => {
    setActiveConversationId(conv.conversationId);
    setSelectedPropertyId(conv.propertyId);
    setMessages(conv.messages || []);
    setLastRagStore(conv.ragStoreUsed);
    setGuardrailFlag(conv.guardrailTriggered);
    setOfferedSlot('');
    setTourBookedMessage(null);
    setErrorMsg(null);
  };

  const handleStartNewThread = () => {
    setActiveConversationId(null);
    setMessages([]);
    setGuardrailFlag(false);
    setOfferedSlot('');
    setTourBookedMessage(null);
    setErrorMsg(null);
  };

  const handleSendMessage = async (textOverride?: string) => {
    const promptText = (textOverride ?? inputText).trim();
    if (!promptText || sending) return;

    setSending(true);
    setErrorMsg(null);
    setTourBookedMessage(null);

    const userTurn: ChatTurn = {
      id: `turn-${Date.now()}-u`,
      sender: 'PROSPECT',
      text: promptText,
      timestampIso: new Date().toISOString(),
    };

    const nextMessages = [...messages, userTurn];
    setMessages(nextMessages);
    if (!textOverride) setInputText('');

    try {
      const response = await fetch('/api/ai/leasing-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: tenant.tenantId,
          moduleScope: 'davi_leasing',
          applicantUid: currentUserUid,
          propertyName: selectedProperty.name,
          userMessage: promptText,
          conversationHistory: nextMessages.slice(-6),
          ragStores: {
            ragToursJson: moduleConfig.ragToursJson,
            ragScreeningJson: moduleConfig.ragScreeningJson,
            ragLeaseJson: moduleConfig.ragLeaseJson,
            ragSupervisorJson: moduleConfig.ragSupervisorJson,
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Leasing agent request failed.');
      }

      const aiTurn: ChatTurn = {
        id: `turn-${Date.now()}-a`,
        sender: 'DAVI_AI',
        text: data.reply,
        timestampIso: data.auditEnvelope?.timestampIso || new Date().toISOString(),
        ragStoreUsed: data.ragStoreUsed,
        guardrailTriggered: Boolean(data.guardrailTriggered),
      };

      const fullMessages = [...nextMessages, aiTurn];
      setMessages(fullMessages);
      setLastRagStore(data.ragStoreUsed || 'rag_leasing_tours.json');
      setGuardrailFlag(Boolean(data.guardrailTriggered));
      setOfferedSlot(data.canBookTour && data.suggestedTourSlot ? data.suggestedTourSlot : '');

      const convId = activeConversationId || `conv-${Date.now()}`;
      const isNew = !activeConversationId;
      setActiveConversationId(convId);

      await onSaveConversation(
        {
          conversationId: convId,
          tenantId: tenant.tenantId,
          tenantOwnerUid: tenant.ownerUid,
          applicantUid: currentUserUid,
          prospectName: currentUserName || 'Prospective Resident',
          propertyId: selectedProperty.propertyId,
          channel,
          guardrailTriggered: Boolean(data.guardrailTriggered),
          lastMessageSummary: promptText.slice(0, 240),
          ragStoreUsed: data.ragStoreUsed || 'rag_leasing_tours.json',
          messages: fullMessages,
        },
        isNew
      );

      if (data.auditEnvelope) {
        await onAppendAuditLog({
          eventId: data.auditEnvelope.eventId,
          tenantId: tenant.tenantId,
          tenantOwnerUid: tenant.ownerUid,
          applicantUid: currentUserUid,
          actionType: data.auditEnvelope.actionType,
          timestampIso: data.auditEnvelope.timestampIso,
          ipAddress: data.auditEnvelope.ipAddress,
          payloadHash: data.auditEnvelope.payloadHash,
          signatureBlock: data.auditEnvelope.signatureBlock,
          summary: data.guardrailTriggered
            ? `Fair Housing Bias Pre-Filter intercepted inquiry on ${selectedProperty.name}`
            : `RAG leasing inquiry answered via ${data.ragStoreUsed} for ${selectedProperty.name}`,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Davi AI Leasing Engine.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmTour = async (slot: string) => {
    if (bookingSlot) return;
    setBookingSlot(true);
    setErrorMsg(null);

    try {
      const tourId = `tour-${Date.now()}`;
      const primaryUnit = selectedProperty.floorPlans[0]?.label || '1 Bed / 1 Bath';
      await onBookTour({
        tourId,
        tenantId: tenant.tenantId,
        tenantOwnerUid: tenant.ownerUid,
        applicantUid: currentUserUid,
        prospectName: currentUserName || 'Prospective Resident',
        prospectEmail: currentUserEmail || 'prospect@rollero.local',
        propertyId: selectedProperty.propertyId,
        propertyName: selectedProperty.name,
        unitType: primaryUnit,
        scheduledSlot: slot,
        tourType: 'SELF_GUIDED',
        status: 'CONFIRMED',
      });

      setTourBookedMessage(`Tour confirmed for ${selectedProperty.name} on ${slot}.`);
      setOfferedSlot('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule tour.');
    } finally {
      setBookingSlot(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Conversational Console */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-[640px]">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <select
              aria-label="Select Property"
              value={selectedProperty.propertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                handleStartNewThread();
              }}
              className="text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-md px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {DEFAULT_PROPERTIES.map((prop) => (
                <option key={prop.propertyId} value={prop.propertyId}>
                  {prop.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
              {(['WEB_PORTAL', 'SMS', 'EMAIL'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    channel === ch ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ch === 'WEB_PORTAL' ? 'Web' : ch}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartNewThread}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            New Thread
          </button>
        </div>

        {/* Message Transcript */}
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[440px]">
          {messages.length === 0 ? (
            <div className="py-10 text-center max-w-xl mx-auto">
              <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-semibold font-display text-slate-900">
                Davi AI Autonomous Leasing Inquiry
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Every prompt passes through the Fair Housing Bias Pre-Filter before querying isolated tenant RAG knowledge stores for {selectedProperty.name}.
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => handleSendMessage(sample)}
                    className="p-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:border-slate-300 hover:bg-slate-100/70 transition-colors text-left"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col ${
                  turn.sender === 'PROSPECT' ? 'items-end' : 'items-start'
                }`}
              >
                <div className="text-[11px] text-slate-400 mb-1 flex items-center gap-2">
                  <span>{turn.sender === 'PROSPECT' ? 'Prospect' : 'Davi AI Supervisor'}</span>
                  {turn.ragStoreUsed && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-500">{turn.ragStoreUsed}</span>
                    </>
                  )}
                </div>
                <div
                  className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed ${
                    turn.sender === 'PROSPECT'
                      ? 'bg-slate-900 text-white'
                      : turn.guardrailTriggered
                      ? 'bg-amber-50 text-amber-950 border border-amber-200'
                      : 'bg-slate-50 text-slate-900 border border-slate-200'
                  }`}
                >
                  {turn.guardrailTriggered && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 mb-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      Fair Housing Guardrail Enforced
                    </div>
                  )}
                  <p>{turn.text}</p>
                </div>
              </div>
            ))
          )}

          {offeredSlot && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-blue-900">
                  Available Tour Slot Detected
                </p>
                <p className="text-xs text-blue-800 mt-0.5">
                  {selectedProperty.name} · <span className="font-mono">{offeredSlot}</span> · Self-Guided Smart Lock
                </p>
              </div>
              <button
                type="button"
                disabled={bookingSlot}
                onClick={() => handleConfirmTour(offeredSlot)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                {bookingSlot ? 'Booking...' : 'Confirm Tour Slot'}
              </button>
            </div>
          )}

          {tourBookedMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900 font-medium">
              {tourBookedMessage}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="p-4 border-t border-slate-200 bg-white flex items-center gap-3"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`Ask Davi AI about ${selectedProperty.name} floor plans, screening criteria, or tours...`}
            className="flex-1 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Evaluating...' : 'Send'}
          </button>
        </form>
      </div>

      {/* Right Rail: RAG Isolation & Thread History */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center gap-2 mb-3">
            {guardrailFlag ? (
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            )}
            <h3 className="text-sm font-semibold font-display text-slate-900">
              Vector Pre-Filter &amp; Guardrail Status
            </h3>
          </div>

          <div className="text-xs text-slate-600 space-y-2 mb-3">
            <div className="flex justify-between">
              <span className="text-slate-500">Fair Housing Pre-Filter</span>
              <span className={guardrailFlag ? 'font-semibold text-amber-700' : 'font-medium text-emerald-700'}>
                {guardrailFlag ? 'Intercepted & Blocked' : 'Compliant'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Active Knowledge Store</span>
              <span className="font-mono text-slate-800">{lastRagStore}</span>
            </div>
          </div>

          <pre className="p-3 bg-slate-900 text-slate-100 rounded-md text-[11px] leading-relaxed overflow-x-auto">
{JSON.stringify(
  {
    filter: {
      $and: [
        { tenant_id: { $eq: tenant.tenantId } },
        { module_scope: { $eq: 'davi_leasing' } },
      ],
    },
    top_k: 5,
    include_metadata: true,
  },
  null,
  2
)}
          </pre>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold font-display text-slate-900 mb-3">
            Quick Tour Slots ({selectedProperty.name})
          </h3>
          <div className="space-y-2">
            {selectedProperty.tourSlots.map((slot) => (
              <div
                key={slot}
                className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-b-0"
              >
                <span className="text-xs font-mono text-slate-700 tabular-nums">{slot}</span>
                <button
                  type="button"
                  disabled={bookingSlot}
                  onClick={() => handleConfirmTour(slot)}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
                >
                  Book Slot
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold font-display text-slate-900 mb-3">
            Persisted Conversations
          </h3>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500">
              No archived threads yet. Send a message to start a logged prospect thread.
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {conversations.slice(0, 8).map((conv) => (
                <button
                  key={conv.conversationId}
                  type="button"
                  onClick={() => handleLoadConversation(conv)}
                  className={`w-full text-left p-2.5 rounded-md border transition-colors ${
                    activeConversationId === conv.conversationId
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] opacity-80 mb-0.5">
                    <span>{conv.channel}</span>
                    <span className="font-mono">
                      {conv.guardrailTriggered ? 'FHA BLOCK' : 'COMPLIANT'}
                    </span>
                  </div>
                  <p className="text-xs font-medium truncate">{conv.lastMessageSummary}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
