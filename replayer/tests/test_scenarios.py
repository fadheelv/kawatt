from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from replayer.scenarios import Reading, apply_scenarios


def reading(machine: str, local: str, watts: float = 1000.0) -> Reading:
    ts = datetime.fromisoformat(local).replace(tzinfo=ZoneInfo("America/Sao_Paulo"))
    return Reading(machine, ts, watts)


def changed(machine: str, local: str) -> tuple[float, bool]:
    result = next(apply_scenarios([reading(machine, local)]))
    return result.power_w, result.scenario


@pytest.mark.parametrize(
    "machine,local,expected",
    [
        ("pelletizer-1", "2018-03-27 12:59", (1000.0, False)),
        ("pelletizer-1", "2018-03-27 13:00", (1300.0, True)),
        ("pelletizer-1", "2018-03-27 14:59", (1300.0, True)),
        ("pelletizer-1", "2018-03-27 15:00", (1000.0, False)),
        ("pelletizer-1", "2018-03-28 13:30", (1000.0, False)),
        ("pelletizer-2", "2018-03-27 13:30", (1000.0, False)),
        ("exhaust-fan-2", "2018-03-28 17:59", (1000.0, False)),
        ("exhaust-fan-2", "2018-03-28 18:00", (5500.0, True)),
        ("exhaust-fan-2", "2018-03-28 19:00", (1000.0, False)),
    ],
)
def test_only_scheduled_rows_are_changed_and_flagged(machine, local, expected):
    assert changed(machine, local) == expected
