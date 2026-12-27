import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, Check, Copy, Download, Loader2, X } from 'lucide-react';
import type { RaihanChatMessage } from '../../../shared/types.ts';

interface RaihanSnippingModalProps {
  message: RaihanChatMessage | null;
  onClose: () => void;
}

function renderInlineClean(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-800">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function PrintSafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|[\s\-:|]+\|\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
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
        <div key={`t-${i}`} className="my-2.5 overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-[10.5px]">
            <thead className="bg-[#0f2942] text-white">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className={`px-2 py-1.5 font-semibold whitespace-nowrap ${aligns[hi] || 'text-left'}`}
                  >
                    {renderInlineClean(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => {
                const isTotal = /total/i.test(row[0] ?? '');
                return (
                  <tr
                    key={ri}
                    className={
                      isTotal
                        ? 'bg-slate-100 font-semibold text-slate-900'
                        : ri % 2 === 0
                        ? 'bg-white'
                        : 'bg-slate-50/70'
                    }
                  >
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`border-t border-slate-200 px-2 py-1.5 tabular-nums ${aligns[ci] || 'text-left'}`}
                      >
                        {renderInlineClean(cell)}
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

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc pl-5 space-y-0.5 text-[11px] text-slate-700">
          {items.map((it, ii) => (
            <li key={ii}>{renderInlineClean(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^#{1,4}\s+/.test(line)) {
      blocks.push(
        <h4 key={`h-${i}`} className="mt-3 mb-1 text-xs font-bold text-[#0f2942]">
          {renderInlineClean(line.replace(/^#{1,4}\s+/, ''))}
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
      <p key={`p-${i}`} className="my-1 text-[11.5px] leading-relaxed text-slate-700">
        {renderInlineClean(line)}
      </p>
    );
    i++;
  }

  return <div>{blocks}</div>;
}

export function RaihanSnippingModal({ message, onClose }: RaihanSnippingModalProps) {
  const captureRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'download' | 'copy' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!message) return;
    setFeedback(null);
  }, [message]);

  useEffect(() => {
    if (!message) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  if (!message) return null;

  const title = message.smartPayload?.reportTitle || 'Raihan ERP Intelligence Report';
  const sources = message.sources?.length ? message.sources.join(' · ') : 'Internal ERP Database';
  const generatedLabel = new Date(message.createdAt).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const renderCanvas = async () => {
    if (!captureRef.current) throw new Error('Snapshot card is not ready.');
    const mod = await import('html2canvas');
    const html2canvas = mod.default;
    return html2canvas(captureRef.current, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
  };

  const handleDownload = async () => {
    setBusy('download');
    setFeedback(null);
    try {
      const canvas = await renderCanvas();
      const link = document.createElement('a');
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'report';
      link.download = `epyllion-raihan-${slug}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setFeedback({ kind: 'success', text: 'HD PNG report downloaded.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate PNG image.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    setBusy('copy');
    setFeedback(null);
    try {
      const canvas = await renderCanvas();
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to create image blob.'));
        }, 'image/png');
      });
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy is not supported in this browser. Use Download PNG instead.');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setFeedback({ kind: 'success', text: 'HD snapshot copied to clipboard.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Clipboard copy failed. Try Download PNG.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Snipping Tool — ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">
              <Camera className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-resolution PNG snapshot ready for management reports & messaging.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {busy === 'copy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
              Copy Image
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50"
            >
              {busy === 'download' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 border-b px-5 py-2 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
            }`}
          >
            {feedback.kind === 'success' && <Check className="h-3.5 w-3.5" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex-1 overflow-auto bg-slate-100 p-5 dark:bg-slate-950">
          <div
            ref={captureRef}
            className="mx-auto w-full max-w-[960px] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
                  alt="Raihan"
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-full object-cover border border-slate-200"
                />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Epyllion Knitex Ltd. · Raihan Internal ERP Guide
                  </p>
                  <h3 className="text-lg font-bold tracking-tight text-[#0f2942]">{title}</h3>
                  <p className="text-[11px] text-slate-500">Source: {sources}</p>
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div className="font-semibold text-slate-700">Verified Snapshot</div>
                <div className="tabular-nums">{generatedLabel}</div>
                <div className="text-[10px] text-emerald-700 font-medium">
                  {message.handled ? 'Live Verified Data' : 'Executive Summary'}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <PrintSafeMarkdown content={message.text} />
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[10px] text-slate-400">
              <span>Epyllion Knitex Ltd. — Knitting Performance System V2</span>
              <span>RBAC-Scoped · Confidential Internal Report</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
