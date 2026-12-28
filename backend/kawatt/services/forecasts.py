"""Store the daily forecast for each machine and for the whole factory."""

from datetime import date, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from kawatt.domain.factory_time import factory_day_bounds
from kawatt.domain.forecast import (
    MIN_SLOTS_PER_HOUR,
    MODEL_VERSION,
    SLOTS_PER_HOUR,
    HourEnergy,
    forecast_day,
)
from kawatt.models import EnergySlot, Forecast, Machine, ReplayRun


def refresh_forecasts(session: Session, run: ReplayRun, day: date) -> None:
    history = hourly_history(session, run, before=factory_day_bounds(day)[0])
    session.execute(
        delete(Forecast).where(Forecast.day == day, Forecast.model_version == MODEL_VERSION)
    )
    for machine_id, hours in history.items():
        result = forecast_day(hours, day)
        if result is not None:
            session.add(
                Forecast(
                    machine_id=machine_id,
                    day=day,
                    model_version=MODEL_VERSION,
                    kwh=result.kwh,
                    low=result.low,
                    high=result.high,
                    hourly_kwh=list(result.hourly),
                )
            )
    session.flush()


def hourly_history(
    session: Session, run: ReplayRun, before: datetime
) -> dict[int | None, list[HourEnergy]]:
    """Measured hourly energy by machine. None is the factory: hours known for every machine."""
    # Grouped in the database, by the rule of hourly_energy(), to move a quarter of the rows.
    hour = func.date_trunc("hour", EnergySlot.ts).label("hour")
    rows = session.execute(
        select(EnergySlot.machine_id, hour, func.avg(EnergySlot.kwh) * SLOTS_PER_HOUR)
        .join(ReplayRun)
        .where(
            (ReplayRun.kind == "history") | (ReplayRun.id == run.id),
            EnergySlot.ts < before,
            EnergySlot.kwh.is_not(None),
            EnergySlot.scenario.is_(False),
        )
        .group_by(EnergySlot.machine_id, hour)
        .having(func.count() >= MIN_SLOTS_PER_HOUR)
        .order_by(hour)
    )
    hours: dict[int | None, list[HourEnergy]] = {}
    for machine_id, ts, kwh in rows:
        hours.setdefault(machine_id, []).append(HourEnergy(ts, kwh))
    machine_ids = session.scalars(select(Machine.id)).all()
    known = [{h.ts: h.kwh for h in hours.get(machine_id, [])} for machine_id in machine_ids]
    shared = set.intersection(*(set(k) for k in known)) if known else set()
    hours[None] = [HourEnergy(ts, sum(k[ts] for k in known)) for ts in sorted(shared)]
    return hours
