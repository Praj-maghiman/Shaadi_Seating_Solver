import {
  Camera,
  ChevronFirst,
  ChevronLast,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import type { SimulationPlan } from '../../simulation/simulationAdapter';
import type { CameraMode, ZoneLensMode } from '../../types';

interface FloatingControlsProps {
  zoneLens: ZoneLensMode;
  cameraMode: CameraMode;
  cinematicActive: boolean;
  isPlaying: boolean;
  playbackSpeed: number;
  uiTimeSec: number;
  plan: SimulationPlan | null;
  leftSidebarOpen?: boolean;
  onChangeZoneLens: (lens: ZoneLensMode) => void;
  onChangeCameraMode: (mode: CameraMode) => void;
  onSkipCinematic: () => void;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSeek: (t: number) => void;
  onChangeSpeed: (s: number) => void;
  onToggleFullscreen: () => void;
}

const LENS_OPTIONS: Array<{ id: ZoneLensMode; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'constraint', label: 'Constraints' },
  { id: 'movement', label: 'Movement' },
  { id: 'capacity', label: 'Capacity' },
];

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'isometric', label: 'Grand Ballroom' },
  { id: 'top_down', label: "Bird's-Eye View" },
  { id: 'cinematic', label: 'Cinematic Tour' },
  { id: 'wedding_moments', label: 'Wedding Moments' },
  { id: 'stage_camera', label: 'Stage Camera' },
  { id: 'bride_groom', label: 'Bride & Groom' },
  { id: 'photographer_view', label: 'Photographer View' },
  { id: 'guest_eye_level', label: 'Guest Eye Level' },
  { id: 'wedding_entrance', label: 'Wedding Entrance' },
  { id: 'zone_heated', label: 'Heated Indoor' },
  { id: 'zone_main', label: 'Main Hall' },
  { id: 'zone_entrance', label: 'Draughty Entrance' },
  { id: 'zone_reserve', label: 'Reserve Section' },
];

