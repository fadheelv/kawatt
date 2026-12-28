"""Turning power readings into energy."""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta

# The dataset measures one of three phases, and its authors describe the factory
# load as balanced. This is the only place where the other two are added.
PHASES = 3
SLOT = timedelta(minutes=15)
SLOT_HOURS = 0.25
MIN_MINUTES = 10


@dataclass(frozen=True)
class SlotEnergy:
    avg_kw_phase: float | None
    kwh: float | None
    minutes: int


def slot_start(ts: datetime) -> datetime:
    if ts.tzinfo is None:
        raise ValueError("ts must have a timezone")
    return ts.replace(minute=ts.minute - ts.minute % 15, second=0, microsecond=0)


def total_kw(kw_phase: float) -> float:
    return kw_phase * PHASES


def compute_slot(watts_by_minute: Mapping[datetime, float]) -> SlotEnergy:
    count = len(watts_by_minute)
    if count < MIN_MINUTES:
        return SlotEnergy(None, None, count)
    kw_phase = sum(watts_by_minute.values()) / count / 1000
    return SlotEnergy(kw_phase, total_kw(kw_phase) * SLOT_HOURS, count)
