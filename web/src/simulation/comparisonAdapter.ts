import type { VenueState } from '../types';
import { buildGuestToTableMap } from '../utils/metrics';

/**
 * Pure TypeScript port of engine/hungarian.py `max_weight_bipartite_matching`
 * and `aligned_move_count` so Algorithm Battle Mode can align Full Re-Solve
 * table labels to v1 without inflating churn from arbitrary table permutations.
 */
function maxWeightBipartiteMatching(weights: number[][]): Array<[number, number]> {
  const nRows = weights.length;
  if (nRows === 0) return [];
  const nCols = weights[0]?.length ?? 0;
  if (nCols === 0) return [];

  const n = Math.max(nRows, nCols);
  let maxW = 0;
  for (const row of weights) {
    for (const w of row) {
      if (w > maxW) maxW = w;
    }
  }

  const cost: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(n + 1).fill(maxW),
  );
  for (let i = 0; i < nRows; i++) {
    for (let j = 0; j < nCols; j++) {
      cost[i + 1][j + 1] = maxW - weights[i][j];
    }
  }

  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  const INF = 1e15;

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(INF);
    const used = new Array<boolean>(n + 1).fill(false);
    while (true) {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = cost[i0][j] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
      if (p[j0] === 0) break;
    }
    while (true) {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
      if (j0 === 0) break;
    }
  }

  const rowToCol = new Array<number>(n + 1).fill(-1);
  for (let j = 1; j <= n; j++) {
    if (p[j] !== 0) rowToCol[p[j]] = j;
  }

  const result: Array<[number, number]> = [];
  for (let i = 1; i <= nRows; i++) {
    const j = rowToCol[i];
    if (j >= 1 && j <= nCols) {
      result.push([i - 1, j - 1]);
    }
  }
  return result;
}

export interface AlignedBaselineMapping {
  alignedMoves: number;
  rawMoves: number;
  /** Maps v2_table_id -> aligned v1_table_id */
  v2ToV1Table: Record<string, string>;
}

export function computeAlignedBaselineMapping(
  v1: VenueState,
  baselineState: VenueState,
): AlignedBaselineMapping {
  const v1Map = buildGuestToTableMap(v1);
  const v2Map = buildGuestToTableMap(baselineState);

  const sharedGuests = Object.keys(v1Map).filter(
    (gid) => v1Map[gid] !== null && v2Map[gid] !== null && v2Map[gid] !== undefined,
  );

  let rawMoves = 0;
  for (const gid of sharedGuests) {
    if (v1Map[gid] !== v2Map[gid]) rawMoves += 1;
  }

  if (sharedGuests.length === 0) {
    return { alignedMoves: 0, rawMoves: 0, v2ToV1Table: {} };
  }

  const v1Tables = Array.from(
    new Set(sharedGuests.map((g) => v1Map[g]).filter((t): t is string => Boolean(t))),
  ).sort();
  const v2Tables = Array.from(
    new Set(sharedGuests.map((g) => v2Map[g]).filter((t): t is string => Boolean(t))),
  ).sort();

  const v1Idx = Object.fromEntries(v1Tables.map((t, i) => [t, i]));
  const v2Idx = Object.fromEntries(v2Tables.map((t, i) => [t, i]));

  const weights: number[][] = Array.from({ length: v1Tables.length }, () =>
    new Array<number>(v2Tables.length).fill(0),
  );
  for (const gid of sharedGuests) {
    const t1 = v1Map[gid]!;
    const t2 = v2Map[gid]!;
    weights[v1Idx[t1]][v2Idx[t2]] += 1;
  }

  const pairs = maxWeightBipartiteMatching(weights);
  let maxOverlap = 0;
  const v2ToV1Table: Record<string, string> = {};
  for (const [r, c] of pairs) {
    maxOverlap += weights[r][c];
    v2ToV1Table[v2Tables[c]] = v1Tables[r];
  }

  return {
    alignedMoves: sharedGuests.length - maxOverlap,
    rawMoves,
    v2ToV1Table,
  };
}
