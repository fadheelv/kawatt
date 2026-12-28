"""Inject extra power into real data and measure how often the high-usage rule sees it."""

import json
import random
from dataclasses import dataclass
from datetime import datetime, timedelta

import pandas as pd
from kawatt.domain.rules import EXCLUDE_FOR, baseline, is_high, is_running

from prepare import DEMO_START, ROOT, write_json

STEP = timedelta(minutes=15)
WINDOW = 8
POSITIONS = 200
INCREASES = (1.0, 1.2, 1.3, 1.5)
SEED = 20181228


@dataclass(frozen=True)
class Slot:
    ts: datetime
    kw: float
    pool_size: int  # baseline values that were known before this slot


def replay(rows: list[tuple[datetime, float]], on_kw: float):
    """Walk through real slots the way the live service does."""
    pool: list[float] = []
    slots: list[Slot] = []
    events: list[datetime] = []
    opened: datetime | None = None
    last_ts, last_high, calm = None, False, 0
    for ts, kw in rows:
        slots.append(Slot(ts, kw, len(pool)))
        running = is_running(kw, on_kw)
        high = running and is_high(kw, baseline(pool))
        adjacent = last_ts is not None and ts - last_ts == STEP
        if opened is None and high and last_high and adjacent:
            opened = ts
            events.append(ts)
        calm = 0 if high else (calm + 1 if adjacent else 1)
        if opened is not None and calm >= 2:
            opened = None
        excluded = high and (opened is None or ts - opened < EXCLUDE_FOR)
        if running and not excluded:
            pool.append(kw)
        last_ts, last_high = ts, high
    return slots, pool, events


def detected(slots: list[Slot], start: int, pool: list[float], factor: float) -> bool:
    known = pool[: slots[start].pool_size]
    last_high = False
    for slot in slots[start : start + WINDOW]:
        kw = slot.kw * factor
        high = is_high(kw, baseline(known))
        if high and last_high:
            return True
        if not high:
            known.append(kw)
        last_high = high
    return False


def possible_starts(slots: list[Slot], on_kw: float) -> list[int]:
    starts = []
    for i in range(len(slots) - WINDOW + 1):
        window = slots[i : i + WINDOW]
        whole = window[-1].ts - window[0].ts == STEP * (WINDOW - 1)
        if whole and slots[i].pool_size >= 96 and all(is_running(s.kw, on_kw) for s in window):
            starts.append(i)
    return starts


def main() -> None:
    machines = json.loads((ROOT / "backend/data/machines.json").read_text())
    data = pd.read_csv(ROOT / "analysis/out/slots.csv.gz", parse_dates=["ts"])
    data = data.dropna(subset=["avg_kw_phase"])
    report = {}
    for machine in machines:
        rows = data[data.machine == machine["slug"]].sort_values("ts")
        on_kw = machine["on_threshold_kw"]
        pairs = list(zip(rows.ts.dt.to_pydatetime(), rows.avg_kw_phase, strict=True))
        slots, pool, events = replay(pairs, on_kw)
        starts = possible_starts(slots, on_kw)
        rng = random.Random(SEED)
        periods = {}
        for period in ("before_demo", "demo"):
            in_demo = period == "demo"
            choices = [i for i in starts if (slots[i].ts >= DEMO_START) == in_demo]
            picked = rng.sample(choices, min(POSITIONS, len(choices)))
            periods[period] = {
                "possible_starts": len(choices),
                "tested_starts": len(picked),
                "detected": {
                    f"+{round((f - 1) * 100)}%": round(
                        sum(detected(slots, i, pool, f) for i in picked) / len(picked), 3
                    )
                    for f in INCREASES
                }
                if picked
                else None,
                "natural_events": sum((ts >= DEMO_START) == in_demo for ts in events),
            }
        report[machine["slug"]] = {"rule_enabled": machine["high_usage_enabled"], **periods}
    write_json(report, ROOT / "analysis/reports/alerts.json")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
