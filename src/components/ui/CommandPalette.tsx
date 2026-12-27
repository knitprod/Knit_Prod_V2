import { useEffect, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { ERP_MODULES, type ErpTableName } from '../../../shared/constants.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiFetch } from '../../lib/api.ts';

interface SearchResultItem {
  id: string;
  table: ErpTableName;
  moduleLabel: string;
  title: string;
  subtitle: string;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (tabId: string, searchQuery?: string) => void;
}) {
  const { canAccessTab } = useAuth();
  const [query, setQuery] = useState('');
  const [orderResults, setOrderResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setOrderResults([]);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setOrderResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<{ results: SearchResultItem[] }>(
          `/api/search?q=${encodeURIComponent(query.trim())}`
        );
        if (active) setOrderResults(res.results);
      } catch {
        if (active) setOrderResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  const trimmed = query.trim().toLowerCase();
  const navMatches = ERP_MODULES.filter(
    (m) =>
      canAccessTab(m.id) &&
      (!trimmed ||
        m.label.toLowerCase().includes(trimmed) ||
        m.group.toLowerCase().includes(trimmed))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 pt-20 px-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump and order search"
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a module or search order, buyer, floor..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-3">
          <div>
            <div className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              Modules
            </div>
            {navMatches.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-slate-400">No matching modules.</div>
            ) : (
              <div className="space-y-0.5">
                {navMatches.map((mod) => (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onNavigate(mod.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span>
                      {mod.label}
                      <span className="ml-2 text-xs text-slate-400">· {mod.group}</span>
                    </span>
                    <CornerDownLeft className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {query.trim().length >= 2 && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
              <div className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {searching ? 'Searching records...' : 'Matching Orders & Production Records'}
              </div>
              {!searching && orderResults.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-slate-400">
                  No matching orders found.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {orderResults.map((item) => (
                    <button
                      key={`${item.table}-${item.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate(item.table, item.title);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.moduleLabel}
                          {item.subtitle ? ` · ${item.subtitle}` : ''}
                        </div>
                      </div>
                      <CornerDownLeft className="h-3.5 w-3.5 text-slate-400 shrink-0 ml-2" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
