import {
  BarChart3,
  Columns2,
  Eye,
  EyeOff,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  Settings2,
  Sparkles,
  Tv2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PRESET_OPTIONS } from '../../api';
import type {
  AppTab,
  CharacterQuality,
  ConnectionStatus,
  PresetId,
  QualityPreset,
  RepairResponse,
} from '../../types';

interface TopNavProps {
  appTab: AppTab;
  selectedPreset: PresetId;
  showZoneBanners: boolean;
  connectionStatus: ConnectionStatus;
  qualityPreset: QualityPreset;
  characterQuality: CharacterQuality;
  isFullscreen: boolean;
  soundEnabled: boolean;
  presentationMode: boolean;
  repairResponse: RepairResponse | null;
  onSelectTab: (tab: AppTab) => void;
  onSelectPreset: (preset: PresetId) => void;
  onToggleZoneBanners: () => void;
  onReset: () => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeCharacterQuality: (cq: CharacterQuality) => void;
  onToggleFullscreen: () => void;
  onToggleSound: () => void;
  onTogglePresentation: () => void;
  onOpenExecutionDetails: () => void;
}

export function TopNav({
  appTab,
  selectedPreset,
  showZoneBanners,
  connectionStatus,
  qualityPreset,
  characterQuality,
  isFullscreen,
  soundEnabled,
  presentationMode,
  repairResponse,
  onSelectTab,
  onSelectPreset,
  onToggleZoneBanners,
  onReset,
  onChangeQuality,
  onChangeCharacterQuality,
  onToggleFullscreen,
  onToggleSound,
  onTogglePresentation,
  onOpenExecutionDetails,
}: TopNavProps) {
  const statusConfig: Record<
    ConnectionStatus,
    { label: string; dot: string; bg: string }
  > = {
    demo: {
      label: 'Demo Data',
      dot: 'bg-[#C8A45C]',
      bg: 'bg-[#F6EBDD] text-[#301D21] border-[#C8A45C]/60',
    },
    connecting: {
      label: 'Connecting...',
      dot: 'bg-[#F59E0B] animate-pulse',
      bg: 'bg-amber-50 text-amber-900 border-amber-300',
    },
    connected: {
      label: 'AWS Connected',
      dot: 'bg-[#059669]',
      bg: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    },
    failed: {
      label: 'Connection Failed',
      dot: 'bg-[#DC3545]',
      bg: 'bg-red-50 text-red-900 border-red-300',
    },
  };

  const st = statusConfig[connectionStatus];

  return (
    <header className="h-14 shrink-0 bg-[#FFF9F2] border-b border-[#C8A45C]/40 px-4 flex items-center justify-between gap-3 z-30">
      {/* Left: Lotus Logo & Brand */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-[#780C28] border border-[#C8A45C] flex items-center justify-center shadow-sm shrink-0">
          <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
            <path
              d="M16 5c2.4 4.5 5 7.5 5 11a5 5 0 1 1-10 0c0-3.5 2.6-6.5 5-11z"
              fill="#C8A45C"
            />
            <path
              d="M9 12c2.8 1.5 5 4.2 5.4 7.5-3.2-.4-5.7-2.8-5.4-7.5zM23 12c-2.8 1.5-5 4.2-5.4 7.5 3.2-.4 5.7-2.8 5.4-7.5z"
              fill="#FFF9F2"
              opacity="0.88"
            />
          </svg>
        </div>
        <div className="leading-tight">
          <div className="flex items-baseline gap-2">
            <span className="font-serif-display text-2xl font-bold text-[#780C28] tracking-tight">
              Shaadi
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#780C28]/75 hidden sm:inline">
              Seating Solver
            </span>
          </div>
          <p className="text-[11px] text-[#301D21]/65 hidden md:block">
            Intelligent seating. Minimal disruption.
          </p>
        </div>
      </div>

      {/* Center: Primary Navigation Tabs */}
      <nav className="flex items-center bg-[#F6EBDD] p-1 rounded-xl border border-[#C8A45C]/35 shrink-0">
        {(
          [
            { id: 'hall_3d', label: '3D Hall', icon: Sparkles },
            { id: 'compare', label: 'Compare', icon: Columns2 },
            { id: 'floor_plan', label: 'Floor Plan', icon: LayoutGrid },
            { id: 'insights', label: 'Insights', icon: BarChart3 },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = appTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-[#780C28] text-[#FFF9F2] shadow-sm'
                  : 'text-[#301D21]/80 hover:text-[#780C28] hover:bg-[#FFF9F2]/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Preset, Zones, Honest Execution Status, Reset, Quality, Fullscreen */}
      <div className="flex items-center gap-1.5 shrink-0">
        <select
          aria-label="Venue Preset"
          value={selectedPreset}
          onChange={(e) => onSelectPreset(e.target.value as PresetId)}
          className="h-8 px-2.5 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/50 text-xs font-medium text-[#301D21] focus:outline-none focus:border-[#780C28] cursor-pointer hidden xl:block"
        >
          {PRESET_OPTIONS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.shortLabel} ({p.badge})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleZoneBanners}
          title="Toggle 3D Zone Banners"
          className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
            showZoneBanners
              ? 'bg-[#780C28]/10 border-[#780C28]/35 text-[#780C28]'
              : 'bg-[#F6EBDD] border-[#C8A45C]/40 text-[#301D21]/75'
          }`}
        >
          {showZoneBanners ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span className="hidden xl:inline">Zones</span>
        </button>

        <button
          type="button"
          onClick={onOpenExecutionDetails}
          title={
            repairResponse
              ? `Mode: ${repairResponse.aws_meta.execution_mode} · ${repairResponse.aws_meta.duration_ms}ms`
              : 'Execution Status'
          }
          className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${st.bg}`}
        >
          <span className={`w-2 h-2 rounded-full ${st.dot}`} />
          <span>{st.label}</span>
        </button>

        <div className="hidden xl:flex items-center gap-1 bg-[#F6EBDD] border border-[#C8A45C]/40 rounded-lg px-2 h-8">
          <Settings2 className="w-3.5 h-3.5 text-[#780C28]/70" />
          <select
            aria-label="Graphics Quality"
            value={qualityPreset}
            onChange={(e) => onChangeQuality(e.target.value as QualityPreset)}
            className="bg-transparent text-xs font-medium text-[#301D21] focus:outline-none cursor-pointer"
          >
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="balanced">Balanced</option>
            <option value="performance">Perf</option>
          </select>
          <span className="text-[#C8A45C]/60">|</span>
          <select
            aria-label="Character Quality"
            value={characterQuality}
            onChange={(e) => onChangeCharacterQuality(e.target.value as CharacterQuality)}
            className="bg-transparent text-xs font-medium text-[#780C28] focus:outline-none cursor-pointer"
          >
            <option value="auto">Char: Auto</option>
            <option value="enhanced">Char: Enhanced</option>
            <option value="standard">Char: Standard</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onReset}
          title="Reset to Locked v1"
          className="h-8 px-2.5 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/45 text-xs font-medium text-[#301D21] hover:border-[#780C28] flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute Wedding Ambience' : 'Enable Wedding Ambience'}
          className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer ${
            soundEnabled
              ? 'bg-[#780C28] text-[#FFF9F2] border-[#C8A45C]'
              : 'bg-[#F6EBDD] text-[#301D21] border-[#C8A45C]/45 hover:border-[#780C28]'
          }`}
        >
          {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onTogglePresentation}
          title="Presentation Mode"
          className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer ${
            presentationMode
              ? 'bg-[#780C28] text-[#FFF9F2] border-[#C8A45C]'
              : 'bg-[#F6EBDD] text-[#301D21] border-[#C8A45C]/45 hover:border-[#780C28]'
          }`}
        >
          <Tv2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen"
          className="h-8 w-8 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/45 text-[#301D21] hover:border-[#780C28] flex items-center justify-center cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </header>
  );
}
