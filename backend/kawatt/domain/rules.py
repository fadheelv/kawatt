"""Alert rules. All power values here are single-phase kW, as recorded."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from statistics import median

WINDOW_SLOTS = 480
MIN_SLOTS = 96
RATIO = 1.15
MAD_FACTOR = 3
MAD_TO_SIGMA = 1.4826
OFFLINE_AFTER = timedelta(minutes=30)
EXCLUDE_FOR = timedelta(days=3)


@dataclass(frozen=True)
class Baseline:
    median: float
    upper: float


def baseline(previous_running_kw: Sequence[float]) -> Baseline | None:
    """Usual power and upper limit, or None while there is too little history."""
    window = previous_running_kw[-WINDOW_SLOTS:]
    if not window:
        return None
    usual = median(window)
    return baseline_from(len(window), usual, median(abs(kw - usual) for kw in window))


def baseline_from(slots: int, usual: float, deviation: float) -> Baseline | None:
    """The same from a median and median deviation that were calculated elsewhere."""
    if slots < MIN_SLOTS:
        return None
    upper = max(usual * RATIO, usual + MAD_FACTOR * MAD_TO_SIGMA * deviation)
    return Baseline(usual, upper)


def is_high(kw: float, b: Baseline | None) -> bool:
    return b is not None and kw > b.upper


def is_running(kw: float, on_threshold_kw: float) -> bool:
    return kw > on_threshold_kw
