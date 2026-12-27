import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Camera, Check, ChevronUp, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import {
  getTabStarterPrompts,
  type RaihanSmartResponsePayload,
} from '../../../shared/raihanSmartEngine.ts';
import type { RaihanChatMessage } from '../../../shared/types.ts';
import type { KnittingStatusOrder } from '../../../shared/knittingStatusEngine.ts';
import type {
  GreyFabricItem,
  GreyFabricOrderGroup,
  GreyYarnOrderGroup,
} from '../../../shared/inventoryEngine.ts';
import { KnittingOrderSnippingModal } from '../knitting/KnittingOrderSnippingModal.tsx';
import { GreyYarnSnippingModal } from '../inventory/GreyYarnSnippingModal.tsx';
import { GreyFabricSnippingModal } from '../inventory/GreyFabricSnippingModal.tsx';
import {
  YarnAllocationSnippingModal,
  type YarnAllocationSnapData,
} from '../yarnAllocation/YarnAllocationSnippingModal.tsx';
import { RaihanCard } from './RaihanCards.tsx';
import { RaihanOrderResultCard } from './RaihanOrderResultCard.tsx';
import { RaihanSnippingModal } from './RaihanSnippingModal.tsx';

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
      const aligns = parseRow(lines[i + 1]).map((c) =>
        c.endsWith(':') && !c.startsWith(':') ? 'text-right' : 'text-left'
      );
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800"
        >
          <table className="w-full text-[11.5px] border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className={`px-2.5 py-2 font-semibold whitespace-nowrap border-b border-slate-200 dark:border-slate-800 ${
                      aligns[hi] || 'text-left'
                    }`}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {bodyRows.map((row, ri) => {
                const isSummary = /total|subtotal/i.test(row[0] ?? '');
                return (
                  <tr
                    key={ri}
                    className={
                      isSummary
                        ? 'bg-slate-50/90 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100'
                        : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/25'
                    }
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`px-2 py-1.5 font-mono text-[11px] tabular-nums align-top ${
                          aligns[ci] === 'text-right' ? 'whitespace-nowrap' : 'break-words max-w-[200px]'
                        } ${aligns[ci] || 'text-left'}`}
                      >
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                );
              })}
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
          className="mt-3 mb-1 font-display text-xs font-semibold text-slate-900 dark:text-slate-100"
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

type SnapModuleKind =
  | 'knitting_status'
  | 'grey_yarn'
  | 'yarn_allocation'
  | 'grey_fabric'
  | 'full_report';

interface SnapOption {
  kind: SnapModuleKind;
  label: string;
  meta: string;
}

function getSnapOptions(msg: RaihanChatMessage): SnapOption[] {
  const sp = msg.smartPayload;
  if (!sp) return [{ kind: 'full_report', label: 'Full Report', meta: 'Summary PNG' }];
  const options: SnapOption[] = [];
  if (sp.orderData) {
    options.push({
      kind: 'knitting_status',
      label: 'Knitting Status',
      meta: `${sp.orderData.itemCount} line${sp.orderData.itemCount === 1 ? '' : 's'}`,
    });
  }
  if (sp.greyYarnOrderGroup) {
    options.push({
      kind: 'grey_yarn',
      label: 'Grey Yarn',
      meta: `${sp.greyYarnOrderGroup.itemCount} lot${sp.greyYarnOrderGroup.itemCount === 1 ? '' : 's'}`,
    });
  }
  if ((sp.yarnAllocations?.length ?? 0) > 0) {
    const n = sp.yarnAllocations.length;
    options.push({
      kind: 'yarn_allocation',
      label: 'Yarn Allocation',
      meta: `${n} group${n === 1 ? '' : 's'}`,
    });
  }
  if ((sp.greyStockItems?.length ?? 0) > 0) {
    const n = sp.greyStockItems.length;
    options.push({
      kind: 'grey_fabric',
      label: 'Grey Fabric Stock',
      meta: `${n} row${n === 1 ? '' : 's'}`,
    });
  }
  options.push({
    kind: 'full_report',
    label: 'Full Report',
    meta: options.length > 0 ? 'All sections' : 'Summary PNG',
  });
  return options;
}

function resolveDefaultSnapKind(msg: RaihanChatMessage): SnapModuleKind {
  const sp = msg.smartPayload;
  const options = getSnapOptions(msg);
  if (!sp) return 'full_report';
  if (sp.viewMode === 'allocation' && options.some((o) => o.kind === 'yarn_allocation')) {
    return 'yarn_allocation';
  }
  if (sp.viewMode === 'grey_stock' && options.some((o) => o.kind === 'grey_fabric')) {
    return 'grey_fabric';
  }
  if (sp.viewMode === 'grey_yarn_stock' && options.some((o) => o.kind === 'grey_yarn')) {
    return 'grey_yarn';
  }
  if (sp.viewMode === 'production' && options.some((o) => o.kind === 'knitting_status')) {
    return 'knitting_status';
  }
  return options[0]?.kind ?? 'full_report';
}

function buildYarnAllocationSnap(msg: RaihanChatMessage): YarnAllocationSnapData | null {
  const sp = msg.smartPayload;
  if (!sp || (sp.yarnAllocations?.length ?? 0) === 0) return null;
  const rData = (sp.reportData ?? {}) as {
    totalYarnReq?: number;
    totalYarnAlloc?: number;
    yarnAllocBalance?: number;
    pmcStatus?: string | null;
  };
  const sumItems = sp.yarnAllocations.reduce((s, r) => s + r.allocatedQty, 0);
  const totalAllocated =
    typeof rData.totalYarnAlloc === 'number' && !sp.filterColor && rData.totalYarnAlloc > 0
      ? rData.totalYarnAlloc
      : sumItems;
  const totalRequired =
    typeof rData.totalYarnReq === 'number' ? rData.totalYarnReq : totalAllocated;
  const balance =
    typeof rData.yarnAllocBalance === 'number' && !sp.filterColor
      ? rData.yarnAllocBalance
      : totalRequired - totalAllocated;

  return {
    orderNo: sp.orderData?.orderNo ?? sp.activeOrderNo ?? 'Order',
    buyerName: sp.orderData?.buyerName ?? sp.greyYarnOrderGroup?.buyerName ?? '—',
    teamLeader: sp.orderData?.teamLeader ?? '—',
    status: rData.pmcStatus ? `PMC ${rData.pmcStatus}` : sp.orderData?.condition ?? '',
    filterColor: sp.filterColor ?? null,
    totalRequired,
    totalAllocated,
    balance,
    items: sp.yarnAllocations,
  };
}

function buildGreyFabricSnap(msg: RaihanChatMessage): GreyFabricOrderGroup | null {
  const sp = msg.smartPayload;
  if (!sp || (sp.greyStockItems?.length ?? 0) === 0) return null;
  const rows = sp.greyStockItems;
  const orderNo = rows[0]?.orderNo || sp.orderData?.orderNo || sp.activeOrderNo || 'Order';
  const items: GreyFabricItem[] = rows.map((r, i) => ({
    id: `gfs-${orderNo}-${i}`,
    orderNo: r.orderNo || orderNo,
    buyerName: r.buyer || sp.orderData?.buyerName || '—',
    ownerUnit: r.ownerUnit || '—',
    fabType: r.fabType || '—',
    colour: r.colour || '—',
    fabStyle: r.fabStyle || '—',
    status: sp.orderData?.condition ?? 'Running',
    completionDate: '',
    completionIso: '',
    completionTs: 0,
    netReceivedQty: r.netReceivedQty,
    netIssuedQty: r.netIssuedQty,
    stockQty: r.stockQty,
    matchedGreyQty: r.totalGreyQty,
    code: '',
    doubleCount: '',
    customFields: {},
  }));
  const totalNetReceived = items.reduce((s, x) => s + x.netReceivedQty, 0);
  const totalNetIssued = items.reduce((s, x) => s + x.netIssuedQty, 0);
  const totalGreyStock = items.reduce((s, x) => s + x.stockQty, 0);
  const matchedOrderGreyQty = items.reduce((s, x) => s + x.matchedGreyQty, 0);
  const issuedPct =
    totalNetReceived > 0 ? Math.round((totalNetIssued / totalNetReceived) * 1000) / 10 : 0;

  return {
    id: `gfs-grp-${orderNo}`,
    orderNo,
    status: sp.orderData?.condition ?? 'Running',
    statusSource: sp.orderData ? 'knitting' : 'file',
    completionDate: '',
    completionIso: '',
    completionTs: 0,
    buyerName: rows[0]?.buyer || sp.orderData?.buyerName || '—',
    ownerUnits: Array.from(new Set(items.map((x) => x.ownerUnit).filter((u) => u && u !== '—'))),
    totalNetReceived,
    totalNetIssued,
    totalGreyStock,
    greyRequired: totalGreyStock,
    matchedOrderGreyQty,
    issuedPct,
    itemCount: items.length,
    colors: Array.from(new Set(items.map((x) => x.colour).filter(Boolean))),
    fabTypes: Array.from(new Set(items.map((x) => x.fabType).filter(Boolean))),
    items,
  };
}

function AssistantBubble({
  msg,
  loading,
  onFollowUp,
  onSnip,
}: {
  msg: RaihanChatMessage;
  loading: boolean;
  onFollowUp: (q: string) => void;
  onSnip: (msg: RaihanChatMessage, kind: SnapModuleKind) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [snapMenuOpen, setSnapMenuOpen] = useState(false);
  const snapMenuRef = useRef<HTMLDivElement | null>(null);
  const snapOptions = getSnapOptions(msg);
  const hasMultipleModules = snapOptions.length > 1;

  useEffect(() => {
    if (!snapMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (snapMenuRef.current && !snapMenuRef.current.contains(e.target as Node)) {
        setSnapMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSnapMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [snapMenuOpen]);

  return (
    <div className="flex items-start gap-3">
      <img
        src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
        alt="Raihan"
        referrerPolicy="no-referrer"
        className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5"
      />
      <div className="flex-1 min-w-0 space-y-2.5">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">Raihan</span>
              {!loading && msg.handled && (
                <span className="rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                  Live Verified
                </span>
              )}
              {!loading && !msg.handled && msg.modelTier === 'fast' && (
                <span className="font-mono text-[10px] text-slate-400">· Guided Summary</span>
              )}
              {msg.smartPayload?.activeOrderNo && (
                <span className="font-mono text-[10px] text-blue-700 dark:text-blue-300">
                  · #{msg.smartPayload.activeOrderNo}
                </span>
              )}
              {loading && (
                <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Querying Factory Database...
                </span>
              )}
            </div>
            {!loading && msg.text && (
              <div className="flex items-center gap-1.5 shrink-0">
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
              </div>
            )}
          </div>

          {msg.error && (
            <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {msg.error}
            </div>
          )}

          {msg.text &&
            (() => {
              const sp = msg.smartPayload;
              const isOrderStructured =
                sp &&
                sp.reportKind &&
                [
                  'order_full',
                  'production_only',
                  'allocation_only',
                  'grey_stock_only',
                  'grey_yarn_stock_only',
                  'color_filter',
                ].includes(sp.reportKind) &&
                (sp.orderData ||
                  (sp.yarnAllocations?.length ?? 0) > 0 ||
                  (sp.greyStockItems?.length ?? 0) > 0 ||
                  (sp.greyYarnStockItems?.length ?? 0) > 0);
              return isOrderStructured ? (
                <RaihanOrderResultCard payload={sp} />
              ) : (
                <SafeMarkdown content={msg.text} />
              );
            })()}

          {msg.cards && msg.cards.length > 0 && (
            <div className="space-y-3 pt-1">
              {msg.cards.map((card, i) => (
                <RaihanCard key={`${card.type}-${i}`} card={card} />
              ))}
            </div>
          )}

          {/* Unified Single Snap Button at the End of Response */}
          {!loading && msg.text && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
              <div className="text-[10px] text-slate-400">
                {msg.sources && msg.sources.length > 0 ? `Sources: ${msg.sources.join(' · ')}` : ''}
              </div>
              <div className="relative" ref={snapMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (hasMultipleModules) {
                      setSnapMenuOpen((v) => !v);
                    } else {
                      onSnip(msg, 'full_report');
                    }
                  }}
                  aria-haspopup={hasMultipleModules ? 'menu' : undefined}
                  aria-expanded={hasMultipleModules ? snapMenuOpen : undefined}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-[11px] font-semibold text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Create Snap</span>
                  {hasMultipleModules && (
                    <ChevronUp
                      className={`h-3 w-3 transition-transform ${snapMenuOpen ? 'rotate-180' : ''}`}
                    />
                  )}
                </button>

                {hasMultipleModules && snapMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Choose module snapshot"
                    className="absolute right-0 bottom-full mb-1.5 z-30 w-56 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1"
                  >
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      Select Module Snap
                    </div>
                    {snapOptions.map((opt) => (
                      <button
                        key={opt.kind}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSnapMenuOpen(false);
                          onSnip(msg, opt.kind);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-900 dark:hover:text-blue-200 transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 font-medium">
                          <Camera className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          {opt.label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{opt.meta}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {!loading && msg.followUps && msg.followUps.length > 0 && (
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
  activeTab,
  messages,
  onMessagesChange,
  onLatestMessageRef,
}: {
  compact?: boolean;
  activeTab?: string;
  messages: RaihanChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<RaihanChatMessage[]>>;
  onLatestMessageRef?: (openLatest: (() => void) | null) => void;
}) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeOrderNo, setActiveOrderNo] = useState<string | null>(null);
  const [snipOrder, setSnipOrder] = useState<KnittingStatusOrder | null>(null);
  const [snipGreyYarn, setSnipGreyYarn] = useState<GreyYarnOrderGroup | null>(null);
  const [snipYarnAlloc, setSnipYarnAlloc] = useState<YarnAllocationSnapData | null>(null);
  const [snipGreyFabric, setSnipGreyFabric] = useState<GreyFabricOrderGroup | null>(null);
  const [snipGeneral, setSnipGeneral] = useState<RaihanChatMessage | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openSnipForMessage = (msg: RaihanChatMessage, requestedKind?: SnapModuleKind) => {
    const kind = requestedKind ?? resolveDefaultSnapKind(msg);
    if (kind === 'knitting_status' && msg.smartPayload?.orderData) {
      setSnipOrder(msg.smartPayload.orderData);
      return;
    }
    if (kind === 'grey_yarn' && msg.smartPayload?.greyYarnOrderGroup) {
      setSnipGreyYarn(msg.smartPayload.greyYarnOrderGroup);
      return;
    }
    if (kind === 'yarn_allocation') {
      const snap = buildYarnAllocationSnap(msg);
      if (snap) {
        setSnipYarnAlloc(snap);
        return;
      }
    }
    if (kind === 'grey_fabric') {
      const snap = buildGreyFabricSnap(msg);
      if (snap) {
        setSnipGreyFabric(snap);
        return;
      }
    }
    setSnipGeneral(msg);
  };

  useEffect(() => {
    if (!onLatestMessageRef) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && Boolean(m.text) && !m.error);
    if (!latestAssistant) {
      onLatestMessageRef(null);
      return;
    }
    onLatestMessageRef(() => openSnipForMessage(latestAssistant));
  }, [messages, onLatestMessageRef]);

  const sendMessage = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || isLoading) return;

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
      sources: [],
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1200),
    }));

    onMessagesChange((prev) => [...prev, userMsg, placeholder]);
    setInput('');
    setIsLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistant = (updater: (m: RaihanChatMessage) => RaihanChatMessage) => {
      onMessagesChange((prev) => prev.map((m) => (m.id === assistantId ? updater(m) : m)));
    };

    try {
      const res = await fetch('/api/chat/raihan', {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Epyllion-ERP-V2',
        },
        body: JSON.stringify({
          message: question,
          history: historySnapshot,
          activeOrderNo,
          activeTab: activeTab ?? null,
        }),
      });

      const data = (await res.json().catch(() => null)) as
        | (RaihanSmartResponsePayload & { error?: string })
        | null;

      if (!res.ok || !data) {
        patchAssistant((m) => ({
          ...m,
          error: data?.error || `Unable to reach Raihan (${res.status}).`,
        }));
        return;
      }

      if (data.activeOrderNo !== undefined) {
        setActiveOrderNo(data.activeOrderNo ?? null);
      }

      patchAssistant((m) => ({
        ...m,
        text: data.reply || "Looks like there isn't any data for that.",
        handled: data.handled,
        modelTier: data.modelTier ?? (data.handled ? 'deterministic' : 'fast'),
        sources: Array.isArray(data.sources) ? data.sources : ['Internal ERP Database'],
        followUps: Array.isArray(data.followUps) ? data.followUps : [],
        smartPayload: data,
      }));
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        patchAssistant((m) => ({
          ...m,
          error: 'Connection interrupted. Please try again.',
        }));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const starterPrompts = getTabStarterPrompts(activeTab);

  return (
    <div className={`flex flex-col ${compact ? 'h-full' : 'min-h-[560px] h-[calc(100vh-14rem)]'}`}>
      {/* Active Order Memory Strip */}
      {activeOrderNo && (
        <div className="flex items-center justify-between gap-2 border-b border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-1.5 text-[11px] text-blue-900 dark:text-blue-200">
          <span>
            Active Order Context: <strong className="font-mono">{activeOrderNo}</strong>{' '}
            <span className="text-blue-700/80 dark:text-blue-300/80">
              — follow-ups like Allocation, Grey Stock, Forecast apply to this order
            </span>
          </span>
          <button
            type="button"
            onClick={() => setActiveOrderNo(null)}
            className="text-[10px] font-medium underline hover:no-underline shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* Messages Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-8 px-4 space-y-4">
            <div className="h-24 w-24 rounded-full overflow-hidden border-2 border-blue-900/15 dark:border-blue-400/25 shadow-sm shrink-0">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
                alt="Raihan"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover scale-[1.18]"
              />
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Hey there! Raihan here!
              </h3>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Ask about missing updates, monthly summaries, daily floor reports, quality losses,
                or any Order / EWO number. Every number is grounded directly in live Factory
                Database records scoped to your permissions.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl text-left">
              {starterPrompts.slice(0, compact ? 4 : 6).map((prompt) => (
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
                loading={isLoading && idx === messages.length - 1}
                onFollowUp={(q) => void sendMessage(q)}
                onSnip={openSnipForMessage}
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
                setActiveOrderNo(null);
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
            placeholder={
              activeOrderNo
                ? `Ask about ${activeOrderNo} (Allocation, Grey Stock, Forecast, Color) or another query...`
                : 'Ask about missing dates, ESL-EXT-2, monthly summary, order #, or stock...'
            }
            className="flex-1 h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-4 text-xs font-medium text-white disabled:opacity-50 transition-colors shrink-0"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isLoading ? 'Checking' : 'Send'}</span>
          </button>
        </form>
      </div>

      {/* HD Snipping Modals */}
      <KnittingOrderSnippingModal order={snipOrder} onClose={() => setSnipOrder(null)} />
      <GreyYarnSnippingModal order={snipGreyYarn} onClose={() => setSnipGreyYarn(null)} />
      <YarnAllocationSnippingModal data={snipYarnAlloc} onClose={() => setSnipYarnAlloc(null)} />
      <GreyFabricSnippingModal
        order={snipGreyFabric}
        hasOwnerUnit={Boolean(snipGreyFabric && snipGreyFabric.ownerUnits.length > 0)}
        onClose={() => setSnipGreyFabric(null)}
      />
      <RaihanSnippingModal message={snipGeneral} onClose={() => setSnipGeneral(null)} />
    </div>
  );
}
