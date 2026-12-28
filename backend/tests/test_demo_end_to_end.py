"""Replays the whole demo through the API, sending every batch twice."""

from collections import defaultdict
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from replayer.main import END, START, batches, load_readings, replay
from replayer.scenarios import apply_scenarios
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from kawatt.db import get_session
from kawatt.domain.energy import compute_slot, slot_start
from kawatt.main import create_app
from kawatt.models import Alert, EnergySlot, Machine, ReplayRun
from kawatt.seed import DATA_DIR, seed

pytestmark = pytest.mark.slow


def local(day: int, hour: int, month: int = 3) -> datetime:
    return datetime(2018, month, day, hour, tzinfo=ZoneInfo("America/Sao_Paulo"))


def demo_batches():
    return batches(apply_scenarios(load_readings()), START, END)


@pytest.fixture(scope="module")
def replayed(engine, settings_for_module):
    def own_session():
        with Session(engine) as s:
            yield s

    app = create_app(settings_for_module)
    app.dependency_overrides[get_session] = own_session
    try:
        with Session(engine) as s:
            seed(s, DATA_DIR)
        headers = {"X-API-Key": settings_for_module.ingest_api_key}
        twice = (batch for batch in demo_batches() for _ in range(2))
        with TestClient(app, headers=headers) as client:
            replay(client, START, twice, sleep=lambda _: None)
            yield client
    finally:
        with engine.begin() as connection:
            connection.execute(text("TRUNCATE machines, replay_runs CASCADE"))


@pytest.fixture
def alerts(replayed, engine):
    with Session(engine) as s:
        rows = s.execute(
            select(Alert, Machine.slug)
            .outerjoin(Machine, Alert.machine_id == Machine.id)
            .order_by(Alert.opened_at)
        ).all()
    for alert, slug in rows:
        print(alert.kind, slug, alert.opened_at, alert.closed_at, alert.scenario, alert.value_kw)
    return rows


def test_simulated_high_usage_is_detected(alerts):
    found = [a for a, slug in alerts if (a.kind, slug) == ("high_usage", "pelletizer-1")]
    assert len(found) == 1
    assert found[0].scenario
    assert local(27, 13) < found[0].opened_at <= local(27, 15)


def test_simulated_off_hours_is_detected(alerts):
    found = [a for a, _ in alerts if a.kind == "off_hours" and a.scenario]
    assert [slug for a, slug in alerts if a in found] == ["exhaust-fan-2"]
    assert local(28, 18) < found[0].opened_at <= local(28, 19)


def test_recording_gap_is_one_alert_for_all_sensors(alerts):
    found = [a for a, slug in alerts if a.kind == "offline" and slug is None]
    during_gap = [a for a in found if local(2, 1, 4) < a.opened_at < local(2, 7, 4)]
    assert len(during_gap) == 1
    assert during_gap[0].closed_at > local(2, 6, 4)


def test_saturday_evening_raises_no_off_hours_alert(alerts):
    saturday = [a for a, _ in alerts if local(31, 0) <= a.opened_at < local(1, 0, 4)]
    assert not [a for a in saturday if a.kind == "off_hours"]


def test_energy_matches_the_recording_although_every_batch_came_twice(replayed, engine):
    watts = defaultdict(dict)
    for batch in demo_batches():
        for r in batch.readings:
            watts[r.machine, slot_start(r.ts)][r.ts] = r.power_w
    expected = sum(compute_slot(minutes).kwh or 0 for minutes in watts.values())
    with Session(engine) as s:
        stored = s.scalar(
            select(func.sum(EnergySlot.kwh)).join(ReplayRun).where(ReplayRun.kind == "demo")
        )
    assert stored == pytest.approx(expected)


def test_read_api_works_on_the_full_demo(replayed):
    summary = replayed.get("/summary").json()
    assert summary["state"] == "running"
    assert summary["tomorrow"]["kwh"] > 0
    series = replayed.get(
        "/machines/pelletizer-1/series",
        params={"from": "2018-03-05T00:00:00Z", "to": "2018-04-05T00:00:00Z"},
    )
    assert series.status_code == 200
    assert len(replayed.get("/forecasts").json()["items"]) == 7
