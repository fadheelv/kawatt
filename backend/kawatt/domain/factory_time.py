"""Factory-local time. Everything is stored in UTC and converted here."""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

FACTORY_TZ = ZoneInfo("America/Sao_Paulo")
CLOSED_FROM_HOUR = 17
CLOSED_UNTIL_HOUR = 21


def to_factory(ts: datetime) -> datetime:
    if ts.tzinfo is None:
        raise ValueError("ts must have a timezone")
    return ts.astimezone(FACTORY_TZ)


def factory_day_bounds(day: date) -> tuple[datetime, datetime]:
    """UTC start and exclusive end of a factory day, which can last 23 to 25 hours."""
    start = datetime.combine(day, time(), FACTORY_TZ)
    end = datetime.combine(day + timedelta(days=1), time(), FACTORY_TZ)
    return start.astimezone(UTC), end.astimezone(UTC)


def is_closed_window(ts: datetime) -> bool:
    """Weekday hours when electricity costs more and the factory stops."""
    local = to_factory(ts)
    return local.weekday() < 5 and CLOSED_FROM_HOUR <= local.hour < CLOSED_UNTIL_HOUR
