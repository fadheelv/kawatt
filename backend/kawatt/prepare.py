"""Bring the database up to date before a deploy on a host that runs no start command."""

from alembic.config import Config
from sqlalchemy.orm import Session

from alembic import command
from kawatt.db import get_engine
from kawatt.seed import DATA_DIR, forget_replay, seed

if __name__ == "__main__":
    command.upgrade(Config("alembic.ini"), "head")
    with Session(get_engine()) as db:
        seed(db, DATA_DIR)
        forget_replay(db)
