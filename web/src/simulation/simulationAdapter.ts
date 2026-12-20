import type {
  AuditCard,
  DisruptionRequest,
  Guest,
  Household,
  RepairResponse,
  VenueState,
  ViewMode,
} from '../types';
import { computeAlignedBaselineMapping } from './comparisonAdapter';
import { getGuestAppearance, type GuestAppearance } from './guestIdentity';
import { computeGuestPath, getPathLength, samplePathAtProgress, type Waypoint } from './pathfinding';
import { allocateChairs } from './seatAllocator';
import type { TableLayout, VenueLayout } from './venueLayout';

export type GuestAnimState =
  | 'SEATED_IDLE'
  | 'STAND_UP'
  | 'WALK'
  | 'SIT_DOWN'
  | 'SEATED_FINAL'
  | 'REMOVED';

export type GuestMoveStatus = 'STAY' | 'MOVE' | 'SEAT_NEW' | 'CANCELLED';

export interface SimGuestRecord {
  guest: Guest;
  household: Household;
  appearance: GuestAppearance;
  status: GuestMoveStatus;
  v1TableId: string | null;
  v1ChairIndex: number | null;
  v2TableId: string | null;
  v2ChairIndex: number | null;
  waypoints: Waypoint[];
  standStart: number;
  walkStart: number;
  walkEnd: number;
  sitEnd: number;
  auditCard: AuditCard | null;
}

export interface TimelineEvent {
  id: string;
  timeSec: number;
  title: string;
  description: string;
  fromTableId: string | null;
  toTableId: string | null;
  guestIds: string[];
}

export interface SimulationPlan {
  mode: ViewMode;
  guests: SimGuestRecord[];
  guestsById: Record<string, SimGuestRecord>;
  events: TimelineEvent[];
  totalDuration: number;
  movedGuestCount: number;
  newGuestCount: number;
  cancelledGuestCount: number;
  activatedFlexTableIds: string[];
}

export interface EvaluatedGuestPose {
  x: number;
  z: number;
  yaw: number;
  animState: GuestAnimState;
  walkCyclePhase: number;
  sitBlend: number; // 1 = seated, 0 = standing
  visible: boolean;
}

/**
 * Remaps a Full Re-Solve baseline state onto v1 table IDs using Kuhn-Munkres
 * alignment so table-label permutations are never animated as physical moves.
 */
function applyTableMappingToState(
  state: VenueState,
  v2ToV1: Record<string, string>,
): VenueState {
  return {
    ...state,
    households: state.households.map((hh) => ({
      ...hh,
      units: hh.units.map((u) => ({
        ...u,
        assigned_table_id: u.assigned_table_id
          ? (v2ToV1[u.assigned_table_id] ?? u.assigned_table_id)
          : null,
      })),
    })),
  };
}

