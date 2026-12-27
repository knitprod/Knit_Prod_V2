import { Router } from 'express';
import { z } from 'zod';
import { RaihanAskSchema } from '../../shared/schemas.ts';
import type { RaihanToolCard } from '../../shared/types.ts';
import { requireAuth } from '../authMiddleware.ts';
import { getGeminiClient, selectThinkingTier } from '../geminiClient.ts';
import { runRaihanQuery } from '../raihanEngine.ts';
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

const RAIHAN_SYSTEM_INSTRUCTION = `You are Raihan, the executive knitting production analyst for Epyllion Knitex Ltd.
Rules:
1. ALWAYS ground every single number, date, percentage, machine count, and order detail in tool calls against live Supabase data. NEVER invent, guess, or estimate numbers without calling a tool.
2. Enforce Epyllion domain rules:
   - ESL-EXT-2: 18 machines, 4,200 Kg daily capacity, 233.33 Kg/MC average, official launch date 2026-11-01 (no missing-update penalties before 2026-11-01; legacy ESL-EXT-1 aliases to ESL-EXT-2).
   - EKL has 29 total machines.
3. For missing production updates, present concise Markdown formatted as: Unit — Missing Dates — Total Days.
4. Keep responses crisp, executive-ready, scannable, with short bullet points and exact Kg / % values.
5. Respect any RBAC access-denied message returned by tools — never bypass or speculate about restricted units or buyers.
6. End with a brief line listing 2–3 helpful next questions the user might ask.`;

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
  res.json(result);
});

// V2 Tool-Calling Streaming SSE Chat Route via @google/genai Interactions API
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
        const text = interaction.output_text?.trim() || '';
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
          sendSse(res, 'text_delta', { text: event.delta.text });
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
