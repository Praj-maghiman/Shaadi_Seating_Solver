import {
  Accessibility,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  Flame,
  Lock,
  ShieldAlert,
  UserCheck,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { SimulationPlan } from '../../simulation/simulationAdapter';
import { getZoneLabel } from '../../simulation/venueLayout';
import type {
  DisruptionRequest,
  Overrides,
  RepairResponse,
  RightPanelTab,
  VenueState,
  ViewMode,
} from '../../types';
import {
  computeProofSummary,
  computeTableDiffs,
  computeTableMetricsMap,
  formatUsherSheetText,
} from '../../utils/metrics';
import { BlockerPanel } from '../BlockerPanel';

interface RightDrawerProps {
  isOpen: boolean;
  activeTab: RightPanelTab;
  v1State: VenueState;
  disruptionRequest: DisruptionRequest | null;
  repairResponse: RepairResponse | null;
  viewMode: ViewMode;
  plan: SimulationPlan | null;
  selectedTableId: string | null;
  selectedGuestId: string | null;
  selectedZoneId: 'HEATED' | 'MAIN_HALL' | 'ENTRANCE_DRAUGHTY' | 'RESERVE' | null;
  activeOverrides: Overrides;
  isLoading: boolean;
  onClose: () => void;
  onChangeTab: (tab: RightPanelTab) => void;
  onSelectGuest: (gid: string) => void;
  onSelectTable: (tid: string) => void;
  onFollowGuest: (gid: string) => void;
  onFocusTable: (tid: string) => void;
  onApplyOverride: (key: keyof Overrides) => void;
  onOpenCompare: () => void;
}

function humanizeTemplateTitle(templateId: string): string {
  switch (templateId) {
    case 'TPL_SPLIT_FEUD_PAIR':
      return 'Family conflict resolved';
    case 'TPL_RELOCATE_NON_ELDER':
      return 'Table guest relocated';
    case 'TPL_SEAT_NEW_UNIT':
      return 'New arrival seated';
    case 'TPL_ACTIVATE_FLEX':
      return 'Reserve flex table opened';
    case 'TPL_CANCEL_HOUSEHOLD':
      return 'Cancelled household removed';
    default:
      return 'Seating adjustment';
  }
}

export function RightDrawer({
  isOpen,
  activeTab,
  v1State,
  disruptionRequest,
  repairResponse,
  viewMode,
  plan,
  selectedTableId,
  selectedGuestId,
  selectedZoneId,
  activeOverrides,
  isLoading,
  onClose,
  onChangeTab,
  onSelectGuest,
  onSelectTable,
  onFollowGuest,
  onFocusTable,
  onApplyOverride,
  onOpenCompare,
}: RightDrawerProps) {
  const [copiedUsher, setCopiedUsher] = useState(false);

  if (!isOpen) return null;

  const activeState =
    viewMode === 'quiet_repair' && repairResponse?.status === 'SOLVED' && repairResponse.quiet_repair.state
      ? repairResponse.quiet_repair.state
      : viewMode === 'baseline' && repairResponse?.full_resolve_baseline?.state
        ? repairResponse.full_resolve_baseline.state
        : v1State;

  const metricsMap = computeTableMetricsMap(activeState);
  const diffsMap = computeTableDiffs(v1State, activeState, repairResponse, viewMode);

  const guestRec = selectedGuestId ? plan?.guestsById[selectedGuestId] : undefined;
  const tableMetric = selectedTableId ? metricsMap[selectedTableId] : undefined;
  const tableDiff = selectedTableId ? diffsMap[selectedTableId] : undefined;

  const proof =
    repairResponse && disruptionRequest
      ? computeProofSummary(v1State, disruptionRequest, repairResponse)
      : null;

  const handleCopyUsher = () => {
    if (!repairResponse || !disruptionRequest) return;
    const text = formatUsherSheetText(
      repairResponse.quiet_repair.usher_change_sheet,
      v1State.event_id,
      disruptionRequest.scenario_label,
    );
    void navigator.clipboard.writeText(text);
    setCopiedUsher(true);
    setTimeout(() => setCopiedUsher(false), 2000);
  };

  return (
    <aside className="w-[340px] shrink-0 h-full bg-[#FFF9F2] border-l border-[#C8A45C]/45 flex flex-col z-20 shadow-xl">
      {/* Drawer Header */}
      <div className="px-4 py-3 border-b border-[#C8A45C]/35 flex items-center justify-between bg-[#F6EBDD]/60">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'inspector', label: 'Inspect' },
              { id: 'audit', label: 'Audit' },
              { id: 'usher', label: 'Usher' },
              { id: 'proof', label: 'Proof' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#780C28] text-[#FFF9F2]'
                  : 'text-[#301D21]/75 hover:bg-[#FFF9F2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Drawer"
          className="w-7 h-7 rounded-lg bg-[#FFF9F2] border border-[#C8A45C]/45 flex items-center justify-center text-[#301D21]/75 hover:text-[#780C28] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Drawer Body */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
        {/* UNSOLVABLE Blocker Panel */}
        {repairResponse?.status === 'UNSOLVABLE' &&
          repairResponse.quiet_repair.blocker_diagnostics &&
          activeTab === 'inspector' &&
          !guestRec &&
          !tableMetric &&
          !selectedZoneId && (
            <BlockerPanel
              diagnostics={repairResponse.quiet_repair.blocker_diagnostics}
              activeOverrides={activeOverrides}
              isLoading={isLoading}
              onApplyOverride={onApplyOverride}
            />
          )}

        {/* INSPECTOR TAB */}
        {activeTab === 'inspector' && guestRec && (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
                Guest Inspector
              </div>
              <h3 className="font-serif-display text-2xl font-bold text-[#780C28]">
                {guestRec.guest.name}
              </h3>
              <p className="text-xs text-[#301D21]/70">
                {guestRec.household.name} · <span className="font-mono">{guestRec.guest.guest_id}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {guestRec.guest.is_elder && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold flex items-center gap-1">
                  <Flame className="w-3 h-3" /> Elder
                </span>
              )}
              {guestRec.guest.is_wheelchair && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-semibold flex items-center gap-1">
                  <Accessibility className="w-3 h-3" /> Wheelchair
                </span>
              )}
              {guestRec.household.is_pinned && (
                <span className="px-2 py-0.5 rounded-full bg-[#F6EBDD] text-[#780C28] border border-[#C8A45C] text-[11px] font-semibold flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Pinned VIP
                </span>
              )}
              {guestRec.guest.caregiver_id && (
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-900 border border-blue-200 text-[11px] font-semibold flex items-center gap-1">
                  <UserCheck className="w-3 h-3" /> Caregiver: {guestRec.guest.caregiver_id}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-[#F6EBDD]/80 border border-[#C8A45C]/45 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#301D21]/70">Status</span>
                <span className="font-bold text-[#059669]">{guestRec.status}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#301D21]/70">Assignment</span>
                <span className="font-mono font-semibold text-[#301D21] flex items-center gap-1">
                  {guestRec.v1TableId ?? 'NEW'} <ArrowRight className="w-3 h-3" />{' '}
                  {guestRec.v2TableId ?? 'REMOVED'}
                </span>
              </div>
            </div>

            {guestRec.auditCard && (
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 space-y-1.5">
                <div className="text-xs font-bold text-emerald-900">
                  {humanizeTemplateTitle(guestRec.auditCard.template_id)}
                </div>
                <p className="text-xs text-emerald-950 leading-relaxed">
                  {guestRec.auditCard.summary}
                </p>
                <details className="text-[10px] text-emerald-900/75 pt-1">
                  <summary className="cursor-pointer font-semibold">Technical details</summary>
                  <div className="mt-1 font-mono">
                    {guestRec.auditCard.card_id} · {guestRec.auditCard.template_id} ·{' '}
                    {guestRec.auditCard.reason_code}
                  </div>
                </details>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onFollowGuest(guestRec.guest.guest_id)}
                className="py-2 px-2.5 rounded-lg bg-[#780C28] text-[#FFF9F2] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Follow Guest
              </button>
              {guestRec.v2TableId && (
                <button
                  type="button"
                  onClick={() => onFocusTable(guestRec.v2TableId!)}
                  className="py-2 px-2.5 rounded-lg bg-[#F6EBDD] border border-[#C8A45C] text-[#301D21] text-xs font-semibold cursor-pointer"
                >
                  Focus {guestRec.v2TableId}
                </button>
              )}
            </div>
          </div>
        )}

        {activeTab === 'inspector' && !guestRec && tableMetric && (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
                Table Inspector
              </div>
              <h3 className="font-serif-display text-2xl font-bold text-[#780C28]">
                {tableMetric.table.table_id} · {tableMetric.table.label}
              </h3>
              <p className="text-xs text-[#301D21]/75 mt-0.5">
                {getZoneLabel(tableMetric.table.zone)}
                {tableMetric.table.is_flex_table ? ' · Reserve Flex Table' : ''}
              </p>
            </div>

            {tableMetric.table.zone === 'ENTRANCE_DRAUGHTY' && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-2.5 flex items-start gap-2 text-xs text-blue-950">
                <Wind className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">H3 · No elder seating</div>
                  <div className="text-[11px] text-blue-900/80">
                    Elderly guests cannot be assigned to draughty entrance tables.
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[#F6EBDD]/75 border border-[#C8A45C]/40 p-2.5">
                <div className="text-[10px] uppercase text-[#301D21]/65 font-semibold">Occupancy</div>
                <div className="text-lg font-bold tabular-nums text-[#301D21]">
                  {tableMetric.seatEquiv} / {tableMetric.table.capacity}
                </div>
              </div>
              <div className="rounded-xl bg-[#F6EBDD]/75 border border-[#C8A45C]/40 p-2.5">
                <div className="text-[10px] uppercase text-[#301D21]/65 font-semibold">
                  Wheelchairs
                </div>
                <div className="text-lg font-bold tabular-nums text-[#301D21]">
                  {tableMetric.wheelchairCount} / {tableMetric.table.max_wheelchairs}
                </div>
              </div>
            </div>

            {tableDiff?.isTouched && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-950">
                <strong>Diff:</strong> {tableDiff.movedOutCount} moved out ·{' '}
                {tableDiff.movedInCount} moved in · {tableDiff.newlySeatedCount} newly seated
              </div>
            )}

            <button
              type="button"
              onClick={() => onFocusTable(tableMetric.table.table_id)}
              className="w-full py-2 rounded-lg bg-[#780C28] text-[#FFF9F2] text-xs font-semibold cursor-pointer"
            >
              Zoom Camera to {tableMetric.table.table_id}
            </button>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75 mb-2">
                Seated Guests ({tableMetric.guestCount})
              </div>
              <div className="space-y-1.5">
                {tableMetric.entries.map(({ household, unit, guests }) => (
                  <div
                    key={unit.unit_id}
                    className="rounded-xl bg-[#F6EBDD]/55 border border-[#C8A45C]/35 p-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#780C28]">
                      <span>{household.name}</span>
                      {household.is_pinned && <Lock className="w-3 h-3" />}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {guests.map((g) => (
                        <button
                          key={g.guest_id}
                          type="button"
                          onClick={() => onSelectGuest(g.guest_id)}
                          className="px-2 py-0.5 rounded-md bg-[#FFF9F2] border border-[#C8A45C]/45 text-[11px] text-[#301D21] hover:border-[#780C28] cursor-pointer"
                        >
                          {g.name}
                          {g.is_wheelchair ? ' (WC)' : g.is_elder ? ' (E)' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'inspector' && !guestRec && !tableMetric && selectedZoneId && (
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
              Zone Inspector
            </div>
            <h3 className="font-serif-display text-2xl font-bold text-[#780C28]">
              {selectedZoneId === 'RESERVE'
                ? 'Reserve Flex Tables'
                : getZoneLabel(selectedZoneId)}
            </h3>
            {selectedZoneId === 'ENTRANCE_DRAUGHTY' && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-950">
                <strong>H3 — No elder seating:</strong> Elderly guests cannot be assigned to
                draughty entrance tables.
              </div>
            )}
            <div className="space-y-1.5">
              {activeState.tables
                .filter((t) =>
                  selectedZoneId === 'RESERVE'
                    ? t.is_flex_table
                    : t.zone === selectedZoneId && !t.is_flex_table,
                )
                .map((t) => {
                  const m = metricsMap[t.table_id];
                  return (
                    <button
                      key={t.table_id}
                      type="button"
                      onClick={() => onSelectTable(t.table_id)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#F6EBDD]/65 border border-[#C8A45C]/35 hover:border-[#780C28] text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-[#301D21]">
                        {t.table_id} · {t.label}
                      </span>
                      <span className="tabular-nums font-mono text-[#780C28]">
                        {m?.seatEquiv ?? 0}/{t.capacity}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* AUDIT TAB */}
        {activeTab === 'audit' && (
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
              Deterministic Audit Trail ({repairResponse?.quiet_repair.audit_trail.length ?? 0})
            </div>
            {!repairResponse ? (
              <p className="text-xs text-[#301D21]/65">
                Run Quiet Repair to view causal template audit cards.
              </p>
            ) : (
              repairResponse.quiet_repair.audit_trail.map((card) => (
                <div
                  key={card.card_id}
                  className="rounded-xl bg-[#F6EBDD]/70 border border-[#C8A45C]/45 p-3 space-y-1"
                >
                  <div className="text-[11px] font-semibold text-[#059669]">
                    {humanizeTemplateTitle(card.template_id)}
                  </div>
                  <div className="text-xs font-bold text-[#301D21]">{card.title}</div>
                  <p className="text-[11px] text-[#301D21]/80 leading-relaxed">{card.summary}</p>
                  <details className="text-[10px] text-[#301D21]/65 pt-0.5">
                    <summary className="cursor-pointer">Technical details</summary>
                    <div className="mt-0.5 font-mono">
                      {card.card_id} · {card.template_id} · {card.reason_code}
                    </div>
                  </details>
                </div>
              ))
            )}
          </div>
        )}

        {/* USHER TAB */}
        {activeTab === 'usher' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
                Usher Change Sheet
              </div>
              {repairResponse && (
                <button
                  type="button"
                  onClick={handleCopyUsher}
                  className="px-2.5 py-1 rounded-lg bg-[#780C28] text-[#FFF9F2] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copiedUsher ? <ClipboardCheck className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUsher ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            {!repairResponse ? (
              <p className="text-xs text-[#301D21]/65">
                Run Quiet Repair to generate floor usher instructions.
              </p>
            ) : (
              <div className="space-y-1.5">
                {repairResponse.quiet_repair.usher_change_sheet.map((row) => (
                  <div
                    key={row.unit_id}
                    className="rounded-xl bg-[#F6EBDD]/65 border border-[#C8A45C]/35 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[#780C28]">{row.action}</span>
                      <span className="font-mono text-[11px]">
                        {row.from_table_id ?? 'NEW'} → {row.to_table_id ?? 'OUT'}
                      </span>
                    </div>
                    <div className="font-medium text-[#301D21] mt-0.5">{row.household_name}</div>
                    <div className="text-[11px] text-[#301D21]/70">
                      {row.guest_names.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PROOF TAB */}
        {activeTab === 'proof' && proof && repairResponse && (
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#780C28]/75">
              Validator &amp; Proof
            </div>
            <div className="rounded-xl bg-[#F6EBDD]/80 border border-[#C8A45C]/50 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span>Hard Violations (H1–H6)</span>
                <span className="font-bold text-[#059669] flex items-center gap-1">
                  {repairResponse.quiet_repair.validation.hard_violations.length === 0 ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#DC3545]" />
                  )}
                  {repairResponse.quiet_repair.validation.hard_violations.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Guest Conservation</span>
                <span className="font-bold">
                  {proof.guestConservationOk ? '100% Exact' : 'Mismatch'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Family Cohesion</span>
                <span className="font-bold tabular-nums">{proof.familyCohesionPct}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Quiet Repair Moved</span>
                <span className="font-bold tabular-nums text-[#059669]">
                  {proof.quietMoved} guests
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Baseline (Raw → Aligned)</span>
                <span className="font-bold tabular-nums text-[#DC3545]">
                  {proof.rawBaselineMoved} → {proof.alignedBaselineMoved}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Reduction Ratio</span>
                <span className="font-bold tabular-nums">{proof.disruptionRatio}x</span>
              </div>
            </div>

            {repairResponse.status === 'SOLVED' && (
              <button
                type="button"
                onClick={onOpenCompare}
                className="w-full py-2 rounded-xl bg-[#780C28] text-[#FFF9F2] border border-[#C8A45C] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" /> Open 3D Algorithm Battle
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
