import { Accessibility, AlertTriangle, Lock, Sparkles, UserRound, Zap } from 'lucide-react';
import type { Table, ViewMode, Zone } from '../types';
import type { TableDiff, TableMetrics } from '../utils/metrics';

interface HallGridProps {
  tables: Table[];
  metricsMap: Record<string, TableMetrics>;
  diffsMap: Record<string, TableDiff>;
  viewMode: ViewMode;
  selectedTableId: string | null;
  onSelectTable: (tableId: string) => void;
}

interface ZoneBandSpec {
  id: string;
  title: string;
  subtitle: string;
  filter: (t: Table) => boolean;
  bandClasses: string;
  headerBadgeClasses: string;
}

const ZONE_BANDS: ZoneBandSpec[] = [
  {
    id: 'HEATED',
    title: 'Heated Indoor',
    subtitle: 'Priority elder & wheelchair comfort zone',
    filter: (t) => t.zone === 'HEATED' && !t.is_flex_table,
    bandClasses: 'border-amber-300/90 bg-amber-50/45',
    headerBadgeClasses: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    id: 'MAIN_HALL',
    title: 'Main Hall',
    subtitle: 'Climate-controlled banquet floor',
    filter: (t) => t.zone === 'MAIN_HALL' && !t.is_flex_table,
    bandClasses: 'border-slate-300/90 bg-slate-100/50',
    headerBadgeClasses: 'bg-indigo-50 text-indigo-900 border-indigo-200',
  },
  {
    id: 'ENTRANCE_DRAUGHTY',
    title: 'Near Entrance / Draughty',
    subtitle: 'No-elder draught policy (H3 enforced)',
    filter: (t) => t.zone === 'ENTRANCE_DRAUGHTY' && !t.is_flex_table,
    bandClasses: 'border-sky-300/90 bg-sky-50/45',
    headerBadgeClasses: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  {
    id: 'FLEX',
    title: 'Reserve Flex Tables',
    subtitle: 'Overflow tables activated only under escalation',
    filter: (t) => t.is_flex_table,
    bandClasses: 'border-emerald-400 border-dashed bg-emerald-50/35',
    headerBadgeClasses: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
];

function zoneShortLabel(zone: Zone): string {
  switch (zone) {
    case 'HEATED':
      return 'Heated';
    case 'MAIN_HALL':
      return 'Main';
    case 'ENTRANCE_DRAUGHTY':
      return 'Draughty';
  }
}

export function HallGrid({
  tables,
  metricsMap,
  diffsMap,
  viewMode,
  selectedTableId,
  onSelectTable,
}: HallGridProps) {
  const isDense = tables.length > 16;

  // Summarize touched tables for quick legend clarity
  const touchedCount = Object.values(diffsMap).filter((d) => d.isTouched).length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs flex flex-col gap-3">
      {/* Hall Grid Top Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-900">2D Banquet Floor Grid</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            ({tables.length} tables)
          </span>
          {viewMode !== 'v1' && (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                viewMode === 'baseline'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {touchedCount} {touchedCount === 1 ? 'table' : 'tables'} disrupted
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 font-medium">
          <span className="inline-flex items-center gap-1">
            <Accessibility className="w-3.5 h-3.5 text-sky-600" />
            Accessible
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5 text-amber-700" />
            Pinned VIP
          </span>
          <span className="inline-flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-emerald-600" />
            Flex
          </span>
          <span className="inline-flex items-center gap-1">
            <UserRound className="w-3.5 h-3.5 text-purple-600" />
            Elder
          </span>
        </div>
      </div>

      {/* Zone Bands */}
      <div className="flex flex-col gap-3">
        {ZONE_BANDS.map((band) => {
          const bandTables = tables.filter(band.filter);
          if (bandTables.length === 0) return null;

          const bandSeats = bandTables.reduce(
            (acc, t) => acc + (metricsMap[t.table_id]?.seatEquiv ?? 0),
            0,
          );
          const bandCap = bandTables.reduce((acc, t) => acc + t.capacity, 0);

          return (
            <div
              key={band.id}
              className={`rounded-xl border-2 p-2.5 ${band.bandClasses}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${band.headerBadgeClasses}`}
                  >
                    {band.title}
                  </span>
                  <span className="text-[11px] text-slate-600">{band.subtitle}</span>
                </div>
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {bandTables.length} tables · {bandSeats}/{bandCap} seats
                </span>
              </div>

              <div
                className={`grid gap-2 ${
                  isDense
                    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6'
                    : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {bandTables.map((table) => {
                  const m = metricsMap[table.table_id];
                  const d = diffsMap[table.table_id];
                  const fillPct = Math.min(
                    100,
                    Math.round(((m?.seatEquiv ?? 0) / Math.max(1, table.capacity)) * 100),
                  );
                  const isSelected = selectedTableId === table.table_id;

                  // Card visual emphasis by ViewMode
                  let cardTone =
                    'bg-white border-slate-200 hover:border-slate-400';
                  if (viewMode === 'baseline') {
                    if (d?.isTouched) {
                      cardTone =
                        'bg-rose-50/95 border-rose-500 ring-2 ring-rose-300/80 shadow-xs';
                    } else {
                      cardTone = 'bg-white/75 border-slate-200 opacity-75';
                    }
                  } else if (viewMode === 'quiet_repair') {
                    if (d?.isTouched) {
                      cardTone =
                        'bg-emerald-50/95 border-emerald-500 ring-2 ring-emerald-300/80 shadow-sm';
                    } else {
                      cardTone = 'bg-white/85 border-slate-200/90 opacity-90';
                    }
                  }

                  if (isSelected) {
                    cardTone += ' ring-2 ring-slate-900 border-slate-900';
                  }

                  const hasRoute =
                    viewMode === 'quiet_repair' &&
                    d &&
                    (d.fromTableIds.length > 0 || d.toTableIds.length > 0);

                  return (
                    <button
                      key={table.table_id}
                      type="button"
                      onClick={() => onSelectTable(table.table_id)}
                      data-testid={`table-card-${table.table_id}`}
                      className={`text-left rounded-xl border p-2 transition-all cursor-pointer flex flex-col justify-between gap-1.5 relative ${cardTone}`}
                    >
                      {/* Top row: Table ID + Fill Count */}
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-xs font-extrabold text-slate-900">
                              {table.table_id}
                            </span>
                            {table.is_flex_table && (
                              <span className="text-[9px] font-bold uppercase px-1 py-0.2 rounded bg-emerald-100 text-emerald-800">
                                {zoneShortLabel(table.zone)}
                              </span>
                            )}
                          </div>
                          <div
                            className="text-[10px] font-medium text-slate-500 truncate max-w-[115px]"
                            title={table.label}
                          >
                            {table.label}
                          </div>
                        </div>

                        <span
                          className={`text-[11px] font-bold tabular-nums shrink-0 ${
                            (m?.seatEquiv ?? 0) >= table.capacity
                              ? 'text-slate-900'
                              : 'text-slate-600'
                          }`}
                        >
                          {m?.seatEquiv ?? 0}/{table.capacity}
                        </span>
                      </div>

                      {/* Fill meter bar */}
                      <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            viewMode === 'baseline' && d?.isTouched
                              ? 'bg-rose-500'
                              : viewMode === 'quiet_repair' && d?.isTouched
                                ? 'bg-emerald-500'
                                : table.zone === 'HEATED'
                                  ? 'bg-amber-500'
                                  : table.is_flex_table
                                    ? 'bg-emerald-500'
                                    : 'bg-indigo-500'
                          }`}
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>

                      {/* Icons Row */}
                      <div className="flex items-center justify-between gap-1 min-h-[18px]">
                        <div className="flex items-center gap-1 flex-wrap">
                          {(table.is_accessible || (m?.wheelchairCount ?? 0) > 0) && (
                            <span
                              title={`Accessible (${m?.wheelchairCount ?? 0}/${table.max_wheelchairs} wheelchair slots)`}
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-sky-100/90 text-sky-800 text-[9px] font-bold tabular-nums"
                            >
                              <Accessibility className="w-2.5 h-2.5" />
                              {m?.wheelchairCount ?? 0}/{table.max_wheelchairs}
                            </span>
                          )}
                          {m?.hasPinned && (
                            <span
                              title="Contains Pinned VIP household"
                              className="inline-flex items-center px-1 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold"
                            >
                              <Lock className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {(table.is_flex_table || m?.hasFlexHousehold) && (
                            <span
                              title="Flex table or Flex household"
                              className="inline-flex items-center px-1 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold"
                            >
                              <Zap className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {(m?.elderCount ?? 0) > 0 && (
                            <span
                              title={`${m?.elderCount} elder guest(s)`}
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-purple-100 text-purple-800 text-[9px] font-bold tabular-nums"
                            >
                              <UserRound className="w-2.5 h-2.5" />
                              {m?.elderCount}
                            </span>
                          )}
                          {(m?.exclusionsOnTable.length ?? 0) > 0 && (
                            <span
                              title="Exclusion conflict on table"
                              className="inline-flex items-center px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Diff Badges (Baseline vs Quiet Repair) */}
                      {viewMode === 'baseline' && d?.isTouched && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-extrabold tabular-nums">
                            {d.totalMovedTouches > 0
                              ? `${d.totalMovedTouches} moved`
                              : `+${d.newlySeatedCount} seated`}
                          </span>
                        </div>
                      )}

                      {viewMode === 'quiet_repair' && d?.isTouched && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {d.movedOutCount > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-600 text-white text-[9px] font-extrabold tabular-nums">
                              -{d.movedOutCount} moved
                            </span>
                          )}
                          {d.movedInCount > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold tabular-nums">
                              +{d.movedInCount} moved in
                            </span>
                          )}
                          {d.newlySeatedCount > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[9px] font-extrabold tabular-nums">
                              +{d.newlySeatedCount} seated
                            </span>
                          )}
                          {d.feudFixed && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-extrabold">
                              <Sparkles className="w-2.5 h-2.5" />
                              FEUD FIXED
                            </span>
                          )}
                          {hasRoute && (
                            <span className="text-[9px] font-mono font-bold text-emerald-900 bg-emerald-100 px-1 rounded">
                              {d.fromTableIds.length > 0
                                ? `${d.fromTableIds.join(',')} → ${table.table_id}`
                                : `${table.table_id} → ${d.toTableIds.join(',')}`}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
