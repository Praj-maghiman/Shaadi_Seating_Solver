"""Deterministic synthetic venue and disruption generators (pure Python stdlib)."""

from __future__ import annotations

import random
from typing import Any

from engine.model import (
    DEFAULT_OVERRIDES,
    DISRUPTION_ADD_EXCLUSION,
    DISRUPTION_ADD_HOUSEHOLD,
    DISRUPTION_DOWNGRADE_TABLE_ZONE,
    ZONE_ENTRANCE_DRAUGHTY,
    ZONE_HEATED,
    ZONE_MAIN_HALL,
)

_SURNAMES = [
    "Sharma", "Verma", "Patel", "Kapoor", "Malhotra", "Mehta", "Nair", "Rao",
    "Khanna", "Bose", "Chopra", "Bhatia", "Agarwal", "Iyer", "Menon", "Kulkarni",
    "Desai", "Joshi", "Sethi", "Tandon", "Srivastava", "Gupta", "Banerjee",
    "Chatterjee", "Mukherjee", "Sinha", "Saxena", "Tiwari", "Trivedi", "Pandey",
    "Bansal", "Mittal", "Goyal", "Singhal", "Jain", "Choudhary", "Rathore",
    "Gill", "Sandhu", "Dhillon", "Bedi", "Kohli", "Ahluwalia", "Suri", "Bakshi",
    "Ahuja", "Chawla", "Luthra", "Nanda", "Oberoi", "Sood", "Bhalla",
]

_FIRST_NAMES_MALE = [
    "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Kabir", "Rohan",
    "Siddharth", "Vikram", "Karan", "Dev", "Ishaan", "Tanmay", "Harsh", "Nikhil",
    "Ramesh", "Suresh", "Rajendra", "Mohan", "Anil", "Prakash", "Ashok", "Sanjay",
    "Sameer", "Varun", "Ayaan", "Pranav", "Dhruv", "Kunal", "Manish", "Gaurav",
]

_FIRST_NAMES_FEMALE = [
    "Ananya", "Diya", "Priya", "Sneha", "Meera", "Kavita", "Pooja", "Neha",
    "Simran", "Rhea", "Kriti", "Sana", "Riya", "Tara", "Maya", "Ira",
    "Nisha", "Zara", "Shanti", "Meena", "Alka", "Sunita", "Rekha", "Geeta",
    "Radha", "Suman", "Aarti", "Nandini", "Shreya", "Aditi", "Sonia", "Veena",
]


def _make_symmetric_adjacency(tables: list[dict[str, Any]], row_width: int = 6) -> None:
    """Populate symmetric grid + ring adjacent_ids across all tables."""
    n = len(tables)
    adj_sets: list[set[str]] = [set() for _ in range(n)]
    for i in range(n):
        row, col = divmod(i, row_width)
        neighbors: list[int] = []
        if col + 1 < row_width and i + 1 < n:
            neighbors.append(i + 1)
        if i + row_width < n:
            neighbors.append(i + row_width)
        # Cross-zone bridge on row wrap
        if col == row_width - 1 and i + 1 < n:
            neighbors.append(i + 1)
        for j in neighbors:
            ti = tables[i]["table_id"]
            tj = tables[j]["table_id"]
            if ti != tj:
                adj_sets[i].add(tj)
                adj_sets[j].add(ti)
    for i, tbl in enumerate(tables):
        tbl["adjacent_ids"] = sorted(adj_sets[i])


def _pick_guest_name(
    rng: random.Random,
    surname: str,
    is_elder: bool,
    used_names: set[str],
    prefix_override: str | None = None,
) -> str:
    if prefix_override:
        return prefix_override
    for _ in range(50):
        pool = _FIRST_NAMES_MALE if rng.random() < 0.5 else _FIRST_NAMES_FEMALE
        first = rng.choice(pool)
        if is_elder:
            honorific = rng.choice(["Dada", "Dadi", "Nana", "Nani", "Uncle", "Aunty"])
            candidate = f"{honorific} {first} {surname}"
        else:
            candidate = f"{first} {surname}"
        if candidate not in used_names:
            used_names.add(candidate)
            return candidate
    fallback = f"{rng.choice(_FIRST_NAMES_MALE)} {surname} {len(used_names) + 1}"
    used_names.add(fallback)
    return fallback


