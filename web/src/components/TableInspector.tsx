import { Accessibility, Lock, UserRound, X, Zap } from 'lucide-react';
import type { TableDiff, TableMetrics } from '../utils/metrics';
import type { ViewMode } from '../types';

interface TableInspectorProps {
  metrics: TableMetrics;
  diff?: TableDiff;
  viewMode: ViewMode;
  onClose: () => void;
}

export function TableInspector({
  metrics,
  diff,
  viewMode,
  onClose,
}: TableInspectorProps) {
  const { table, entries } = metrics;

  return (
    <div
      data-testid="table-inspector"
      className="bg-white border-2 border-slate-900 rounded-2xl p-3.5 shadow-lg animate-in fade-in duration-150"
    >
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-extrabold text-slate-900">
              {table.table_id}
            </span>
            <h3 className="text-sm font-bold text-slate-900">{table.label}</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
              {table.zone}
            </span>
            {table.is_flex_table && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                Reserve Flex
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 mt-1 tabular-nums">
            <span>
              Occupancy: <strong className="text-slate-900">{metrics.seatEquiv}/{table.capacity}</strong> seats ({metrics.guestCount} guests)
            </span>
            <span>
              Wheelchairs:{' '}
              <strong className="text-slate-900">
                {metrics.wheelchairCount}/{table.max_wheelchairs}
              </strong>
            </span>
            <span>
              Adjacent: <strong className="font-mono text-slate-800">{table.adjacent_ids.join(', ') || 'None'}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          aria-label="Close table inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Diff summary in repair views */}
      {viewMode !== 'v1' && diff?.isTouched && (
        <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex flex-wrap gap-3">
          {diff.movedOutCount > 0 && (
            <span>
              Moved out: <strong className="text-amber-700">{diff.movedOutCount}</strong>{' '}
              {diff.toTableIds.length > 0 && `(→ ${diff.toTableIds.join(', ')})`}
            </span>
          )}
          {diff.movedInCount > 0 && (
            <span>
              Moved in: <strong className="text-emerald-700">{diff.movedInCount}</strong>{' '}
              {diff.fromTableIds.length > 0 && `(← ${diff.fromTableIds.join(', ')})`}
            </span>
          )}
          {diff.newlySeatedCount > 0 && (
            <span>
              Newly seated: <strong className="text-emerald-700">+{diff.newlySeatedCount}</strong>
            </span>
          )}
        </div>
      )}

      {/* Seated Households & Guests */}
      <div className="mt-2.5 max-h-[240px] overflow-y-auto custom-scroll space-y-2 pr-1">
        {entries.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Empty table — 0 guests currently seated.
          </div>
        ) : (
          entries.map(({ household, unit, guests }) => (
            <div
              key={unit.unit_id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-900">{household.name}</span>
                  <span className="font-mono text-[10px] text-slate-500">({unit.unit_id})</span>
                  {household.is_pinned && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                      <Lock className="w-2.5 h-2.5" /> Pinned
                    </span>
                  )}
                  {household.is_flex && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      <Zap className="w-2.5 h-2.5" /> Flex
                    </span>
                  )}
                  {unit.is_atomic && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                      Atomic
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {unit.seat_equiv} seat(s)
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {guests.map((g) => (
                  <span
                    key={g.guest_id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] text-slate-800"
                  >
                    <span className="font-medium">{g.name}</span>
                    {g.is_elder && (
                      <span title="Elder">
                        <UserRound className="w-3 h-3 text-purple-600" />
                      </span>
                    )}
                    {g.is_wheelchair && (
                      <span title="Wheelchair guest">
                        <Accessibility className="w-3 h-3 text-sky-600" />
                      </span>
                    )}
                    {g.caregiver_id && (
                      <span className="text-[9px] font-bold text-sky-700 bg-sky-50 px-1 rounded">
                        CG:{g.caregiver_id}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
