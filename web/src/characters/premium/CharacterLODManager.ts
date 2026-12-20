import type { SimGuestRecord } from '../../simulation/simulationAdapter';
import type { CameraMode, CharacterQuality } from '../../types';

export type GuestLOD = 0 | 1 | 2;

export interface LODBudgetConfig {
  maxHighDetail: number;
  maxMediumDetail: number;
}

export const DEFAULT_LOD_BUDGET: LODBudgetConfig = {
  maxHighDetail: 8,
  maxMediumDetail: 16,
};

export interface LODPartition {
  /** Guests rendered via InstancedSeatedCrowd (LOD 2) */
  instancedGuests: SimGuestRecord[];
  /** Guests rendered individually with their assigned LOD (0 or 1) */
  activeGuests: Array<{ record: SimGuestRecord; lod: 0 | 1 }>;
}

/**
 * Deterministic LOD partitioner with strict budgets (max 8 LOD 0, max 16 LOD 1).
 * Guarantees every guest appears in EITHER instancedGuests OR activeGuests — never both.
 */
export function partitionGuestLOD(
  guests: SimGuestRecord[],
  options: {
    characterQuality: CharacterQuality;
    cameraMode: CameraMode;
    selectedGuestId: string | null;
    selectedTableId: string | null;
    budget?: LODBudgetConfig;
  },
): LODPartition {
  const {
    characterQuality,
    cameraMode,
    selectedGuestId,
    selectedTableId,
    budget = DEFAULT_LOD_BUDGET,
  } = options;

  const activeGuests: Array<{ record: SimGuestRecord; lod: 0 | 1 }> = [];
  const instancedGuests: SimGuestRecord[] = [];
  const assignedIds = new Set<string>();

  let highCount = 0;
  let medCount = 0;

  // 1. Always promote selected / camera-followed guest to LOD 0 (or 1 in standard)
  if (selectedGuestId) {
    const sel = guests.find((g) => g.guest.guest_id === selectedGuestId);
    if (sel) {
      const lod: 0 | 1 = characterQuality === 'standard' ? 1 : 0;
      activeGuests.push({ record: sel, lod });
      assignedIds.add(sel.guest.guest_id);
      if (lod === 0) highCount += 1;
      else medCount += 1;
    }
  }

  // 2. Promote moving / new / cancelled guests (LOD 0 within budget, else LOD 1)
  for (const g of guests) {
    if (assignedIds.has(g.guest.guest_id)) continue;
    if (g.status !== 'STAY') {
      if (characterQuality !== 'standard' && highCount < budget.maxHighDetail) {
        activeGuests.push({ record: g, lod: 0 });
        highCount += 1;
      } else {
        activeGuests.push({ record: g, lod: 1 });
        medCount += 1;
      }
      assignedIds.add(g.guest.guest_id);
    }
  }

  // 3. Selectively promote up to 4 seated conversation guests when camera focuses on a table or Wedding Moments
  const promoteSocial =
    characterQuality !== 'standard' &&
    (cameraMode === 'table_inspect' || cameraMode === 'wedding_moments') &&
    selectedTableId !== null;

  if (promoteSocial) {
    let promoted = 0;
    for (const g of guests) {
      if (promoted >= 4 || medCount >= budget.maxMediumDetail) break;
      if (assignedIds.has(g.guest.guest_id)) continue;
      if (g.v1TableId === selectedTableId) {
        activeGuests.push({ record: g, lod: 1 });
        assignedIds.add(g.guest.guest_id);
        medCount += 1;
        promoted += 1;
      }
    }
  }

  // 4. All remaining stationary guests stay in InstancedSeatedCrowd (LOD 2)
  for (const g of guests) {
    if (!assignedIds.has(g.guest.guest_id)) {
      instancedGuests.push(g);
    }
  }

  return { instancedGuests, activeGuests };
}
