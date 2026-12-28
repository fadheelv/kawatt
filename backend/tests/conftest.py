import os
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, make_url, text
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from kawatt.config import Settings
from kawatt.db import get_sessions, make_engine
from kawatt.main import create_app
from kawatt.models import Machine

BACKEND = Path(__file__).resolve().parent.parent
TEST_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://kawatt:kawatt@localhost:5433/kawatt_test"
)


@pytest.fixture(scope="session")
def engine() -> Iterator[Engine]:
    url = make_url(TEST_URL)
    if not (url.database or "").endswith("_test"):
        pytest.exit("TEST_DATABASE_URL must name a database that ends in _test", 2)
    admin = make_engine(url.set(database="postgres").render_as_string(hide_password=False))
    with admin.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
        connection.execute(text(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)'))
        connection.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin.dispose()
    config = Config(BACKEND / "alembic.ini")
    config.set_main_option("sqlalchemy.url", TEST_URL.replace("%", "%%"))
    command.upgrade(config, "head")
    test_engine = make_engine(TEST_URL)
    yield test_engine
    test_engine.dispose()


@pytest.fixture
def session(engine: Engine) -> Iterator[Session]:
    """A session whose commits are undone when the test ends."""
    with engine.connect() as connection:
        outer = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as s:
            yield s
        outer.rollback()


API_KEY = "test-key-long-enough"
RUN_START = datetime(2018, 3, 28, 12, tzinfo=UTC)  # Wednesday, 09:00 at the factory
SLUGS = (
    "pelletizer-1",
    "pelletizer-2",
    "exhaust-fan-1",
    "exhaust-fan-2",
    "contactor-1",
    "contactor-2",
)


def make_machines() -> dict[str, Machine]:
    return {
        slug: Machine(
            slug=slug,
            name=slug.replace("-", " ").title(),
            kind=slug.rsplit("-", 1)[0],
            on_threshold_kw=1.0,
            high_usage_enabled=not slug.startswith("contactor"),
        )
        for slug in SLUGS
    }


@pytest.fixture
def machines(session: Session) -> dict[str, Machine]:
    rows = make_machines()
    session.add_all(rows.values())
    session.commit()
    return rows


@pytest.fixture
def settings() -> Settings:
    return make_settings()


@pytest.fixture(name="make_settings")
def _make_settings():
    return make_settings


@pytest.fixture(scope="module")
def settings_for_module() -> Settings:
    return make_settings()


def make_settings(**changes) -> Settings:
    values = dict(
        _env_file=None,
        database_url=TEST_URL,
        ingest_api_key=API_KEY,
        web_origin="https://kawatt.test",
        tariff_idr_per_kwh=None,
    )
    return Settings(**values | changes)


class SharedSession:
    """Stands in for a sessionmaker and always hands out the session of the test."""

    def __init__(self, session: Session):
        self._session = session

    @contextmanager
    def __call__(self) -> Iterator[Session]:
        yield self._session

    @contextmanager
    def begin(self) -> Iterator[Session]:
        try:
            yield self._session
        except Exception:
            self._session.rollback()
            raise
        self._session.commit()


@pytest.fixture
def client(session: Session, machines) -> Iterator[TestClient]:
    app = create_app(make_settings())
    # Same outer transaction as the session fixture, so tests see what requests commit.
    app.dependency_overrides[get_sessions] = lambda: SharedSession(session)
    with TestClient(app, headers={"X-API-Key": API_KEY}) as c:
        yield c


@pytest.fixture
def committing_client(engine: Engine) -> Iterator[TestClient]:
    """A client with one database session per request, for tests that need real commits."""
    app = create_app(make_settings())
    app.dependency_overrides[get_sessions] = lambda: sessionmaker(engine)
    try:
        with Session(engine) as s:
            s.add_all(make_machines().values())
            s.commit()
        with TestClient(app, headers={"X-API-Key": API_KEY}) as c:
            yield c
    finally:
        with engine.begin() as connection:
            connection.execute(text("TRUNCATE machines, replay_runs CASCADE"))


@pytest.fixture
def run(client: TestClient) -> int:
    response = client.post("/runs", json={"start": RUN_START.isoformat()})
    assert response.status_code == 201
    return response.json()["run_id"]


def make_batch(run_id: int, start=RUN_START, minutes=15, watts=20_000.0, slugs=SLUGS, **extra):
    """One reading per machine and minute, with the clock at the end of the last minute."""
    readings = [
        {
            "machine": slug,
            "ts": (start + timedelta(minutes=i)).isoformat(),
            "power_w": watts,
            "scenario": False,
        }
        for i in range(minutes)
        for slug in slugs
    ]
    clock = (start + timedelta(minutes=minutes)).isoformat()
    return {"run_id": run_id, "clock": clock, "readings": readings, **extra}


@pytest.fixture
def batch():
    return make_batch
