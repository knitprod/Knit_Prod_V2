import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EKL_MACHINE_COUNT, ESL_EXT_2_SPEC, formatKg } from '../../../shared/constants.ts';
import type { RaihanChatMessage, RaihanInsightResponse } from '../../../shared/types.ts';
import { apiFetch } from '../../lib/api.ts';
import { RaihanChatPanel } from './RaihanChatPanel.tsx';

export default function RaihanView({
  messages: externalMessages,
  onMessagesChange: externalSetter,
}: {
  messages?: RaihanChatMessage[];
  onMessagesChange?: React.Dispatch<React.SetStateAction<RaihanChatMessage[]>>;
}) {
  const [localMessages, setLocalMessages] = useState<RaihanChatMessage[]>([]);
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
      {/* Main Interactive Streaming Chat Workspace */}
      <div className="xl:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#f4f6f9] dark:bg-[#080c14] overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/raihan_analyst_avatar_1798008637300.jpg"
              alt="Raihan AI"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Raihan AI Executive Analyst
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tool-calling live Supabase queries · Fast & Reasoning tiers
              </p>
            </div>
          </div>
          <span className="hidden sm:inline font-mono text-[11px] text-slate-400">
            RAM-only session
          </span>
        </div>

        <RaihanChatPanel messages={messages} onMessagesChange={setMessages} />
      </div>

      {/* Right Context Rail: Domain Rules & Compliance Snapshot */}
      <div className="xl:col-span-4 space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            ESL-EXT-2 Compliance Rules
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Applied automatically across dashboards, missing-date audits, and Raihan tool calls.
          </p>
          <dl className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Launch cutoff</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.launchCutoffDate}
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Machines</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.machines} MCs
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Daily capacity</dt>
              <dd className="font-mono tabular-nums font-medium">
                {formatKg(ESL_EXT_2_SPEC.dailyCapacityKg)} Kg
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">Target avg / MC</dt>
              <dd className="font-mono tabular-nums font-medium">
                {ESL_EXT_2_SPEC.avgKgPerMachine} Kg
              </dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500 dark:text-slate-400">EKL total machines</dt>
              <dd className="font-mono tabular-nums font-medium">{EKL_MACHINE_COUNT} MCs</dd>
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
            Live Connected Tools
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
            <li>Missing daily production updates audit</li>
            <li>Unit & floor output vs target report</li>
            <li>6-table Order / EWO live lookup</li>
            <li>OTD rollup (Team Leader / Buyer / Order)</li>
            <li>Grey Fabric & Grey Yarn stock summary</li>
            <li>Pace-based order completion ETA forecast</li>
          </ul>
          <p className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
            Strictly scoped to your assigned units, buyers, and permitted tabs.
          </p>
        </div>
      </div>
    </div>
  );
}
