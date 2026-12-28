"""The demo moves on when somebody asks for the summary."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from replayer.schedule import END, PAUSE_SECONDS, SHOWN_FROM, STEP
from sqlalchemy import Connection, event, select
from sqlalchemy.orm import Session

from kawatt.models import Alert, EnergySlot, Reading, ReplayRun
from kawatt.seed import DATA_DIR, seed
from kawatt.services import read
from kawatt.services.playback import LEFT_AFTER, advance

NOW = datetime(2026, 12, 28, 12, tzinfo=UTC)


def seconds(value: float) -> timedelta:
    return timedelta(seconds=value)


def demo(session: Session) -> ReplayRun:
    return session.scalars(select(ReplayRun).where(ReplayRun.kind == "demo")).one()


@pytest.fixture(scope="module")
def first_day(engine) -> Iterator[Connection]:
    """Stored once, because it takes seconds."""
    with engine.connect() as connection:
        outer = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as s:
            seed(s, DATA_DIR)
            advance(s, NOW)
            s.commit()
        yield connection
        outer.rollback()


@pytest.fixture
def playing(first_day) -> Iterator[Session]:
    undo = first_day.begin_nested()
    with Session(first_day, join_transaction_mode="create_savepoint") as s:
        yield s
    undo.rollback()


def put_clock(session: Session, clock: datetime) -> None:
    demo(session).clock = clock
    session.flush()


def test_the_first_visitor_arrives_at_the_open_simulated_alert(playing):
    assert demo(playing).clock == SHOWN_FROM
    open_alerts = playing.scalars(select(Alert).where(Alert.closed_at.is_(None))).all()
    assert [(a.kind, a.scenario) for a in open_alerts] == [("high_usage", True)]


def test_time_passes_at_the_speed_of_the_replayer(playing):
    advance(playing, NOW + seconds(PAUSE_SECONDS - 0.1))
    assert demo(playing).clock == SHOWN_FROM
    advance(playing, NOW + seconds(PAUSE_SECONDS))
    assert demo(playing).clock == SHOWN_FROM + STEP


def test_uneven_requests_do_not_slow_the_replay_down(playing):
    for i in range(1, 11):
        advance(playing, NOW + seconds(i * 3))
    assert demo(playing).clock == SHOWN_FROM + STEP * 6


def test_more_visitors_do_not_make_it_faster(playing):
    for _ in range(5):
        advance(playing, NOW + seconds(PAUSE_SECONDS))
    assert demo(playing).clock == SHOWN_FROM + STEP


def test_it_waits_while_nobody_watches(playing):
    advance(playing, NOW + LEFT_AFTER - seconds(1))
    assert SHOWN_FROM < demo(playing).clock <= SHOWN_FROM + STEP * 2


def stored(session: Session) -> dict[str, list]:
    """Everything the demo run consists of."""
    return {
        model.__tablename__: session.execute(
            select(*[c for c in model.__table__.c if c.name != "run_id"])
            .where(model.run_id == demo(session).id)
            .order_by(*model.__table__.primary_key)
        ).all()
        for model in (Reading, EnergySlot, Alert)
    }


def test_a_visitor_after_a_long_break_sees_exactly_the_first_view_again(playing):
    session = playing
    first_view, first_summary = stored(session), read.summary(session, None)
    now = NOW
    # Past the end of the simulated alert, and into the evening.
    while demo(session).clock < SHOWN_FROM + timedelta(hours=4):
        now += seconds(10)
        advance(session, now)
    assert stored(session)["alerts"] != first_view["alerts"]

    advance(session, now + LEFT_AFTER + seconds(1))
    assert demo(session).clock == SHOWN_FROM
    assert stored(session) == first_view
    ignored = {"last_ingest_at", "state"}
    again = read.summary(session, None)
    assert again.model_dump(exclude=ignored) == first_summary.model_dump(exclude=ignored)


def test_starting_again_takes_few_queries(playing, engine):
    put_clock(playing, SHOWN_FROM + STEP * 9)
    queries = []
    listen = lambda *args: queries.append(args[2])  # noqa: E731
    event.listen(engine, "before_cursor_execute", listen)
    try:
        advance(playing, NOW + LEFT_AFTER + seconds(1))
    finally:
        event.remove(engine, "before_cursor_execute", listen)
    assert len(queries) < 10


def test_it_starts_again_after_the_end_of_the_recording(playing):
    put_clock(playing, END)
    advance(playing, NOW + seconds(PAUSE_SECONDS))
    assert demo(playing).clock == SHOWN_FROM


def test_closed_hours_pass_faster(playing):
    evening = SHOWN_FROM + timedelta(hours=5)  # 19:00, every machine is off
    put_clock(playing, evening)
    advance(playing, NOW + seconds(PAUSE_SECONDS))
    assert demo(playing).clock == evening + STEP * 10
