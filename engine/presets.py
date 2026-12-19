"""Demo venue & disruption presets for AWS Lambda and local CLI invocation (pure Python 3.12 stdlib)."""

from __future__ import annotations

from typing import Any

from engine.venue_gen import (
    generate_destination_240,
    generate_nri_ballroom_400,
    generate_unsolvable_overload,
)

PRESET_IDS: tuple[str, ...] = (
    "nri_ballroom_400",
    "destination_240",
    "unsolvable_overload",
)


def get_preset(preset_id: str, seed: int = 42) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return ``(v1_state, disruption_request)`` for a supported preset ID."""
    if preset_id == "nri_ballroom_400":
        return generate_nri_ballroom_400(seed=seed)
    if preset_id == "destination_240":
        return generate_destination_240(seed=seed)
    if preset_id == "unsolvable_overload":
        return generate_unsolvable_overload(seed=seed)
    raise ValueError(
        f"Unknown preset_id {preset_id!r}; expected one of {PRESET_IDS}."
    )
