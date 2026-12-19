import type {
  DisruptionRequest,
  Exclusion,
  Guest,
  Household,
  RepairResponse,
  Table,
  Unit,
  UsherChangeRow,
  VenueState,
  ViewMode,
} from '../types';

export interface SeatedUnitEntry {
  household: Household;
  unit: Unit;
  guests: Guest[];
}

export interface TableMetrics {
  table: Table;
  entries: SeatedUnitEntry[];
  seatEquiv: number;
  guestCount: number;
  wheelchairCount: number;
  elderCount: number;
  hasPinned: boolean;
  hasFlexHousehold: boolean;
  exclusionsOnTable: Exclusion[];
}

export interface TableDiff {
  tableId: string;
  movedOutCount: number;
  movedInCount: number;
  newlySeatedCount: number;
  totalMovedTouches: number;
  feudFixed: boolean;
  isTouched: boolean;
  fromTableIds: string[];
  toTableIds: string[];
}

export interface V1KpiSummary {
  seatedGuests: number;
  totalGuests: number;
  hardViolations: number;
  heatedFillPct: number;
  heatedUsed: number;
  heatedCapacity: number;
  openFlexTables: number;
}

export interface ProofSummary {
  familyCohesionPct: number;
  guestConservationOk: boolean;
  auditTrailMatchedPct: number;
  rawBaselineMoved: number;
  alignedBaselineMoved: number;
  quietMoved: number;
  disruptionRatio: string;
}

export function buildGuestToTableMap(state: VenueState): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  for (const hh of state.households) {
    for (const u of hh.units) {
      for (const gid of u.guest_ids) {
        map[gid] = u.assigned_table_id;
      }
    }
  }
  return map;
}

export function computeTableMetricsMap(state: VenueState): Record<string, TableMetrics> {
  const result: Record<string, TableMetrics> = {};
  for (const table of state.tables) {
    result[table.table_id] = {
      table,
      entries: [],
      seatEquiv: 0,
      guestCount: 0,
      wheelchairCount: 0,
      elderCount: 0,
      hasPinned: false,
      hasFlexHousehold: false,
      exclusionsOnTable: [],
    };
  }

  for (const hh of state.households) {
    for (const unit of hh.units) {
      const tid = unit.assigned_table_id;
      if (!tid || !result[tid]) continue;
      const m = result[tid];
      const unitGuests = unit.guest_ids
        .map((gid) => state.guests[gid])
        .filter((g): g is Guest => Boolean(g));

      m.entries.push({ household: hh, unit, guests: unitGuests });
      m.seatEquiv += unit.seat_equiv;
      m.guestCount += unit.guest_ids.length;
      m.wheelchairCount += unit.wheelchair_count;
      m.elderCount += unitGuests.filter((g) => g.is_elder).length;
      if (hh.is_pinned) m.hasPinned = true;
      if (hh.is_flex) m.hasFlexHousehold = true;
    }
  }

  const g2t = buildGuestToTableMap(state);
  for (const ex of state.exclusions) {
    const ta = g2t[ex.guest_a];
    const tb = g2t[ex.guest_b];
    if (ta && tb && ta === tb && result[ta]) {
      result[ta].exclusionsOnTable.push(ex);
    }
  }

  return result;
}

export function computeV1Kpis(v1: VenueState): V1KpiSummary {
  const metricsMap = computeTableMetricsMap(v1);
  const g2t = buildGuestToTableMap(v1);
  const totalGuests = Object.keys(v1.guests).length;
  let seatedGuests = 0;
  let heatedUsed = 0;
  let heatedCapacity = 0;
  let openFlexTables = 0;
  let hardViolations = 0;

  for (const table of v1.tables) {
    const m = metricsMap[table.table_id];
    seatedGuests += m.guestCount;
    if (table.zone === 'HEATED') {
      heatedUsed += m.seatEquiv;
      heatedCapacity += table.capacity;
    }
    if (table.is_flex_table && m.seatEquiv === 0) {
      openFlexTables += 1;
    }
    if (m.seatEquiv > table.capacity) hardViolations += 1;
    if (m.wheelchairCount > table.max_wheelchairs) hardViolations += 1;
    if (m.wheelchairCount > 0 && !table.is_accessible) hardViolations += 1;
    if (table.zone === 'ENTRANCE_DRAUGHTY' && m.elderCount > 0) hardViolations += 1;
    hardViolations += m.exclusionsOnTable.length;
  }

  for (const g of Object.values(v1.guests)) {
    if (g.caregiver_id && g2t[g.guest_id] !== g2t[g.caregiver_id]) {
      hardViolations += 1;
    }
  }

  const heatedFillPct =
    heatedCapacity > 0 ? Math.round((heatedUsed / heatedCapacity) * 100) : 0;

  return {
    seatedGuests,
    totalGuests,
    hardViolations,
    heatedFillPct,
    heatedUsed,
    heatedCapacity,
    openFlexTables,
  };
}

