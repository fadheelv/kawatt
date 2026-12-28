import pandas as pd
import pytest

from prepare import clean_seconds, parse_times, to_minutes

T0 = pd.Timestamp("2018-03-28 12:00:00", tz="UTC")


def seconds(values: list[float], start: pd.Timestamp = T0) -> pd.DataFrame:
    ts = pd.date_range(start, periods=len(values), freq="s")
    return pd.DataFrame({"ts": ts, "power_w": values})


def test_duplicate_seconds_keep_first():
    df = pd.DataFrame({"ts": [T0, T0], "power_w": [10.0, 99.0]})
    cleaned, counts = clean_seconds(df, max_w=1000)
    assert cleaned.power_w.tolist() == [10.0]
    assert counts["duplicates"] == 1


def test_small_negative_becomes_zero():
    cleaned, counts = clean_seconds(seconds([-20.0, -50.0]), max_w=1000)
    assert cleaned.power_w.tolist() == [0.0, 0.0]
    assert counts["negative_to_zero"] == 2


def test_spike_and_large_negative_are_dropped_and_counted():
    cleaned, counts = clean_seconds(seconds([500.0, 1000.1, -50.1]), max_w=1000)
    assert cleaned.power_w.tolist() == [500.0]
    assert (counts["above_limit"], counts["below_limit"]) == (1, 1)


def test_minute_with_29_seconds_is_absent():
    df = pd.concat([seconds([100.0] * 29), seconds([200.0] * 30, T0 + pd.Timedelta("1min"))])
    out = to_minutes(df)
    assert out.ts.tolist() == [T0 + pd.Timedelta("1min")]
    assert out.power_w.tolist() == [200.0]


def test_offsets_minus02_and_minus03_convert_to_utc():
    raw = pd.Series(["2018-02-17 23:30:00-02", "2018-02-17 23:30:00-03"])
    assert parse_times(raw).tolist() == [
        pd.Timestamp("2018-02-18 01:30:00", tz="UTC"),
        pd.Timestamp("2018-02-18 02:30:00", tz="UTC"),
    ]


def test_unknown_offset_is_rejected():
    with pytest.raises(ValueError, match="offset"):
        parse_times(pd.Series(["2018-02-17 23:30:00+0530"]))
