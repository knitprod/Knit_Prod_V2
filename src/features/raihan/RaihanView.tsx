import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { EKL_MACHINE_COUNT, ESL_EXT_2_SPEC, formatKg } from '../../../shared/constants.ts';
import type { RaihanChatMessage, RaihanInsightResponse } from '../../../shared/types.ts';
import { apiFetch } from '../../lib/api.ts';
import { RaihanChatPanel } from './RaihanChatPanel.tsx';

export default function RaihanView({
  activeTab,
  messages: externalMessages,
  onMessagesChange: externalSetter,
}: {
  activeTab?: string;
  messages?: RaihanChatMessage[];
  onMessagesChange?: React.Dispatch<React.SetStateAction<RaihanChatMessage[]>>;
}) {
  const [localMessages, setLocalMessages] = useState<RaihanChatMessage[]>([]);
  const [canSnipLatest, setCanSnipLatest] = useState(false);
  const snipLatestFnRef = useRef<(() => void) | null>(null);

  const messages = externalMessages ?? localMessages;
  const setMessages = externalSetter ?? setLocalMessages;

  const summaryQuery = useQuery({
    queryKey: ['raihan', 'analyze'],
    queryFn: () =>
      apiFetch<RaihanInsightResponse>('/api/raihan/analyze', { method: 'POST' }),
  });

  const esl = summaryQuery.data?.eslExt2Compliance;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Deterministic-First ERP Chat Workspace */}
      <div className="xl:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#f4f6f9] dark:bg-[#080c14] overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
              alt="Raihan"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Raihan — Internal ERP Guide
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Live verified Factory Database queries · Deterministic-first · RBAC-scoped
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canSnipLatest && (
              <button
                type="button"
                onClick={() => snipLatestFnRef.current?.()}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1 text-[11px] font-medium text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                Snip Latest
              </button>
            )}
            <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
              RAM-only session
            </span>
          </div>
        </div>

        <RaihanChatPanel
          activeTab={activeTab}
          messages={messages}
          onMessagesChange={setMessages}
          onLatestMessageRef={(fn) => {
            snipLatestFnRef.current = fn;
            setCanSnipLatest(Boolean(fn));
          }}
        />
      </div>

      {/* Right Context Rail: Canonical Unit Rules & Live Capabilities */}
      <div className="xl:col-span-4 space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Canonical Unit & Launch Rules
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Normalized automatically so legacy aliases never double-count or trigger false alerts.
          </p>
          <dl className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">ESL-EXT-2 Launch</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.launchCutoffDate}
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">ESL-EXT-2 Machines</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.machines} MCs
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Daily Capacity</dt>
              <dd className="font-mono tabular-nums font-medium">
                {formatKg(ESL_EXT_2_SPEC.dailyCapacityKg)} Kg
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Target Avg / MC</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.avgKgPerMachine} Kg
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">EKL Total Machines</dt>
              <dd className="font-mono tabular-nums font-medium">{EKL_MACHINE_COUNT} MCs</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Sub-Contact Fallback</dt>
              <dd className="font-mono tabular-nums font-medium">153 MCs</dd>
            </div>
            {esl && (
              <>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Pre-launch rows excluded</dt>
                  <dd className="font-mono tabular-nums">{esl.excludedPreLaunchRows}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Legacy ESL-EXT-1 aliases</dt>
                  <dd className="font-mono tabular-nums">{esl.legacyAliasCount}</dd>
                </div>
              </>
            )}
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-5 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Trained ERP Modules
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
            <li>Datewise missing production updates</li>
            <li>Monthly In-House / Sub-Contact unit summaries</li>
            <li>Daily, Today & Yesterday floor reports</li>
            <li>7-day trend & weighted momentum forecast</li>
            <li>Quality, rejects, needles, sinkers, oil & spares</li>
            <li>6-table Order / EWO lookups + follow-up routing</li>
            <li>Completion ETA forecast (180 kg/MC/day standard)</li>
            <li>HD Snipping Cards for Orders, Yarn Stock & Reports</li>
          </ul>
          <p className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
            Answers are strictly scoped to your assigned units, buyers, and permitted tabs.
          </p>
        </div>
      </div>
    </div>
  );
}
