"""The recording, cut into 15-minute batches, and how fast to play it."""

import csv
import gzip
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

from replayer.scenarios import FACTORY_TZ, Reading, apply_scenarios

DATA = Path(__file__).resolve().parent / "data" / "demo_minutes.csv.gz"
# The recording for 26 March begins at 09:11 and the last one ends on 3 April at 18:48.
START = datetime(2018, 3, 26, 9, tzinfo=FACTORY_TZ)
END = datetime(2018, 4, 3, 19, tzinfo=FACTORY_TZ)
# Visitors arrive here, at an open alert.
SHOWN_FROM = datetime(2018, 3, 27, 14, tzinfo=FACTORY_TZ)
STEP = timedelta(minutes=15)
PAUSE_SECONDS = 5
IDLE_PAUSE_SECONDS = 0.5
# One phase. Any limit from 50 to 400 W finds the same idle batches in the recording.
RUNNING_W = 200


@dataclass(frozen=True)
class Batch:
    clock: datetime
    readings: list[Reading]


def load_readings(path: Path = DATA) -> Iterator[Reading]:
    with gzip.open(path, "rt", newline="") as file:
        for row in csv.DictReader(file):
            ts = datetime.fromisoformat(row["ts"])
            yield Reading(row["machine"], ts, float(row["power_w"]))


def batches(rows: Iterable[Reading], start: datetime, end: datetime) -> Iterator[Batch]:
    """One batch per 15 minutes, including empty ones, so that time also passes in gaps."""
    clock, waiting = start + STEP, []
    for row in rows:
        if row.ts < start:
            continue
        if row.ts >= end:
            break
        while row.ts >= clock:
            yield Batch(clock, waiting)
            clock, waiting = clock + STEP, []
        waiting.append(row)
    while clock <= end:
        yield Batch(clock, waiting)
        clock, waiting = clock + STEP, []


def demo_batches() -> Iterator[Batch]:
    """The whole demo, with the simulated events."""
    return batches(apply_scenarios(load_readings()), START, END)


def pause_after(batch: Batch) -> float:
    """Seconds until the next batch. Shorter while no machine runs: there is nothing to see."""
    running = any(r.power_w >= RUNNING_W for r in batch.readings)
    return PAUSE_SECONDS if running else IDLE_PAUSE_SECONDS
