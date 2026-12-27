import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import type { RaihanChatMessage } from '../../../shared/types.ts';
import { RaihanChatPanel } from './RaihanChatPanel.tsx';

export function RaihanDrawer({
  open,
  onClose,
  activeTab,
  messages,
  onMessagesChange,
}: {
  open: boolean;
  onClose: () => void;
  activeTab?: string;
  messages: RaihanChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<RaihanChatMessage[]>>;
}) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px] no-print"
      onClick={onClose}
    >
      <aside
        className={`flex flex-col h-full bg-[#f4f6f9] dark:bg-[#080c14] border-l border-slate-200 dark:border-slate-800 shadow-2xl transition-[width] duration-200 ${
          expanded ? 'w-full max-w-4xl' : 'w-full max-w-lg'
        }`}
        onClick={(e) => e.stopPropagation()}
        aria-label="Raihan ERP Assistant"
      >
        <div className="h-14 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
              alt="Raihan"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                Raihan
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Internal ERP Guide · Ctrl+J
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Dock panel' : 'Expand panel'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close drawer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0">
          <RaihanChatPanel
            compact
            activeTab={activeTab}
            messages={messages}
            onMessagesChange={onMessagesChange}
          />
        </div>
      </aside>
    </div>
  );
}
