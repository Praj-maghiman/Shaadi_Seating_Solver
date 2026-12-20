# Benchmark Methodology & Results

All benchmarks below are reproducible from `tests/test_bench.py` and `tests/benchmark_results.json` using synthetic venue generators in `engine/venue_gen.py`.

---

## 1. Benchmark Scenarios

| Scenario | Tables | Original Guests | Disruption(s) |
|---|---|---|---|
| `nri_ballroom_400` | `44` | `400` | Late RSVP (`Kapoor Family`, `+6` guests including wheelchair + elder) + new exclusion (`Uncle Verma vs Uncle Mehra` on `T05`) |
| `destination_240` | `26` | `240` | Outdoor patio heater failure (`DOWNGRADE_TABLE_ZONE` on `T07` and `T08` to `ENTRANCE_DRAUGHTY`) |
| `unsolvable_overload` | `12` | `100` | Late wheelchair elder pair (`Singhal Elder Wheelchair Pair`, `3` seat-equiv) when `HEATED + ACCESSIBLE` tables are 100% locked |

---

## 2. Multi-Seed Benchmark Results (`seeds = 42, 101, 202`)

Values directly from `tests/benchmark_results.json`:

| Scenario | Seed | Quiet Repair Moved | Aligned Full Re-Solve (Raw $\rightarrow$ Aligned) | Movements Avoided | Reduction (%) | Naive Manual Repair (Aligned) | Quiet Repair Time |
|---|---|---|---|---|---|---|---|
| `nri_ballroom_400` | `42` | `12` | `364` $\rightarrow$ `193` | `181` | **93.8%** | `12` (`valid=True`) | `7 ms` |
| `nri_ballroom_400` | `101` | `12` | `367` $\rightarrow$ `195` | `183` | **93.8%** | `12` (`valid=True`) | `6 ms` |
| `nri_ballroom_400` | `202` | `12` | `365` $\rightarrow$ `205` | `193` | **94.1%** | `12` (`valid=True`) | `6 ms` |
| `destination_240` | `42` | `17` | `215` $\rightarrow$ `119` | `102` | **85.7%** | `16` (`valid=True`) | `5 ms` |
| `destination_240` | `101` | `17` | `215` $\rightarrow$ `119` | `102` | **85.7%** | `18` (`valid=True`) | `5 ms` |
| `destination_240` | `202` | `21` | `230` $\rightarrow$ `120` | `99` | **82.5%** | `15` (`valid=True`) | `5 ms` |

### Important Benchmark Disclosures

1. **Synthetic Front-Table Templating:** In `generate_nri_ballroom_400`, front tables `T01`–`T05` have fixed unit roles/sizes across seeds while background tables `T06`–`T42` vary, so Quiet Repair produces identical `12`-guest moves across seeds `42`, `101`, and `202`.
2. **Heuristic Trade-off on `destination_240` (`seed=202`):** On `destination_240` seed `202`, the simpler `naive_manual_repair` helper finds a valid plan with `15` aligned (`17` raw) moved guests compared to Quiet Repair's `21` moved guests, because Quiet Repair's per-unit greedy L0–L2 escalation prioritizes lower weighted soft cost (`open_flex_table`, `move_flex_guest`) and prunes candidate lists (`movable_uids[:8]`, `ev_sets[:15]`).
3. **Timing Separation:** Solver times (`5–7 ms` for Quiet Repair, `11–27 ms` for Full Re-Solve) measure pure Python optimization runtime and are separate from 3D rendering frame times or animation playback duration.

---

## 3. Reproducing Benchmarks

```powershell
python -m tests.test_bench --report
python tools/gate.py
```
