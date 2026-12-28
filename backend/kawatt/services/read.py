"""Queries behind the public read API."""

import base64
import binascii
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import Double, Numeric, and_, cast, func, or_, select, true, tuple_
from sqlalchemy.dialects.postgresql import aggregate_order_by, distinct_on
from sqlalchemy.orm import Session

from kawatt.domain.energy import SLOT, slot_start, total_kw
from kawatt.domain.factory_time import factory_day_bounds, to_factory
from kawatt.domain.forecast import MODEL_VERSION
from kawatt.domain.rules import is_running
from kawatt.models import Alert, EnergySlot, Forecast, Machine, Reading, ReplayRun
from kawatt.schemas import (
    AlertItem,
    AlertPage,
    DayTotal,
    Estimate,
    FactoryDay,
    ForecastItem,
    Forecasts,
    MachineDay,
    MachineNow,
    Point,
    Series,
    Stats,
    Summary,
    Today,
)

STOPPED_AFTER = timedelta(seconds=60)
DEFAULT_RANGE = timedelta(hours=48)
MAX_RANGE = timedelta(days=31)
STATUS_PRIORITY = ("offline", "off_hours", "high_usage")


class InvalidRequest(Exception):
    pass


class UnknownMachine(Exception):
    pass


def demo_run(session: Session) -> ReplayRun | None:
    return session.scalar(select(ReplayRun).where(ReplayRun.kind == "demo"))


def _total(kw_phase: float | None) -> float | None:
    return None if kw_phase is None else total_kw(kw_phase)


def _machine(session: Session, slug: str) -> Machine:
    # PostgreSQL refuses text with a NUL character, so no machine can have one.
    known = "\0" not in slug
    machine = session.scalar(select(Machine).where(Machine.slug == slug)) if known else None
    if machine is None:
        raise UnknownMachine(slug)
    return machine


def summary(session: Session, tariff: float | None) -> Summary:
    machines = session.scalars(select(Machine).order_by(Machine.id)).all()
    run = demo_run(session)
    result = Summary(
        state="waiting",
        factory_time=to_factory(run.clock) if run else None,
        last_ingest_at=run.last_ingest_at if run else None,
        today=Today(kwh=None, completeness=0.0),
        tomorrow=None,
        tariff_idr_per_kwh=tariff,
        open_alerts=0,
        machines=[
            MachineNow(slug=m.slug, name=m.name, status="offline", kw=None, usual_kw=None)
            for m in machines
        ],
    )
    if run is None:
        return result
    finished = (EnergySlot.run_id == run.id, EnergySlot.ts <= run.clock - SLOT)
    latest = {
        row.machine_id: row
        for row in session.scalars(
            select(EnergySlot)
            .where(*finished, EnergySlot.kwh.is_not(None))
            .ext(distinct_on(EnergySlot.machine_id))
            .order_by(EnergySlot.machine_id, EnergySlot.ts.desc())
        )
    }
    if latest:
        paused = run.last_ingest_at and datetime.now(UTC) - run.last_ingest_at > STOPPED_AFTER
        result.state = "stopped" if paused else "running"

    today = to_factory(run.clock).date()
    midnight = factory_day_bounds(today)[0]
    kwh, valid, simulated = session.execute(
        select(
            func.sum(EnergySlot.kwh),
            func.count(EnergySlot.kwh),
            func.bool_or(EnergySlot.scenario),
        ).where(*finished, EnergySlot.ts >= midnight)
    ).one()
    expected = (slot_start(run.clock) - midnight) // SLOT * len(machines)
    result.today = Today(
        kwh=kwh,
        completeness=valid / expected if expected else 0.0,
        scenario=bool(simulated),
    )

    forecast = session.scalar(
        select(Forecast).where(
            Forecast.machine_id.is_(None),
            Forecast.day == today + timedelta(days=1),
            Forecast.model_version == MODEL_VERSION,
        )
    )
    if forecast is not None:
        result.tomorrow = Estimate(kwh=forecast.kwh, low=forecast.low, high=forecast.high)

    alerts = session.execute(
        select(Alert.machine_id, Alert.kind, Alert.scenario).where(
            Alert.run_id == run.id, Alert.closed_at.is_(None)
        )
    ).all()
    result.open_alerts = len(alerts)
    current_slot = slot_start(run.clock) - SLOT
    result.machines = [
        _machine_now(machine, latest.get(machine.id), current_slot, alerts) for machine in machines
    ]
    return result


