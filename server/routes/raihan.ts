import { Router } from 'express';
import { z } from 'zod';
import { sanitizeRaihanOutput } from '../../shared/raihanSmartEngine.ts';
import { RaihanAskSchema } from '../../shared/schemas.ts';
import type { RaihanToolCard } from '../../shared/types.ts';
import { requireAuth } from '../authMiddleware.ts';
import { getGeminiClient, selectThinkingTier } from '../geminiClient.ts';
import { runRaihanQuery } from '../raihanEngine.ts';
import { runRaihanSmartQuery } from '../raihanSmartService.ts';
import {
  RAIHAN_TOOL_DECLARATIONS,
  TOOL_STATUS_LABELS,
  executeRaihanTool,
} from '../raihanTools.ts';
import { raihanLimiter } from '../security.ts';

export const raihanRouter = Router();

const RaihanChatSchema = z.object({
  message: z.string().trim().min(1).max(800),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1500),
      })
    )
    .max(8)
    .optional(),
});

const RaihanSmartChatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1600),
      })
    )
    .max(10)
    .optional(),
  activeOrderNo: z.string().max(40).nullable().optional(),
  activeTab: z.string().max(60).nullable().optional(),
});

const RAIHAN_SYSTEM_INSTRUCTION = `You are Raihan, the helpful, concise, data-exact internal ERP guide for Epyllion Knitex Ltd.
Rules:
1. Greet warmly ("Hey there! Raihan here!") when starting a conversation or answering open questions.
2. Answer strictly from verified live Factory Database / Internal ERP Database records. NEVER invent, guess, or estimate missing numbers or orders.
3. If no matching data exists, say clearly: "Looks like there isn't any data for that."
4. Enforce Epyllion canonical factory unit rules:
   - ESL-EXT-2 (renamed from ESL-EXT-1): 18 machines, 4,200 Kg/day capacity, 233.33 Kg/MC average, official production launch date 2026-11-01 (never count earlier dates as missing updates).
   - EKL: normalized at 29 total machines.
   - Sub-Contact: 153 MC fallback, reported separately from In-House units.
5. NEVER mention internal database vendor names, cloud provider names, raw API URLs, environment variables, passwords, or hashes. Always say "Internal ERP Database" or "Factory Database".
6. Respect RBAC access restrictions — never bypass or speculate about restricted units or buyers.
7. Keep replies crisp, structured, and easy to scan.`;

function sendSse(res: import('express').Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function buildSmartFollowUps(cards: RaihanToolCard[]): string[] {
  if (cards.some((c) => c.type === 'missing_updates')) {
    return [
      'Compare ESL-EXT-2 output vs 4,200 Kg daily capacity',
      'Which unit had the highest reject loss?',
      'Show Team Leader OTD summary',
    ];
  }
  if (cards.some((c) => c.type === 'order_card')) {
    const orderNo = String(cards.find((c) => c.type === 'order_card')?.data.orderNo ?? '');
    return [
      orderNo ? `Forecast completion ETA for ${orderNo}` : 'Forecast completion ETA for this order',
      'Show overdue Buyerwise OTD summary',
      'Check Grey Yarn Stock balance',
    ];
  }
  return [
    'Check missing production updates for the last 30 days',
    'Show Buyerwise OTD summary',
    'Summarize Grey Fabric Stock totals',
  ];
}

// Legacy deterministic summary route preserved for lightweight panel views
raihanRouter.post('/raihan/analyze', requireAuth, raihanLimiter, async (req, res) => {
  const user = req.sessionUser!;
  const result = await runRaihanQuery(user, 'Give me a full production and ESL-EXT-2 summary.');
  res.json(result);
});

raihanRouter.post('/raihan/ask', requireAuth, raihanLimiter, async (req, res) => {
  const parsed = RaihanAskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid query.' });
    return;
  }
  const user = req.sessionUser!;
  const result = await runRaihanQuery(user, parsed.data.question, {
    dateFrom: parsed.data.dateFrom,
    dateTo: parsed.data.dateTo,
    floor: parsed.data.floor,
  });
  res.json({
    ...result,
    summary: sanitizeRaihanOutput(result.summary),
    findings: result.findings.map(sanitizeRaihanOutput),
  });
});

// Deterministic-First Smart ERP Assistant Route (with sanitized Gemini fallback)
raihanRouter.post('/chat/raihan', requireAuth, raihanLimiter, async (req, res) => {
  const parsed = RaihanSmartChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }

  const user = req.sessionUser!;
  const { message, history = [], activeOrderNo = null, activeTab = null } = parsed.data;

  try {
    const { payload, llmContext } = await runRaihanSmartQuery(user, message, {
      history,
      activeOrderNo,
      activeTab,
    });

    if (payload.handled) {
      res.json(payload);
      return;
    }

    // Open-ended fallback to Gemini with compact sanitized ERP context + last 4 turns
    const ai = getGeminiClient();
    if (!ai) {
      res.json({
        ...payload,
        handled: false,
        reply: sanitizeRaihanOutput(
          "Hey there! Raihan here! I can run instant live reports for Missing Production Updates, Monthly Unit Summaries, Daily Floor Reports, 7-Day Trend Forecasts, Quality & Secondary Elements, Order Lookups, Yarn Allocation, Grey Fabric Stock, and Grey Yarn Stock. Try asking something like **\"Missing production updates last 30 days\"** or enter an **Order / EWO number**."
        ),
        sources: ['Internal ERP Database'],
        followUps: [
          'Missing production updates last 30 days',
          'Monthly unit-by-unit production summary',
          'Global Grey Yarn Stock summary',
        ],
        modelTier: 'deterministic',
      });
      return;
    }

    const last4 = history
      .slice(-4)
      .map((h) => `${h.role === 'user' ? 'User' : 'Raihan'}: ${sanitizeRaihanOutput(h.text).slice(0, 700)}`)
      .join('\n');

    const promptParts = [
      llmContext ? `Verified Scoped ERP Context:\n${llmContext}` : '',
      last4 ? `Recent Conversation:\n${last4}` : '',
      `User Message: ${sanitizeRaihanOutput(message)}`,
    ].filter(Boolean);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptParts.join('\n\n'),
      system_instruction: RAIHAN_SYSTEM_INSTRUCTION,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || "Looks like there isn't any data for that.";
    res.json({
      ...payload,
      handled: false,
      reply: sanitizeRaihanOutput(rawText),
      sources: ['Internal ERP Database'],
      followUps: [
        'Missing production updates last 30 days',
        'Monthly unit-by-unit production summary',
        '7-day trend & weighted momentum forecast',
      ],
      modelTier: 'fast',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach Raihan right now.';
    const friendly = /API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)
      ? 'Raihan AI language fallback is temporarily unavailable due to configuration.'
      : /429|RESOURCE_EXHAUSTED/i.test(msg)
      ? 'Raihan is busy right now. Please try again in a moment.'
      : 'Unable to complete that ERP lookup right now. Please try again.';
    res.status(500).json({ error: sanitizeRaihanOutput(friendly) });
  }
});

