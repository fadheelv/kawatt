"""Store readings and keep the 15-minute slots they belong to up to date."""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from kawatt.domain.energy import SLOT, compute_slot, slot_start
from kawatt.domain.factory_time import to_factory
from kawatt.models import EnergySlot, Machine, Reading, ReplayRun
from kawatt.services.alerts import evaluate_slot
from kawatt.services.forecasts import refresh_forecasts

MAX_CLOCK_STEP = timedelta(days=1)
NEW_RUN_LOCK = 4_242_001


class RunNotActive(Exception):
    pass


class InvalidBatch(Exception):
    pass


@dataclass(frozen=True)
class ReadingIn:
    machine: str
    ts: datetime
    power_w: float
    scenario: bool = False


@dataclass(frozen=True)
class IngestBatch:
    run_id: int
    clock: datetime
    readings: list[ReadingIn]


@dataclass(frozen=True)
class IngestResult:
    inserted: int
    duplicates: int
    clock: datetime
    closed_slots: list[datetime] = field(default_factory=list)


def start_run(session: Session, start: datetime) -> int:
    """Replace the demo run. Everything that belongs to the old one goes with it."""
    session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": NEW_RUN_LOCK})
    session.execute(delete(ReplayRun).where(ReplayRun.kind == "demo"))
    run = ReplayRun(kind="demo", start=start, clock=start)
    session.add(run)
    session.flush()
    return run.id


def ingest_batch(session: Session, batch: IngestBatch) -> IngestResult:
    # The row lock makes batches for one run take turns.
    run = session.scalar(
        select(ReplayRun)
        .where(ReplayRun.id == batch.run_id, ReplayRun.kind == "demo")
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if run is None:
        raise RunNotActive
    old_clock, first_batch = run.clock, run.last_ingest_at is None
    if batch.clock - old_clock > MAX_CLOCK_STEP:
        raise InvalidBatch("clock is more than a day ahead of the run")

    inserted = _store(session, run, batch)
    run.clock = max(old_clock, batch.clock)
    run.last_ingest_at = func.clock_timestamp()
    session.flush()
    closed = _slots_closed_between(old_clock, run.clock)
    for slot in closed:
        evaluate_slot(session, run, slot)
    today = to_factory(run.clock).date()
    if first_batch or today > to_factory(old_clock).date():
        refresh_forecasts(session, run, today + timedelta(days=1))
    return IngestResult(
        inserted=inserted,
        duplicates=len(batch.readings) - inserted,
        clock=run.clock,
        closed_slots=closed,
    )


def _store(session: Session, run: ReplayRun, batch: IngestBatch) -> int:
    if not batch.readings:
        return 0
    ids = dict(session.execute(select(Machine.slug, Machine.id)).all())
    rows = []
    for reading in batch.readings:
        if reading.machine not in ids:
            raise InvalidBatch(f"unknown machine: {reading.machine}")
        if not run.start <= reading.ts < batch.clock:
            raise InvalidBatch("reading time must be between the run start and the clock")
        rows.append(
            {
                "run_id": run.id,
                "machine_id": ids[reading.machine],
                "ts": reading.ts,
                "power_w": reading.power_w,
                "scenario": reading.scenario,
            }
        )
    new = session.execute(
        insert(Reading)
        .values(rows)
        .on_conflict_do_nothing()
        .returning(Reading.machine_id, Reading.ts)
    ).all()
    _update_slots(session, run, {(machine_id, slot_start(ts)) for machine_id, ts in new})
    return len(new)


def _update_slots(session: Session, run: ReplayRun, touched: set[tuple[int, datetime]]) -> None:
    if not touched:
        return
    times = [ts for _, ts in touched]
    readings = session.execute(
        select(Reading.machine_id, Reading.ts, Reading.power_w, Reading.scenario).where(
            Reading.run_id == run.id,
            Reading.machine_id.in_({machine_id for machine_id, _ in touched}),
            Reading.ts >= min(times),
            Reading.ts < max(times) + SLOT,
        )
    )
    watts: dict[tuple[int, datetime], dict[datetime, float]] = defaultdict(dict)
    simulated = set()
    for machine_id, ts, power_w, scenario in readings:
        key = (machine_id, slot_start(ts))
        if key in touched:
            watts[key][ts] = power_w
            if scenario:
                simulated.add(key)
    rows = []
    for (machine_id, ts), by_minute in watts.items():
        slot = compute_slot(by_minute)
        rows.append(
            {
                "run_id": run.id,
                "machine_id": machine_id,
                "ts": ts,
                "avg_kw_phase": slot.avg_kw_phase,
                "kwh": slot.kwh,
                "minutes": slot.minutes,
                "scenario": (machine_id, ts) in simulated,
            }
        )
    statement = insert(EnergySlot).values(rows)
    changed = ("avg_kw_phase", "kwh", "minutes", "scenario")
    session.execute(
        statement.on_conflict_do_update(
            index_elements=["run_id", "machine_id", "ts"],
            set_={name: statement.excluded[name] for name in changed},
        )
    )


def _slots_closed_between(old: datetime, new: datetime) -> list[datetime]:
    slots = []
    ts = slot_start(old)
    while ts + SLOT <= new:
        slots.append(ts)
        ts += SLOT
    return slots