class _VenueBuilder:
    """Internal helper to construct schema-compliant VenueState dicts deterministically."""

    def __init__(self, event_id: str, seed: int) -> None:
        self.event_id = event_id
        self.rng = random.Random(seed)
        self.tables: list[dict[str, Any]] = []
        self.guests: dict[str, dict[str, Any]] = {}
        self.households: list[dict[str, Any]] = []
        self.exclusions: list[dict[str, str]] = []
        self.used_names: set[str] = set()
        self._g_seq = 0
        self._h_seq = 0
        self._u_seq = 0

    def add_table(
        self,
        table_id: str,
        label: str,
        zone: str,
        capacity: int = 10,
        is_accessible: bool = False,
        max_wheelchairs: int = 0,
        is_flex_table: bool = False,
    ) -> None:
        self.tables.append(
            {
                "table_id": table_id,
                "label": label,
                "zone": zone,
                "capacity": capacity,
                "is_accessible": is_accessible,
                "max_wheelchairs": max_wheelchairs,
                "is_flex_table": is_flex_table,
                "adjacent_ids": [],
            }
        )

    def _next_gid(self) -> str:
        self._g_seq += 1
        return f"G{self._g_seq:03d}"

    def add_household(
        self,
        name: str,
        surname: str,
        unit_specs: list[dict[str, Any]],
        is_pinned: bool = False,
        is_flex: bool = False,
        hid_override: str | None = None,
    ) -> dict[str, Any]:
        self._h_seq += 1
        hid = hid_override or f"H_{self._h_seq:03d}_{surname.upper()}"
        units: list[dict[str, Any]] = []

        for spec in unit_specs:
            self._u_seq += 1
            uid = spec.get("unit_id") or f"U_{self._u_seq:03d}"
            table_id = spec["table_id"]
            n_guests = int(spec["n_guests"])
            n_elders = int(spec.get("n_elders", 0))
            has_wc = bool(spec.get("has_wheelchair", False))
            is_atomic = bool(spec.get("is_atomic", has_wc))
            custom_names: list[str] = list(spec.get("custom_names", []))

            if has_wc and n_guests < 2:
                raise ValueError("Wheelchair unit must include at least 1 caregiver")

            gids: list[str] = []
            unit_guests: list[dict[str, Any]] = []
            for idx in range(n_guests):
                gid = self._next_gid()
                gids.append(gid)
                is_wc_guest = has_wc and idx == 0
                is_elder_guest = idx < n_elders or is_wc_guest
                cname = custom_names[idx] if idx < len(custom_names) else None
                gname = _pick_guest_name(self.rng, surname, is_elder_guest, self.used_names, cname)
                unit_guests.append(
                    {
                        "guest_id": gid,
                        "name": gname,
                        "household_id": hid,
                        "is_elder": is_elder_guest,
                        "is_wheelchair": is_wc_guest,
                        "caregiver_id": None,
                    }
                )

            if has_wc:
                unit_guests[0]["caregiver_id"] = unit_guests[1]["guest_id"]

            for gobj in unit_guests:
                self.guests[gobj["guest_id"]] = gobj

            seat_equiv = sum(2 if g["is_wheelchair"] else 1 for g in unit_guests)
            wc_count = sum(1 for g in unit_guests if g["is_wheelchair"])
            has_elder = any(g["is_elder"] for g in unit_guests)

            units.append(
                {
                    "unit_id": uid,
                    "is_atomic": is_atomic,
                    "guest_ids": gids,
                    "seat_equiv": seat_equiv,
                    "wheelchair_count": wc_count,
                    "has_elder": has_elder,
                    "assigned_table_id": table_id,
                }
            )

        hh = {
            "household_id": hid,
            "name": name,
            "is_pinned": is_pinned,
            "is_flex": is_flex,
            "units": units,
        }
        self.households.append(hh)
        return hh

    def add_exclusions(self, count: int, guest_to_table: dict[str, str]) -> None:
        all_gids = sorted(guest_to_table.keys())
        seen_pairs: set[tuple[str, str]] = {
            tuple(sorted((e["guest_a"], e["guest_b"]))) for e in self.exclusions
        }
        reasons = [
            "Old family property dispute",
            "Former business rivals",
            "Estranged cousins - keep apart",
            "In-law seating conflict",
            "Wedding speech disagreement",
        ]
        attempts = 0
        while len(self.exclusions) < count and attempts < 5000:
            attempts += 1
            ga = self.rng.choice(all_gids)
            gb = self.rng.choice(all_gids)
            if ga == gb:
                continue
            if self.guests[ga]["household_id"] == self.guests[gb]["household_id"]:
                continue
            if guest_to_table[ga] == guest_to_table[gb]:
                continue
            pair = tuple(sorted((ga, gb)))
            if pair in seen_pairs:
                continue
            seen_pairs.add(pair)
            self.exclusions.append(
                {
                    "guest_a": ga,
                    "guest_b": gb,
                    "label": self.rng.choice(reasons),
                }
            )

    def build_state(self, version: int = 1, row_width: int = 6) -> dict[str, Any]:
        _make_symmetric_adjacency(self.tables, row_width=row_width)
        return {
            "event_id": self.event_id,
            "version": version,
            "tables": self.tables,
            "guests": self.guests,
            "households": self.households,
            "exclusions": self.exclusions,
        }


