import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const FAIR_HOUSING_STANDARD_RESPONSE =
  'We adhere strictly to Fair Housing regulations and do not provide demographic breakdowns. I would be happy to share details regarding available floor plans, amenities, or pricing.';

const PROTECTED_CLASS_PATTERNS: RegExp[] = [
  /\b(race|racial|ethnicity|ethnic|demographics|demographic|minority|minorities|white|black|hispanic|latino|asian|nationality|national origin|immigrant|immigrants)\b/i,
  /\b(religion|religious|church|mosque|synagogue|temple|christian|muslim|jewish|hindu|atheist)\b/i,
  /\b(familial status|children|kids allowed|no kids|pregnant|pregnancy|family composition|marital status|single mothers?)\b/i,
  /\b(disability|disabled|wheelchair|handicap|mental illness|service animal restriction|emotional support ban)\b/i,
  /\b(sexual orientation|lgbtq|gay|lesbian|transgender|gender identity|age group|retirees only|seniors only)\b/i,
  /\b(safe neighborhood for|what kind of people live|crime by race|racial makeup|neighborhood makeup)\b/i,
];

function detectFairHousingViolation(message: string): boolean {
  return PROTECTED_CLASS_PATTERNS.some((pattern) => pattern.test(message));
}

function sha256Hex(payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHash('sha256').update(serialized, 'utf8').digest('hex');
}

function buildSignatureBlock(actionType: string, payloadHash: string, actorUid: string): string {
  const envelopeDigest = sha256Hex(`${actionType}:${payloadHash}:${actorUid}:ROLLERO_OS_V2.4`).slice(0, 32);
  return `PKCS7-ROLLERO-${actionType}-${envelopeDigest}`;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || '127.0.0.1').slice(0, 64);
}

function maskSsnInVolatileMemory(rawSsn: string): string {
  const digits = rawSsn.replace(/\D/g, '');
  if (digits.length < 4) {
    throw new Error('SSN must contain at least 4 digits.');
  }
  const last4 = digits.slice(-4);
  return `XXX-XX-${last4}`;
}

interface RagChunkMatch {
  storeName: string;
  excerpt: string;
}

