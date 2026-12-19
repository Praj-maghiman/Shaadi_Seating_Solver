"""Deterministic Usher Change Sheet builder and plain-text formatter."""

from __future__ import annotations

from typing import Any

from engine.model import build_guest_to_table_map


def _build_table_labels(v1_state: dict[str, Any], v2_state: dict[str, Any]) -> dict[str, str]:
    labels: dict[str, str] = {}
    for t in v1_state.get("tables", []):
        labels[t["table_id"]] = t.get("label", t["table_id"])
    for t in v2_state.get("tables", []):
        labels[t["table_id"]] = t.get("label", t["table_id"])
    return labels


def _index_audit_notes(audit_trail: list[dict[str, Any]]) -> tuple[dict[tuple[str, str | None, str | None], str], dict[str, str]]:
    exact: dict[tuple[str, str | None, str | None], str] = {}
    by_unit: dict[str, str] = {}
    for card in audit_trail:
        summary = str(card.get("summary") or card.get("title") or "")
        c_from = card.get("from_table_id")
        c_to = card.get("to_table_id")
        for uid in card.get("affected_unit_ids", []):
            exact[(uid, c_from, c_to)] = summary
            by_unit.setdefault(uid, summary)
    return exact, by_unit


def build_usher_change_sheet(
    v1_state: dict[str, Any],
    v2_state: dict[str, Any] | None,
    audit_trail: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Build schema-compliant UsherChangeRow list sorted by from_table (new arrivals at end)."""
    if v2_state is None:
        return []

    table_labels = _build_table_labels(v1_state, v2_state)
    v1_guest_to_table = build_guest_to_table_map(v1_state)
    v1_guests = v1_state.get("guests", {})
    v2_guests = v2_state.get("guests", {})
    exact_notes, unit_notes = _index_audit_notes(audit_trail)

    move_rows: list[dict[str, Any]] = []
    remove_rows: list[dict[str, Any]] = []
    seat_new_rows: list[dict[str, Any]] = []

    for hh in v2_state.get("households", []):
        hh_name = hh.get("name", hh["household_id"])
        for unit in hh.get("units", []):
            uid = unit["unit_id"]
            gids = unit.get("guest_ids", [])
            to_tid = unit.get("assigned_table_id")
            if not gids:
                continue

            # Determine original v1 table(s) for guests in this unit
            v1_tids = [v1_guest_to_table.get(gid) for gid in gids if gid in v1_guest_to_table]
            from_tid = v1_tids[0] if v1_tids and all(t == v1_tids[0] for t in v1_tids) else (
                v1_tids[0] if v1_tids else None
            )

            guest_names = [
                str((v2_guests.get(gid) or v1_guests.get(gid) or {}).get("name", gid))
                for gid in gids
            ]
            computed_seats = sum(
                2 if (v2_guests.get(gid) or v1_guests.get(gid) or {}).get("is_wheelchair", False) else 1
                for gid in gids
            )
            seat_equiv = int(unit.get("seat_equiv", computed_seats))

            if from_tid is None and to_tid is not None:
                note = (
                    exact_notes.get((uid, None, to_tid))
                    or unit_notes.get(uid)
                    or f"Seated late RSVP {hh_name} at {table_labels.get(to_tid, to_tid)}."
                )
                seat_new_rows.append(
                    {
                        "unit_id": uid,
                        "household_name": hh_name,
                        "guest_names": guest_names,
                        "guest_count": len(gids),
                        "seat_equiv": seat_equiv,
                        "from_table_id": None,
                        "from_table_label": None,
                        "to_table_id": to_tid,
                        "to_table_label": table_labels.get(to_tid, to_tid),
                        "action": "SEAT_NEW",
                        "notes": note,
                    }
                )
            elif from_tid is not None and to_tid is not None and from_tid != to_tid:
                note = (
                    exact_notes.get((uid, from_tid, to_tid))
                    or unit_notes.get(uid)
                    or f"Move from {table_labels.get(from_tid, from_tid)} to {table_labels.get(to_tid, to_tid)}."
                )
                move_rows.append(
                    {
                        "unit_id": uid,
                        "household_name": hh_name,
                        "guest_names": guest_names,
                        "guest_count": len(gids),
                        "seat_equiv": seat_equiv,
                        "from_table_id": from_tid,
                        "from_table_label": table_labels.get(from_tid, from_tid),
                        "to_table_id": to_tid,
                        "to_table_label": table_labels.get(to_tid, to_tid),
                        "action": "MOVE",
                        "notes": note,
                    }
                )

    # Cancelled v1 units (guests removed from v2_guests)
    for hh in v1_state.get("households", []):
        hh_name = hh.get("name", hh["household_id"])
        for unit in hh.get("units", []):
            gids = unit.get("guest_ids", [])
            if not gids:
                continue
            if all(gid not in v2_guests for gid in gids):
                uid = unit["unit_id"]
                from_tid = unit.get("assigned_table_id")
                guest_names = [str(v1_guests.get(gid, {}).get("name", gid)) for gid in gids]
                computed_seats = sum(
                    2 if v1_guests.get(gid, {}).get("is_wheelchair", False) else 1
                    for gid in gids
                )
                note = (
                    exact_notes.get((uid, from_tid, None))
                    or unit_notes.get(uid)
                    or f"Removed cancelled household {hh_name} from {table_labels.get(from_tid, str(from_tid))}."
                )
                remove_rows.append(
                    {
                        "unit_id": uid,
                        "household_name": hh_name,
                        "guest_names": guest_names,
                        "guest_count": len(gids),
                        "seat_equiv": int(unit.get("seat_equiv", computed_seats)),
                        "from_table_id": from_tid,
                        "from_table_label": table_labels.get(from_tid, from_tid) if from_tid else None,
                        "to_table_id": None,
                        "to_table_label": None,
                        "action": "REMOVE",
                        "notes": note,
                    }
                )

    move_rows.sort(key=lambda r: (r["from_table_id"] or "", r["to_table_id"] or "", r["unit_id"]))
    remove_rows.sort(key=lambda r: (r["from_table_id"] or "", r["unit_id"]))
    seat_new_rows.sort(key=lambda r: (r["to_table_id"] or "", r["unit_id"]))

    return move_rows + remove_rows + seat_new_rows


def format_usher_sheet_text(rows: list[dict[str, Any]]) -> str:
    """Format UsherChangeRow entries as a clean plain-text table for copy-to-clipboard."""
    if not rows:
        return "USHER CHANGE SHEET\nNo seating changes required."

    lines: list[str] = [
        "USHER CHANGE SHEET",
        "ACTION   | FROM -> TO                                    | HOUSEHOLD (UNIT)           | GUESTS   | NOTES",
        "-" * 117,
    ]
    for row in rows:
        action = str(row["action"])
        from_str = (
            f"{row['from_table_label']} ({row['from_table_id']})"
            if row.get("from_table_id")
            else "New Arrival"
        )
        to_str = (
            f"{row['to_table_label']} ({row['to_table_id']})"
            if row.get("to_table_id")
            else "Removed"
        )
        route = f"{from_str} -> {to_str}"
        hh_unit = f"{row['household_name']} ({row['unit_id']})"
        g_info = f"{row['guest_count']} ({row['seat_equiv']} eq)"
        guests_joined = ", ".join(row.get("guest_names", []))
        notes = str(row.get("notes", ""))
        lines.append(
            f"{action:<8} | {route:<45} | {hh_unit:<26} | {g_info:<8} | {notes}"
        )
        lines.append(f"         Guests: {guests_joined}")
    return "\n".join(lines)
