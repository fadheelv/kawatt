from datetime import UTC, datetime, timedelta
from random import Random

import pytest
from sqlalchemy import insert

from kawatt.domain.rules import baseline
from kawatt.models import EnergySlot, ReplayRun
from kawatt.services.alerts import usual_power

SLOT = timedelta(minutes=15)
NOW = datetime(2018, 3, 28, 12, tzinfo=UTC)


@pytest.fixture
def history(session, machines):
    run = ReplayRun(kind="history", start=NOW - timedelta(days=28), clock=NOW)
    session.add(run)
    session.flush()

    def fill(values):
        session.execute(
            insert(EnergySlot),
            [
                {
                    "run_id": run.id,
                    "machine_id": machines["pelletizer-1"].id,
                    "ts": NOW - SLOT * (len(values) - i),
                    "avg_kw_phase": kw,
                    "kwh": kw * 0.75,
                    "minutes": 15,
                    "excluded": excluded,
                }
                for i, (kw, excluded) in enumerate(values)
            ],
        )
        return usual_power(session, [run.id], machines["pelletizer-1"], NOW)

    return fill


@pytest.mark.parametrize("count", [96, 97, 480, 700])
def test_database_and_python_agree(history, count):
    rng = Random(count)
    values = [rng.gauss(20, 3) for _ in range(count)]
    found, expected = history([(kw, False) for kw in values]), baseline(values)
    assert found.median == pytest.approx(expected.median, rel=1e-12)
    assert found.upper == pytest.approx(expected.upper, rel=1e-12)


def test_too_little_history_gives_no_baseline(history):
    assert history([(20.0, False)] * 95) is None


def test_no_history_gives_no_baseline(session, machines):
    assert usual_power(session, [1], machines["pelletizer-1"], NOW) is None


def test_stopped_and_excluded_slots_do_not_count(history):
    found = history([(20.0, False)] * 100 + [(0.0, False)] * 50 + [(90.0, True)] * 50)
    assert (found.median, found.upper) == (20.0, pytest.approx(23.0))