export function computeTableDiffs(
  v1: VenueState,
  target: VenueState | null,
  response: RepairResponse | null,
  mode: ViewMode,
): Record<string, TableDiff> {
  const diffs: Record<string, TableDiff> = {};
  const tables = target?.tables ?? v1.tables;

  for (const t of tables) {
    diffs[t.table_id] = {
      tableId: t.table_id,
      movedOutCount: 0,
      movedInCount: 0,
      newlySeatedCount: 0,
      totalMovedTouches: 0,
      feudFixed: false,
      isTouched: false,
      fromTableIds: [],
      toTableIds: [],
    };
  }

  if (!target || mode === 'v1') {
    return diffs;
  }

  const v1Map = buildGuestToTableMap(v1);
  const targetMap = buildGuestToTableMap(target);

  const fromSets: Record<string, Set<string>> = {};
  const toSets: Record<string, Set<string>> = {};
  for (const t of tables) {
    fromSets[t.table_id] = new Set();
    toSets[t.table_id] = new Set();
  }

  for (const [gid, tNew] of Object.entries(targetMap)) {
    const tOld = v1Map[gid];
    if (tOld === undefined) {
      if (tNew && diffs[tNew]) {
        diffs[tNew].newlySeatedCount += 1;
      }
    } else if (tOld !== tNew) {
      if (tOld && diffs[tOld]) {
        diffs[tOld].movedOutCount += 1;
        if (tNew) toSets[tOld]?.add(tNew);
      }
      if (tNew && diffs[tNew]) {
        diffs[tNew].movedInCount += 1;
        if (tOld) fromSets[tNew]?.add(tOld);
      }
    }
  }

  // Detect guests in v1 who were cancelled/removed
  for (const [gid, tOld] of Object.entries(v1Map)) {
    if (tOld && targetMap[gid] === undefined && diffs[tOld]) {
      diffs[tOld].movedOutCount += 1;
    }
  }

  if (mode === 'quiet_repair' && response) {
    for (const card of response.quiet_repair.audit_trail) {
      const isFeud =
        card.template_id === 'TPL_SPLIT_FEUD_PAIR' ||
        card.reason_code.toUpperCase().includes('FEUD') ||
        card.reason_code.toUpperCase().includes('EXCLUSION');
      if (isFeud) {
        if (card.from_table_id && diffs[card.from_table_id]) {
          diffs[card.from_table_id].feudFixed = true;
        }
        if (card.to_table_id && diffs[card.to_table_id]) {
          diffs[card.to_table_id].feudFixed = true;
        }
      }
    }
  }

  for (const tid of Object.keys(diffs)) {
    const d = diffs[tid];
    d.fromTableIds = Array.from(fromSets[tid] ?? []).sort();
    d.toTableIds = Array.from(toSets[tid] ?? []).sort();
    d.totalMovedTouches = d.movedOutCount + d.movedInCount;
    d.isTouched =
      d.movedOutCount > 0 ||
      d.movedInCount > 0 ||
      d.newlySeatedCount > 0 ||
      d.feudFixed;
  }

  return diffs;
}

export function computeFamilyCohesionPct(state: VenueState | null): number {
  if (!state) return 0;
  const g2t = buildGuestToTableMap(state);
  const households = state.households.filter((hh) => hh.units.length > 0);
  if (households.length === 0) return 100;
  let intact = 0;
  for (const hh of households) {
    const tids = new Set<string | null>();
    for (const u of hh.units) {
      for (const gid of u.guest_ids) {
        tids.add(g2t[gid] ?? null);
      }
    }
    if (tids.size === 1 && !tids.has(null)) {
      intact += 1;
    }
  }
  return Math.round((intact / households.length) * 1000) / 10;
}

