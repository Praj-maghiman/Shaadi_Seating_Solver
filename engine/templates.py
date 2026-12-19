"""Deterministic fixed-template move reason renderer and AuditCard builder (zero free-form prose)."""

from __future__ import annotations

from typing import Any

from engine.model import (
    TPL_ACTIVATE_FLEX,
    TPL_CANCEL_HOUSEHOLD,
    TPL_RELOCATE_NON_ELDER,
    TPL_SEAT_NEW_UNIT,
    TPL_SPLIT_FEUD_PAIR,
)

# Canonical deterministic reason codes
REASON_DIRECT_FIT = "DIRECT_FIT"
REASON_SEATED_AFTER_EVICTION = "SEATED_AFTER_EVICTION"
REASON_EVICT_FLEX_FOR_PRIORITY = "EVICT_FLEX_FOR_PRIORITY"
REASON_EVICT_STANDARD_FOR_PRIORITY = "EVICT_STANDARD_FOR_PRIORITY"
REASON_FEUD_SEPARATION_SWAP = "FEUD_SEPARATION_SWAP"
REASON_FEUD_SEPARATION_RELOCATE = "FEUD_SEPARATION_RELOCATE"
REASON_TWO_HOP_CASCADE = "TWO_HOP_CASCADE"
REASON_HEATER_FAILURE_EVACUATION = "HEATER_FAILURE_EVACUATION"
REASON_CONTROLLED_HOUSEHOLD_SPLIT = "CONTROLLED_HOUSEHOLD_SPLIT"
REASON_ACTIVATE_FLEX_OVERFLOW = "ACTIVATE_FLEX_OVERFLOW"
REASON_CANCEL_HOUSEHOLD = "CANCEL_HOUSEHOLD"

_MOVE_REASON_TEMPLATES: dict[str, str] = {
    REASON_DIRECT_FIT: (
        "Seated {household_name} ({unit_id}, {guest_count} guest{guest_plural}, "
        "{seat_equiv} seat-equiv) directly at {to_label} with 0 existing-guest moves."
    ),
    REASON_SEATED_AFTER_EVICTION: (
        "Seated {household_name} ({unit_id}, {guest_count} guest{guest_plural}, "
        "{seat_equiv} seat-equiv) at {to_label} in priority seats freed by relocation."
    ),
    REASON_EVICT_FLEX_FOR_PRIORITY: (
        "Moved flex unit {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label} to {to_label} to open priority seats for {priority_target}."
    ),
    REASON_EVICT_STANDARD_FOR_PRIORITY: (
        "Relocated {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label} to {to_label} to free priority capacity for {priority_target}."
    ),
    REASON_FEUD_SEPARATION_SWAP: (
        "Swapped {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label} to {to_label} to resolve {conflict_detail}."
    ),
    REASON_FEUD_SEPARATION_RELOCATE: (
        "Relocated lower-cost unit {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label} to {to_label} to resolve {conflict_detail}."
    ),
    REASON_TWO_HOP_CASCADE: (
        "Shifted {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label} to {to_label} in a 2-hop cascade to unlock priority seating."
    ),
    REASON_HEATER_FAILURE_EVACUATION: (
        "Evacuated elder/caregiver unit {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from draughty {from_label} to {to_label}."
    ),
    REASON_CONTROLLED_HOUSEHOLD_SPLIT: (
        "Placed {household_name} ({unit_id}, {guest_count} guest{guest_plural}, {seat_equiv} seat-equiv) "
        "at {to_label} via controlled non-atomic household split."
    ),
    REASON_ACTIVATE_FLEX_OVERFLOW: (
        "Activated overflow flex table {to_label} for {household_name} "
        "({unit_id}, {guest_count} guest{guest_plural}) from {from_label}."
    ),
    REASON_CANCEL_HOUSEHOLD: (
        "Removed cancelled household {household_name} ({unit_id}, {guest_count} guest{guest_plural}) "
        "from {from_label}."
    ),
}


def _fmt_table(table_id: str | None, table_labels: dict[str, str]) -> str:
    if not table_id:
        return "unassigned"
    label = table_labels.get(table_id)
    if label and label != table_id:
        return f"{label} ({table_id})"
    return table_id


