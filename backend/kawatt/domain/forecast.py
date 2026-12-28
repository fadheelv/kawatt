"""Daily energy forecast from the usual pattern of each weekday and hour."""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime

from kawatt.domain.factory_time import to_factory

MODEL_VERSION = "weekday-hour-mean-1"
MIN_DAYS = 14
MIN_SAMPLES = 3
MIN_ERRORS = 10
MIN_KNOWN_HOURS = 22
MIN_SLOTS_PER_HOUR = 3
SLOTS_PER_HOUR = 4


@dataclass(frozen=True)
class HourEnergy:
    ts: datetime
    kwh: float


@dataclass(frozen=True)
class DayForecast:
    day: date
    kwh: float
    low: float | None
    high: float | None
    hourly: tuple[float, ...] = ()


def hourly_energy(slots: Iterable[tuple[datetime, float]]) -> list[HourEnergy]:
    """Hourly kWh from valid slots. Hours with fewer than three valid slots are left out."""
    by_hour: dict[datetime, list[float]] = defaultdict(list)
    for ts, kwh in slots:
        by_hour[ts.replace(minute=0, second=0, microsecond=0)].append(kwh)
    return [
        HourEnergy(ts, sum(values) / len(values) * SLOTS_PER_HOUR)
        for ts, values in sorted(by_hour.items())
        if len(values) >= MIN_SLOTS_PER_HOUR
    ]


class _Pattern:
    """Running averages, from the most specific key to the least specific one."""

    def __init__(self) -> None:
        self._sums: dict[tuple, list[float]] = defaultdict(lambda: [0.0, 0])

    @staticmethod
    def _keys(weekday: int, hour: int) -> list[tuple]:
        return [("weekday", weekday, hour), ("weekend", weekday >= 5, hour), ("hour", hour)]

    def add(self, weekday: int, hour: int, kwh: float) -> None:
        for key in self._keys(weekday, hour):
            entry = self._sums[key]
            entry[0] += kwh
            entry[1] += 1

    def hour(self, weekday: int, hour: int) -> float | None:
        for key in self._keys(weekday, hour):
            total, count = self._sums.get(key, (0.0, 0))
            if count >= MIN_SAMPLES:
                return total / count
        return None


def _percentile(values: Sequence[float], share: float) -> float:
    ordered = sorted(values)
    position = share * (len(ordered) - 1)
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def _learn(history: Sequence[HourEnergy], day: date) -> tuple[list[float], list[float]] | None:
    """Usual kWh for each hour of the day, and the errors past forecasts would have made."""
    by_day: dict[date, list[tuple[int, float]]] = defaultdict(list)
    for item in history:
        local = to_factory(item.ts)
        if local.date() < day:
            by_day[local.date()].append((local.hour, item.kwh))
    if len(by_day) < MIN_DAYS:
        return None

    pattern = _Pattern()
    errors = []
    for days_seen, past_day in enumerate(sorted(by_day)):
        known = by_day[past_day]
        weekday = past_day.weekday()
        if days_seen >= MIN_DAYS and len(known) >= MIN_KNOWN_HOURS:
            expected = [pattern.hour(weekday, hour) for hour, _ in known]
            if None not in expected:
                errors.append(sum(kwh for _, kwh in known) - sum(expected))
        for hour, kwh in known:
            pattern.add(weekday, hour, kwh)

    hourly = [pattern.hour(day.weekday(), hour) for hour in range(24)]
    return None if None in hourly else (hourly, errors)


def hourly_forecast(history: Sequence[HourEnergy], day: date) -> list[float] | None:
    learned = _learn(history, day)
    return learned and learned[0]


def forecast_day(history: Sequence[HourEnergy], day: date) -> DayForecast | None:
    learned = _learn(history, day)
    if learned is None:
        return None
    hourly, errors = learned
    total = sum(hourly)
    if len(errors) < MIN_ERRORS:
        return DayForecast(day, total, None, None, tuple(hourly))
    low = max(0.0, total + min(0.0, _percentile(errors, 0.1)))
    high = total + max(0.0, _percentile(errors, 0.9))
    return DayForecast(day, total, low, high, tuple(hourly))