export function buildSimulationPlan(
  v1: VenueState,
  layout: VenueLayout,
  request: DisruptionRequest | null,
  response: RepairResponse | null,
  mode: ViewMode,
): SimulationPlan {
  const v1Chairs = allocateChairs(v1, layout);

  // Build household lookup for v1
  const v1GuestHh: Record<string, Household> = {};
  const v1UnitIdByGuest: Record<string, string> = {};
  for (const hh of v1.households) {
    for (const u of hh.units) {
      for (const gid of u.guest_ids) {
        v1GuestHh[gid] = hh;
        v1UnitIdByGuest[gid] = u.unit_id;
      }
    }
  }

  let targetState: VenueState | null = null;
  if (mode === 'quiet_repair' && response?.status === 'SOLVED' && response.quiet_repair.state) {
    targetState = response.quiet_repair.state;
  } else if (mode === 'baseline' && response?.full_resolve_baseline?.state) {
    const rawBase = response.full_resolve_baseline.state;
    const mapping = computeAlignedBaselineMapping(v1, rawBase);
    targetState = applyTableMappingToState(rawBase, mapping.v2ToV1Table);
  }

  if (!targetState || mode === 'v1') {
    const guests: SimGuestRecord[] = [];
    const guestsById: Record<string, SimGuestRecord> = {};
    for (const hh of v1.households) {
      for (const u of hh.units) {
        for (const gid of u.guest_ids) {
          const guest = v1.guests[gid];
          if (!guest) continue;
          const slot = v1Chairs.byGuest[gid];
          const tLayout = slot ? layout.tables[slot.tableId] : undefined;
          const chair = slot && tLayout ? tLayout.chairs[slot.chairIndex] : undefined;
          const rec: SimGuestRecord = {
            guest,
            household: hh,
            appearance: getGuestAppearance(guest),
            status: 'STAY',
            v1TableId: slot?.tableId ?? null,
            v1ChairIndex: slot?.chairIndex ?? null,
            v2TableId: slot?.tableId ?? null,
            v2ChairIndex: slot?.chairIndex ?? null,
            waypoints: chair ? [{ x: chair.x, z: chair.z }] : [],
            standStart: 0,
            walkStart: 0,
            walkEnd: 0,
            sitEnd: 0,
            auditCard: null,
          };
          guests.push(rec);
          guestsById[gid] = rec;
        }
      }
    }
    return {
      mode,
      guests,
      guestsById,
      events: [],
      totalDuration: 0,
      movedGuestCount: 0,
      newGuestCount: 0,
      cancelledGuestCount: 0,
      activatedFlexTableIds: [],
    };
  }

  const v2Chairs = allocateChairs(targetState, layout, v1Chairs);
  const v2GuestHh: Record<string, Household> = {};
  const v2UnitIdByGuest: Record<string, string> = {};
  for (const hh of targetState.households) {
    for (const u of hh.units) {
      for (const gid of u.guest_ids) {
        v2GuestHh[gid] = hh;
        v2UnitIdByGuest[gid] = u.unit_id;
      }
    }
  }

  // Index audit cards by unit_id for Quiet Repair causal ordering
  const auditByUnit: Record<string, { card: AuditCard; order: number }> = {};
  if (mode === 'quiet_repair' && response) {
    response.quiet_repair.audit_trail.forEach((card, idx) => {
      for (const uid of card.affected_unit_ids) {
        auditByUnit[uid] = { card, order: idx };
      }
    });
  }

  const allGuestIds = new Set<string>([
    ...Object.keys(v1Chairs.byGuest),
    ...Object.keys(v2Chairs.byGuest),
  ]);

  // Also detect cancelled guests from request if not in v2
  const cancelledIds = new Set<string>();
  if (request) {
    for (const d of request.disruptions) {
      if (d.type === 'CANCEL_HOUSEHOLD') {
        const hh = v1.households.find((h) => h.household_id === d.household_id);
        if (hh) {
          hh.units.forEach((u) => u.guest_ids.forEach((gid) => cancelledIds.add(gid)));
        }
      }
    }
  }

  const records: SimGuestRecord[] = [];
  const guestsById: Record<string, SimGuestRecord> = {};
  const movingRecords: Array<{ rec: SimGuestRecord; order: number }> = [];

  for (const gid of Array.from(allGuestIds).sort()) {
    const v1Slot = v1Chairs.byGuest[gid];
    const v2Slot = v2Chairs.byGuest[gid];
    const guest = targetState.guests[gid] ?? v1.guests[gid];
    const hh = v2GuestHh[gid] ?? v1GuestHh[gid];
    if (!guest || !hh) continue;

    let status: GuestMoveStatus = 'STAY';
    if (!v1Slot && v2Slot) status = 'SEAT_NEW';
    else if ((v1Slot && !v2Slot) || cancelledIds.has(gid)) status = 'CANCELLED';
    else if (v1Slot && v2Slot && v1Slot.tableId !== v2Slot.tableId) status = 'MOVE';

    const unitId = v2UnitIdByGuest[gid] ?? v1UnitIdByGuest[gid];
    const auditInfo = unitId ? auditByUnit[unitId] : undefined;

    let waypoints: Waypoint[] = [];
    if (status === 'MOVE' && v1Slot && v2Slot) {
      const fromT: TableLayout | undefined = layout.tables[v1Slot.tableId];
      const toT: TableLayout | undefined = layout.tables[v2Slot.tableId];
      if (fromT && toT) {
        waypoints = computeGuestPath(layout, fromT, v1Slot.chairIndex, toT, v2Slot.chairIndex);
      }
    } else if (status === 'SEAT_NEW' && v2Slot) {
      const toT = layout.tables[v2Slot.tableId];
      if (toT) {
        waypoints = computeGuestPath(layout, null, null, toT, v2Slot.chairIndex);
      }
    } else if (v1Slot) {
      const c = layout.tables[v1Slot.tableId]?.chairs[v1Slot.chairIndex];
      if (c) waypoints = [{ x: c.x, z: c.z }];
    }

    const rec: SimGuestRecord = {
      guest,
      household: hh,
      appearance: getGuestAppearance(guest),
      status,
      v1TableId: v1Slot?.tableId ?? null,
      v1ChairIndex: v1Slot?.chairIndex ?? null,
      v2TableId: v2Slot?.tableId ?? null,
      v2ChairIndex: v2Slot?.chairIndex ?? null,
      waypoints,
      standStart: 0,
      walkStart: 0,
      walkEnd: 0,
      sitEnd: 0,
      auditCard: auditInfo?.card ?? null,
    };

    records.push(rec);
    guestsById[gid] = rec;

    if (status === 'MOVE' || status === 'SEAT_NEW') {
      movingRecords.push({
        rec,
        order: auditInfo ? auditInfo.order : status === 'MOVE' ? 10 : 20,
      });
    }
  }

  // Schedule waves deterministically
  movingRecords.sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.rec.guest.guest_id.localeCompare(b.rec.guest.guest_id);
  });

  const events: TimelineEvent[] = [];
  let cursorTime = 0.6;
  let maxEndTime = 1.0;

  if (mode === 'quiet_repair' && response) {
    // Group by audit card order for crisp causal waves
    const byOrder = new Map<number, SimGuestRecord[]>();
    for (const item of movingRecords) {
      const list = byOrder.get(item.order) ?? [];
      list.push(item.rec);
      byOrder.set(item.order, list);
    }

    const sortedOrders = Array.from(byOrder.keys()).sort((a, b) => a - b);
    for (const ord of sortedOrders) {
      const group = byOrder.get(ord)!;
      const card = group[0]?.auditCard;
      let waveMax = cursorTime;

      group.forEach((rec, idx) => {
        // Staggered start + side-by-side lateral offset for family groups
        const stagger = idx * 0.22;
        const lateralOffset = (idx - (group.length - 1) / 2) * 0.45;
        if (Math.abs(lateralOffset) > 0.05 && rec.waypoints.length > 4) {
          rec.waypoints = rec.waypoints.map((wp, wi) =>
            wi >= 2 && wi <= rec.waypoints.length - 3
              ? { x: wp.x + lateralOffset, z: wp.z }
              : wp,
          );
        }
        const standDur = rec.status === 'SEAT_NEW' ? 0.1 : rec.guest.is_wheelchair ? 0.4 : 1.0;
        const sitDur = rec.guest.is_wheelchair ? 0.4 : 0.9;
        const dist = getPathLength(rec.waypoints);
        const speedJitter = 0.92 + ((idx % 5) * 0.04);
        const baseSpeed = rec.guest.is_elder ? 0.85 : rec.guest.is_wheelchair ? 1.05 : 1.35;
        const walkDur = Math.max(1.2, dist / (baseSpeed * speedJitter));

        rec.standStart = cursorTime + stagger;
        rec.walkStart = rec.standStart + standDur;
        rec.walkEnd = rec.walkStart + walkDur;
        rec.sitEnd = rec.walkEnd + sitDur;
        if (rec.sitEnd > waveMax) waveMax = rec.sitEnd;
      });

      events.push({
        id: card?.card_id ?? `EVT_${ord}`,
        timeSec: cursorTime,
        title: card?.title ?? 'Guest Relocation',
        description: card?.summary ?? '',
        fromTableId: card?.from_table_id ?? null,
        toTableId: card?.to_table_id ?? null,
        guestIds: group.map((r) => r.guest.guest_id),
      });

      cursorTime = Math.min(waveMax - 0.6, cursorTime + 2.4);
      if (waveMax > maxEndTime) maxEndTime = waveMax;
    }
  } else {
    // Baseline: batch into manageable waves of 16 guests so 193-guest chaos is readable
    const batchSize = 16;
    for (let i = 0; i < movingRecords.length; i += batchSize) {
      const batch = movingRecords.slice(i, i + batchSize);
      const waveStart = 0.5 + Math.floor(i / batchSize) * 1.4;
      let waveMax = waveStart;

      batch.forEach(({ rec }, idx) => {
        const stagger = idx * 0.08;
        const standDur = rec.status === 'SEAT_NEW' ? 0.1 : 0.8;
        const sitDur = 0.8;
        const dist = getPathLength(rec.waypoints);
        const speed = rec.guest.is_elder ? 0.95 : 1.45;
        const walkDur = Math.max(1.2, dist / speed);

        rec.standStart = waveStart + stagger;
        rec.walkStart = rec.standStart + standDur;
        rec.walkEnd = rec.walkStart + walkDur;
        rec.sitEnd = rec.walkEnd + sitDur;
        if (rec.sitEnd > waveMax) waveMax = rec.sitEnd;
      });

      events.push({
        id: `BASE_WAVE_${Math.floor(i / batchSize) + 1}`,
        timeSec: waveStart,
        title: `Full Re-Solve Wave ${Math.floor(i / batchSize) + 1}`,
        description: `${batch.length} guests relocating across the hall`,
        fromTableId: null,
        toTableId: null,
        guestIds: batch.map((b) => b.rec.guest.guest_id),
      });

      if (waveMax > maxEndTime) maxEndTime = waveMax;
    }
  }

  // Detect flex tables activated (empty in v1, occupied in targetState)
  const v1OccupiedTables = new Set(
    Object.values(v1Chairs.byGuest).map((s) => s.tableId),
  );
  const v2OccupiedTables = new Set(
    Object.values(v2Chairs.byGuest).map((s) => s.tableId),
  );
  const activatedFlexTableIds = layout.tableList
    .filter(
      (tl) =>
        tl.table.is_flex_table &&
        !v1OccupiedTables.has(tl.table.table_id) &&
        v2OccupiedTables.has(tl.table.table_id),
    )
    .map((tl) => tl.table.table_id);

  return {
    mode,
    guests: records,
    guestsById,
    events,
    totalDuration: Math.max(1, Math.ceil((maxEndTime + 0.5) * 10) / 10),
    movedGuestCount: records.filter((r) => r.status === 'MOVE').length,
    newGuestCount: records.filter((r) => r.status === 'SEAT_NEW').length,
    cancelledGuestCount: records.filter((r) => r.status === 'CANCELLED').length,
    activatedFlexTableIds,
  };
}

