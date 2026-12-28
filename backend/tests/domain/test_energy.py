from datetime import UTC, datetime, timedelta

import pytest

from kawatt.domain.energy import SlotEnergy, compute_slot, slot_start, total_kw

T0 = datetime(2018, 3, 28, 12, 0, tzinfo=UTC)


def minutes(count: int, watts: float = 20_000.0) -> dict[datetime, float]:
    return {T0 + timedelta(minutes=i): watts for i in range(count)}


def test_slot_energy_applies_three_phases():
    s = compute_slot(minutes(15))
    assert (s.avg_kw_phase, s.kwh, s.minutes) == (20.0, 15.0, 15)


def test_ten_minutes_are_enough_and_energy_covers_the_whole_slot():
    assert compute_slot(minutes(10)) == SlotEnergy(20.0, 15.0, 10)


def test_slot_with_nine_minutes_is_missing_not_zero():
    assert compute_slot(minutes(9)) == SlotEnergy(None, None, 9)


def test_total_kw_is_three_times_one_phase():
    assert total_kw(20.0) == 60.0


@pytest.mark.parametrize("minute,expected", [(0, 0), (14, 0), (15, 15), (59, 45)])
def test_slot_start_floors_to_fifteen_minutes(minute, expected):
    ts = T0.replace(minute=minute, second=30)
    assert slot_start(ts) == T0.replace(minute=expected)


def test_slot_start_rejects_time_without_timezone():
    with pytest.raises(ValueError, match="timezone"):
        slot_start(datetime(2018, 3, 28, 12, 0))