def _partition_seats(
    rng: random.Random,
    seat_budget: int,
    has_wc: bool = False,
) -> list[tuple[int, bool]]:
    """Partition a table's seat_equiv budget into unit tuples ``(n_guests, has_wc)``.

    Every unit has 2 <= n_guests <= 7. A wheelchair unit has n_guests=2 and seat_equiv=3.
    """
    units: list[tuple[int, bool]] = []
    remaining = seat_budget
    if has_wc:
        units.append((2, True))  # 3 seat_equiv
        remaining -= 3

    # Partition remaining >= 2 into chunks of size 2..6
    while remaining > 0:
        if remaining <= 6:
            units.append((remaining, False))
            remaining = 0
        elif remaining == 7:
            units.append((3, False))
            units.append((4, False))
            remaining = 0
        else:
            choices = [s for s in (2, 3, 4, 5) if remaining - s >= 2]
            pick = rng.choice(choices)
            units.append((pick, False))
            remaining -= pick
    return units


def generate_nri_ballroom_400(seed: int = 42) -> tuple[dict[str, Any], dict[str, Any]]:
    """Generate a deterministic 400-guest, 44-table NRI ballroom VenueState and DisruptionRequest."""
    rng = random.Random(seed)
    event_id = f"EVT_NRI_400_S{seed}"
    b = _VenueBuilder(event_id=event_id, seed=seed)

    # 44 tables of capacity 10 (440 seats):
    # 12 HEATED (4 accessible: T01-T04), 22 MAIN_HALL (4 accessible: T13-T16),
    # 8 ENTRANCE_DRAUGHTY (T35-T42), 2 empty FLEX (T43 MAIN_HALL, T44 ENTRANCE_DRAUGHTY)
    for i in range(1, 13):
        is_acc = i <= 4
        b.add_table(
            f"T{i:02d}",
            f"Mandap Heated {i}",
            ZONE_HEATED,
            capacity=10,
            is_accessible=is_acc,
            max_wheelchairs=2 if is_acc else 0,
        )
    for i in range(13, 35):
        is_acc = i <= 16
        b.add_table(
            f"T{i:02d}",
            f"Grand Ballroom {i - 12}",
            ZONE_MAIN_HALL,
            capacity=10,
            is_accessible=is_acc,
            max_wheelchairs=2 if is_acc else 0,
        )
    for i in range(35, 43):
        b.add_table(
            f"T{i:02d}",
            f"Foyer Breeze {i - 34}",
            ZONE_ENTRANCE_DRAUGHTY,
            capacity=10,
            is_accessible=False,
            max_wheelchairs=0,
        )
    b.add_table(
        "T43",
        "Youth Overflow Flex 1",
        ZONE_MAIN_HALL,
        capacity=10,
        is_accessible=False,
        max_wheelchairs=0,
        is_flex_table=True,
    )
    b.add_table(
        "T44",
        "Patio Overflow Flex 2",
        ZONE_ENTRANCE_DRAUGHTY,
        capacity=10,
        is_accessible=False,
        max_wheelchairs=0,
        is_flex_table=True,
    )

    n_wc_pairs = rng.randint(8, 10)  # 8-10 wheelchair+caregiver atomic pairs
    # Total seat_equiv across 400 guests = 400 + n_wc_pairs (408..410).
    # Pack HEATED (T01..T12) to 119 seat_equiv (1 empty seat total => 99.17% full, <= 2 empty).
    heated_wc_count = 5  # T01: 2, T02: 1, T03: 1, T04: 1 (each has max_wheelchairs=2)
    main_wc_count = n_wc_pairs - heated_wc_count  # 3..5 in T13..T16 (max 2 each)

    # Assign HEATED seat budgets (sum = 119; T01..T04 all 10/10 or 9/10 -> <3 free)
    heated_budgets = [10] * 12
    drop_idx = rng.choice([4, 5, 6, 7, 8, 9, 10, 11])
    heated_budgets[drop_idx] = 9  # 119/120 seat_equiv in HEATED (only 1 free seat)

    # Remaining seat_equiv for T13..T42 (30 tables, capacity 300):
    rem_seat_equiv = (400 + n_wc_pairs) - sum(heated_budgets)  # 289..291
    other_budgets = [9] * 30
    extra_seats = rem_seat_equiv - sum(other_budgets)  # 19..21
    indices = list(range(30))
    rng.shuffle(indices)
    for idx in indices[:extra_seats]:
        other_budgets[idx] += 1

    # Explicitly structure HEATED tables T01..T12 so we guarantee:
    # - 5 wheelchair pairs across T01..T04 (leaving T04 with 1 elder unit [3] + movable non-elders [7])
    # - 6 pinned VIP households total
    # - 20-26 additional elders in HEATED
    # - T05 hosts "Uncle Verma" and "Uncle Mehra" from different non-pinned households
    # - Movable non-elder & flex households inside HEATED tables
    surnames_cycle = list(_SURNAMES)
    rng.shuffle(surnames_cycle)
    s_idx = 0

    def next_surname() -> str:
        nonlocal s_idx
        val = surnames_cycle[s_idx % len(surnames_cycle)]
        s_idx += 1
        return val

    # T01 (HEATED + ACCESSIBLE, cap 10): 2 wc pairs (6 seats, pinned VIP #1) + 4 elders/family (4 seats)
    b.add_household(
        "Sharma VIP Elders",
        "Sharma",
        [
            {"table_id": "T01", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True},
            {"table_id": "T01", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True},
        ],
        is_pinned=True,
        is_flex=False,
    )
    t01_sur = next_surname()
    b.add_household(
        f"{t01_sur} Elders",
        t01_sur,
        [{"table_id": "T01", "n_guests": 4, "n_elders": 2}],
        is_pinned=False,
        is_flex=False,
    )

    # T02 (HEATED + ACCESSIBLE, cap 10): 1 wc pair (3 seats, pinned VIP #2) + 4 elders (4) + 3 flex (3)
    b.add_household(
        "Patel VIP Elders",
        "Patel",
        [
            {"table_id": "T02", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True},
            {"table_id": "T02", "n_guests": 4, "n_elders": 2},
        ],
        is_pinned=True,
        is_flex=False,
    )
    b.add_household(
        "Joshi Youth Flex",
        "Joshi",
        [{"table_id": "T02", "n_guests": 3, "n_elders": 0}],
        is_pinned=False,
        is_flex=True,
    )

    # T03 (HEATED + ACCESSIBLE, cap 10): 1 wc pair (3 seats) + 3 pinned VIP #3 (3) + 4 movable non-elder (4)
    b.add_household(
        "Iyer Elder Care",
        "Iyer",
        [{"table_id": "T03", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True}],
        is_pinned=True,
        is_flex=False,
    )
    b.add_household(
        "Desai Family",
        "Desai",
        [{"table_id": "T03", "n_guests": 3, "n_elders": 2}],
        is_pinned=False,
        is_flex=False,
    )
    b.add_household(
        "Kohli Cousins Flex",
        "Kohli",
        [{"table_id": "T03", "n_guests": 4, "n_elders": 0}],
        is_pinned=False,
        is_flex=True,
    )

    # T04 (HEATED + ACCESSIBLE, cap 10): 1 wc pair (3 seats) + 7 movable non-elder seats (3 + 4)
    # After evicting the 7 movable non-elder seats, T04 can absorb Kapoor's 3+4=7 seat_equiv!
    b.add_household(
        "Kulkarni Elder Pair",
        "Kulkarni",
        [{"table_id": "T04", "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True}],
        is_pinned=False,
        is_flex=False,
    )
    b.add_household(
        "Bansal Youth Flex",
        "Bansal",
        [{"table_id": "T04", "n_guests": 3, "n_elders": 0}],
        is_pinned=False,
        is_flex=True,
    )
    b.add_household(
        "Bhatia Friends",
        "Bhatia",
        [{"table_id": "T04", "n_guests": 4, "n_elders": 0}],
        is_pinned=False,
        is_flex=False,
    )

    # T05 (HEATED, cap 10): Uncle Verma household (5 guests, 2 elders) + Uncle Mehra household (5 or 4 non-pinned)
    verma_hh = b.add_household(
        "Verma Senior Family",
        "Verma",
        [
            {
                "table_id": "T05",
                "n_guests": 5 if heated_budgets[4] == 10 else 4,
                "n_elders": 2,
                "custom_names": ["Uncle Verma"],
            }
        ],
        is_pinned=False,
        is_flex=False,
    )
    mehra_hh = b.add_household(
        "Mehra Family",
        "Mehra",
        [
            {
                "table_id": "T05",
                "n_guests": 5,
                "n_elders": 0,
                "custom_names": ["Uncle Mehra"],
            }
        ],
        is_pinned=False,
        is_flex=False,
    )
    uncle_verma_id = verma_hh["units"][0]["guest_ids"][0]
    uncle_mehra_id = mehra_hh["units"][0]["guest_ids"][0]

    # T06..T12 (7 remaining HEATED tables): 3 pinned VIPs (#4, #5, #6), ~14 additional elders, plus flex/standard movable units
    for idx in range(5, 12):
        tid = f"T{idx + 1:02d}"
        budget = heated_budgets[idx]
        chunks = _partition_seats(rng, budget, has_wc=False)
        for c_i, (n_g, _) in enumerate(chunks):
            sur = next_surname()
            is_pin = idx in (5, 6, 7) and c_i == 0  # VIP #4, #5, #6
            n_eld = 2 if (c_i == 0 and n_g >= 2) else 0
            is_flx = (not is_pin) and (n_eld == 0) and (rng.random() < 0.55)
            b.add_household(
                f"{sur} {'VIP ' if is_pin else ''}{'Flex' if is_flx else 'Family'}",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": n_eld}],
                is_pinned=is_pin,
                is_flex=is_flx,
            )

    # Now pack T13..T42 (22 MAIN_HALL + 8 ENTRANCE_DRAUGHTY)
    # Distribute main_wc_count (3..5) across T13..T16 (max 2 each)
    wc_slots_main = [0, 0, 0, 0]
    for k in range(main_wc_count):
        wc_slots_main[k % 4] += 1

    flex_hh_count = sum(1 for hh in b.households if hh["is_flex"])
    for idx in range(30):
        tid = f"T{idx + 13:02d}"
        budget = other_budgets[idx]
        n_wc_here = wc_slots_main[idx] if idx < 4 else 0
        is_draughty = idx >= 22  # T35..T42

        # Partition table budget into 1 or 2 wc_pairs + remaining chunks
        unit_list: list[tuple[int, bool]] = []
        rem = budget
        for _ in range(n_wc_here):
            unit_list.append((2, True))
            rem -= 3
        if rem > 0:
            unit_list.extend(_partition_seats(rng, rem, has_wc=False))

        for u_i, (n_g, has_wc_u) in enumerate(unit_list):
            sur = next_surname()
            # Keep elders out of ENTRANCE_DRAUGHTY
            n_eld = 1 if (not is_draughty and not has_wc_u and u_i == 0 and idx < 6 and rng.random() < 0.35) else 0
            want_flex = (not has_wc_u) and (n_eld == 0) and (flex_hh_count < 21) and (rng.random() < 0.35)
            if want_flex:
                flex_hh_count += 1
            b.add_household(
                f"{sur} {'Flex' if want_flex else 'Family'}",
                sur,
                [
                    {
                        "table_id": tid,
                        "n_guests": n_g,
                        "n_elders": n_eld,
                        "has_wheelchair": has_wc_u,
                        "is_atomic": has_wc_u,
                    }
                ],
                is_pinned=False,
                is_flex=want_flex,
            )

    # Ensure 18-22 flex households by flipping eligible non-pinned non-elder households if below 18
    for hh in b.households:
        if flex_hh_count >= 19:
            break
        if hh["is_pinned"] or hh["is_flex"]:
            continue
        has_eld_or_wc = any(
            b.guests[gid]["is_elder"] or b.guests[gid]["is_wheelchair"]
            for u in hh["units"]
            for gid in u["guest_ids"]
        )
        if not has_eld_or_wc:
            hh["is_flex"] = True
            flex_hh_count += 1

    g2t = {
        gid: u["assigned_table_id"]
        for hh in b.households
        for u in hh["units"]
        for gid in u["guest_ids"]
    }
    target_exclusions = rng.randint(15, 18)
    b.add_exclusions(target_exclusions, g2t)

    v1_state = b.build_state(version=1, row_width=6)

    # DisruptionRequest: +6 Kapoor Family (U_KAPOOR_1 [3 seat_equiv] + U_KAPOOR_2 [4 seat_equiv])
    # + ADD_EXCLUSION between Uncle Verma and Uncle Mehra on T05
    kapoor_gids = [f"G{b._g_seq + i:03d}" for i in range(1, 7)]
    kapoor_guests = {
        kapoor_gids[0]: {
            "guest_id": kapoor_gids[0],
            "name": "Dada Rajendra Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": True,
            "is_wheelchair": True,
            "caregiver_id": kapoor_gids[1],
        },
        kapoor_gids[1]: {
            "guest_id": kapoor_gids[1],
            "name": "Sameer Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": False,
            "is_wheelchair": False,
            "caregiver_id": None,
        },
        kapoor_gids[2]: {
            "guest_id": kapoor_gids[2],
            "name": "Dadi Alka Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": True,
            "is_wheelchair": False,
            "caregiver_id": None,
        },
        kapoor_gids[3]: {
            "guest_id": kapoor_gids[3],
            "name": "Nehal Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": False,
            "is_wheelchair": False,
            "caregiver_id": None,
        },
        kapoor_gids[4]: {
            "guest_id": kapoor_gids[4],
            "name": "Rohit Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": False,
            "is_wheelchair": False,
            "caregiver_id": None,
        },
        kapoor_gids[5]: {
            "guest_id": kapoor_gids[5],
            "name": "Maya Kapoor",
            "household_id": "H_KAPOOR_LATE",
            "is_elder": False,
            "is_wheelchair": False,
            "caregiver_id": None,
        },
    }

    disruption_request = {
        "event_id": event_id,
        "base_version": 1,
        "scenario_label": "400-Guest NRI Ballroom: Late RSVP (+6 Kapoor Family) + Uncle Verma vs Uncle Mehra Feud",
        "disruptions": [
            {
                "type": DISRUPTION_ADD_HOUSEHOLD,
                "household": {
                    "household_id": "H_KAPOOR_LATE",
                    "name": "Kapoor Family",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {
                            "unit_id": "U_KAPOOR_1",
                            "is_atomic": True,
                            "guest_ids": kapoor_gids[:2],
                            "seat_equiv": 3,
                            "wheelchair_count": 1,
                            "has_elder": True,
                            "assigned_table_id": None,
                        },
                        {
                            "unit_id": "U_KAPOOR_2",
                            "is_atomic": False,
                            "guest_ids": kapoor_gids[2:],
                            "seat_equiv": 4,
                            "wheelchair_count": 0,
                            "has_elder": True,
                            "assigned_table_id": None,
                        },
                    ],
                },
                "guests": kapoor_guests,
            },
            {
                "type": DISRUPTION_ADD_EXCLUSION,
                "exclusion": {
                    "guest_a": uncle_verma_id,
                    "guest_b": uncle_mehra_id,
                    "label": "Uncle Verma vs Uncle Mehra - heated table feud",
                },
            },
        ],
        "overrides": dict(DEFAULT_OVERRIDES),
    }
    return v1_state, disruption_request


def generate_destination_240(seed: int = 42) -> tuple[dict[str, Any], dict[str, Any]]:
    """Generate a 240-guest, 26-table winter destination banquet + Patio Heater Failure disruption."""
    rng = random.Random(seed)
    event_id = f"EVT_DEST_240_S{seed}"
    b = _VenueBuilder(event_id=event_id, seed=seed)

    # 26 tables of capacity 10 (260 seats):
    # 8 HEATED (T01..T08; T01-T03 accessible), 12 MAIN_HALL (T09..T20; T09-T11 accessible),
    # 4 ENTRANCE_DRAUGHTY (T21..T24), 2 empty FLEX (T25 MAIN_HALL, T26 ENTRANCE_DRAUGHTY)
    for i in range(1, 9):
        is_acc = i <= 3
        b.add_table(
            f"T{i:02d}",
            f"Terrace Heater {i}",
            ZONE_HEATED,
            capacity=10,
            is_accessible=is_acc,
            max_wheelchairs=2 if is_acc else 0,
        )
    for i in range(9, 21):
        is_acc = i <= 11
        b.add_table(
            f"T{i:02d}",
            f"Palace Hall {i - 8}",
            ZONE_MAIN_HALL,
            capacity=10,
            is_accessible=is_acc,
            max_wheelchairs=2 if is_acc else 0,
        )
    for i in range(21, 25):
        b.add_table(
            f"T{i:02d}",
            f"Courtyard Arch {i - 20}",
            ZONE_ENTRANCE_DRAUGHTY,
            capacity=10,
            is_accessible=False,
            max_wheelchairs=0,
        )
    b.add_table("T25", "Cousins Flex 1", ZONE_MAIN_HALL, capacity=10, is_flex_table=True)
    b.add_table("T26", "Lawn Flex 2", ZONE_ENTRANCE_DRAUGHTY, capacity=10, is_flex_table=True)

    surnames = list(_SURNAMES)
    rng.shuffle(surnames)
    s_idx = 0

    def next_sur() -> str:
        nonlocal s_idx
        val = surnames[s_idx % len(surnames)]
        s_idx += 1
        return val

    # Pack 8 HEATED tables (10 each = 80 guests):
    # T01..T06: mix of elders (pinned & unpinned) + movable non-elders/flex so T07 & T08 elders can be rescued
    # T07 & T08: non-pinned elders (downgraded in Patio Heater Failure)
    for idx in range(8):
        tid = f"T{idx + 1:02d}"
        chunks = _partition_seats(rng, 10, has_wc=False)
        for c_i, (n_g, _) in enumerate(chunks):
            sur = next_sur()
            if idx in (6, 7):  # T07, T08 downgraded tables
                n_eld = 2 if c_i == 0 else 0
                is_pin = False
                is_flx = False
            else:
                is_pin = (idx < 3) and (c_i == 0)
                n_eld = 2 if (c_i == 0) else 0
                is_flx = (not is_pin) and (n_eld == 0) and (rng.random() < 0.5)
            b.add_household(
                f"{sur} {'VIP' if is_pin else 'Family'}",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": n_eld}],
                is_pinned=is_pin,
                is_flex=is_flx,
            )

    # Pack T09..T24 (16 tables * 10 = 160 guests, non-elders)
    for idx in range(16):
        tid = f"T{idx + 9:02d}"
        chunks = _partition_seats(rng, 10, has_wc=False)
        for n_g, _ in chunks:
            sur = next_sur()
            is_flx = rng.random() < 0.3
            b.add_household(
                f"{sur} {'Flex' if is_flx else 'Family'}",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": 0}],
                is_pinned=False,
                is_flex=is_flx,
            )

    g2t = {
        gid: u["assigned_table_id"]
        for hh in b.households
        for u in hh["units"]
        for gid in u["guest_ids"]
    }
    b.add_exclusions(10, g2t)
    v1_state = b.build_state(version=1, row_width=5)

    disruption_request = {
        "event_id": event_id,
        "base_version": 1,
        "scenario_label": "240-Guest Destination Banquet: Patio Heater Failure on T07 & T08",
        "disruptions": [
            {
                "type": DISRUPTION_DOWNGRADE_TABLE_ZONE,
                "table_id": "T07",
                "new_zone": ZONE_ENTRANCE_DRAUGHTY,
            },
            {
                "type": DISRUPTION_DOWNGRADE_TABLE_ZONE,
                "table_id": "T08",
                "new_zone": ZONE_ENTRANCE_DRAUGHTY,
            },
        ],
        "overrides": dict(DEFAULT_OVERRIDES),
    }
    return v1_state, disruption_request


def generate_unsolvable_overload(seed: int = 42) -> tuple[dict[str, Any], dict[str, Any]]:
    """Generate a valid v1 where every HEATED+ACCESSIBLE table is 100% locked with elders/wheelchairs/pinned VIPs."""
    rng = random.Random(seed)
    event_id = f"EVT_UNSOLVABLE_S{seed}"
    b = _VenueBuilder(event_id=event_id, seed=seed)

    # 12 tables of capacity 10 (120 seats):
    # 4 HEATED+ACCESSIBLE (T01..T04, max_wheelchairs=1 each) packed 100% with pinned VIPs, wheelchair pairs & elders
    # 2 HEATED non-accessible (T05..T06) packed 100% with pinned VIPs & elders
    # 4 MAIN_HALL (T07..T10, T07 accessible max_wheelchairs=2)
    # 1 ENTRANCE_DRAUGHTY (T11)
    # 1 empty FLEX (T12, MAIN_HALL, non-accessible)
    for i in range(1, 5):
        b.add_table(
            f"T{i:02d}",
            f"Mandap VIP Accessible {i}",
            ZONE_HEATED,
            capacity=10,
            is_accessible=True,
            max_wheelchairs=1,
        )
    for i in range(5, 7):
        b.add_table(
            f"T{i:02d}",
            f"Mandap Heated {i}",
            ZONE_HEATED,
            capacity=10,
            is_accessible=False,
            max_wheelchairs=0,
        )
    for i in range(7, 11):
        is_acc = i == 7
        b.add_table(
            f"T{i:02d}",
            f"Grand Hall {i - 6}",
            ZONE_MAIN_HALL,
            capacity=10,
            is_accessible=is_acc,
            max_wheelchairs=2 if is_acc else 0,
        )
    b.add_table("T11", "Entrance Breeze", ZONE_ENTRANCE_DRAUGHTY, capacity=10)
    b.add_table("T12", "Overflow Flex", ZONE_MAIN_HALL, capacity=10, is_flex_table=True)

    surnames = list(_SURNAMES)
    rng.shuffle(surnames)
    s_idx = 0

    def next_sur() -> str:
        nonlocal s_idx
        val = surnames[s_idx % len(surnames)]
        s_idx += 1
        return val

    # Pack T01..T04 (HEATED + ACCESSIBLE) 100% with 1 wheelchair pair (3 seat_equiv, pinned)
    # + 7 seats of pinned VIP elders (every guest belongs to an is_pinned=True elder/wc household!)
    for i in range(1, 5):
        tid = f"T{i:02d}"
        sur1 = next_sur()
        sur2 = next_sur()
        b.add_household(
            f"{sur1} VIP Wheelchair Anchor",
            sur1,
            [
                {"table_id": tid, "n_guests": 2, "n_elders": 1, "has_wheelchair": True, "is_atomic": True},
                {"table_id": tid, "n_guests": 3, "n_elders": 2},
            ],
            is_pinned=True,
            is_flex=False,
        )
        b.add_household(
            f"{sur2} VIP Elders",
            sur2,
            [{"table_id": tid, "n_guests": 4, "n_elders": 2}],
            is_pinned=True,
            is_flex=False,
        )

    # T05..T06 (HEATED non-accessible): packed 100% with elders
    for i in range(5, 7):
        tid = f"T{i:02d}"
        for n_g in (5, 5):
            sur = next_sur()
            b.add_household(
                f"{sur} Elders",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": 3}],
                is_pinned=True,
                is_flex=False,
            )

    # T07..T11 (MAIN_HALL + ENTRANCE_DRAUGHTY): normal guests with slight slack in MAIN_HALL
    for i in range(7, 12):
        tid = f"T{i:02d}"
        chunks = [(4, False), (4, False)] if i == 7 else [(4, False), (5, False)]
        for n_g, _ in chunks:
            sur = next_sur()
            b.add_household(
                f"{sur} Family",
                sur,
                [{"table_id": tid, "n_guests": n_g, "n_elders": 0}],
                is_pinned=False,
                is_flex=(i == 10),
            )

    g2t = {
        gid: u["assigned_table_id"]
        for hh in b.households
        for u in hh["units"]
        for gid in u["guest_ids"]
    }
    b.add_exclusions(4, g2t)
    v1_state = b.build_state(version=1, row_width=4)

    g_wc = f"G{b._g_seq + 1:03d}"
    g_cg = f"G{b._g_seq + 2:03d}"
    disruption_request = {
        "event_id": event_id,
        "base_version": 1,
        "scenario_label": "Unsolvable Overload: Late Wheelchair Elder Pair with Locked Heated Accessible Zone",
        "disruptions": [
            {
                "type": DISRUPTION_ADD_HOUSEHOLD,
                "household": {
                    "household_id": "H_OVERLOAD_WC",
                    "name": "Singhal Elder Wheelchair Pair",
                    "is_pinned": False,
                    "is_flex": False,
                    "units": [
                        {
                            "unit_id": "U_OVERLOAD_1",
                            "is_atomic": True,
                            "guest_ids": [g_wc, g_cg],
                            "seat_equiv": 3,
                            "wheelchair_count": 1,
                            "has_elder": True,
                            "assigned_table_id": None,
                        }
                    ],
                },
                "guests": {
                    g_wc: {
                        "guest_id": g_wc,
                        "name": "Dadi Kamla Singhal",
                        "household_id": "H_OVERLOAD_WC",
                        "is_elder": True,
                        "is_wheelchair": True,
                        "caregiver_id": g_cg,
                    },
                    g_cg: {
                        "guest_id": g_cg,
                        "name": "Raghav Singhal",
                        "household_id": "H_OVERLOAD_WC",
                        "is_elder": False,
                        "is_wheelchair": False,
                        "caregiver_id": None,
                    },
                },
            }
        ],
        "overrides": dict(DEFAULT_OVERRIDES),
    }
    return v1_state, disruption_request
