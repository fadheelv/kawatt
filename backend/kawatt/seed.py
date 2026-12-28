"""Load machines and past energy. Safe to run on every start."""

import csv
import gzip
import json
from datetime import datetime
from pathlib import Path

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from kawatt.db import get_engine
from kawatt.models import EnergySlot, Machine, ReplayRun

# Relative to the backend folder, which is where the app is started from.
DATA_DIR = Path("data")
CHUNK = 5000


def _number(text: str) -> float | None:
    return float(text) if text else None


def seed(session: Session, data_dir: Path) -> None:
    machines = json.loads((data_dir / "machines.json").read_text())
    statement = insert(Machine).values(machines)
    changes = {k: statement.excluded[k] for k in machines[0] if k != "slug"}
    session.execute(statement.on_conflict_do_update(index_elements=["slug"], set_=changes))
    ids = dict(session.execute(select(Machine.slug, Machine.id)).all())

    if session.scalar(select(ReplayRun.id).where(ReplayRun.kind == "history")) is None:
        with gzip.open(data_dir / "history_slots.csv.gz", "rt", newline="") as file:
            rows = [
                {
                    "machine_id": ids[row["machine"]],
                    "ts": datetime.fromisoformat(row["ts"]),
                    "avg_kw_phase": _number(row["avg_kw_phase"]),
                    "kwh": _number(row["kwh"]),
                    "minutes": int(row["minutes"]),
                }
                for row in csv.DictReader(file)
            ]
        times = [row["ts"] for row in rows]
        history = ReplayRun(kind="history", start=min(times), clock=max(times))
        session.add(history)
        session.flush()
        for row in rows:
            row["run_id"] = history.id
        for i in range(0, len(rows), CHUNK):
            session.execute(insert(EnergySlot), rows[i : i + CHUNK])
        # PostgreSQL would do this within minutes. Until then the first queries are slow.
        session.execute(text("ANALYZE energy_slots"))
    session.commit()


def forget_replay(session: Session) -> None:
    """A replay can outlive a deploy. The next one should follow the new rules."""
    session.execute(delete(ReplayRun).where(ReplayRun.kind == "demo"))
    session.commit()


if __name__ == "__main__":
    with Session(get_engine()) as db:
        seed(db, DATA_DIR)