export function computeProofSummary(
  v1: VenueState,
  req: DisruptionRequest,
  resp: RepairResponse,
): ProofSummary {
  const qrState = resp.quiet_repair.state;
  const baseState = resp.full_resolve_baseline?.state ?? null;

  const familyCohesionPct = computeFamilyCohesionPct(qrState);

  // Guest conservation check: expected active guest set vs qrState seated guest set
  let guestConservationOk = false;
  let auditTrailMatchedPct = 0;

  if (qrState && resp.status === 'SOLVED') {
    const expectedIds = new Set(Object.keys(v1.guests));
    const cancelledHouseholds = new Set<string>();
    for (const d of req.disruptions) {
      if (d.type === 'ADD_HOUSEHOLD') {
        for (const gid of Object.keys(d.guests)) {
          expectedIds.add(gid);
        }
      } else if (d.type === 'CANCEL_HOUSEHOLD') {
        cancelledHouseholds.add(d.household_id);
      }
    }
    for (const hh of v1.households) {
      if (cancelledHouseholds.has(hh.household_id)) {
        for (const u of hh.units) {
          for (const gid of u.guest_ids) expectedIds.delete(gid);
        }
      }
    }

    const actualSeated = new Set<string>();
    for (const hh of qrState.households) {
      for (const u of hh.units) {
        if (u.assigned_table_id) {
          for (const gid of u.guest_ids) actualSeated.add(gid);
        }
      }
    }

    guestConservationOk =
      expectedIds.size === actualSeated.size &&
      Array.from(expectedIds).every((id) => actualSeated.has(id));

    // Audit completeness check
    const v1Map = buildGuestToTableMap(v1);
    const qrMap = buildGuestToTableMap(qrState);
    const movedV1Guests = Object.entries(v1Map)
      .filter(([gid, tid]) => tid !== null && qrMap[gid] !== undefined && qrMap[gid] !== tid)
      .map(([gid]) => gid);

    const auditedUnitIds = new Set<string>();
    for (const card of resp.quiet_repair.audit_trail) {
      for (const uid of card.affected_unit_ids) auditedUnitIds.add(uid);
    }

    const coveredGuests = new Set<string>();
    for (const hh of [...v1.households, ...qrState.households]) {
      for (const u of hh.units) {
        if (auditedUnitIds.has(u.unit_id)) {
          for (const gid of u.guest_ids) coveredGuests.add(gid);
        }
      }
    }

    if (movedV1Guests.length === 0) {
      auditTrailMatchedPct = 100;
    } else {
      const matched = movedV1Guests.filter((gid) => coveredGuests.has(gid)).length;
      auditTrailMatchedPct = Math.round((matched / movedV1Guests.length) * 100);
    }
  }

  let rawBaselineMoved = 0;
  if (baseState) {
    const v1Map = buildGuestToTableMap(v1);
    const baseMap = buildGuestToTableMap(baseState);
    for (const [gid, t1] of Object.entries(v1Map)) {
      if (t1 !== null && baseMap[gid] !== undefined && baseMap[gid] !== t1) {
        rawBaselineMoved += 1;
      }
    }
  }

  const quietMoved = resp.quiet_repair.validation.soft_metrics.moved_guests;
  const alignedBaselineMoved =
    resp.full_resolve_baseline?.validation.soft_metrics.moved_guests ?? 0;

  const ratioNum =
    resp.status === 'SOLVED' && alignedBaselineMoved > 0
      ? alignedBaselineMoved / Math.max(1, quietMoved)
      : 0;

  return {
    familyCohesionPct,
    guestConservationOk,
    auditTrailMatchedPct,
    rawBaselineMoved,
    alignedBaselineMoved,
    quietMoved,
    disruptionRatio: ratioNum > 0 ? ratioNum.toFixed(1) : '—',
  };
}

export function formatUsherSheetText(
  rows: UsherChangeRow[],
  eventId: string,
  scenarioLabel: string,
): string {
  const header = [
    `SHAADI SEATING SOLVER — USHER CHANGE SHEET (${eventId})`,
    `Scenario: ${scenarioLabel}`,
    'ACTION   | FROM -> TO                        | HOUSEHOLD                 | GUESTS',
    '-'.repeat(92),
  ];
  const lines = rows.map((r) => {
    const fromTxt = r.from_table_id
      ? `${r.from_table_id} (${r.from_table_label ?? ''})`
      : 'NEW ARRIVAL';
    const toTxt = r.to_table_id
      ? `${r.to_table_id} (${r.to_table_label ?? ''})`
      : 'REMOVED';
    const route = `${fromTxt} -> ${toTxt}`;
    return `${r.action.padEnd(8)} | ${route.padEnd(33)} | ${r.household_name.padEnd(25)} | ${r.guest_names.join(', ')}`;
  });
  return [...header, ...lines].join('\n');
}
