import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import type { RaihanChatMessage, RaihanToolCard } from '../../../shared/types.ts';
import { SnipButton } from '../../components/ui/SnipButton.tsx';
import { RaihanCard } from './RaihanCards.tsx';

export const RAIHAN_STARTER_PROMPTS = [
  'Check missing production updates for the last 30 days',
  'Compare ESL-EXT-2 output vs 4,200 Kg daily capacity',
  'Show Team Leader OTD summary',
  'Show Buyerwise OTD summary with overdue counts',
  'Summarize Grey Fabric Stock totals',
  'Summarize Grey Yarn Stock totals',
];

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-slate-100">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Pipe table block
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|[\s\-:|]+\|\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5 text-left font-medium whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc pl-5 space-y-1">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Heading
    if (/^#{1,4}\s+/.test(line)) {
      blocks.push(
        <h4
          key={`h-${i}`}
          className="mt-2.5 mb-1 font-display text-xs font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInline(line.replace(/^#{1,4}\s+/, ''))}
        </h4>
      );
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1 leading-relaxed">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="text-[13px] text-slate-700 dark:text-slate-300 space-y-0.5">{blocks}</div>;
}

function AssistantBubble({
  msg,
  streaming,
  onFollowUp,
}: {
  msg: RaihanChatMessage;
  streaming: boolean;
  onFollowUp: (q: string) => void;
}) {
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex items-start gap-3">
      <img
        src="/src/assets/images/raihan_analyst_avatar_1798008637300.jpg"
        alt="Raihan AI"
        referrerPolicy="no-referrer"
        className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5"
      />
      <div className="flex-1 min-w-0 space-y-2.5">
        <div
          ref={bubbleRef}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">Raihan</span>
              {msg.modelTier && (
                <span className="font-mono">
                  · {msg.modelTier === 'reasoning' ? 'Reasoning' : 'Fast'}
                </span>
              )}
              {streaming && (
                <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Live
                </span>
              )}
            </div>
            {!streaming && msg.text && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(msg.text);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <SnipButton
                  targetRef={bubbleRef}
                  filename="raihan-insight"
                  label="Snip"
                  className="px-1.5 py-0.5 text-[10px]"
                />
              </div>
            )}
          </div>

          {msg.toolStatuses && msg.toolStatuses.length > 0 && (
            <div className="space-y-1 border-l-2 border-blue-200 dark:border-blue-900 pl-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              {msg.toolStatuses.map((s, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  {streaming && idx === msg.toolStatuses!.length - 1 && !msg.text ? (
                    <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                  )}
                  <span>{s}</span>
                </div>
              ))}
            </div>
          )}

          {msg.error && (
            <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {msg.error}
            </div>
          )}

          {msg.text && <SafeMarkdown content={msg.text} />}

          {msg.cards && msg.cards.length > 0 && (
            <div className="space-y-3 pt-1">
              {msg.cards.map((card, i) => (
                <RaihanCard key={`${card.type}-${i}`} card={card} />
              ))}
            </div>
          )}

          {msg.sources && msg.sources.length > 0 && (
            <div className="pt-1 text-[10px] text-slate-400">
              Sources: {msg.sources.join(' · ')}
            </div>
          )}
        </div>

        {!streaming && msg.followUps && msg.followUps.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {msg.followUps.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onFollowUp(f)}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-900 dark:hover:text-blue-300 transition-colors"
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function RaihanChatPanel({
  compact = false,
  messages,
  onMessagesChange,
}: {
  compact?: boolean;
  messages: RaihanChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<RaihanChatMessage[]>>;
}) {
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isStreaming]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const sendMessage = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || isStreaming) return;

    const userMsg: RaihanChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const placeholder: RaihanChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      toolStatuses: [],
      cards: [],
      sources: [],
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1200),
    }));

    onMessagesChange((prev) => [...prev, userMsg, placeholder]);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistant = (updater: (m: RaihanChatMessage) => RaihanChatMessage) => {
      onMessagesChange((prev) =>
        prev.map((m) => (m.id === assistantId ? updater(m) : m))
      );
    };

    try {
      const res = await fetch('/api/raihan/chat', {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Epyllion-ERP-V2',
        },
        body: JSON.stringify({ message: question, history: historySnapshot }),
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({ error: `Request failed (${res.status}).` }));
        patchAssistant((m) => ({
          ...m,
          error: body?.error || `Unable to reach Raihan AI (${res.status}).`,
        }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (line.startsWith('data:')) {
            const payloadStr = line.slice(5).trim();
            if (!payloadStr) continue;
            let data: Record<string, unknown>;
            try {
              data = JSON.parse(payloadStr) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (currentEvent === 'meta') {
              const tier = data.modelTier === 'reasoning' ? 'reasoning' : 'fast';
              patchAssistant((m) => ({ ...m, modelTier: tier }));
            } else if (currentEvent === 'tool_status') {
              const label = String(data.label ?? 'Querying live ERP...');
              patchAssistant((m) => ({
                ...m,
                toolStatuses: [...(m.toolStatuses ?? []), label],
              }));
            } else if (currentEvent === 'card') {
              const card = data as unknown as RaihanToolCard;
              patchAssistant((m) => ({
                ...m,
                cards: [...(m.cards ?? []), card],
              }));
            } else if (currentEvent === 'text_delta') {
              const chunk = String(data.text ?? '');
              if (chunk) {
                patchAssistant((m) => ({ ...m, text: m.text + chunk }));
              }
            } else if (currentEvent === 'done') {
              patchAssistant((m) => ({
                ...m,
                sources: Array.isArray(data.sources) ? (data.sources as string[]) : m.sources,
                followUps: Array.isArray(data.followUps) ? (data.followUps as string[]) : [],
              }));
            } else if (currentEvent === 'error') {
              patchAssistant((m) => ({
                ...m,
                error: String(data.error ?? 'Raihan AI encountered an error.'),
              }));
            }
          }
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        patchAssistant((m) => ({
          ...m,
          error: 'Connection interrupted. Please try again.',
        }));
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className={`flex flex-col ${compact ? 'h-full' : 'min-h-[560px] h-[calc(100vh-14rem)]'}`}>
      {/* Messages Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-8 px-4 space-y-4">
            <img
              src="/src/assets/images/raihan_analyst_avatar_1798008637300.jpg"
              alt="Raihan AI"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full object-cover border-2 border-blue-900/15 dark:border-blue-400/25"
            />
            <div className="max-w-md space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Ask Raihan about live factory data
              </h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Every response runs server-side RBAC-scoped queries directly against your existing
                Supabase tables with zero hallucinated numbers.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl text-left">
              {RAIHAN_STARTER_PROMPTS.slice(0, compact ? 4 : 6).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/25 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-lg bg-blue-900 dark:bg-blue-600 px-3.5 py-2.5 text-[13px] text-white whitespace-pre-wrap">
                  {msg.text}
                </div>
              </div>
            ) : (
              <AssistantBubble
                key={msg.id}
                msg={msg}
                streaming={isStreaming && idx === messages.length - 1}
                onFollowUp={(q) => void sendMessage(q)}
              />
            )
          )
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                onMessagesChange([]);
              }}
              title="Clear session chat"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about missing dates, ESL-EXT-2, an order #, OTD, or stock..."
            className="flex-1 h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-4 text-xs font-medium text-white disabled:opacity-50 transition-colors shrink-0"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isStreaming ? 'Thinking' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
