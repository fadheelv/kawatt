"""Plays the recording while somebody is watching.

Free hosts have no background workers. So a request for the summary, which every open page
sends every five seconds, first stores the batches that became due since the last one.
"""

from datetime import datetime, timedelta
from functools import lru_cache

from replayer.schedule import SHOWN_FROM, START, STEP, Batch, demo_batches, pause_after
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from kawatt.models import Alert, EnergySlot, Reading, ReplayRun
from kawatt.services.ingest import NEW_RUN_LOCK, IngestBatch, ReadingIn, ingest_batch, start_run

# After a break this long, the next visitor gets a new replay.
LEFT_AFTER = timedelta(minutes=15)
# Time without visitors doesn't count, so a replay goes on where it was left.
LONGEST_STEP = timedelta(seconds=10)


@lru_cache
def _batches() -> list[Batch]:
    return list(demo_batches())


def advance(session: Session, now: datetime) -> None:
    # One request at a time. The others answer with what is there instead of waiting.
    if not session.scalar(select(func.pg_try_advisory_xact_lock(NEW_RUN_LOCK))):
        return
    run = session.scalar(select(ReplayRun).where(ReplayRun.kind == "demo"))
    batches = _batches()
    # The clock says how many batches were stored.
    done = (run.clock - START) // STEP if run else 0
    if (
        run is None
        or run.last_ingest_at is None
        or now - run.last_ingest_at > LEFT_AFTER
        or done >= len(batches)
    ):
        _start(session, run, batches, now)
        return

    played_at = max(run.last_ingest_at, now - LONGEST_STEP)
    due = []
    for previous, batch in zip(batches[done - 1 :], batches[done:], strict=False):
        pause = timedelta(seconds=pause_after(previous))
        if played_at + pause > now:
            break
        played_at += pause
        due.append(batch)
    if due:
        _store(session, run.id, due, played_at)


def _start(session: Session, run: ReplayRun | None, batches: list[Batch], now: datetime) -> None:
    """Visitors arrive at an open alert, so the first day is stored at once.

    That takes thousands of queries. Later replays have the same first day and keep it.
    """
    if run and run.start == START and run.clock >= SHOWN_FROM:
        _rewind(session, run, now)
        return
    run_id = start_run(session, START)
    _store(session, run_id, [b for b in batches if b.clock <= SHOWN_FROM], now)


def _rewind(session: Session, run: ReplayRun, now: datetime) -> None:
    """Forecasts can stay: they are looked up by day and written again at each midnight."""
    for model in (Reading, EnergySlot):
        session.execute(delete(model).where(model.run_id == run.id, model.ts >= SHOWN_FROM))
    own = Alert.run_id == run.id
    session.execute(delete(Alert).where(own, Alert.opened_at > SHOWN_FROM))
    session.execute(update(Alert).where(own, Alert.closed_at > SHOWN_FROM).values(closed_at=None))
    run.clock, run.last_ingest_at = SHOWN_FROM, now


def _store(session: Session, run_id: int, batches: list[Batch], played_at: datetime) -> None:
    for batch in batches:
        readings = [ReadingIn(r.machine, r.ts, r.power_w, r.scenario) for r in batch.readings]
        ingest_batch(session, IngestBatch(run_id, batch.clock, readings))
    # Not the time of this request, or every late request would slow the replay down.
    session.get_one(ReplayRun, run_id, populate_existing=True).last_ingest_at = played_at