def render_move_reason(record: dict[str, Any], table_labels: dict[str, str]) -> str:
    """Render 1 crisp, factual plain-English sentence from structured move-record fields only."""
    reason_code = str(record.get("reason_code") or REASON_DIRECT_FIT)
    unit_id = str(record.get("unit_id") or "unit")
    household_name = str(record.get("household_name") or record.get("household_id") or "Guest unit")
    guest_count = int(record.get("guest_count", 1))
    seat_equiv = int(record.get("seat_equiv", guest_count))
    from_tid = record.get("from_table_id")
    to_tid = record.get("to_table_id")

    from_label = _fmt_table(from_tid, table_labels)
    to_label = _fmt_table(to_tid, table_labels) if to_tid else "removed"
    priority_target = str(record.get("priority_household") or "the incoming priority unit")
    conflict_detail = str(record.get("conflict_label") or "active seating exclusion")

    if reason_code == REASON_ACTIVATE_FLEX_OVERFLOW and not from_tid:
        return (
            f"Activated overflow flex table {to_label} for incoming {household_name} "
            f"({unit_id}, {guest_count} guest{'' if guest_count == 1 else 's'})."
        )

    if reason_code == REASON_CONTROLLED_HOUSEHOLD_SPLIT and from_tid:
        return (
            f"Relocated {household_name} ({unit_id}, {guest_count} guest{'' if guest_count == 1 else 's'}, "
            f"{seat_equiv} seat-equiv) from {from_label} to {to_label} via controlled non-atomic split."
        )

    template = _MOVE_REASON_TEMPLATES.get(
        reason_code,
        "Moved {household_name} ({unit_id}, {guest_count} guest{guest_plural}) from {from_label} to {to_label}.",
    )
    return template.format(
        household_name=household_name,
        unit_id=unit_id,
        guest_count=guest_count,
        guest_plural="" if guest_count == 1 else "s",
        seat_equiv=seat_equiv,
        from_label=from_label,
        to_label=to_label,
        priority_target=priority_target,
        conflict_detail=conflict_detail,
    )


def _select_template_id(reason_code: str, from_tid: str | None, is_new_flex: bool) -> str:
    if reason_code == REASON_CANCEL_HOUSEHOLD:
        return TPL_CANCEL_HOUSEHOLD
    if reason_code in (REASON_FEUD_SEPARATION_SWAP, REASON_FEUD_SEPARATION_RELOCATE):
        return TPL_SPLIT_FEUD_PAIR
    if is_new_flex or reason_code == REASON_ACTIVATE_FLEX_OVERFLOW:
        return TPL_ACTIVATE_FLEX
    if from_tid is None:
        return TPL_SEAT_NEW_UNIT
    return TPL_RELOCATE_NON_ELDER


def _render_card_title(
    reason_code: str,
    household_name: str,
    from_tid: str | None,
    to_tid: str | None,
    table_labels: dict[str, str],
) -> str:
    to_name = table_labels.get(to_tid, to_tid) if to_tid else "Removed"
    from_name = table_labels.get(from_tid, from_tid) if from_tid else "New Arrival"

    if reason_code == REASON_CANCEL_HOUSEHOLD:
        return f"Removed cancelled {household_name} from {from_name}"
    if from_tid is None:
        return f"Seated {household_name} at {to_name}"
    if reason_code == REASON_HEATER_FAILURE_EVACUATION:
        return f"Evacuated {household_name} from {from_name} to {to_name}"
    if reason_code in (REASON_FEUD_SEPARATION_SWAP, REASON_FEUD_SEPARATION_RELOCATE):
        return f"Separated {household_name} from {from_name} to {to_name}"
    if reason_code == REASON_TWO_HOP_CASCADE:
        return f"Cascade-shifted {household_name} from {from_name} to {to_name}"
    return f"Relocated {household_name} from {from_name} to {to_name}"


def build_audit_card(
    card_id: str,
    record: dict[str, Any],
    table_labels: dict[str, str],
    is_new_flex: bool = False,
) -> dict[str, Any]:
    """Build a schema-compliant AuditCard dict from a structured MoveAuditRecord."""
    reason_code = str(record.get("reason_code") or REASON_DIRECT_FIT)
    unit_id = str(record["unit_id"])
    household_name = str(record.get("household_name") or record.get("household_id") or "Guest unit")
    from_tid = record.get("from_table_id")
    to_tid = record.get("to_table_id")
    guest_count = int(record.get("guest_count", 1))

    template_id = _select_template_id(reason_code, from_tid, is_new_flex)
    title = _render_card_title(reason_code, household_name, from_tid, to_tid, table_labels)
    summary = render_move_reason(record, table_labels)
    guest_delta = -guest_count if to_tid is None else guest_count

    return {
        "card_id": card_id,
        "template_id": template_id,
        "title": title,
        "summary": summary,
        "reason_code": reason_code,
        "affected_unit_ids": [unit_id],
        "from_table_id": from_tid,
        "to_table_id": to_tid,
        "guest_delta": guest_delta,
    }
