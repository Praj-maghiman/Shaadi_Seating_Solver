import { AlertTriangle, CheckCircle2, Layers, ShieldCheck, Zap } from 'lucide-react';
import type { DisruptionRequest, RepairResponse, ViewMode } from '../types';
import type { ProofSummary, V1KpiSummary } from '../utils/metrics';

interface KpiBannerProps {
  v1Kpis: V1KpiSummary;
  disruptionRequest: DisruptionRequest;
  repairResponse: RepairResponse | null;
  proof: ProofSummary | null;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
}

export function KpiBanner({
  v1Kpis,
  disruptionRequest,
  repairResponse,
  proof,
  viewMode,
  onChangeViewMode,
}: KpiBannerProps) {
  const isSolved = repairResponse?.status === 'SOLVED';
  const isUnsolvable = repairResponse?.status === 'UNSOLVABLE';
  const hasQrState = Boolean(repairResponse?.quiet_repair.state);
  const hasBaselineState = Boolean(repairResponse?.full_resolve_baseline?.state);

  const qrViolations = repairResponse?.quiet_repair.validation.hard_violations.length ?? 0;

  return (
    <section className="max-w-[1880px] mx-auto px-4 pt-3 pb-2">
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        {/* Left: Before (v1) + After (v2) KPI Comparison */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Baseline v1 Strip */}
          <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 tabular-nums">
            <span className="uppercase tracking-wider text-[10px] font-bold text-slate-500 mr-0.5">
              v1 Locked
            </span>
            <span className="text-slate-900">
              {v1Kpis.seatedGuests}/{v1Kpis.totalGuests} Seated
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-emerald-700">
              {v1Kpis.hardViolations} Hard Violations
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-amber-700">{v1Kpis.heatedFillPct}% Heated Full</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-700">
              {v1Kpis.openFlexTables} Flex {v1Kpis.openFlexTables === 1 ? 'Table' : 'Tables'} Open
            </span>
          </div>

          {/* Pending Chaos Pill before repair, or Side-by-Side Comparison after repair */}
          {!repairResponse && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-semibold">Queued Chaos:</span>
              <span className="truncate max-w-[420px]">{disruptionRequest.scenario_label}</span>
            </div>
          )}

          {isSolved && proof && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Quiet Repair (Ours) Pill */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 tabular-nums shadow-2xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Quiet Repair:</span>
                <span>
                  {proof.quietMoved} guests moved · {qrViolations} violations ·{' '}
                  {proof.familyCohesionPct}% family cohesion
                </span>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                vs
              </span>

              {/* Full Re-Solve Baseline Pill */}
              {repairResponse.full_resolve_baseline && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900 tabular-nums shadow-2xs">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Full Re-Solve (Regenerate-Style Baseline):</span>
                  <span>
                    {proof.alignedBaselineMoved} guests moved — {proof.disruptionRatio}x more
                    disruption, Hungarian-aligned
                  </span>
                </div>
              )}
            </div>
          )}

          {isUnsolvable && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900">
              <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                UNSOLVABLE / Blocked — 0 Hard Rules Violated (v1 Preserved Intact)
              </span>
            </div>
          )}
        </div>

        {/* Right: View Mode Segmented Switch */}
        <div
          role="group"
          aria-label="Floorplan View Mode"
          className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('v1')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'v1'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Locked v1</span>
          </button>

          <button
            type="button"
            disabled={!hasBaselineState}
            onClick={() => onChangeViewMode('baseline')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'baseline'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-rose-700 hover:bg-rose-50'
            }`}
          >
            <span>Full Re-Solve (Regenerate-Style Baseline)</span>
          </button>

          <button
            type="button"
            disabled={!hasQrState}
            onClick={() => onChangeViewMode('quiet_repair')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'quiet_repair'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <span>Quiet Repair (v2 — Ours)</span>
          </button>
        </div>
      </div>
    </section>
  );
}
