import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, update
from sqlalchemy.orm import sessionmaker

from kawatt.db import get_sessions, make_engine
from kawatt.main import create_app
from kawatt.models import Alert, Forecast, ReplayRun

START = datetime(2018, 3, 28, 12, tzinfo=UTC)
SLOT = timedelta(minutes=15)


def get(client, path, **params):
    r = client.get(path, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def send(client, batch, run, slots=1, start=START, **extra):
    for i in range(slots):
        r = client.post("/ingest", json=batch(run, start=start + SLOT * i, **extra))
        assert r.status_code == 200


def test_before_any_run_everything_is_empty_not_an_error(client):
    assert get(client, "/summary")["state"] == "waiting"
    assert get(client, "/alerts") == {"items": [], "next_cursor": None}
    assert get(client, "/forecasts")["items"] == []
    assert get(client, "/machines/pelletizer-1/series")["points"] == []


def test_new_run_is_waiting_with_null_values(client, run):
    body = get(client, "/summary")
    assert body["state"] == "waiting"
    assert body["today"] == {"kwh": None, "completeness": 0.0, "scenario": False}
    assert body["tomorrow"] is None
    assert [m["kw"] for m in body["machines"]] == [None] * 6


def test_summary_adds_up_today(client, run, batch):
    send(client, batch, run, slots=4)
    body = get(client, "/summary")
    assert body["state"] == "running"
    assert body["factory_time"] == "2018-03-28T10:00:00-03:00"
    assert body["today"]["kwh"] == 6 * 4 * 15.0
    # Four of the forty slots since midnight.
    assert body["today"]["completeness"] == pytest.approx(0.1)


def test_power_is_three_phase_total(client, run, batch):
    send(client, batch, run)
    assert get(client, "/summary")["machines"][0]["kw"] == 60.0
    assert get(client, "/machines/pelletizer-1/series")["points"][-1]["kw"] == 60.0


def simulate(body, slug):
    for reading in body["readings"]:
        reading["scenario"] = reading["machine"] == slug
    return body


def test_simulated_power_and_energy_are_marked(client, run, batch):
    body = simulate(batch(run), "pelletizer-1")
    assert client.post("/ingest", json=body).status_code == 200
    now = get(client, "/summary")
    assert [m["slug"] for m in now["machines"] if m["scenario"]] == ["pelletizer-1"]
    assert now["today"]["scenario"] is True
    assert get(client, "/machines/pelletizer-1/series")["daily"][-1]["scenario"] is True
    assert get(client, "/machines/pelletizer-2/series")["daily"][-1]["scenario"] is False

    # Power is real again in the next slot, but the total still contains simulated energy.
    send(client, batch, run, start=START + SLOT)
    now = get(client, "/summary")
    assert [m["slug"] for m in now["machines"] if m["scenario"]] == []
    assert now["today"]["scenario"] is True


def test_open_simulated_alert_marks_its_machine(client, session, run, batch, machines):
    send(client, batch, run)
    session.add(
        Alert(
            run_id=run,
            machine_id=machines["exhaust-fan-2"].id,
            kind="off_hours",
            opened_at=START,
            scenario=True,
        )
    )
    session.commit()
    marked = [m["slug"] for m in get(client, "/summary")["machines"] if m["scenario"]]
    assert marked == ["exhaust-fan-2"]


def test_stopped_after_60_seconds(client, session, run, batch):
    send(client, batch, run)
    late = datetime.now(UTC) - timedelta(seconds=61)
    session.execute(update(ReplayRun).values(last_ingest_at=late))
    body = get(client, "/summary")
    assert body["state"] == "stopped"
    assert body["machines"][0]["kw"] == 60.0


def test_missing_slots_are_null_points(client, run, batch):
    send(client, batch, run)
    send(client, batch, run, start=START + SLOT * 2)
    body = get(client, "/machines/pelletizer-1/series", **{"from": START.isoformat()})
    assert [p["kw"] for p in body["points"]] == [60.0, None, 60.0]
    assert body["points"][1]["ts"] == "2018-03-28T12:15:00Z"


def test_series_defaults_to_48_hours(client, run, batch):
    send(client, batch, run)
    points = get(client, "/machines/pelletizer-1/series")["points"]
    assert len(points) == 48 * 4


def test_series_daily_totals_cover_whole_days(client, run, batch):
    send(client, batch, run, slots=4)
    body = get(client, "/machines/pelletizer-1/series", **{"from": (START + SLOT * 3).isoformat()})
    assert len(body["points"]) == 1
    day = body["daily"][0]
    assert (day["day"], day["kwh"]) == ("2018-03-28", 60.0)
    assert day["completeness"] == pytest.approx(0.1)


def test_status_priority(client, session, run, batch, machines):
    send(client, batch, run)
    machine_id = machines["pelletizer-1"].id

    def status():
        return get(client, "/summary")["machines"][0]["status"]

    assert status() == "normal"
    for kind in ("high_usage", "off_hours", "offline"):
        session.add(Alert(run_id=run, machine_id=machine_id, kind=kind, opened_at=START))
        session.commit()
        assert status() == kind


def test_machine_below_threshold_is_off(client, run, batch):
    send(client, batch, run, watts=0.0)
    assert {m["status"] for m in get(client, "/summary")["machines"]} == {"off"}


def test_all_sensors_alert_marks_every_machine_offline(client, session, run, batch):
    send(client, batch, run)
    session.add(Alert(run_id=run, machine_id=None, kind="offline", opened_at=START))
    session.commit()
    body = get(client, "/summary")
    assert {m["status"] for m in body["machines"]} == {"offline"}
    assert body["open_alerts"] == 1


def test_tomorrow_uses_the_factory_forecast(client, session, run, batch, machines):
    send(client, batch, run)
    day = datetime(2018, 3, 29).date()
    rows = [(None, 900.0, 800.0, 1000.0), (machines["pelletizer-1"].id, 300.0, None, None)]
    for machine_id, kwh, low, high in rows:
        session.add(
            Forecast(
                machine_id=machine_id,
                day=day,
                model_version="weekday-hour-mean-1",
                kwh=kwh,
                low=low,
                high=high,
            )
        )
    session.commit()
    assert get(client, "/summary")["tomorrow"] == {"kwh": 900.0, "low": 800.0, "high": 1000.0}
    body = get(client, "/forecasts")
    assert body["day"] == "2018-03-29"
    assert {i["machine"]: i["kwh"] for i in body["items"]} == {None: 900.0, "pelletizer-1": 300.0}


@pytest.mark.parametrize(
    "start,end",
    [
        ("2018-02-01T00:00:00Z", "2018-03-04T00:15:00Z"),
        ("2018-03-02T00:00:00Z", "2018-03-01T00:00:00Z"),
        ("2018-03-01T00:00:00", "2018-03-02T00:00:00"),
        ("0001-01-01T00:00:00Z", None),
    ],
)
def test_range_over_31_days_or_reversed_is_422(client, run, start, end):
    params = {"from": start} | ({"to": end} if end else {})
    assert client.get("/machines/pelletizer-1/series", params=params).status_code == 422


def test_unknown_machine_is_404(client, run):
    assert client.get("/machines/nope/series").status_code == 404
    assert client.get("/alerts", params={"machine": "nope"}).status_code == 404


def add_alerts(session, run, machine_id, count, first=START, kind="high_usage"):
    for i in range(count):
        opened = first + SLOT * i
        session.add(
            Alert(
                run_id=run,
                machine_id=machine_id,
                kind=kind,
                opened_at=opened,
                closed_at=opened + SLOT,
                value_kw=24.0,
                baseline_kw=20.0,
            )
        )
    session.commit()


def test_alert_pages_do_not_repeat_when_new_alert_arrives(client, session, run, machines):
    machine_id = machines["pelletizer-1"].id
    add_alerts(session, run, machine_id, 5)
    first = get(client, "/alerts", limit=2)
    add_alerts(session, run, machine_id, 1, first=START + SLOT * 10)
    second = get(client, "/alerts", limit=2, cursor=first["next_cursor"])
    third = get(client, "/alerts", limit=2, cursor=second["next_cursor"])
    ids = [a["id"] for page in (first, second, third) for a in page["items"]]
    assert len(ids) == len(set(ids)) == 5
    assert third["next_cursor"] is None


def test_alert_explains_itself_in_three_phase_power(client, session, run, machines):
    add_alerts(session, run, machines["pelletizer-1"].id, 1)
    alert = get(client, "/alerts")["items"][0]
    assert (alert["kw"], alert["usual_kw"], alert["machine"]) == (72.0, 60.0, "pelletizer-1")
    assert alert["reason"] == "72 kW for 30 minutes, 20% above the usual 60 kW."


def test_alert_filters(client, session, run, machines):
    add_alerts(session, run, machines["pelletizer-1"].id, 1)
    add_alerts(session, run, machines["pelletizer-2"].id, 1, kind="off_hours")
    add_alerts(session, run, None, 1, kind="offline")
    by_machine = get(client, "/alerts", machine="pelletizer-1")["items"]
    assert [a["machine"] for a in by_machine] == [None, "pelletizer-1"]
    assert [a["kind"] for a in get(client, "/alerts", kind="off_hours")["items"]] == ["off_hours"]


@pytest.mark.parametrize("params", [{"limit": 101}, {"limit": 0}, {"cursor": "x"}, {"kind": "x"}])
def test_bad_alert_parameters_are_422(client, run, params):
    assert client.get("/alerts", params=params).status_code == 422


def test_only_configured_origin_allowed(client):
    allowed = client.get("/health", headers={"Origin": "https://kawatt.test"})
    assert allowed.headers["access-control-allow-origin"] == "https://kawatt.test"
    other = client.get("/health", headers={"Origin": "https://other.test"})
    assert "access-control-allow-origin" not in other.headers


def test_health(client, run, batch):
    send(client, batch, run)
    body = get(client, "/health")
    assert (body["api"], body["database"]) == ("ok", "ok")
    assert body["last_ingest_at"] is not None


def test_health_503_without_database(settings):
    app = create_app(settings)
    broken = make_engine("postgresql://nobody@127.0.0.1:1/none")
    app.dependency_overrides[get_sessions] = lambda: sessionmaker(broken)
    with TestClient(app) as c:
        r = c.get("/health")
    assert r.status_code == 503
    assert r.json() == {"api": "ok", "database": "down", "last_ingest_at": None}


def test_summary_query_count_does_not_grow_with_data(client, session, run, batch):
    queries = []
    connection = session.connection()

    @event.listens_for(connection, "before_cursor_execute")
    def count(*args):
        queries.append(args[2])

    send(client, batch, run)
    queries.clear()
    get(client, "/summary")
    small = len(queries)
    send(client, batch, run, slots=8, start=START + SLOT)
    queries.clear()
    get(client, "/summary")
    assert len(queries) == small <= 8


def test_more_visitors_than_connections_do_not_block_each_other(
    committing_client, engine, monkeypatch, settings
):
    small = create_engine(engine.url, pool_size=2, max_overflow=0, pool_timeout=3)
    monkeypatch.setattr("kawatt.db.get_engine", lambda: small)
    with TestClient(create_app(settings)) as c, ThreadPoolExecutor(100) as visitors:
        try:
            answers = visitors.map(lambda _: c.get("/summary").status_code, range(200))
            assert set(answers) == {200}
        finally:
            small.dispose()


def test_factory_day_before_any_run_is_empty(client):
    body = get(client, "/factory/day")
    assert body["midnight"] is None
    assert body["machines"] == []


def test_factory_day_covers_24_hours_of_every_machine(client, run, batch):
    send(client, batch, run, slots=4)
    body = get(client, "/factory/day")
    assert body["start"] == "2018-03-27T10:00:00-03:00"
    assert body["midnight"] == "2018-03-28T00:00:00-03:00"
    assert body["end"] == "2018-03-29T00:00:00-03:00"
    assert len(body["machines"]) == 6
    first = body["machines"][0]
    assert first["slug"] == "pelletizer-1"
    assert first["kw"] == [None] * 92 + [60.0] * 4
    assert first["today_kwh"] == 60.0
    assert body["simulated"] == [False] * 96


def test_factory_day_counts_today_from_midnight(client, run, batch):
    # 23:30 to 00:30 at the factory.
    send(client, batch, run, slots=4, start=datetime(2018, 3, 29, 2, 30, tzinfo=UTC))
    first = get(client, "/factory/day")["machines"][0]
    assert first["kw"][-4:] == [60.0] * 4
    assert first["today_kwh"] == 30.0


def test_factory_day_marks_simulated_time_and_missing_machines(client, run, batch):
    assert client.post("/ingest", json=simulate(batch(run), "pelletizer-1")).status_code == 200
    send(client, batch, run, start=START + SLOT, slugs=("pelletizer-1",))
    body = get(client, "/factory/day")
    assert body["simulated"][-2:] == [True, False]
    power = {m["slug"]: m["kw"][-2:] for m in body["machines"]}
    assert power["pelletizer-1"] == [60.0, 60.0]
    assert power["pelletizer-2"] == [60.0, None]


def test_factory_day_shows_what_was_expected_for_today(client, session, run, batch):
    send(client, batch, run)
    assert get(client, "/factory/day")["expected_kw"] is None
    hours = [float(h) for h in range(24)]
    day = datetime(2018, 3, 28).date()
    session.add(
        Forecast(day=day, model_version="weekday-hour-mean-1", kwh=sum(hours), hourly_kwh=hours)
    )
    session.commit()
    assert get(client, "/factory/day")["expected_kw"] == hours


def test_stats_count_what_the_pipeline_handled(client, run, batch):
    send(client, batch, run, slots=2)
    body = get(client, "/stats")
    assert body["readings"] == 6 * 30
    assert body["slots"] == 6 * 2
    assert body["alerts"] == 0
    assert body["replay_from"] == "2018-03-28T09:00:00-03:00"


def test_stats_before_any_run_are_zero(client):
    body = get(client, "/stats")
    assert (body["readings"], body["slots"], body["alerts"]) == (0, 0, 0)
    assert body["replay_from"] is None


@pytest.mark.parametrize("path", ["/machines/a%00b/series", "/alerts?machine=a%00b"])
def test_a_machine_name_the_database_cannot_hold_is_404(client, run, path):
    assert client.get(path).status_code == 404


@pytest.mark.parametrize(
    "params",
    [
        {"from": "9999-12-31T23:59:59-12:00"},
        {"to": "9999-12-31T23:59:59-12:00"},
        {"from": "0001-01-01T00:00:00+14:00"},
        {"to": "0001-01-01T00:00:00Z"},
        {"from": "0001-01-01T00:00:00Z", "to": "0001-01-02T00:00:00Z"},
    ],
)
def test_times_at_the_ends_of_the_calendar_are_422(client, run, params):
    assert client.get("/machines/pelletizer-1/series", params=params).status_code == 422


@pytest.mark.parametrize("alert_id", [2**31, -(2**31) - 1, 10**30])
def test_a_made_up_cursor_is_422(client, run, alert_id):
    cursor = base64.urlsafe_b64encode(f"2018-03-28T12:00:00Z|{alert_id}".encode()).decode()
    assert client.get("/alerts", params={"cursor": cursor}).status_code == 422