/**
 * Pure deterministic pose evaluator for any guest at simulation timestamp `t`.
 * Zero React allocations; safe to call inside useFrame at 60 FPS.
 */
export function evaluateGuestAtTime(
  rec: SimGuestRecord,
  layout: VenueLayout,
  timeSec: number,
): EvaluatedGuestPose {
  if (rec.status === 'STAY') {
    const chair =
      rec.v1TableId && rec.v1ChairIndex !== null
        ? layout.tables[rec.v1TableId]?.chairs[rec.v1ChairIndex]
        : undefined;
    return {
      x: chair?.x ?? 0,
      z: chair?.z ?? 0,
      yaw: chair?.yaw ?? 0,
      animState: 'SEATED_IDLE',
      walkCyclePhase: 0,
      sitBlend: 1,
      visible: true,
    };
  }

  if (rec.status === 'CANCELLED') {
    if (timeSec > 0.8) {
      return { x: 0, z: 0, yaw: 0, animState: 'REMOVED', walkCyclePhase: 0, sitBlend: 1, visible: false };
    }
    const chair =
      rec.v1TableId && rec.v1ChairIndex !== null
        ? layout.tables[rec.v1TableId]?.chairs[rec.v1ChairIndex]
        : undefined;
    return {
      x: chair?.x ?? 0,
      z: chair?.z ?? 0,
      yaw: chair?.yaw ?? 0,
      animState: 'SEATED_IDLE',
      walkCyclePhase: 0,
      sitBlend: 1,
      visible: true,
    };
  }

  // SEAT_NEW: hidden until standStart, then walks from entrance to destination chair
  if (rec.status === 'SEAT_NEW' && timeSec < rec.standStart) {
    return { x: 0, z: layout.entranceZ, yaw: Math.PI, animState: 'SEATED_IDLE', walkCyclePhase: 0, sitBlend: 0, visible: false };
  }

  // Before departure
  if (timeSec < rec.standStart) {
    const chair =
      rec.v1TableId && rec.v1ChairIndex !== null
        ? layout.tables[rec.v1TableId]?.chairs[rec.v1ChairIndex]
        : undefined;
    return {
      x: chair?.x ?? 0,
      z: chair?.z ?? 0,
      yaw: chair?.yaw ?? 0,
      animState: 'SEATED_IDLE',
      walkCyclePhase: 0,
      sitBlend: 1,
      visible: true,
    };
  }

  // Standing up
  if (timeSec < rec.walkStart) {
    const p = (timeSec - rec.standStart) / Math.max(0.05, rec.walkStart - rec.standStart);
    const startPt = rec.waypoints[0] ?? { x: 0, z: 0 };
    const exitPt = rec.waypoints[1] ?? startPt;
    const chair =
      rec.v1TableId && rec.v1ChairIndex !== null
        ? layout.tables[rec.v1TableId]?.chairs[rec.v1ChairIndex]
        : undefined;
    const destYaw = Math.atan2(exitPt.x - startPt.x, exitPt.z - startPt.z);
    const baseYaw = chair?.yaw ?? destYaw;
    return {
      x: startPt.x,
      z: startPt.z,
      yaw: lerpAngle(baseYaw, destYaw, p),
      animState: rec.guest.is_wheelchair ? 'WALK' : 'STAND_UP',
      walkCyclePhase: 0,
      sitBlend: rec.guest.is_wheelchair ? 1 : 1 - smoothstep(p),
      visible: true,
    };
  }

  // Walking along waypoints
  if (timeSec < rec.walkEnd) {
    const p = (timeSec - rec.walkStart) / Math.max(0.05, rec.walkEnd - rec.walkStart);
    const sample = samplePathAtProgress(rec.waypoints, p);
    const elapsedWalk = timeSec - rec.walkStart;
    return {
      x: sample.x,
      z: sample.z,
      yaw: sample.yaw,
      animState: 'WALK',
      walkCyclePhase: elapsedWalk * 6.2,
      sitBlend: rec.guest.is_wheelchair ? 1 : 0,
      visible: true,
    };
  }

  // Sitting down at destination chair
  if (timeSec < rec.sitEnd) {
    const p = (timeSec - rec.walkEnd) / Math.max(0.05, rec.sitEnd - rec.walkEnd);
    const chair =
      rec.v2TableId && rec.v2ChairIndex !== null
        ? layout.tables[rec.v2TableId]?.chairs[rec.v2ChairIndex]
        : undefined;
    const lastPt = rec.waypoints[rec.waypoints.length - 1] ?? { x: 0, z: 0 };
    const prevPt = rec.waypoints[rec.waypoints.length - 2] ?? lastPt;
    const walkYaw = Math.atan2(lastPt.x - prevPt.x, lastPt.z - prevPt.z);
    return {
      x: chair?.x ?? lastPt.x,
      z: chair?.z ?? lastPt.z,
      yaw: lerpAngle(walkYaw, chair?.yaw ?? walkYaw, smoothstep(p)),
      animState: rec.guest.is_wheelchair ? 'SEATED_FINAL' : 'SIT_DOWN',
      walkCyclePhase: 0,
      sitBlend: rec.guest.is_wheelchair ? 1 : smoothstep(p),
      visible: true,
    };
  }

  // Final seated pose
  const destChair =
    rec.v2TableId && rec.v2ChairIndex !== null
      ? layout.tables[rec.v2TableId]?.chairs[rec.v2ChairIndex]
      : undefined;
  return {
    x: destChair?.x ?? 0,
    z: destChair?.z ?? 0,
    yaw: destChair?.yaw ?? 0,
    animState: 'SEATED_FINAL',
    walkCyclePhase: 0,
    sitBlend: 1,
    visible: true,
  };
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.max(0, Math.min(1, t));
}
