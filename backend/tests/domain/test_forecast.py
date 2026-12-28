from datetime import UTC, date, datetime, timedelta

import pytest

from kawatt.domain.factory_time import factory_day_bounds, to_factory
from kawatt.domain.forecast import HourEnergy, forecast_day, hourly_energy, hourly_forecast

FIRST = date(2017, 11, 6)  # Monday, away from daylight saving changes


def hours(days: int, kwh=lambda ts: 2.0) -> list[HourEnergy]:
    start, _ = factory_day_bounds(FIRST)
    stamps = [start + timedelta(hours=h) for h in range(days * 24)]
    return [HourEnergy(ts, kwh(ts)) for ts in stamps]


def day_after(days: int) -> date:
    return FIRST + timedelta(days=days)


def test_flat_history_forecasts_24_times_hourly_value():
    f = forecast_day(hours(28), day_after(28))
    assert (f.day, f.kwh, f.low, f.high) == (day_after(28), 48.0, 48.0, 48.0)


def test_future_data_does_not_change_forecast():
    past = hours(28)
    _, end_of_history = factory_day_bounds(day_after(27))
    future = [HourEnergy(end_of_history + timedelta(hours=h), 1000.0) for h in range(48)]
    assert forecast_day(past + future, day_after(28)) == forecast_day(past, day_after(28))


def test_sunday_uses_sunday_pattern():
    history = hours(28, lambda ts: 0.0 if to_factory(ts).weekday() == 6 else 2.0)
    assert forecast_day(history, day_after(34)).kwh == 0.0  # Sunday
    assert forecast_day(history, day_after(28)).kwh == 48.0  # Monday


def test_fewer_than_14_days_returns_none():
    assert forecast_day(hours(13), day_after(13)) is None
    assert forecast_day(hours(14), day_after(14)) is not None


def test_few_errors_gives_no_range():
    f = forecast_day(hours(23), day_after(23))  # days 15 to 23 give nine errors
    assert (f.low, f.high) == (None, None)
    assert forecast_day(hours(24), day_after(24)).low is not None


def test_low_is_never_negative():
    history = hours(40, lambda ts: 9.0 if to_factory(ts).toordinal() % 5 == 0 else 0.0)
    f = forecast_day(history, day_after(40))
    assert f.low == 0.0 and f.high > f.kwh


def test_unknown_hour_of_day_returns_none():
    history = [h for h in hours(28) if to_factory(h.ts).hour != 3]
    assert forecast_day(history, day_after(28)) is None


def test_hour_needs_three_valid_slots():
    t = datetime(2018, 3, 1, 12, tzinfo=UTC)
    slots = [(t + timedelta(minutes=15 * i), 1.0) for i in range(3)]
    later = [(t + timedelta(hours=1, minutes=15 * i), 1.0) for i in range(2)]
    assert hourly_energy(slots + later) == [HourEnergy(t, pytest.approx(4.0))]


def test_range_always_contains_the_estimate():
    # Use grows every week, so every past error is positive.
    history = hours(42, lambda ts: float((to_factory(ts).date() - FIRST).days // 7 + 1))
    f = forecast_day(history, day_after(42))
    assert f.low <= f.kwh <= f.high


def test_hourly_forecast_adds_up_to_the_day():
    history = hours(28, lambda ts: float(to_factory(ts).hour))
    hourly = hourly_forecast(history, day_after(28))
    assert hourly == [float(h) for h in range(24)]
    assert forecast_day(history, day_after(28)).kwh == sum(hourly)
