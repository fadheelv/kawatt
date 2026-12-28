import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, make_url, text
from sqlalchemy.orm import Session

from alembic import command
from kawatt.db import make_engine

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
