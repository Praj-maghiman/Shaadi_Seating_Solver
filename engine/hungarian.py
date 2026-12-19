"""Pure-Python O(n^3) Kuhn-Munkres (Hungarian) table-label aligner."""

from __future__ import annotations

from typing import Mapping


def max_weight_bipartite_matching(weights: list[list[int]]) -> list[tuple[int, int]]:
    """Solve maximum-weight bipartite matching on an ``n x m`` integer matrix.

    Uses the standard O(N^3) Kuhn-Munkres potential algorithm on a square-padded
    minimization transform ``cost[i][j] = max_w - weights[i][j]``.

    Returns a list of ``(row_idx, col_idx)`` pairs for ``0 <= row_idx < n``
    where ``col_idx < m``.
    """
    n_rows = len(weights)
    if n_rows == 0:
        return []
    n_cols = len(weights[0])
    if n_cols == 0:
        return []

    n = max(n_rows, n_cols)
    max_w = max((w for row in weights for w in row), default=0)

    # 1-indexed cost matrix of size (n + 1) x (n + 1)
    cost: list[list[int]] = [[max_w] * (n + 1) for _ in range(n + 1)]
    for i in range(n_rows):
        for j in range(n_cols):
            cost[i + 1][j + 1] = max_w - weights[i][j]

    u = [0] * (n + 1)
    v = [0] * (n + 1)
    p = [0] * (n + 1)
    way = [0] * (n + 1)

    inf = 10**18
    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [inf] * (n + 1)
        used = [False] * (n + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = inf
            j1 = 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = cost[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    row_to_col = [-1] * (n + 1)
    for j in range(1, n + 1):
        if p[j] != 0:
            row_to_col[p[j]] = j

    result: list[tuple[int, int]] = []
    for i in range(1, n_rows + 1):
        j = row_to_col[i]
        if 1 <= j <= n_cols:
            result.append((i - 1, j - 1))
    return result


def aligned_move_count(
    v1_guest_to_table: Mapping[str, str | None],
    v2_guest_to_table: Mapping[str, str | None],
) -> tuple[int, dict[str, str]]:
    """Compute minimum guest moves between ``v1`` and ``v2`` modulo table-ID relabeling.

    Considers only guests active (and seated) in BOTH ``v1`` and ``v2``. Builds the
    table-overlap integer matrix between ``v1`` table IDs and ``v2`` table IDs,
    maximizes overlap with Kuhn-Munkres, and returns:
        ``(total_shared_guests - max_overlap, best_mapping)``
    where ``best_mapping`` maps ``{v1_table_id: v2_table_id}``.
    """
    shared_guests = [
        gid
        for gid, t1 in v1_guest_to_table.items()
        if t1 is not None and v2_guest_to_table.get(gid) is not None
    ]
    if not shared_guests:
        return 0, {}

    v1_tables = sorted({v1_guest_to_table[gid] for gid in shared_guests if v1_guest_to_table[gid] is not None})
    v2_tables = sorted({v2_guest_to_table[gid] for gid in shared_guests if v2_guest_to_table[gid] is not None})

    v1_idx = {tid: idx for idx, tid in enumerate(v1_tables)}
    v2_idx = {tid: idx for idx, tid in enumerate(v2_tables)}

    weights: list[list[int]] = [[0] * len(v2_tables) for _ in range(len(v1_tables))]
    for gid in shared_guests:
        t1 = v1_guest_to_table[gid]
        t2 = v2_guest_to_table[gid]
        if t1 is not None and t2 is not None:
            weights[v1_idx[t1]][v2_idx[t2]] += 1

    pairs = max_weight_bipartite_matching(weights)
    max_overlap = sum(weights[r][c] for r, c in pairs)
    best_mapping = {v1_tables[r]: v2_tables[c] for r, c in pairs}
    moved = len(shared_guests) - max_overlap
    return moved, best_mapping
