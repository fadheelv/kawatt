from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import insert, select, update

from kawatt.domain.forecast import hourly_energy
from kawatt.models import EnergySlot, Forecast, ReplayRun
from kawatt.services.forecasts import hourly_history

SLOT = timedelta(minutes=15)
START = datetime(2018, 3, 28, 12, tzinfo=UTC)
MIDNIGHT = datetime(2018, 3, 29, 3, tzinfo=UTC)


@pytest.fixture
def history(session, machines):
    run = ReplayRun(kind="history", start=START - timedelta(days=28), clock=START)
    session.add(run)
    session.flush()
    session.execute(
        insert(EnergySlot),
        [
            {
                "run_id": run.id,
                "machine_id": m.id,
                "ts": START - SLOT * (i + 1),
                "avg_kw_phase": 10.0,
                "kwh": 7.5,
                "minutes": 15,
            }
            for i in range(28 * 96)
            for m in machines.values()
        ],
    )
    session.commit()


def begin(client, start=START):
    return client.post("/runs", json={"start": start.isoformat()}).json()["run_id"]


def forecasts(session, day):
    rows = session.scalars(select(Forecast).where(Forecast.day == day)).all()
    return {f.machine_id: f.kwh for f in rows}


def test_first_batch_creates_seven_forecasts(client, session, machines, history, batch):
    client.post("/ingest", json=batch(begin(client)))
    found = forecasts(session, date(2018, 3, 29))
    assert len(found) == 7
    assert found.pop(None) == pytest.approx(6 * 720)
    assert list(found.values()) == [pytest.approx(720)] * 6


def test_midnight_creates_next_day(client, session, machines, history, batch):
    run = begin(client, MIDNIGHT - SLOT * 2)
    client.post("/ingest", json=batch(run, start=MIDNIGHT - SLOT * 2))
    assert forecasts(session, date(2018, 3, 30)) == {}
    client.post("/ingest", json=batch(run, start=MIDNIGHT - SLOT))
    assert len(forecasts(session, date(2018, 3, 30))) == 7


def test_restarted_run_overwrites_not_duplicates(client, session, machines, history, batch):
    for _ in range(2):
        client.post("/ingest", json=batch(begin(client)))
    assert len(session.scalars(select(Forecast)).all()) == 7


def test_no_history_means_no_forecast(client, session, run, batch):
    assert client.post("/ingest", json=batch(run)).status_code == 200
    assert session.scalars(select(Forecast)).all() == []


def test_simulated_energy_does_not_change_the_forecast(client, session, machines, history, batch):
    last_thursday = datetime(2018, 3, 22, 12, tzinfo=UTC)
    session.execute(
        update(EnergySlot)
        .where(EnergySlot.ts >= last_thursday, EnergySlot.ts < last_thursday + SLOT * 8)
        .values(scenario=True, kwh=100.0)
    )
    session.commit()
    client.post("/ingest", json=batch(begin(client)))
    assert forecasts(session, date(2018, 3, 29))[None] == pytest.approx(6 * 720)


def test_database_groups_hours_like_the_domain_rule(session, machines, history):
    machine = machines["pelletizer-1"]
    # One hour keeps three slots and stays, another keeps two and is left out.
    drop = [START - SLOT, START - SLOT * 5, START - SLOT * 6]
    session.execute(
        update(EnergySlot)
        .where(EnergySlot.machine_id == machine.id, EnergySlot.ts.in_(drop))
        .values(kwh=None, avg_kw_phase=None, minutes=0)
    )
    slots = session.execute(
        select(EnergySlot.ts, EnergySlot.kwh).where(
            EnergySlot.machine_id == machine.id, EnergySlot.kwh.is_not(None)
        )
    ).all()
    run = session.scalars(select(ReplayRun)).one()
    found = hourly_history(session, run, before=START)[machine.id]
    assert found == hourly_energy(slots)
    assert len(found) == 28 * 24 - 1


def test_forecast_keeps_its_hours(client, session, machines, history, batch):
    client.post("/ingest", json=batch(begin(client)))
    factory = session.scalar(
        select(Forecast).where(Forecast.day == date(2018, 3, 29), Forecast.machine_id.is_(None))
    )
    assert factory.hourly_kwh == pytest.approx([180.0] * 24)
    assert sum(factory.hourly_kwh) == pytest.approx(factory.kwh)