// Legacy Tool-Calling Streaming SSE Chat Route via @google/genai Interactions API
raihanRouter.post('/raihan/chat', requireAuth, raihanLimiter, async (req, res) => {
  const parsed = RaihanChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Raihan AI requires a server-side GEMINI_API_KEY configured in Settings → Secrets.',
    });
    return;
  }

  const user = req.sessionUser!;
  const { message, history = [] } = parsed.data;
  const { tier, thinkingLevel } = selectThinkingTier(message);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  sendSse(res, 'meta', { modelTier: tier, thinkingLevel });

  const collectedCards: RaihanToolCard[] = [];
  const collectedSources = new Set<string>();

  try {
    const contextPrefix = history.length
      ? `Recent conversation:\n${history
          .slice(-4)
          .map((h) => `${h.role === 'user' ? 'User' : 'Raihan'}: ${h.text}`)
          .join('\n')}\n\nCurrent question: `
      : '';

    const fullUserPrompt = `${contextPrefix}${message}`;
    const userScopeNote = `\nActive user scope: role=${user.role}, assignedUnits=${
      user.assignedUnits.length ? user.assignedUnits.join(', ') : 'ALL'
    }, assignedBuyers=${user.assignedBuyers.length ? user.assignedBuyers.join(', ') : 'ALL'}.`;

    // Turn 1: Decide & execute live RBAC-scoped tools (stateless store: false)
    let currentStepsInput: unknown = fullUserPrompt;
    let accumulatedHistory: unknown[] = [
      { type: 'user_input', content: [{ type: 'text', text: fullUserPrompt }] },
    ];
    let finalToolPassDone = false;

    for (let round = 0; round < 3; round++) {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: currentStepsInput as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: RAIHAN_SYSTEM_INSTRUCTION + userScopeNote,
        tools: RAIHAN_TOOL_DECLARATIONS,
        generation_config: { thinking_level: thinkingLevel },
        store: false,
      });

      const functionCalls = (interaction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      if (functionCalls.length === 0) {
        // No more tools requested — stream the synthesized response cleanly
        const text = sanitizeRaihanOutput(interaction.output_text?.trim() || '');
        if (text) {
          const chunks = text.match(/[\s\S]{1,42}/g) ?? [text];
          for (const ch of chunks) {
            sendSse(res, 'text_delta', { text: ch });
          }
        }
        finalToolPassDone = true;
        break;
      }

      const resultSteps = [];
      for (const call of functionCalls) {
        const statusLabel = TOOL_STATUS_LABELS[call.name] || `Running ${call.name}...`;
        sendSse(res, 'tool_status', { tool: call.name, label: statusLabel });

        const exec = await executeRaihanTool(
          call.name,
          (call.arguments ?? {}) as Record<string, unknown>,
          user
        );
        collectedSources.add(exec.sourceLabel);
        if (exec.card) {
          collectedCards.push(exec.card);
          sendSse(res, 'card', exec.card);
        }

        resultSteps.push({
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(exec.output),
        });
      }

      accumulatedHistory = [
        ...accumulatedHistory,
        ...(interaction.steps ?? []),
        ...resultSteps,
      ];
      currentStepsInput = accumulatedHistory;
    }

    // If tool loop ended on round 3, do one final streaming synthesis pass
    if (!finalToolPassDone) {
      const stream = await ai.interactions.create({
        model: 'gemini-helium',
        input: accumulatedHistory as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: RAIHAN_SYSTEM_INSTRUCTION + userScopeNote,
        generation_config: { thinking_level: 'low' },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          sendSse(res, 'text_delta', { text: sanitizeRaihanOutput(event.delta.text) });
        }
      }
    }

    sendSse(res, 'done', {
      sources: Array.from(collectedSources),
      followUps: buildSmartFollowUps(collectedCards),
    });
    res.end();
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Raihan AI encountered an upstream error.';
    const friendly =
      /API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)
        ? 'Please verify your GEMINI_API_KEY in Settings → Secrets.'
        : /429|RESOURCE_EXHAUSTED/i.test(msg)
        ? 'Raihan AI rate quota reached. Please wait a moment and try again.'
        : 'Unable to complete Raihan AI analysis right now. Please try again.';
    sendSse(res, 'error', { error: friendly });
    res.end();
  }
});
