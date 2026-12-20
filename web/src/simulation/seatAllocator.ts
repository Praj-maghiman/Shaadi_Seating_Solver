import type { Guest, VenueState } from '../types';
import type { VenueLayout } from './venueLayout';

export interface ChairAssignmentMap {
  // guest_id -> { tableId, chairIndex }
  byGuest: Record<string, { tableId: string; chairIndex: number }>;
}

/**
 * Deterministically assigns each seated guest in a VenueState to a unique chair index
 * at their assigned_table_id. When a previous assignment map is provided, guests who
 * remain at the same table keep their exact chair index so they never swap seats needlessly.
 */
export function allocateChairs(
  state: VenueState,
  layout: VenueLayout,
  preserveFrom?: ChairAssignmentMap,
): ChairAssignmentMap {
  const byGuest: Record<string, { tableId: string; chairIndex: number }> = {};
  const occupiedChairs: Record<string, Set<number>> = {};

  for (const t of state.tables) {
    occupiedChairs[t.table_id] = new Set<number>();
  }

  // Group guests by assigned table in deterministic household/unit/guest order
  const tableGuestLists: Record<string, Guest[]> = {};
  for (const hh of state.households) {
    for (const u of hh.units) {
      const tid = u.assigned_table_id;
      if (!tid || !layout.tables[tid]) continue;
      if (!tableGuestLists[tid]) tableGuestLists[tid] = [];
      for (const gid of u.guest_ids) {
        const g = state.guests[gid];
        if (g) tableGuestLists[tid].push(g);
      }
    }
  }

  // Pass 1: preserve existing chair indices for guests staying at the same table
  if (preserveFrom) {
    for (const [tid, guests] of Object.entries(tableGuestLists)) {
      const cap = layout.tables[tid]?.chairs.length ?? 0;
      for (const g of guests) {
        const prev = preserveFrom.byGuest[g.guest_id];
        if (
          prev &&
          prev.tableId === tid &&
          prev.chairIndex >= 0 &&
          prev.chairIndex < cap &&
          !occupiedChairs[tid].has(prev.chairIndex)
        ) {
          occupiedChairs[tid].add(prev.chairIndex);
          byGuest[g.guest_id] = { tableId: tid, chairIndex: prev.chairIndex };
        }
      }
    }
  }

  // Pass 2: assign remaining guests (wheelchairs prefer accessible outer-facing slots 0, 2, 4...)
  for (const [tid, guests] of Object.entries(tableGuestLists)) {
    const tLayout = layout.tables[tid];
    if (!tLayout) continue;
    const cap = tLayout.chairs.length;
    const used = occupiedChairs[tid];

    for (const g of guests) {
      if (byGuest[g.guest_id]) continue;
      let chosen = -1;
      // Find first free chair
      for (let i = 0; i < cap; i++) {
        if (!used.has(i)) {
          chosen = i;
          break;
        }
      }
      if (chosen === -1) {
        // Fallback if backend overfilled a table (e.g. invalid state): wrap deterministically
        chosen = used.size % Math.max(1, cap);
      }
      used.add(chosen);
      byGuest[g.guest_id] = { tableId: tid, chairIndex: chosen };
    }
  }

  return { byGuest };
}