def _machine_now(machine, row, current_slot, alerts) -> MachineNow:
    kinds = {kind for machine_id, kind, _ in alerts if machine_id in (None, machine.id)}
    status = next((kind for kind in STATUS_PRIORITY if kind in kinds), None)
    if status is None:
        if row is None:
            status = "offline"
        else:
            running = is_running(row.avg_kw_phase, machine.on_threshold_kw)
            status = "normal" if running else "off"
    is_current = row is not None and row.ts == current_slot
    simulated_alert = any(simulated and mid == machine.id for mid, _, simulated in alerts)
    return MachineNow(
        slug=machine.slug,
        name=machine.name,
        status=status,
        kw=_total(row.avg_kw_phase) if is_current else None,
        usual_kw=_total(row.baseline_kw) if row else None,
        scenario=simulated_alert or (is_current and row.scenario),
    )


def factory_day(session: Session) -> FactoryDay:
    run = demo_run(session)
    if run is None:
        return FactoryDay(
            start=None, midnight=None, end=None, machines=[], simulated=[], expected_kw=None
        )
    now = slot_start(run.clock)
    start = now - timedelta(days=1)
    today = to_factory(run.clock).date()
    midnight, end = factory_day_bounds(today)

    # One row per machine keeps the traffic small: the overview asks every five seconds.
    slots = (
        func.generate_series(start, now - SLOT, SLOT)
        .table_valued("ts")
        .render_derived(name="slots")
    )
    history = select(ReplayRun.id).where(ReplayRun.kind == "history").scalar_subquery()
    own_run = or_(
        EnergySlot.run_id == run.id,
        and_(EnergySlot.run_id == history, EnergySlot.ts < run.start),
    )
    kw = cast(func.round(cast(EnergySlot.avg_kw_phase, Numeric), 3), Double)
    rows = session.execute(
        select(
            Machine.slug,
            Machine.name,
            func.sum(EnergySlot.kwh).filter(EnergySlot.ts >= midnight),
            func.array_agg(aggregate_order_by(kw, slots.c.ts)),
            func.array_agg(
                aggregate_order_by(func.coalesce(EnergySlot.scenario, False), slots.c.ts)
            ),
        )
        .select_from(Machine)
        .join(slots, true())
        .outerjoin(
            EnergySlot,
            and_(EnergySlot.machine_id == Machine.id, EnergySlot.ts == slots.c.ts, own_run),
        )
        .group_by(Machine.id)
        .order_by(Machine.id)
    ).all()
    # Hourly energy in kWh is the average power of that hour in kW.
    expected = session.scalar(
        select(Forecast.hourly_kwh).where(
            Forecast.machine_id.is_(None),
            Forecast.day == today,
            Forecast.model_version == MODEL_VERSION,
        )
    )
    return FactoryDay(
        start=to_factory(start),
        midnight=to_factory(midnight),
        end=to_factory(end),
        machines=[
            MachineDay(
                slug=slug,
                name=name,
                today_kwh=kwh,
                kw=[None if v is None else round(total_kw(v), 2) for v in power],
            )
            for slug, name, kwh, power, _ in rows
        ],
        simulated=[any(flags) for flags in zip(*(r[-1] for r in rows), strict=True)],
        expected_kw=[round(v, 1) for v in expected] if expected else None,
    )


def stats(session: Session) -> Stats:
    run = demo_run(session)
    if run is None:
        return Stats(replay_from=None, readings=0, slots=0, alerts=0)

    def count(model) -> int:
        return session.scalar(select(func.count()).where(model.run_id == run.id)) or 0

    return Stats(
        replay_from=to_factory(run.start),
        readings=count(Reading),
        slots=count(EnergySlot),
        alerts=count(Alert),
    )


def series(session: Session, slug: str, start: datetime | None, end: datetime | None) -> Series:
    machine = _machine(session, slug)
    empty = Series(slug=machine.slug, name=machine.name, points=[], daily=[])
    if start and end and end <= start:
        raise InvalidRequest("from must be before to")
    run = demo_run(session)
    if run is None:
        return empty
    now = slot_start(run.clock)
    end = min(end or now, now)
    start = start or end - DEFAULT_RANGE
    if end - start > MAX_RANGE:
        raise InvalidRequest("the range can cover at most 31 days")
    start = slot_start(start.astimezone(UTC))
    if start >= end:
        return empty

    # Daily totals describe whole days, so they can need slots from before the range.
    first_midnight = factory_day_bounds(to_factory(start).date())[0]
    last_day = to_factory(end - SLOT).date()
    until = min(factory_day_bounds(last_day)[1], now)
    rows = session.scalars(
        select(EnergySlot)
        .join(ReplayRun)
        .where(
            (ReplayRun.kind == "history") | (ReplayRun.id == run.id),
            EnergySlot.machine_id == machine.id,
            EnergySlot.ts >= first_midnight,
            EnergySlot.ts < until,
        )
        .order_by(EnergySlot.ts)
    )
    by_time = {row.ts: row for row in rows}
    points = []
    ts = start
    while ts < end:
        points.append(_point(ts, by_time.get(ts)))
        ts += SLOT
    daily = []
    day = to_factory(start).date()
    while day <= last_day:
        daily.append(_day_total(day, by_time, now))
        day += timedelta(days=1)
    return Series(slug=machine.slug, name=machine.name, points=points, daily=daily)


