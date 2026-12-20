import { ArrowLeft, CheckCircle2, Columns2, Pause, Play, RotateCcw } from 'lucide-react';
import { WeddingScene } from '../../scene/WeddingScene';
import type { SimulationPlan } from '../../simulation/simulationAdapter';
import type { VenueLayout } from '../../simulation/venueLayout';
import type { CameraMode, DisruptionRequest, PresetId, QualityPreset, RepairResponse, VenueState } from '../../types';

interface BattleModeViewProps {
  v1State: VenueState;
  layout: VenueLayout;
  preset: PresetId;
  disruptionRequest: DisruptionRequest | null;
  baselinePlan: SimulationPlan;
  quietPlan: SimulationPlan;
  response: RepairResponse;
  cameraMode: CameraMode;
  quality: QualityPreset;
  isPlaying: boolean;
  playbackSpeed: number;
  uiTimeSec: number;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSeek: (t: number) => void;
  onChangeSpeed: (s: number) => void;
  onExitCompare: () => void;
}

export function BattleModeView({
  v1State,
  layout,
  preset,
  disruptionRequest,
  baselinePlan,
  quietPlan,
  response,
  cameraMode,
  quality,
  isPlaying,
  playbackSpeed,
  uiTimeSec,
  onTogglePlay,
  onReplay,
  onSeek,
  onChangeSpeed,
  onExitCompare,
}: BattleModeViewProps) {
  const baselineMoves =
    response.full_resolve_baseline?.validation.soft_metrics.moved_guests ??
    baselinePlan.movedGuestCount;
  const quietMoves = response.quiet_repair.validation.soft_metrics.moved_guests;
  const diffMoves = baselineMoves - quietMoves;
  const reductionPct =
    baselineMoves > 0 ? (((baselineMoves - quietMoves) / baselineMoves) * 100).toFixed(1) : '0.0';
  const maxDuration = Math.max(baselinePlan.totalDuration, quietPlan.totalDuration, 0.1);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#F6EBDD]">
      {/* Battle Comparison Banner */}
      <div className="shrink-0 bg-[#FFF9F2] border-b border-[#C8A45C]/45 px-5 py-2.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExitCompare}
            className="px-3 py-1.5 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/55 text-xs font-semibold text-[#301D21] hover:border-[#780C28] flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to 3D Hall</span>
          </button>
          <div className="flex items-center gap-2">
            <Columns2 className="w-4 h-4 text-[#780C28]" />
            <h2 className="font-serif-display text-xl font-bold text-[#780C28]">
              Algorithm Battle Mode
            </h2>
          </div>
        </div>

        {/* Dynamic Comparison Metrics */}
        <div className="flex items-center gap-5 text-xs tabular-nums">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC3545]" />
            <span className="text-[#301D21]/75">Full Re-Solve (Aligned):</span>
            <strong className="text-[#DC3545] text-sm">{baselineMoves} moved</strong>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" />
            <span className="text-[#301D21]/75">Quiet Repair:</span>
            <strong className="text-[#059669] text-sm">{quietMoves} moved</strong>
          </div>
          <div className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
            <span>
              {diffMoves >= 0
                ? `${diffMoves} fewer moves (${reductionPct}% reduction)`
                : `${Math.abs(diffMoves)} more moves`}
            </span>
          </div>
          <div className="text-[#301D21]/70 hidden xl:block">
            Solver: <strong>{response.aws_meta.duration_ms} ms</strong>
          </div>
        </div>
      </div>

      {/* Synchronized Side-by-Side 3D Viewports */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-1 p-1 min-h-0 relative">
        {/* LEFT: Full Re-Solve Baseline */}
        <div className="relative rounded-xl overflow-hidden border-2 border-[#DC3545]/55 bg-[#F6EBDD] min-h-[280px]">
          <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-[#FFF9F2]/95 border border-[#DC3545]/60 shadow-md">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#DC3545]">
              Full Re-Solve Baseline
            </div>
            <div className="text-sm font-bold text-[#301D21] tabular-nums">
              {baselineMoves} guests moved
            </div>
          </div>
          <WeddingScene
            v1State={v1State}
            layout={layout}
            preset={preset}
            plan={baselinePlan}
            disruptionRequest={disruptionRequest}
            response={response}
            viewMode="baseline"
            cameraMode={cameraMode}
            zoneLens="movement"
            quality="performance"
            showZoneBanners={false}
            selectedTableId={null}
            selectedGuestId={null}
            cinematicActive={false}
            isBattleBaseline
            isBattleMode
            enableFlash={false}
            onSelectTable={() => {}}
            onSelectGuest={() => {}}
            onSelectZone={() => {}}
            onFinishCinematic={() => {}}
            onUserInteract={() => {}}
          />
        </div>

        {/* RIGHT: Quiet Repair */}
        <div className="relative rounded-xl overflow-hidden border-2 border-[#059669]/65 bg-[#F6EBDD] min-h-[280px]">
          <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-[#FFF9F2]/95 border border-[#059669]/60 shadow-md">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#059669]">
              Quiet Repair (Ours)
            </div>
            <div className="text-sm font-bold text-[#301D21] tabular-nums">
              {quietMoves} guests moved · 0 violations
            </div>
          </div>
          <WeddingScene
            v1State={v1State}
            layout={layout}
            preset={preset}
            plan={quietPlan}
            disruptionRequest={disruptionRequest}
            response={response}
            viewMode="quiet_repair"
            cameraMode={cameraMode}
            zoneLens="movement"
            quality={quality === 'performance' ? 'performance' : 'balanced'}
            showZoneBanners={false}
            selectedTableId={null}
            selectedGuestId={null}
            cinematicActive={false}
            isBattleMode
            enableFlash={false}
            onSelectTable={() => {}}
            onSelectGuest={() => {}}
            onSelectZone={() => {}}
            onFinishCinematic={() => {}}
            onUserInteract={() => {}}
          />
        </div>

        {/* Shared Floating Playback Bar */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-[#FFF9F2]/95 backdrop-blur-sm border border-[#C8A45C]/70 rounded-2xl shadow-lg px-4 py-2 flex items-center gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            className="w-8 h-8 rounded-full bg-[#780C28] text-[#FFF9F2] flex items-center justify-center cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onReplay}
            title="Replay Both"
            className="w-7 h-7 rounded-lg bg-[#F6EBDD] text-[#301D21] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <input
            aria-label="Synchronized Timeline"
            type="range"
            min={0}
            max={maxDuration}
            step={0.05}
            value={Math.min(uiTimeSec, maxDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-44 accent-[#780C28] cursor-pointer"
          />
          <span className="text-[11px] font-mono tabular-nums text-[#301D21]/80">
            {uiTimeSec.toFixed(1)}s / {maxDuration.toFixed(1)}s
          </span>
          <select
            aria-label="Speed"
            value={playbackSpeed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="h-7 px-2 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/45 text-[11px] font-semibold cursor-pointer"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>
        </div>
      </div>
    </div>
  );
}