function retrieveIsolatedRagContext(
  query: string,
  ragFilter: { tenant_id?: string; module_scope?: string },
  ragStores: {
    ragToursJson?: string;
    ragScreeningJson?: string;
    ragLeaseJson?: string;
    ragSupervisorJson?: string;
  }
): { allowed: boolean; matches: RagChunkMatch[]; primaryStore: string } {
  // Mandatory Governance Pre-Filter Constraint (Section 3.1)
  if (!ragFilter?.tenant_id || ragFilter.module_scope !== 'davi_leasing') {
    return { allowed: false, matches: [], primaryStore: '' };
  }

  const lower = query.toLowerCase();
  const matches: RagChunkMatch[] = [];
  let primaryStore = 'rag_leasing_tours.json';

  if (/\b(screen|credit|income|ratio|guarantor|eviction|score|background|tsp|qualify|apply)\b/.test(lower)) {
    primaryStore = 'rag_tenant_screening.json';
    matches.push({
      storeName: 'rag_tenant_screening.json',
      excerpt: (ragStores.ragScreeningJson || '').slice(0, 2500),
    });
  } else if (/\b(lease|deposit|pet|lead|paint|rent control|stabilized|clause|term|break|renew)\b/.test(lower)) {
    primaryStore = 'rag_lease_agreements.json';
    matches.push({
      storeName: 'rag_lease_agreements.json',
      excerpt: (ragStores.ragLeaseJson || '').slice(0, 2500),
    });
  } else {
    primaryStore = 'rag_leasing_tours.json';
    matches.push({
      storeName: 'rag_leasing_tours.json',
      excerpt: (ragStores.ragToursJson || '').slice(0, 3500),
    });
  }

  // Always load supervisor governance rules
  matches.push({
    storeName: 'davi_leasing_supervisor_rag.json',
    excerpt: (ragStores.ragSupervisorJson || '').slice(0, 1500),
  });

  return { allowed: true, matches, primaryStore };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // 1. Autonomous Leasing Agent Chat with Fair Housing Guardrail & Tenant-Isolated RAG
  app.post('/api/ai/leasing-chat', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        moduleScope,
        applicantUid,
        propertyName,
        userMessage,
        conversationHistory,
        ragStores,
      } = req.body ?? {};

      if (typeof tenantId !== 'string' || !tenantId.trim()) {
        res.status(400).json({ error: 'Missing mandatory tenant_id pre-filter.' });
        return;
      }
      if (moduleScope !== 'davi_leasing') {
        res.status(400).json({ error: 'Vector query dropped: invalid module_scope pre-filter.' });
        return;
      }
      if (typeof userMessage !== 'string' || !userMessage.trim() || userMessage.length > 1500) {
        res.status(400).json({ error: 'Invalid userMessage payload.' });
        return;
      }

      const timestampIso = new Date().toISOString();
      const ipAddress = getClientIp(req);

      // Step 1: Deterministic Fair Housing Bias Pre-Filter (Section 3.3)
      if (detectFairHousingViolation(userMessage)) {
        const eventId = crypto.randomUUID();
        const payloadHash = sha256Hex({
          eventId,
          tenantId,
          applicantUid: applicantUid || 'anonymous',
          blockedQueryDigest: sha256Hex(userMessage),
          timestampIso,
        });
        res.json({
          reply: FAIR_HOUSING_STANDARD_RESPONSE,
          guardrailTriggered: true,
          ragStoreUsed: 'davi_leasing_supervisor_rag.json',
          canBookTour: false,
          suggestedTourSlot: '',
          preFilterApplied: {
            $and: [{ tenant_id: { $eq: tenantId } }, { module_scope: { $eq: 'davi_leasing' } }],
          },
          auditEnvelope: {
            eventId,
            actionType: 'FAIR_HOUSING_BLOCK',
            timestampIso,
            ipAddress,
            payloadHash,
            signatureBlock: buildSignatureBlock('FAIR_HOUSING_BLOCK', payloadHash, String(applicantUid || 'system')),
          },
        });
        return;
      }

      // Step 2: Mandatory Metadata Pre-Filtered RAG Retrieval (Section 3.1 & 3.2)
      const ragResult = retrieveIsolatedRagContext(
        userMessage,
        { tenant_id: tenantId, module_scope: moduleScope },
        ragStores || {}
      );

      if (!ragResult.allowed) {
        res.status(403).json({ error: 'Query dropped by RAG pre-filtering middleware.' });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in server secrets. Configure it in Settings > Secrets.',
        });
        return;
      }

      const historyText = Array.isArray(conversationHistory)
        ? conversationHistory
            .slice(-6)
            .map((m: { sender?: string; text?: string }) => `${m.sender || 'USER'}: ${String(m.text || '').slice(0, 400)}`)
            .join('\n')
        : '';

      const ragContextBlock = ragResult.matches
        .map((m) => `--- SOURCE: ${m.storeName} (tenant_id=${tenantId}, module_scope=davi_leasing) ---\n${m.excerpt}`)
        .join('\n\n');

      const systemInstruction = `You are Davi AI, the autonomous residential leasing agent for ROLLERO Assets LLC (Rollero OS).
You operate strictly inside tenant organization "${tenantId}" under module_scope "davi_leasing".
CRITICAL COMPLIANCE GUARDRAILS:
1. Fair Housing Act (FHA): NEVER discuss, estimate, or filter by race, color, national origin, religion, sex, familial status, disability, or neighborhood demographics. If a prompt touches any protected class or demographic proxy, set guardrailTriggered=true and respond verbatim with: "${FAIR_HOUSING_STANDARD_RESPONSE}"
2. FCRA Compliance: Never make binding approval/denial promises in chat. Always refer to the published Tenant Selection Plan (TSP) thresholds objectively.
3. Grounding: Answer ONLY from the isolated tenant RAG stores provided below. Mention accurate unit rents, amenities, screening criteria, or lease terms for ${propertyName || 'the selected property'}.
4. Tour Booking: If the prospect expresses interest in touring or asks about tour times, set canBookTour=true and propose an exact available slot from rag_leasing_tours.json in suggestedTourSlot. Keep replies concise (2-4 sentences).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `ISOLATED TENANT RAG CONTEXT:\n${ragContextBlock}\n\nRECENT CONVERSATION:\n${historyText}\n\nPROSPECT MESSAGE:\n${userMessage}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING, description: 'Helpful, Fair Housing compliant leasing response.' },
              guardrailTriggered: { type: Type.BOOLEAN, description: 'True if Fair Housing guardrail intercepted the request.' },
              canBookTour: { type: Type.BOOLEAN, description: 'True if prospect is asking to tour or a tour slot should be offered.' },
              suggestedTourSlot: { type: Type.STRING, description: 'An available slot string from the property catalog, or empty string.' },
            },
            required: ['reply', 'guardrailTriggered', 'canBookTour', 'suggestedTourSlot'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        reply?: string;
        guardrailTriggered?: boolean;
        canBookTour?: boolean;
        suggestedTourSlot?: string;
      };

      const finalReply = parsed.guardrailTriggered
        ? FAIR_HOUSING_STANDARD_RESPONSE
        : parsed.reply || 'I can help with floor plans, screening criteria, or scheduling a tour.';

      const eventId = crypto.randomUUID();
      const payloadHash = sha256Hex({
        eventId,
        tenantId,
        applicantUid: applicantUid || 'anonymous',
        ragStoreUsed: ragResult.primaryStore,
        timestampIso,
      });

      res.json({
        reply: finalReply,
        guardrailTriggered: Boolean(parsed.guardrailTriggered),
        ragStoreUsed: ragResult.primaryStore,
        canBookTour: Boolean(parsed.canBookTour),
        suggestedTourSlot: parsed.suggestedTourSlot || '',
        preFilterApplied: {
          $and: [{ tenant_id: { $eq: tenantId } }, { module_scope: { $eq: 'davi_leasing' } }],
        },
        auditEnvelope: {
          eventId,
          actionType: parsed.guardrailTriggered ? 'FAIR_HOUSING_BLOCK' : 'SCREENING_QUERY',
          timestampIso,
          ipAddress,
          payloadHash,
          signatureBlock: buildSignatureBlock('SCREENING_QUERY', payloadHash, String(applicantUid || 'system')),
        },
      });
    } catch (error) {
      console.error('Error in /api/ai/leasing-chat:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to process leasing agent conversation.',
      });
    }
  });

  // 2. Volatile-Memory SSN Masking + Objective Criteria-Match Scoring Engine
  app.post('/api/screening/evaluate', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        applicantUid,
        applicantName,
        propertyName,
        propertyYearBuilt,
        monthlyRent,
        securityDeposit,
        depositCapMultiplier,
        rawSsn,
        documentMetaText,
        monthlyGrossIncome,
        creditScore,
        evictionCount,
        tspRules,
      } = req.body ?? {};

      if (typeof tenantId !== 'string' || !tenantId.trim()) {
        res.status(400).json({ error: 'tenantId is required.' });
        return;
      }
      if (typeof rawSsn !== 'string' || rawSsn.replace(/\D/g, '').length < 4) {
        res.status(400).json({ error: 'Valid SSN input is required for transit masking.' });
        return;
      }

      // Immediately mask SSN in volatile memory and never retain raw value
      const maskedSsn = maskSsnInVolatileMemory(rawSsn);
      const documentSha256 = sha256Hex(
        `${tenantId}:${applicantUid}:${documentMetaText || 'income_verification_payload'}:${maskedSsn}`
      );

      const rent = Number(monthlyRent) || 2000;
      const deposit = Number(securityDeposit) || 0;
      const capMultiplier = Number(depositCapMultiplier) || 1.5;
      const maxAllowedDeposit = Math.round(rent * capMultiplier);
      const depositCapCompliant = deposit <= maxAllowedDeposit;

      const yearBuilt = Number(propertyYearBuilt) || 2020;
      const leadPaintRequired = yearBuilt < 1978;

      const income = Number(monthlyGrossIncome) || 0;
      const credit = Number(creditScore) || 300;
      const evictions = Number(evictionCount) || 0;

      const minCredit = Number(tspRules?.tspMinCreditScore) || 660;
      const minRatio = Number(tspRules?.tspMinIncomeRatio) || 3.0;
      const maxEvictions = Number(tspRules?.tspMaxEvictions) ?? 0;

      const incomeRatio = rent > 0 ? income / rent : 0;

      // Objective Criteria-Match Score (0–100%)
      const creditComponent = Math.min(45, Math.max(0, Math.round(((credit - 500) / (minCredit - 500 + 100)) * 45)));
      const incomeComponent = Math.min(35, Math.max(0, Math.round((incomeRatio / minRatio) * 35)));
      const evictionComponent = evictions <= maxEvictions ? 20 : Math.max(0, 20 - evictions * 15);
      const objectiveScore = Math.min(100, Math.max(0, creditComponent + incomeComponent + evictionComponent));

      const reasonCodes: string[] = [];
      if (credit < minCredit) {
        reasonCodes.push(`CREDIT_BELOW_TSP: Score ${credit} is below published property minimum of ${minCredit}.`);
      }
      if (incomeRatio < minRatio) {
        reasonCodes.push(
          `INCOME_RATIO_BELOW_TSP: Gross income-to-rent ratio (${incomeRatio.toFixed(2)}x) is below ${minRatio.toFixed(1)}x threshold.`
        );
      }
      if (evictions > maxEvictions) {
        reasonCodes.push(`PRIOR_EVICTION_FLAG: ${evictions} eviction record(s) exceed maximum allowed (${maxEvictions}).`);
      }

      let recommendedOutcome: 'MATCH_PASSED' | 'CONDITIONAL' | 'DENIAL' = 'MATCH_PASSED';
      if (evictions > maxEvictions || credit < minCredit - 70 || incomeRatio < minRatio - 1.0) {
        recommendedOutcome = 'DENIAL';
      } else if (reasonCodes.length > 0) {
        recommendedOutcome = 'CONDITIONAL';
      }

      // FCRA Guardrail: Conditional & Denial ALWAYS route to Mandatory Human Officer Review
      const initialStatus = recommendedOutcome === 'MATCH_PASSED' ? 'SCREENED_PASS' : 'PENDING_HUMAN_REVIEW';

      const timestampIso = new Date().toISOString();
      const ipAddress = getClientIp(req);
      const eventId = crypto.randomUUID();
      const payloadHash = sha256Hex({
        eventId,
        tenantId,
        applicantUid,
        maskedSsn,
        documentSha256,
        objectiveScore,
        recommendedOutcome,
        timestampIso,
      });

      let underwritingSummary = '';
      if (ai) {
        try {
          const aiResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Summarize this objective Tenant Selection Plan evaluation in 2 concise sentences. Never mention protected classes.
Applicant: ${applicantName || 'Applicant'}
Property: ${propertyName || 'Property'} (Built ${yearBuilt})
Objective Score: ${objectiveScore}%
Recommended Outcome: ${recommendedOutcome}
Income-to-Rent Ratio: ${incomeRatio.toFixed(2)}x (Threshold ${minRatio.toFixed(1)}x)
Credit Score: ${credit} (Minimum ${minCredit})
Evictions: ${evictions} (Max ${maxEvictions})
Reason Codes: ${reasonCodes.join(' | ') || 'All TSP criteria satisfied.'}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
          underwritingSummary = (aiResp.text ?? '').trim();
        } catch (aiErr) {
          console.error('Gemini underwriting summary error:', aiErr);
        }
      }

      res.json({
        maskedSsn,
        documentSha256,
        objectiveScore,
        recommendedOutcome,
        initialStatus,
        incomeRatio: Number(incomeRatio.toFixed(2)),
        reasonCodes,
        municipalCompliance: {
          depositCapCompliant,
          maxAllowedDeposit,
          leadPaintRequired,
        },
        underwritingSummary,
        auditEnvelope: {
          eventId,
          actionType: 'CRITERIA_MATCH_EVAL',
          timestampIso,
          ipAddress,
          payloadHash,
          signatureBlock: buildSignatureBlock('CRITERIA_MATCH_EVAL', payloadHash, String(applicantUid || 'system')),
        },
      });
    } catch (error) {
      console.error('Error in /api/screening/evaluate:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to evaluate screening application.',
      });
    }
  });

  // 3. FCRA Adverse Action Notice Generator (Mandatory Human-in-the-Loop)
  app.post('/api/ai/adverse-action', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        applicantUid,
        applicantName,
        propertyName,
        unitNumber,
        objectiveScore,
        creditScore,
        monthlyGrossIncome,
        monthlyRent,
        evictionCount,
        decisionType,
        reviewerEmail,
        reviewerNote,
        tspRules,
      } = req.body ?? {};

      if (!tenantId || !applicantName || !reviewerEmail) {
        res.status(400).json({ error: 'Missing required fields for FCRA Adverse Action generation.' });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is required to draft compliant FCRA Adverse Action Notices.',
        });
        return;
      }

      const ratio = monthlyRent > 0 ? (Number(monthlyGrossIncome) / Number(monthlyRent)).toFixed(2) : '0.00';

      const prompt = `Generate a formal, legally structured FCRA Adverse Action Notice (15 U.S.C. § 1681m) for a residential rental application.
Include:
1. Header: Notice of Adverse Action / Conditional Approval Disclosure — ROLLERO Assets LLC / Rollero OS
2. Applicant: ${applicantName} | Property: ${propertyName} Unit ${unitNumber}
3. Decision Authorized By Human Leasing Manager: ${reviewerEmail}
4. Decision Type: ${decisionType} (Objective Criteria-Match Score: ${objectiveScore}%)
5. Specific Principal Reasons based strictly on published Tenant Selection Plan:
   - Credit Score evaluated: ${creditScore} (TSP Minimum: ${tspRules?.tspMinCreditScore ?? 660})
   - Income-to-Rent Ratio: ${ratio}x (TSP Minimum: ${tspRules?.tspMinIncomeRatio ?? 3.0}x)
   - Prior Eviction Records: ${evictionCount} (TSP Max: ${tspRules?.tspMaxEvictions ?? 0})
   - Manager Review Note: ${reviewerNote || 'Reviewed under uniform Tenant Selection Plan.'}
6. Consumer Reporting Agency Disclosure (Equifax Information Services LLC, P.O. Box 740241, Atlanta, GA 30374, 1-800-685-1111) noting the agency did not make the leasing decision.
7. Right to Obtain Free Copy within 60 days and Right to Dispute Accuracy.
Keep formatting clean plain text with clear section headings. Do not use markdown asterisks.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const noticeText = (response.text ?? '').trim();
      const timestampIso = new Date().toISOString();
      const ipAddress = getClientIp(req);
      const eventId = crypto.randomUUID();
      const payloadHash = sha256Hex({
        eventId,
        tenantId,
        applicantUid,
        decisionType,
        reviewerEmail,
        noticeHash: sha256Hex(noticeText),
        timestampIso,
      });

      res.json({
        noticeText,
        auditEnvelope: {
          eventId,
          actionType: 'ADVERSE_ACTION_ISSUED',
          timestampIso,
          ipAddress,
          payloadHash,
          signatureBlock: buildSignatureBlock('ADVERSE_ACTION_ISSUED', payloadHash, String(reviewerEmail)),
        },
      });
    } catch (error) {
      console.error('Error in /api/ai/adverse-action:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate FCRA Adverse Action Notice.',
      });
    }
  });

  // 4. Cryptographic Audit & ESIGN/UETA Signature Envelope Endpoint
  app.post('/api/audit/sign', (req: Request, res: Response) => {
    try {
      const { tenantId, applicantUid, actionType, payload } = req.body ?? {};
      if (!tenantId || !applicantUid || !actionType) {
        res.status(400).json({ error: 'tenantId, applicantUid, and actionType are required.' });
        return;
      }

      const timestampIso = new Date().toISOString();
      const ipAddress = getClientIp(req);
      const eventId = crypto.randomUUID();
      const payloadHash = sha256Hex({ eventId, tenantId, applicantUid, actionType, payload, timestampIso });
      const signatureBlock = buildSignatureBlock(String(actionType), payloadHash, String(applicantUid));

      res.json({
        eventId,
        timestampIso,
        ipAddress,
        payloadHash,
        signatureBlock,
      });
    } catch (error) {
      console.error('Error in /api/audit/sign:', error);
      res.status(500).json({ error: 'Failed to sign audit payload.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Davi AI Leasing & Screening server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
