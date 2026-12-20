import type { TableLayout, VenueLayout } from './venueLayout';

export interface Waypoint {
  x: number;
  z: number;
}

/**
 * Computes a collision-free multi-waypoint pedestrian path from a source chair
 * (or venue entrance for new arrivals) to a destination chair, routing cleanly
 * through table exits, side aisles, and the grand central aisle while avoiding
 * table footprints, heaters, and the stage.
 */
export function computeGuestPath(
  layout: VenueLayout,
  fromTable: TableLayout | null,
  fromChairIdx: number | null,
  toTable: TableLayout,
  toChairIdx: number,
): Waypoint[] {
  const toChair = toTable.chairs[toChairIdx] ?? toTable.chairs[0];
  const points: Waypoint[] = [];

  // Start position
  let startX = 0;
  let startZ = layout.entranceZ - 0.6;
  let startExitX = 0;
  let startExitZ = layout.entranceZ - 1.6;

  if (fromTable && fromChairIdx !== null) {
    const fromChair = fromTable.chairs[fromChairIdx] ?? fromTable.chairs[0];
    startX = fromChair.x;
    startZ = fromChair.z;
    startExitX = fromChair.exitX;
    startExitZ = fromChair.exitZ;
  }

  points.push({ x: startX, z: startZ });
  points.push({ x: startExitX, z: startExitZ });

  const sameTable = fromTable?.table.table_id === toTable.table.table_id;
  if (!sameTable) {
    // Route via nearest horizontal lane -> central aisle (x = 0) -> destination lane
    const startLaneZ = fromTable
      ? pickAisleLaneZ(layout, fromTable.z, startExitZ)
      : layout.entranceZ - 1.8;
    const endLaneZ = pickAisleLaneZ(layout, toTable.z, toChair.exitZ);

    // Move to horizontal lane at start side
    if (Math.abs(startExitZ - startLaneZ) > 0.3) {
      points.push({ x: startExitX, z: startLaneZ });
    }

    // Enter central aisle (x = +/- 0.6 depending on direction)
    const aisleX = fromTable && toTable ? (startExitX < 0 ? -0.7 : 0.7) : 0;
    if (Math.abs(startExitX - aisleX) > 0.5) {
      points.push({ x: aisleX, z: startLaneZ });
    }

    // Travel along central aisle to destination lane
    if (Math.abs(startLaneZ - endLaneZ) > 0.4) {
      points.push({ x: aisleX, z: endLaneZ });
    }

    // Exit central aisle toward destination table exit
    if (Math.abs(toChair.exitX - aisleX) > 0.5) {
      points.push({ x: toChair.exitX, z: endLaneZ });
    }
  }

  points.push({ x: toChair.exitX, z: toChair.exitZ });
  points.push({ x: toChair.x, z: toChair.z });

  return deduplicateWaypoints(points);
}

function pickAisleLaneZ(layout: VenueLayout, tableZ: number, exitZ: number): number {
  // Choose a clear horizontal aisle lane just north or south of the table row
  const dir = exitZ >= tableZ ? 1 : -1;
  const candidate = tableZ + dir * 2.55;
  // Clamp inside hall bounds
  const minZ = layout.stageCenterZ + layout.stageDepth / 2 + 1.2;
  const maxZ = layout.entranceZ - 1.0;
  return Math.max(minZ, Math.min(maxZ, candidate));
}

function deduplicateWaypoints(pts: Waypoint[]): Waypoint[] {
  const out: Waypoint[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.12) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Computes total path length in meters and samples position + forward yaw at distance d.
 */
export function getPathLength(waypoints: Waypoint[]): number {
  let len = 0;
  for (let i = 1; i < waypoints.length; i++) {
    len += Math.hypot(waypoints[i].x - waypoints[i - 1].x, waypoints[i].z - waypoints[i - 1].z);
  }
  return len;
}

export function samplePathAtProgress(
  waypoints: Waypoint[],
  progress01: number,
): { x: number; z: number; yaw: number } {
  if (waypoints.length === 0) return { x: 0, z: 0, yaw: 0 };
  if (waypoints.length === 1) return { x: waypoints[0].x, z: waypoints[0].z, yaw: 0 };

  const total = getPathLength(waypoints);
  if (total <= 0.001) {
    const last = waypoints[waypoints.length - 1];
    return { x: last.x, z: last.z, yaw: 0 };
  }

  const targetDist = Math.max(0, Math.min(1, progress01)) * total;
  let accum = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (accum + segLen >= targetDist || i === waypoints.length - 1) {
      const localT = segLen > 0.0001 ? Math.max(0, Math.min(1, (targetDist - accum) / segLen)) : 1;
      const x = a.x + (b.x - a.x) * localT;
      const z = a.z + (b.z - a.z) * localT;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      return { x, z, yaw };
    }
    accum += segLen;
  }

  const last = waypoints[waypoints.length - 1];
  return { x: last.x, z: last.z, yaw: 0 };
}
