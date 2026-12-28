"""Compare three forecasts on days they have not seen. Every forecast uses earlier days only."""

import json
import os
from concurrent.futures import ProcessPoolExecutor
from datetime import date

import numpy as np
import pandas as pd
from kawatt.domain.factory_time import to_factory
from kawatt.domain.forecast import (
    MIN_KNOWN_HOURS,
    MODEL_VERSION,
    HourEnergy,
    forecast_day,
    hourly_energy,
    hourly_forecast,
)
from sklearn.ensemble import HistGradientBoostingRegressor

from prepare import ROOT, write_json

TEST_DAYS = 24
BLOCK_DAYS = 8
WORKERS = 3
METHODS = ("same_as_yesterday", "weekday_hour_mean", "gradient_boosting")
FEATURES = ["lag24", "lag48", "lag168", "hour", "weekday"]


def table(history: list[HourEnergy]) -> pd.DataFrame:
    df = pd.DataFrame({"ts": [h.ts for h in history], "kwh": [h.kwh for h in history]})
    known = df.set_index("ts").kwh
    for lag in (24, 48, 168):
        df[f"lag{lag}"] = known.reindex(df.ts - pd.Timedelta(hours=lag)).to_numpy()
    local = [to_factory(ts) for ts in df.ts]
    df["day"] = [t.date() for t in local]
    df["hour"] = [t.hour for t in local]
    df["weekday"] = [t.weekday() for t in local]
    return df


def predict_day(df: pd.DataFrame, history: list[HourEnergy], day: date) -> pd.DataFrame | None:
    rows = df[df.day == day].copy()
    train = df[(df.day < day) & df.kwh.notna()]
    hourly = hourly_forecast(history, day)
    if rows.empty or hourly is None:
        return None
    model = HistGradientBoostingRegressor(max_iter=150, learning_rate=0.06, random_state=0)
    model.fit(train[FEATURES], train.kwh)
    rows["same_as_yesterday"] = rows.lag24
    rows["weekday_hour_mean"] = [hourly[h] for h in rows.hour]
    rows["gradient_boosting"] = np.clip(model.predict(rows[FEATURES]), 0, None)
    return rows


def weighted_error(rows: pd.DataFrame, method: str) -> float | None:
    actual = rows.kwh.sum()
    return round((rows.kwh - rows[method]).abs().sum() / actual, 4) if actual > 0 else None


def evaluate(name: str, history: list[HourEnergy]) -> tuple[str, dict]:
    df = table(history)
    days = sorted(df.day.unique())[-TEST_DAYS:]
    parts, inside, ranged = [], 0, 0
    for day in days:
        rows = predict_day(df, history, day)
        if rows is None:
            continue
        parts.append(rows)
        result = forecast_day(history, day)
        if result.low is not None and len(rows) >= MIN_KNOWN_HOURS:
            # Compare on the hours that were recorded, as the range was built the same way.
            error = rows.kwh.sum() - rows.weekday_hour_mean.sum()
            ranged += 1
            inside += result.low - result.kwh <= error <= result.high - result.kwh
    same_hours = pd.concat(parts).dropna(subset=list(METHODS))
    counts = same_hours.groupby("day").kwh.transform("size")
    full = same_hours[counts >= MIN_KNOWN_HOURS].groupby("day")[["kwh", *METHODS]].sum()
    blocks = [days[i : i + BLOCK_DAYS] for i in range(0, len(days), BLOCK_DAYS)]
    return name, {
        "test_days": [days[0].isoformat(), days[-1].isoformat()],
        "compared_hours": len(same_hours),
        "hourly_error": {m: weighted_error(same_hours, m) for m in METHODS},
        "hourly_error_by_block": [
            {m: weighted_error(same_hours[same_hours.day.isin(block)], m) for m in METHODS}
            for block in blocks
        ],
        "daily_error_days": len(full),
        "daily_error": {m: weighted_error(full, m) for m in METHODS},
        "range_target": 0.8,
        "range_days": ranged,
        "range_contained_actual": round(inside / ranged, 3) if ranged else None,
    }


def main() -> None:
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    data = pd.read_csv(ROOT / "analysis/out/slots.csv.gz", parse_dates=["ts"])
    data = data.dropna(subset=["kwh"])
    series = {
        slug: hourly_energy(zip(g.ts.dt.to_pydatetime(), g.kwh, strict=True))
        for slug, g in data.groupby("machine")
    }
    # The factory total exists only for hours when all six machines were recorded.
    hours = pd.concat(
        pd.Series({h.ts: h.kwh for h in history}, name=slug) for slug, history in series.items()
    )
    totals = hours.groupby(level=0).agg(["sum", "size"])
    totals = totals[totals["size"] == len(series)]["sum"]
    series["factory"] = [HourEnergy(ts.to_pydatetime(), kwh) for ts, kwh in totals.items()]
    with ProcessPoolExecutor(WORKERS) as pool:
        report = dict(pool.map(evaluate, series.keys(), series.values()))
    write_json(
        {"model_version": MODEL_VERSION, "series": report}, ROOT / "analysis/reports/forecast.json"
    )
    for name, r in report.items():
        print(
            name,
            r["compared_hours"],
            json.dumps(r["hourly_error"]),
            r["daily_error_days"],
            json.dumps(r["daily_error"]),
            r["range_contained_actual"],
            r["range_days"],
        )


if __name__ == "__main__":
    main()
