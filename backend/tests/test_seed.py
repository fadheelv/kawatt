from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from kawatt.models import Alert, EnergySlot, Machine, ReplayRun
from kawatt.seed import DATA_DIR, forget_replay, seed
from kawatt.services.ingest import start_run

T0 = datetime(2018, 3, 26, 12, tzinfo=UTC)


def counts(session):
    tables = (Machine, ReplayRun, EnergySlot)
    return [session.scalar(select(func.count()).select_from(t)) for t in tables]


def test_seed_twice_gives_same_counts(session):
    seed(session, DATA_DIR)
    first = counts(session)
    seed(session, DATA_DIR)
    assert counts(session) == first
    assert first[:2] == [6, 1] and first[2] > 30_000


def test_seed_keeps_missing_slots_missing(session):
    seed(session, DATA_DIR)
    partial = session.scalars(select(EnergySlot).where(EnergySlot.minutes < 10)).all()
    assert partial and all(s.kwh is None and s.avg_kw_phase is None for s in partial)


def demo_run() -> ReplayRun:
    return ReplayRun(kind="demo", start=T0, clock=T0)


def test_second_active_demo_run_is_rejected(session):
    session.add(demo_run())
    session.flush()
    session.add(demo_run())
    with pytest.raises(IntegrityError, match="uq_replay_runs_kind"):
        session.flush()


def test_second_open_all_sensors_alert_is_rejected(session):
    run = demo_run()
    session.add(run)
    session.flush()
    session.add(Alert(run_id=run.id, kind="offline", opened_at=T0))
    session.flush()
    session.add(Alert(run_id=run.id, kind="offline", opened_at=T0))
    with pytest.raises(IntegrityError, match="uq_alerts_open"):
        session.flush()


def test_a_deploy_leaves_no_replay_of_older_rules(session):
    seed(session, DATA_DIR)
    start_run(session, datetime(2018, 3, 26, 12, tzinfo=UTC))
    forget_replay(session)
    assert session.scalars(select(ReplayRun.kind)).all() == ["history"]