def _point(ts: datetime, row: EnergySlot | None) -> Point:
    if row is None:
        return Point(ts=ts, kw=None, usual_kw=None, upper_kw=None, scenario=False)
    return Point(
        ts=ts,
        kw=_total(row.avg_kw_phase),
        usual_kw=_total(row.baseline_kw),
        upper_kw=_total(row.upper_kw),
        scenario=row.scenario,
    )


def _day_total(day: date, by_time: dict[datetime, EnergySlot], now: datetime) -> DayTotal:
    start, end = factory_day_bounds(day)
    expected = (min(end, now) - start) // SLOT
    rows = [r for ts, r in by_time.items() if start <= ts < end and r.kwh is not None]
    known = [r.kwh for r in rows]
    return DayTotal(
        day=day,
        kwh=sum(known) if known else None,
        completeness=len(known) / expected if expected else 0.0,
        scenario=any(r.scenario for r in rows),
    )


def _encode_cursor(alert: Alert) -> str:
    text = f"{alert.opened_at.isoformat()}|{alert.id}"
    return base64.urlsafe_b64encode(text.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, int]:
    try:
        opened_at, alert_id = base64.urlsafe_b64decode(cursor).decode().split("|")
        parsed = datetime.fromisoformat(opened_at)
        if parsed.tzinfo is None:
            raise ValueError
        number = int(alert_id)
        if not 0 <= number < 2**31:  # what the id column holds
            raise ValueError
        return parsed, number
    except (ValueError, binascii.Error):
        raise InvalidRequest("invalid cursor") from None


def alerts(
    session: Session, slug: str | None, kind: str | None, cursor: str | None, limit: int
) -> AlertPage:
    query = select(Alert, Machine.slug).join(ReplayRun, Alert.run_id == ReplayRun.id)
    query = query.outerjoin(Machine, Alert.machine_id == Machine.id)
    query = query.where(ReplayRun.kind == "demo")
    if slug is not None:
        machine = _machine(session, slug)
        # An alert for all sensors concerns this machine too.
        query = query.where(or_(Alert.machine_id == machine.id, Alert.machine_id.is_(None)))
    if kind is not None:
        query = query.where(Alert.kind == kind)
    if cursor is not None:
        query = query.where(tuple_(Alert.opened_at, Alert.id) < _decode_cursor(cursor))
    query = query.order_by(Alert.opened_at.desc(), Alert.id.desc()).limit(limit + 1)
    rows = session.execute(query).all()
    page = rows[:limit]
    return AlertPage(
        items=[_alert_item(alert, machine_slug) for alert, machine_slug in page],
        next_cursor=_encode_cursor(page[-1][0]) if len(rows) > limit else None,
    )


def _format_kw(kw: float) -> str:
    return f"{kw:.0f}" if kw >= 10 else f"{kw:.1f}"


def _alert_item(alert: Alert, slug: str | None) -> AlertItem:
    kw, usual = _total(alert.value_kw), _total(alert.baseline_kw)
    if alert.kind == "high_usage" and kw is not None and usual:
        above = round((kw / usual - 1) * 100)
        reason = (
            f"{_format_kw(kw)} kW for 30 minutes, {above}% above the usual {_format_kw(usual)} kW."
        )
    elif alert.kind == "off_hours" and kw is not None:
        reason = f"Drew {_format_kw(kw)} kW while the factory was closed (17:00–21:00)."
    elif alert.kind == "offline":
        who = "any sensor" if alert.machine_id is None else "this sensor"
        reason = f"No readings from {who} for 30 minutes."
    else:
        reason = "The rule for this alert was met."
    return AlertItem(
        id=alert.id,
        kind=alert.kind,
        machine=slug,
        opened_at=alert.opened_at,
        closed_at=alert.closed_at,
        kw=kw,
        usual_kw=usual,
        scenario=alert.scenario,
        reason=reason,
    )


def forecasts(session: Session) -> Forecasts:
    run = demo_run(session)
    if run is None:
        return Forecasts(day=None, model_version=MODEL_VERSION, items=[])
    day = to_factory(run.clock).date() + timedelta(days=1)
    rows = session.execute(
        select(Forecast, Machine.slug)
        .outerjoin(Machine, Forecast.machine_id == Machine.id)
        .where(Forecast.day == day, Forecast.model_version == MODEL_VERSION)
        .order_by(Forecast.machine_id.nulls_first())
    )
    items = [ForecastItem(machine=slug, kwh=f.kwh, low=f.low, high=f.high) for f, slug in rows]
    return Forecasts(day=day, model_version=MODEL_VERSION, items=items)
