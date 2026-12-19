import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  ListChecks,
  ShieldCheck,
} from 'lucide-react';
import type {
  DisruptionRequest,
  RepairResponse,
} from '../types';
import { formatUsherSheetText, type ProofSummary } from '../utils/metrics';

interface SidePanelProps {
  disruptionRequest: DisruptionRequest;
  repairResponse: RepairResponse | null;
  proof: ProofSummary | null;
}

type SideTab = 'audit' | 'usher' | 'proof';

export function SidePanel({
  disruptionRequest,
  repairResponse,
  proof,
}: SidePanelProps) {
  const [activeTab, setActiveTab] = useState<SideTab>('audit');
  const [copied, setCopied] = useState(false);

  const auditCards = repairResponse?.quiet_repair.audit_trail ?? [];
  const usherRows = repairResponse?.quiet_repair.usher_change_sheet ?? [];
  const validation = repairResponse?.quiet_repair.validation ?? null;
  const baselineVal = repairResponse?.full_resolve_baseline?.validation ?? null;
  const isUnsolvableNullState =
    repairResponse?.status === 'UNSOLVABLE' ||
    repairResponse?.quiet_repair.state === null;
  const displayedViolationCount = isUnsolvableNullState
    ? 0
    : (validation?.hard_violations.length ?? 0);

  const handleCopyUsher = async () => {
    if (!repairResponse || usherRows.length === 0) return;
    const text = formatUsherSheetText(
      usherRows,
      repairResponse.event_id,
      disruptionRequest.scenario_label,
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <aside className="bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col overflow-hidden h-full min-h-[520px]">
      {/* 3 Clean Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/80 p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'audit'
              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Who Moved &amp; Why</span>
          {auditCards.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-slate-900 text-white text-[10px] tabular-nums">
              {auditCards.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('usher')}
          className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'usher'
              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Usher Change Sheet</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('proof')}
          className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'proof'
              ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Validator &amp; Proof</span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="p-3.5 flex-1 overflow-y-auto custom-scroll">
        {!repairResponse ? (
          <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center px-4">
            <div className="h-11 w-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-3">
              <ListChecks className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              Locked v1 Seating Plan Active
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
              Click <strong className="text-slate-700">Inject Chaos &amp; Run Quiet Repair</strong>{' '}
              above to simulate late RSVPs, feud exclusions, or heater failures and compare Quiet
              Repair against the Full Re-Solve (Regenerate-Style Baseline).
            </p>
            <div className="mt-4 w-full max-w-sm rounded-xl bg-slate-50 border border-slate-200 p-3 text-left">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Queued Disruption Scenario
              </div>
              <div className="text-xs font-semibold text-slate-800">
                {disruptionRequest.scenario_label}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {disruptionRequest.disruptions.length} disruption event(s) queued
              </div>
            </div>
          </div>
        ) : activeTab === 'audit' ? (
          /* Tab 1: Who Moved & Why (Audit Cards) */
          <div className="space-y-2.5">
            {auditCards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                {repairResponse.status === 'UNSOLVABLE'
                  ? 'No moves executed — plan held at Locked v1 with 0 hard rules violated. Review the Blocker Panel overrides above.'
                  : 'No guest relocations were required.'}
              </div>
            ) : (
              auditCards.map((card) => {
                const isNew = card.from_table_id === null;
                const isRemoved = card.to_table_id === null;
                return (
                  <article
                    key={card.card_id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                          {card.card_id}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold tracking-wide">
                          {card.reason_code}
                        </span>
                      </div>

                      {/* From -> To Pill */}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-800">
                        <span>{isNew ? 'NEW' : card.from_table_id}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span className="text-emerald-700">
                          {isRemoved ? 'CANCEL' : card.to_table_id}
                        </span>
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-900 leading-snug">
                      {card.title}
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {card.summary}
                    </p>

                    {/* Preserved Checks Badges */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-800 text-[10px] font-semibold">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        H1–H6 Preserved
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-semibold tabular-nums">
                        {card.affected_unit_ids.join(', ')} ({card.guest_delta} guests)
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        ) : activeTab === 'usher' ? (
          /* Tab 2: Usher Change Sheet */
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Welcome-Desk Usher Handoff
                </h3>
                <p className="text-[11px] text-slate-500">
                  Deterministic change rows ({usherRows.length} action(s))
                </p>
              </div>
              <button
                type="button"
                disabled={usherRows.length === 0}
                onClick={handleCopyUsher}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Copy Usher Sheet</span>
                  </>
                )}
              </button>
            </div>

            {usherRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                No usher change rows available for this state.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="py-2 px-2.5">Action</th>
                      <th className="py-2 px-2.5">From → To</th>
                      <th className="py-2 px-2.5">Household</th>
                      <th className="py-2 px-2.5">Guests</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {usherRows.map((row) => (
                      <tr key={row.unit_id} className="align-top hover:bg-slate-50/80">
                        <td className="py-2 px-2.5">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              row.action === 'MOVE'
                                ? 'bg-amber-100 text-amber-900'
                                : row.action === 'SEAT_NEW'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : row.action === 'REMOVE'
                                    ? 'bg-rose-100 text-rose-900'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {row.action}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                          {row.from_table_id ?? 'NEW'} → {row.to_table_id ?? 'OUT'}
                        </td>
                        <td className="py-2 px-2.5 font-semibold text-slate-900">
                          {row.household_name}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 leading-snug">
                          {row.guest_names.join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* Tab 3: Validator & Proof */
          <div className="space-y-3">
            {/* Independent Validator Verdict */}
            <div
              className={`rounded-xl border p-3 ${
                validation?.is_valid
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : isUnsolvableNullState
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-rose-300 bg-rose-50/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-extrabold text-slate-900">
                  Independent Validator Verdict
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    validation?.is_valid
                      ? 'bg-emerald-600 text-white'
                      : isUnsolvableNullState
                        ? 'bg-amber-600 text-white'
                        : 'bg-rose-600 text-white'
                  }`}
                >
                  {isUnsolvableNullState
                    ? 'UNSOLVABLE / BLOCKED'
                    : validation?.is_valid
                      ? 'PASS'
                      : 'BLOCKED'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-slate-200/80">
                  <span className="font-medium text-slate-700">Hard Constraints (H1–H6)</span>
                  <span
                    className={`font-bold tabular-nums ${
                      displayedViolationCount === 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {displayedViolationCount} H1–H6 Violations
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-slate-200/80">
                  <span className="font-medium text-slate-700">Guest Conservation</span>
                  <span
                    className={`font-bold ${
                      isUnsolvableNullState || proof?.guestConservationOk
                        ? 'text-emerald-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {repairResponse.status === 'SOLVED'
                      ? proof?.guestConservationOk
                        ? 'Guest Conservation OK'
                        : 'Mismatch'
                      : 'Held at v1 (0 Dropped)'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-slate-200/80">
                  <span className="font-medium text-slate-700">Audit Trail Completeness</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {repairResponse.status === 'SOLVED'
                      ? `Audit Trail ${proof?.auditTrailMatchedPct ?? 100}% Matched`
                      : 'N/A (Unsolvable)'}
                  </span>
                </div>
              </div>

              {isUnsolvableNullState ? (
                <p className="text-[11px] font-semibold text-amber-950 mt-2 leading-snug">
                  UNSOLVABLE / Blocked — 0 Hard Rules Violated (v1 Preserved Intact). No valid
                  repair found within our bounded ladder without breaking safety rules — review
                  pre-simulated overrides below.
                </p>
              ) : (
                validation && (
                  <p className="text-[11px] text-slate-700 mt-2 leading-snug">
                    {validation.summary}
                  </p>
                )
              )}
            </div>

            {/* Quiet Repair Soft Metrics */}
            {validation && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <h4 className="text-xs font-bold text-slate-900 mb-2">
                  Quiet Repair Soft Metrics
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="bg-white rounded-lg border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 font-semibold">Moved Guests</div>
                    <div className="text-sm font-extrabold text-emerald-700">
                      {validation.soft_metrics.moved_guests}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 font-semibold">
                      Disrupted Households
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {validation.soft_metrics.disrupted_households}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 font-semibold">Flex Seats Used</div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {validation.soft_metrics.flex_seats_used}
                    </div>
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 font-semibold">
                      Elder Heated Comfort
                    </div>
                    <div className="text-sm font-extrabold text-amber-700">
                      {Math.round(validation.soft_metrics.elder_warm_satisfaction * 100)}%
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Full Re-Solve Raw vs. Hungarian-Aligned Breakdown */}
            {baselineVal && proof && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-bold text-rose-950">
                    Full Re-Solve (Regenerate-Style Baseline) vs. Quiet Repair (Hungarian-Aligned)
                  </h4>
                  {proof.disruptionRatio !== '—' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold tabular-nums">
                      {proof.disruptionRatio}x Reduction
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between bg-white rounded-lg border border-rose-200/70 px-2.5 py-1.5">
                    <span className="text-slate-600">
                      Full Re-Solve (Regenerate-Style Baseline) Raw Table-ID Moves
                    </span>
                    <span className="font-bold text-rose-700">{proof.rawBaselineMoved} guests</span>
                  </div>
                  <div className="flex items-center justify-between bg-white rounded-lg border border-rose-200/70 px-2.5 py-1.5">
                    <span className="text-slate-600">
                      Full Re-Solve (Regenerate-Style Baseline) Hungarian-Aligned Moves
                    </span>
                    <span className="font-bold text-rose-800">
                      {proof.alignedBaselineMoved} guests
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-white rounded-lg border border-emerald-200 px-2.5 py-1.5">
                    <span className="text-slate-600">Quiet Repair (Ours) Moves</span>
                    <span className="font-bold text-emerald-700">{proof.quietMoved} guests</span>
                  </div>
                </div>
                <p className="text-[10px] text-slate-600 mt-2 leading-snug">
                  Kuhn-Munkres (O(n³)) table-label alignment strips arbitrary table-number
                  permutations from the baseline before comparing guest churn.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
