from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from kawatt.config import get_settings


def make_engine(url: str) -> Engine:
    # Hosts hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the driver name.
    scheme, rest = url.split("://", 1)
    if scheme in ("postgres", "postgresql"):
        url = f"postgresql+psycopg://{rest}"
    return create_engine(
        url,
        pool_pre_ping=True,
        connect_args={"options": "-c timezone=utc", "connect_timeout": 5},
    )


@lru_cache
def get_engine() -> Engine:
    return make_engine(get_settings().database_url)


def get_session() -> Iterator[Session]:
    with Session(get_engine()) as session:
        yield session
