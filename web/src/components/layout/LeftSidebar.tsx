import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Flame,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Users,
  Wind,
} from 'lucide-react';
import { PRESET_OPTIONS } from '../../api';
import type {
  DisruptionRequest,
  PresetId,
  RepairResponse,
  VenueState,
  ViewMode,
} from '../../types';
import { computeTableMetricsMap } from '../../utils/metrics';

interface LeftSidebarProps {
  isOpen: boolean;
  selectedPreset: PresetId;
  v1State: VenueState | null;
  disruptionRequest: DisruptionRequest | null;
  repairResponse: RepairResponse | null;
  viewMode: ViewMode;
  isLoading: boolean;
  onToggleOpen: () => void;
  onSelectPreset: (preset: PresetId) => void;
  onRunQuietRepair: () => void;
  onOpenCompare: () => void;
  onReset: () => void;
  onFocusZone: (zone: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE') => void;
}

export function LeftSidebar({
  isOpen,
  selectedPreset,
  v1State,
  disruptionRequest,
  repairResponse,
  viewMode,
  isLoading,
  onToggleOpen,
  onSelectPreset,
  onRunQuietRepair,
  onOpenCompare,
  onReset,
  onFocusZone,
}: LeftSidebarProps) {
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        title="Expand Scenario Panel"
        className="absolute left-3 top-3 z-20 h-9 px-3 rounded-xl bg-[#FFF9F2]/95 border border-[#C8A45C]/60 shadow-md text-xs font-semibold text-[#780C28] flex items-center gap-1.5 hover:bg-[#F6EBDD] cursor-pointer"
      >
        <ChevronRight className="w-4 h-4" />
        <span>Scenarios</span>
      </button>
    );
  }

  const activeState =
    viewMode === 'quiet_repair' && repairResponse?.status === 'SOLVED' && repairResponse.quiet_repair.state
      ? repairResponse.quiet_repair.state
      : viewMode === 'baseline' && repairResponse?.full_resolve_baseline?.state
        ? repairResponse.full_resolve_baseline.state
        : v1State;

  const totalGuests = activeState ? Object.keys(activeState.guests).length : 0;
  const totalCap = activeState
    ? activeState.tables.reduce((acc, t) => acc + t.capacity, 0)
    : 0;

  const metricsMap = activeState ? computeTableMetricsMap(activeState) : {};
  const sectionStats = (
    filterFn: (t: NonNullable<typeof activeState>['tables'][number]) => boolean,
  ) => {
    if (!activeState) return { tables: 0, used: 0, cap: 0 };
    const list = activeState.tables.filter(filterFn);
    const used = list.reduce((s, t) => s + (metricsMap[t.table_id]?.seatEquiv ?? 0), 0);
    const cap = list.reduce((s, t) => s + t.capacity, 0);
    return { tables: list.length, used, cap };
  };

  const heated = sectionStats((t) => t.zone === 'HEATED' && !t.is_flex_table);
  const main = sectionStats((t) => t.zone === 'MAIN_HALL' && !t.is_flex_table);
  const draughty = sectionStats((t) => t.zone === 'ENTRANCE_DRAUGHTY' && !t.is_flex_table);
  const reserve = sectionStats((t) => t.is_flex_table);

  return (
    <aside className="w-[292px] shrink-0 h-full bg-[#FFF9F2] border-r border-[#C8A45C]/40 flex flex-col z-20 relative">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#C8A45C]/30 flex items-center justify-between">
        <div>
          <h2 className="font-serif-display text-xl font-bold text-[#780C28] leading-tight">
            Venue &amp; Scenarios
          </h2>
          <div className="flex items-center gap-2 mt-0.5 text-xs text-[#301D21]/75 tabular-nums">
            <Users className="w-3.5 h-3.5 text-[#C8A45C]" />
            <span>
              <strong>{totalGuests}</strong> guests · <strong>{totalCap}</strong> seats
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          title="Collapse Panel"
          className="w-7 h-7 rounded-lg bg-[#F6EBDD] border border-[#C8A45C]/40 flex items-center justify-center text-[#301D21]/70 hover:text-[#780C28] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scroll p-3.5 space-y-4">
        {/* Scenario Cards */}
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75 mb-2">
            Choose Scenario
          </div>
          <div className="space-y-1.5">
            {PRESET_OPTIONS.map((p) => {
              const active = selectedPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPreset(p.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition cursor-pointer ${
                    active
                      ? 'bg-[#780C28]/8 border-[#780C28] shadow-xs'
                      : 'bg-[#F6EBDD]/55 border-[#C8A45C]/35 hover:border-[#C8A45C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#301D21]">
                      {p.shortLabel}
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full border ${
                        active ? 'bg-[#780C28] border-[#780C28]' : 'border-[#C8A45C]'
                      }`}
                    />
                  </div>
                  <div className="text-[11px] text-[#301D21]/65 mt-0.5">{p.badge}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Disruption Summary */}
        {disruptionRequest && (
          <div className="rounded-xl bg-[#F6EBDD]/80 border border-[#C8A45C]/45 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28] mb-1">
              Incoming Disruption
            </div>
            <p className="text-xs font-medium text-[#301D21] leading-snug">
              {disruptionRequest.scenario_label}
            </p>
            <div className="mt-2 space-y-1">
              {disruptionRequest.disruptions.map((d, i) => {
                const label =
                  d.type === 'DOWNGRADE_TABLE_ZONE'
                    ? `Heater unavailable at ${d.table_id}`
                    : d.type === 'ADD_HOUSEHOLD'
                      ? `Late RSVP: ${d.household.name} (+${Object.keys(d.guests).length})`
                      : d.type === 'ADD_EXCLUSION'
                        ? `Separation: ${d.exclusion.label}`
                        : `Cancelled: ${d.household_id}`;
                return (
                  <div
                    key={i}
                    className="px-2 py-1 rounded-md bg-[#FFF9F2] border border-[#C8A45C]/45 text-[11px] font-medium text-[#520B20]"
                  >
                    {label}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Four Seating Sections */}
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75 mb-2">
            Four Seating Sections
          </div>
          <div className="space-y-2">
            {(
              [
                {
                  id: 'HEATED' as const,
                  label: 'Heated Indoor',
                  stats: heated,
                  bar: 'bg-[#F59E0B]',
                  icon: Flame,
                  note: 'Priority elders & warm tables',
                },
                {
                  id: 'MAIN_HALL' as const,
                  label: 'Main Hall',
                  stats: main,
                  bar: 'bg-[#C8A45C]',
                  icon: Sparkles,
                  note: 'Central family & VIP dining',
                },
                {
                  id: 'ENTRANCE_DRAUGHTY' as const,
                  label: 'Near Entrance / Draughty',
                  stats: draughty,
                  bar: 'bg-[#60A5FA]',
                  icon: Wind,
                  note: 'H3 · No elder seating',
                },
                {
                  id: 'RESERVE' as const,
                  label: 'Reserve Flex Tables',
                  stats: reserve,
                  bar: 'bg-[#829B80]',
                  icon: Lock,
                  note: reserve.used > 0 ? 'Activated overflow' : 'Inactive until needed',
                },
              ]
            ).map(({ id, label, stats, bar, icon: Icon, note }) => {
              const pct = stats.cap > 0 ? Math.min(100, Math.round((stats.used / stats.cap) * 100)) : 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onFocusZone(id)}
                  className="w-full text-left p-2.5 rounded-xl bg-[#FFF9F2] border border-[#C8A45C]/35 hover:border-[#780C28]/60 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#301D21]">
                    <span className="flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-[#780C28]" />
                      {label}
                    </span>
                    <span className="tabular-nums text-[11px] text-[#301D21]/75">
                      {stats.used}/{stats.cap}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#F6EBDD] mt-1.5 overflow-hidden">
                    <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#301D21]/60 mt-1">
                    <span>{note}</span>
                    <span>{stats.tables} tables</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="p-3.5 border-t border-[#C8A45C]/35 bg-[#F6EBDD]/50 space-y-2">
        <button
          type="button"
          disabled={isLoading}
          onClick={onRunQuietRepair}
          className="w-full py-2.5 px-3 rounded-xl bg-[#780C28] hover:bg-[#520B20] disabled:opacity-50 text-[#FFF9F2] border border-[#C8A45C] text-xs font-semibold shadow-sm flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{isLoading ? 'Running Solver...' : 'Run Quiet Repair'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!repairResponse || repairResponse.status !== 'SOLVED'}
            onClick={onOpenCompare}
            className="py-2 px-2 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/60 text-[11px] font-semibold text-[#301D21] hover:border-[#780C28] disabled:opacity-45 flex items-center justify-center gap-1 cursor-pointer"
          >
            <Columns2 className="w-3.5 h-3.5 text-[#780C28]" />
            <span>Compare</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            className="py-2 px-2 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/60 text-[11px] font-semibold text-[#301D21] hover:border-[#780C28] flex items-center justify-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#780C28]" />
            <span>Reset v1</span>
          </button>
        </div>

        {repairResponse?.status === 'UNSOLVABLE' && (
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#DC3545] pt-0.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Blocked under strict H1–H6 rules</span>
          </div>
        )}
      </div>
    </aside>
  );
}
