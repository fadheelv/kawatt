from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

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


def get_sessions() -> sessionmaker[Session]:
    """Endpoints open and close the session themselves, on one worker thread.

    A dependency that yields a session closes it in a second worker thread. When all threads
    wait for a connection, none is left to give one back, and every request hangs.
    """
    return sessionmaker(get_engine())
