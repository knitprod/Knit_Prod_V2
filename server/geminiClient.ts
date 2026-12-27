import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (cachedClient && cachedKey === apiKey) return cachedClient;

  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  cachedKey = apiKey;
  return cachedClient;
}

/**
 * Routes quick single-lookup prompts to low-latency thinking and complex
 * multi-table analysis/comparison/forecasting prompts to deep reasoning.
 */
export function selectThinkingTier(question: string): {
  tier: 'fast' | 'reasoning';
  thinkingLevel: 'low' | 'high';
} {
  const q = question.toLowerCase();
  const deepKeywords = [
    'compare',
    'comparison',
    'trend',
    'month-over-month',
    'mom',
    'forecast',
    'eta',
    'predict',
    'bottleneck',
    'diagnos',
    'why',
    'recommend',
    'strategy',
    'root cause',
    'analyze',
    'analysis',
    'variance',
    'shortfall',
  ];
  const isComplex = q.length > 140 || deepKeywords.some((kw) => q.includes(kw));
  return isComplex
    ? { tier: 'reasoning', thinkingLevel: 'high' }
    : { tier: 'fast', thinkingLevel: 'low' };
}
