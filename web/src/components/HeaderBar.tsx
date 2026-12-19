import { Flame, Play, RotateCcw, Server, Sparkles } from 'lucide-react';
import { PRESET_OPTIONS, isLiveAwsMode } from '../api';
import type { AwsMeta, PresetId } from '../types';

interface HeaderBarProps {
  selectedPreset: PresetId;
  onSelectPreset: (preset: PresetId) => void;
  onRunRepair: () => void;
  onReset: () => void;
  hasRepair: boolean;
  isLoading: boolean;
  awsMeta: AwsMeta | null;
}

export function HeaderBar({
  selectedPreset,
  onSelectPreset,
  onRunRepair,
  onReset,
  hasRepair,
  isLoading,
  awsMeta,
}: HeaderBarProps) {
  const liveAws = isLiveAwsMode();
  const isLambdaExec = awsMeta ? awsMeta.execution_mode === 'AWS_LAMBDA' : liveAws;

  return (
    <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm sticky top-0 z-30 shadow-xs">
      <div className="max-w-[1880px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Brand Title */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight truncate">
              Shaadi Seating Solver
            </h1>
            <p className="text-xs text-slate-500 font-medium truncate">
              Quiet-Repair Engine for NRI &amp; Luxury Seated Winter Receptions
            </p>
          </div>
        </div>

        {/* Preset Selector Pills */}
        <nav
          aria-label="Scenario Presets"
          className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80"
        >
          {PRESET_OPTIONS.map((preset) => {
            const active = selectedPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isLoading}
                onClick={() => onSelectPreset(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
                title={preset.badge}
              >
                {preset.label}
              </button>
            );
          })}
        </nav>

        {/* Primary CTA + Reset + Live AWS Badge */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={isLoading}
            onClick={onRunRepair}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-60"
          >
            {isLoading ? (
              <span className="h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            ) : (
              <Flame className="w-3.5 h-3.5" />
            )}
            <span>Inject Chaos &amp; Run Quiet Repair</span>
            {!isLoading && <Play className="w-3 h-3 fill-current opacity-85" />}
          </button>

          <button
            type="button"
            disabled={!hasRepair || isLoading}
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="Reset back to Locked v1 seating plan"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to v1</span>
          </button>

          {/* Live AWS Execution Badge */}
          <div
            data-testid="aws-execution-badge"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 tabular-nums"
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                awsMeta
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]'
                  : 'bg-emerald-400/80'
              }`}
            />
            <Server className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-semibold text-slate-900">
              {isLambdaExec ? 'AWS Lambda' : 'Local Fixture Mode'}
            </span>
            {awsMeta ? (
              <>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-slate-600 truncate max-w-[130px]" title={awsMeta.request_id}>
                  {awsMeta.request_id}
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-semibold text-emerald-700">{awsMeta.duration_ms} ms</span>
                <span className="text-slate-300">|</span>
                <span className="font-semibold text-indigo-700">
                  DynamoDB v{awsMeta.dynamodb_version}
                </span>
              </>
            ) : (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500">Locked v1 Ready</span>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