export function FloatingControls({
  zoneLens,
  cameraMode,
  cinematicActive,
  isPlaying,
  playbackSpeed,
  uiTimeSec,
  plan,
  leftSidebarOpen = true,
  onChangeZoneLens,
  onChangeCameraMode,
  onSkipCinematic,
  onTogglePlay,
  onReplay,
  onSeek,
  onChangeSpeed,
  onToggleFullscreen,
}: FloatingControlsProps) {
  const duration = plan?.totalDuration ?? 0;
  const events = plan?.events ?? [];

  const handlePrevEvent = () => {
    if (events.length === 0) return;
    const prev = [...events].reverse().find((e) => e.timeSec < uiTimeSec - 0.15);
    onSeek(prev ? prev.timeSec : 0);
  };

  const handleNextEvent = () => {
    if (events.length === 0) return;
    const next = events.find((e) => e.timeSec > uiTimeSec + 0.15);
    onSeek(next ? next.timeSec : duration);
  };

  return (
    <>
      {/* Top Floating Zone Lens Pill (respects collapsed Scenarios button on left) */}
      <div
        className={`pointer-events-none absolute top-3 inset-x-3 z-20 flex flex-wrap items-center justify-center gap-2 ${
          leftSidebarOpen ? '' : 'pl-28'
        }`}
      >
        <div className="pointer-events-auto bg-[#FFF9F2]/95 backdrop-blur-sm border border-[#C8A45C]/55 rounded-full p-1 shadow-md flex flex-wrap items-center justify-center gap-0.5 max-w-full">
          {LENS_OPTIONS.map((l) => {
            const active = zoneLens === l.id;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => onChangeZoneLens(l.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#780C28] text-[#FFF9F2] shadow-xs'
                    : 'text-[#301D21]/80 hover:text-[#780C28] hover:bg-[#F6EBDD]'
                }`}
              >
                {l.label}
              </button>
            );
          })}
        </div>

        {cinematicActive ? (
          <button
            type="button"
            onClick={onSkipCinematic}
            className="pointer-events-auto px-3 py-1.5 rounded-full bg-[#301D21]/90 text-[#FFF9F2] border border-[#C8A45C] text-[11px] font-semibold whitespace-nowrap shadow-md flex items-center gap-1 hover:bg-[#520B20] cursor-pointer"
          >
            <SkipForward className="w-3 h-3" />
            <span>Skip Intro</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onChangeCameraMode('cinematic')}
            className="pointer-events-auto px-3 py-1.5 rounded-full bg-[#FFF9F2]/95 text-[#780C28] border border-[#C8A45C]/70 text-[11px] font-semibold whitespace-nowrap shadow-md hover:bg-[#F6EBDD] cursor-pointer"
          >
            Cinematic Tour
          </button>
        )}
      </div>

      {/* Bottom Floating Playback & Camera Bar */}
      <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 flex justify-center">
        <div className="pointer-events-auto bg-[#FFF9F2]/95 backdrop-blur-sm border border-[#C8A45C]/65 rounded-2xl shadow-lg px-3 py-2 flex flex-wrap items-center justify-center gap-2.5 max-w-full">
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={duration <= 0}
          title={isPlaying ? 'Pause' : 'Play'}
          className="w-8 h-8 rounded-full bg-[#780C28] text-[#FFF9F2] hover:bg-[#520B20] disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={onReplay}
          disabled={duration <= 0}
          title="Replay Simulation"
          className="w-7 h-7 rounded-lg bg-[#F6EBDD] text-[#301D21] hover:text-[#780C28] disabled:opacity-40 flex items-center justify-center cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handlePrevEvent}
          disabled={events.length === 0}
          title="Previous Event"
          className="w-7 h-7 rounded-lg bg-[#F6EBDD] text-[#301D21] hover:text-[#780C28] disabled:opacity-40 flex items-center justify-center cursor-pointer"
        >
          <ChevronFirst className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleNextEvent}
          disabled={events.length === 0}
          title="Next Event"
          className="w-7 h-7 rounded-lg bg-[#F6EBDD] text-[#301D21] hover:text-[#780C28] disabled:opacity-40 flex items-center justify-center cursor-pointer"
        >
          <ChevronLast className="w-4 h-4" />
        </button>

        {/* Timeline Scrubber */}
        <div className="flex items-center gap-2 min-w-[110px] sm:min-w-[170px]">
          <input
            aria-label="Simulation Timeline"
            type="range"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.05}
            value={Math.min(uiTimeSec, duration)}
            disabled={duration <= 0}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full accent-[#780C28] cursor-pointer"
          />
          <span className="text-[11px] font-mono tabular-nums text-[#301D21]/80 whitespace-nowrap">
            {uiTimeSec.toFixed(1)}s / {duration.toFixed(1)}s
          </span>
        </div>

        {/* Speed Selector */}
        <select
          aria-label="Playback Speed"
          value={playbackSpeed}
          onChange={(e) => onChangeSpeed(Number(e.target.value))}
          className="h-7 px-2 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/45 text-[11px] font-semibold text-[#301D21] cursor-pointer"
        >
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={4}>4x</option>
        </select>

        {/* Camera Mode Selector */}
        <div className="hidden md:flex items-center gap-1 bg-[#F6EBDD] border border-[#C8A45C]/45 rounded-lg px-2 h-7">
          <Camera className="w-3.5 h-3.5 text-[#780C28]" />
          <select
            aria-label="Camera Mode"
            value={cameraMode}
            onChange={(e) => onChangeCameraMode(e.target.value as CameraMode)}
            className="bg-transparent text-[11px] font-semibold text-[#301D21] focus:outline-none cursor-pointer"
          >
            {CAMERA_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Fullscreen"
          className="w-7 h-7 rounded-lg bg-[#F6EBDD] text-[#301D21] hover:text-[#780C28] flex items-center justify-center cursor-pointer shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        </div>
      </div>
    </>
  );
}
