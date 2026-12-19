import { AlertOctagon, ArrowRight, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import type { BlockerDiagnostics, Overrides } from '../types';

interface BlockerPanelProps {
  diagnostics: BlockerDiagnostics;
  activeOverrides: Overrides;
  isLoading: boolean;
  onApplyOverride: (overrideKey: keyof Overrides) => void;
}

export function BlockerPanel({
  diagnostics,
  activeOverrides,
  isLoading,
  onApplyOverride,
}: BlockerPanelProps) {
  return (
    <section
      data-testid="blocker-panel"
      className="max-w-[1880px] mx-auto px-4 pb-2"
    >
      <div className="rounded-2xl border-2 border-rose-400 bg-gradient-to-r from-rose-50 via-amber-50/70 to-white p-4 shadow-sm">
        {/* Top Diagnostic Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-rose-950 tracking-tight">
                  UNSOLVABLE / Blocked — 0 Hard Rules Violated (v1 Preserved Intact)
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-600 text-white">
                  Honest Blocker (L4)
                </span>
              </div>
              <p className="text-xs font-semibold text-rose-950 mt-1 leading-relaxed max-w-4xl">
                No valid repair found within our bounded ladder without breaking safety rules — review pre-simulated overrides below
              </p>
              <p className="text-xs text-rose-900/90 mt-0.5 leading-relaxed max-w-4xl">
                {diagnostics.reason_summary}
              </p>
            </div>
          </div>
        </div>

        {/* Blocking Constraints Chips */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 mb-3">
          {diagnostics.blocking_constraints.map((bc, idx) => (
            <div
              key={`${bc.code}-${idx}`}
              className="flex items-start gap-2.5 rounded-xl bg-white/90 border border-rose-200 px-3 py-2 text-xs"
            >
              <AlertOctagon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">
                    {bc.code}
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    Deficit: {bc.deficit_seats} seat(s) · {bc.deficit_wheelchair_slots} wheelchair
                    slot(s)
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {bc.affected_table_ids.map((tid) => (
                      <span
                        key={tid}
                        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700"
                      >
                        {tid}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-slate-700 mt-1 leading-snug">{bc.description}</p>
              </div>
            </div>
          ))}
        </div>

        {/* 3 Override Preview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {diagnostics.override_previews.map((preview) => {
            const feasible = preview.predicted_status === 'SOLVED';
            const alreadyActive = activeOverrides[preview.override_key];
            return (
              <div
                key={preview.override_key}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-all bg-white ${
                  feasible
                    ? 'border-emerald-300 ring-1 ring-emerald-200 shadow-xs'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-slate-900">{preview.label}</span>
                    {feasible ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wide shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Feasible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold uppercase tracking-wide shrink-0">
                        <XCircle className="w-3 h-3" />
                        Unsolvable
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">{preview.description}</p>
                  <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-[11px] text-slate-700">
                    <div className="font-semibold text-slate-900 tabular-nums mb-0.5">
                      Est. Guests Moved: {preview.estimated_moved_guests}
                    </div>
                    <div className="text-slate-600 leading-snug">{preview.tradeoff_summary}</div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isLoading || alreadyActive}
                  onClick={() => onApplyOverride(preview.override_key)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    feasible
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-800 hover:bg-slate-900 text-white'
                  }`}
                >
                  <span>
                    {alreadyActive ? 'Override Active' : 'Apply Override & Re-Run'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
