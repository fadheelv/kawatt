from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

import pytest

from kawatt.domain.energy import slot_start
from kawatt.domain.factory_time import factory_day_bounds, is_closed_window, to_factory


def factory(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=ZoneInfo("America/Sao_Paulo"))


def test_repeated_dst_hour_keeps_two_distinct_utc_slots():
    a = datetime(2018, 2, 18, 1, 30, tzinfo=UTC)
    b = datetime(2018, 2, 18, 2, 30, tzinfo=UTC)
    assert to_factory(a).hour == to_factory(b).hour == 23
    assert slot_start(a) != slot_start(b)


def test_day_with_dst_change_lasts_25_hours():
    start, end = factory_day_bounds(date(2018, 2, 17))
    assert start == datetime(2018, 2, 17, 2, 0, tzinfo=UTC)
    assert end == datetime(2018, 2, 18, 3, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    "local,closed",
    [
        ("2018-03-28 16:59", False),
        ("2018-03-28 17:00", True),
        ("2018-03-28 20:59", True),
        ("2018-03-28 21:00", False),
        ("2018-03-31 18:00", False),  # Saturday
    ],
)
def test_closed_window(local, closed):
    assert is_closed_window(factory(local).astimezone(UTC)) is closed
