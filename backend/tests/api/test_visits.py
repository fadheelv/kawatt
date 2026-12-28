"""The API without a replayer: requests for the summary move the replay."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from replayer.schedule import SHOWN_FROM, STEP
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, sessionmaker

from kawatt.db import get_sessions
from kawatt.main import create_app
from kawatt.models import Reading, ReplayRun


def demo(session: Session) -> ReplayRun:
    return session.scalars(select(ReplayRun).where(ReplayRun.kind == "demo")).one()


@pytest.fixture
def visitors(committing_client, engine, make_settings):
    app = create_app(make_settings(replay_on_visit=True, ingest_api_key=None))
    app.dependency_overrides[get_sessions] = lambda: sessionmaker(engine)
    with TestClient(app) as client:
        yield client


def test_visitors_at_the_same_moment_share_one_replay(visitors, engine):
    with ThreadPoolExecutor(20) as pool:
        answers = list(pool.map(lambda _: visitors.get("/summary"), range(40)))
    assert {a.status_code for a in answers} == {200}
    assert "running" in {a.json()["state"] for a in answers}
    with Session(engine) as s:
        runs = s.scalar(select(func.count()).select_from(ReplayRun))
        assert runs == 1
        assert demo(s).clock - SHOWN_FROM <= STEP * 4
        minutes = s.execute(select(func.count(), func.max(Reading.ts)).select_from(Reading)).one()
        assert minutes[0] > 0 and minutes[1] < demo(s).clock


def test_a_visitor_is_not_held_up_by_another_one_who_starts_the_replay(visitors, engine):
    with engine.begin() as busy:
        busy.execute(text("SELECT pg_advisory_xact_lock(4242001)"))
        assert visitors.get("/summary").json()["state"] == "waiting"


def test_nobody_can_send_readings_when_visits_drive_the_replay(visitors):
    assert visitors.post("/runs", json={"start": SHOWN_FROM.isoformat()}).status_code == 404
    assert visitors.post("/ingest", json={}).status_code == 404


def test_reading_alone_never_starts_a_replay_by_default(committing_client):
    assert committing_client.get("/summary").json()["state"] == "waiting"
