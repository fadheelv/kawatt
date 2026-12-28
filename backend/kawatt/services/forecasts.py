"""Store the daily forecast for each machine and for the whole factory."""

from collections import defaultdict
from datetime import date, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from kawatt.domain.factory_time import factory_day_bounds
from kawatt.domain.forecast import MODEL_VERSION, HourEnergy, forecast_day, hourly_energy
from kawatt.models import EnergySlot, Forecast, Machine, ReplayRun


def refresh_forecasts(session: Session, run: ReplayRun, day: date) -> None:
    history = _hourly_history(session, run, before=factory_day_bounds(day)[0])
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
                )
            )
    session.flush()


def _hourly_history(
    session: Session, run: ReplayRun, before: datetime
) -> dict[int | None, list[HourEnergy]]:
    """Measured hourly energy by machine. None is the factory: hours known for every machine."""
    rows = session.execute(
        select(EnergySlot.machine_id, EnergySlot.ts, EnergySlot.kwh)
        .join(ReplayRun)
        .where(
            (ReplayRun.kind == "history") | (ReplayRun.id == run.id),
            EnergySlot.ts < before,
            EnergySlot.kwh.is_not(None),
            EnergySlot.scenario.is_(False),
        )
    )
    slots: dict[int, list[tuple[datetime, float]]] = defaultdict(list)
    for machine_id, ts, kwh in rows:
        slots[machine_id].append((ts, kwh))
    hours: dict[int | None, list[HourEnergy]] = {
        machine_id: hourly_energy(values) for machine_id, values in slots.items()
    }
    machine_ids = session.scalars(select(Machine.id)).all()
    known = [{h.ts: h.kwh for h in hours.get(machine_id, [])} for machine_id in machine_ids]
    shared = set.intersection(*(set(k) for k in known)) if known else set()
    hours[None] = [HourEnergy(ts, sum(k[ts] for k in known)) for ts in sorted(shared)]
    return hours
