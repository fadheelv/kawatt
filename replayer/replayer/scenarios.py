"""Two made-up events, so the demo always has something to show. Both are flagged as simulated."""

from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass, replace
from datetime import datetime
from zoneinfo import ZoneInfo

FACTORY_TZ = ZoneInfo("America/Sao_Paulo")


@dataclass(frozen=True)
class Reading:
    machine: str
    ts: datetime
    power_w: float
    scenario: bool = False


@dataclass(frozen=True)
class Scenario:
    machine: str
    start: datetime
    end: datetime
    change: Callable[[float], float]


SCENARIOS = (
    Scenario(
        "pelletizer-1",
        datetime(2018, 3, 27, 13, tzinfo=FACTORY_TZ),
        datetime(2018, 3, 27, 15, tzinfo=FACTORY_TZ),
        lambda watts: watts * 1.3,
    ),
    Scenario(
        "exhaust-fan-2",
        datetime(2018, 3, 28, 18, tzinfo=FACTORY_TZ),
        datetime(2018, 3, 28, 19, tzinfo=FACTORY_TZ),
        lambda watts: 5500.0,
    ),
)


def apply_scenarios(rows: Iterable[Reading]) -> Iterator[Reading]:
    for row in rows:
        for s in SCENARIOS:
            if row.machine == s.machine and s.start <= row.ts < s.end:
                row = replace(row, power_w=round(s.change(row.power_w), 2), scenario=True)
        yield row
