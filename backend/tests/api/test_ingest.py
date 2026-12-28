import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from kawatt.models import EnergySlot, Reading, ReplayRun

START = datetime(2018, 3, 28, 12, tzinfo=UTC)


def slot_rows(session):
    columns = (EnergySlot.machine_id, EnergySlot.ts, EnergySlot.kwh, EnergySlot.minutes)
    return session.execute(select(*columns).order_by(EnergySlot.machine_id, EnergySlot.ts)).all()


def count_readings(session):
    return session.scalar(select(func.count()).select_from(Reading))


def clock_of(session, run_id):
    return session.scalar(select(ReplayRun.clock).where(ReplayRun.id == run_id))


def test_full_slot_is_stored_as_energy(client, session, run, batch):
    r = client.post("/ingest", json=batch(run))
    assert r.status_code == 200
    assert (r.json()["inserted"], r.json()["duplicates"]) == (90, 0)
    assert [(s.ts, s.kwh, s.minutes) for s in slot_rows(session)] == [(START, 15.0, 15)] * 6


def test_same_batch_twice_changes_nothing(client, session, run, batch):
    client.post("/ingest", json=batch(run))
    before = slot_rows(session)
    again = client.post("/ingest", json=batch(run)).json()
    assert (again["inserted"], again["duplicates"]) == (0, 90)
    assert slot_rows(session) == before


def test_first_value_for_a_minute_wins(client, session, run, batch):
    client.post("/ingest", json=batch(run))
    client.post("/ingest", json=batch(run, watts=99_000.0))
    assert {s.kwh for s in slot_rows(session)} == {15.0}


def test_one_bad_row_rejects_whole_batch(client, session, run, batch):
    body = batch(run)
    body["readings"][-1]["machine"] = "unknown"
    r = client.post("/ingest", json=body)
    assert r.status_code == 422
    assert "unknown" in r.json()["detail"]
    assert count_readings(session) == 0
    assert clock_of(session, run) == START


def test_late_minutes_complete_a_missing_slot(client, session, run, batch):
    client.post("/ingest", json=batch(run, minutes=9))
    assert {(s.kwh, s.minutes) for s in slot_rows(session)} == {(None, 9)}
    client.post("/ingest", json=batch(run, start=START + timedelta(minutes=15)))
    client.post("/ingest", json=batch(run, start=START + timedelta(minutes=9), minutes=6))
    first = [s for s in slot_rows(session) if s.ts == START]
    assert {(s.kwh, s.minutes) for s in first} == {(15.0, 15)}


def test_empty_batch_advances_clock(client, session, run, batch):
    r = client.post("/ingest", json={**batch(run), "readings": []})
    assert r.status_code == 200
    assert clock_of(session, run) == START + timedelta(minutes=15)
    assert slot_rows(session) == []


def test_old_clock_does_not_move_back(client, session, run, batch):
    client.post("/ingest", json=batch(run, start=START + timedelta(minutes=15)))
    r = client.post("/ingest", json=batch(run))
    assert r.json()["inserted"] == 90
    assert clock_of(session, run) == START + timedelta(minutes=30)


def test_retired_run_gets_409(client, session, run, batch):
    new = client.post("/runs", json={"start": START.isoformat()}).json()["run_id"]
    r = client.post("/ingest", json=batch(run))
    assert r.status_code == 409
    assert count_readings(session) == 0
    assert clock_of(session, new) == START


def test_new_run_deletes_old_readings(client, session, run, batch):
    client.post("/ingest", json=batch(run))
    client.post("/runs", json={"start": START.isoformat()})
    assert count_readings(session) == 0
    assert slot_rows(session) == []


def test_history_run_cannot_receive_readings(client, session, machines, batch):
    history = ReplayRun(kind="history", start=START, clock=START)
    session.add(history)
    session.commit()
    assert client.post("/ingest", json=batch(history.id)).status_code == 409


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}, {"X-API-Key": "é"}])
@pytest.mark.parametrize("path", ["/ingest", "/runs"])
def test_missing_or_wrong_key_gets_401(client, session, run, batch, headers, path):
    client.headers.pop("X-API-Key")
    encoded = {k: v.encode() for k, v in headers.items()}
    body = batch(run) if path == "/ingest" else {"start": START.isoformat()}
    assert client.post(path, json=body, headers=encoded).status_code == 401
    assert count_readings(session) == 0


def change_first(**changes):
    return lambda body: body["readings"][0].update(changes)


@pytest.mark.parametrize(
    "change",
    [
        change_first(ts="2018-03-28T12:00:00"),
        change_first(ts="2018-03-28T12:00:30Z"),
        change_first(ts="2018-03-28T12:15:00Z"),
        change_first(ts="2018-03-28T11:59:00Z"),
        change_first(power_w="NaN"),
        change_first(power_w=-1),
        lambda body: body.update(readings=body["readings"] * 6),
        lambda body: body.update(clock="2018-03-30T12:00:00Z"),
        lambda body: body.update(clock="2018-03-28T12:15:00"),
    ],
    ids=[
        "naive-time",
        "not-a-whole-minute",
        "after-clock",
        "before-run",
        "nan",
        "negative",
        "more-than-500-rows",
        "clock-jumps-over-a-day",
        "naive-clock",
    ],
)
def test_rejects_invalid_batches(client, session, run, batch, change):
    body = batch(run)
    change(body)
    assert client.post("/ingest", json=body).status_code == 422
    assert count_readings(session) == 0


def test_raw_nan_in_json_is_a_normal_validation_error(client, session, run, batch):
    text = json.dumps(batch(run, watts=float("nan")))
    r = client.post("/ingest", content=text, headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    assert count_readings(session) == 0


def test_two_concurrent_identical_batches_store_90_rows(committing_client, engine, batch):
    c = committing_client
    run_id = c.post("/runs", json={"start": START.isoformat()}).json()["run_id"]
    body = batch(run_id)
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: c.post("/ingest", json=body), range(2)))
    assert [r.status_code for r in results] == [200, 200]
    assert sorted(r.json()["inserted"] for r in results) == [0, 90]
    with Session(engine) as s:
        assert count_readings(s) == 90


def test_two_concurrent_new_runs_leave_one_run(committing_client, engine):
    with ThreadPoolExecutor(2) as pool:
        body = {"start": START.isoformat()}
        results = list(pool.map(lambda _: committing_client.post("/runs", json=body), range(2)))
    assert [r.status_code for r in results] == [201, 201]
    with Session(engine) as s:
        assert s.scalar(select(func.count()).select_from(ReplayRun)) == 1
