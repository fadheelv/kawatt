"""Turn the raw IMDELD files into the small files Kawatt needs.

Usage: uv run python prepare.py --raw <folder with the appliance CSV files>
"""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pandas as pd
import pyarrow.csv as pacsv
from kawatt.domain.energy import compute_slot

ROOT = Path(__file__).resolve().parent.parent
FACTORY_TZ = "America/Sao_Paulo"
DEMO_START = pd.Timestamp("2018-03-26", tz=FACTORY_TZ).tz_convert("UTC")
DEMO_END = pd.Timestamp("2018-04-04", tz=FACTORY_TZ).tz_convert("UTC")
MIN_WATTS = -50
MIN_SECONDS = 30
WORKERS = 3

# file, slug, name, kind, high-usage rule. The milling machines have under three weeks of data.
MACHINES = [
    ("pelletizer-I", "pelletizer-1", "Pelletizer 1", "pelletizer", True),
    ("pelletizer-II", "pelletizer-2", "Pelletizer 2", "pelletizer", True),
    ("exhaustfan-I", "exhaust-fan-1", "Exhaust Fan 1", "exhaust-fan", True),
    ("exhaustfan-II", "exhaust-fan-2", "Exhaust Fan 2", "exhaust-fan", True),
    ("doublepolecontactor-I", "contactor-1", "Double-pole Contactor 1", "contactor", False),
    ("doublepolecontactor-II", "contactor-2", "Double-pole Contactor 2", "contactor", False),
]


def parse_times(raw: pd.Series) -> pd.Series:
    offsets = raw.str[19:]
    if not offsets.isin(["-02", "-03"]).all():
        raise ValueError("unexpected UTC offset in timestamps")
    local = pd.to_datetime(raw.str[:19], format="%Y-%m-%d %H:%M:%S")
    hours = offsets.map({"-02": 2, "-03": 3}).astype("int64")
    return (local + pd.to_timedelta(hours, unit="h")).dt.tz_localize("UTC")


def clean_seconds(df: pd.DataFrame, max_w: float) -> tuple[pd.DataFrame, dict[str, int]]:
    unique = df.drop_duplicates("ts", keep="first")
    above, below = unique.power_w > max_w, unique.power_w < MIN_WATTS
    kept = unique[~above & ~below]
    counts = {
        "duplicates": len(df) - len(unique),
        "above_limit": int(above.sum()),
        "below_limit": int(below.sum()),
        "negative_to_zero": int((kept.power_w < 0).sum()),
    }
    return kept.assign(power_w=kept.power_w.clip(lower=0)), counts


def to_minutes(df: pd.DataFrame) -> pd.DataFrame:
    grouped = df.groupby(df.ts.dt.floor("min")).power_w.agg(["mean", "size"])
    full = grouped[grouped["size"] >= MIN_SECONDS]["mean"].round(2)
    return full.rename("power_w").rename_axis("ts").reset_index()


def to_slots(minutes: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for ts, group in minutes.groupby(minutes.ts.dt.floor("15min")):
        slot = compute_slot(dict(zip(group.ts, group.power_w, strict=True)))
        rows.append((ts, slot.avg_kw_phase, slot.kwh, slot.minutes))
    return pd.DataFrame(rows, columns=["ts", "avg_kw_phase", "kwh", "minutes"])


def process(path: Path, slug: str) -> tuple[str, pd.DataFrame, pd.DataFrame, dict]:
    options = pacsv.ConvertOptions(
        include_columns=["timestamp", "active_power"],
        column_types={"timestamp": "string", "active_power": "double"},
    )
    raw = pacsv.read_csv(path, convert_options=options).to_pandas()
    df = pd.DataFrame({"ts": parse_times(raw.timestamp), "power_w": raw.active_power})
    limit = 1.5 * df.power_w[df.ts < DEMO_START].quantile(0.99)
    cleaned, counts = clean_seconds(df, limit)
    minutes = to_minutes(cleaned)
    slots = to_slots(minutes)
    span = (df.ts.max() - df.ts.min()).total_seconds() + 1
    quality = {
        "rows": len(df),
        **counts,
        "limit_w": round(limit, 1),
        "first": df.ts.min().isoformat(),
        "last": df.ts.max().isoformat(),
        "coverage_of_seconds": round((len(df) - counts["duplicates"]) / span, 4),
        "days_with_data": int(slots.ts.dt.tz_convert(FACTORY_TZ).dt.date.nunique()),
        "valid_slots": int(slots.kwh.notna().sum()),
    }
    minutes.insert(0, "machine", slug)
    slots.insert(0, "machine", slug)
    return slug, minutes, slots, quality


def write_csv(df: pd.DataFrame, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    out = df.assign(ts=df.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ"))
    # mtime=0 keeps the file identical when it is generated again.
    out.to_csv(path, index=False, float_format="%.6g", compression={"method": "gzip", "mtime": 0})


def write_json(data: object, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", type=Path, required=True)
    prepare(parser.parse_args().raw)


def prepare(raw: Path) -> None:
    with ProcessPoolExecutor(WORKERS) as pool:
        jobs = [pool.submit(process, raw / f"{m[0]}.csv", m[1]) for m in MACHINES]
        results = {slug: rest for slug, *rest in (job.result() for job in jobs)}

    machines = []
    for _, slug, name, kind, high_usage in MACHINES:
        slots = results[slug][1]
        past = slots.avg_kw_phase[slots.ts < DEMO_START]
        machines.append(
            {
                "slug": slug,
                "name": name,
                "kind": kind,
                "on_threshold_kw": round(0.1 * past.quantile(0.95), 4),
                "high_usage_enabled": high_usage,
            }
        )
    minutes = pd.concat(r[0] for r in results.values())
    slots = pd.concat(r[1] for r in results.values())
    demo = minutes[(minutes.ts >= DEMO_START) & (minutes.ts < DEMO_END)]
    write_json(machines, ROOT / "backend/data/machines.json")
    write_csv(slots[slots.ts < DEMO_START], ROOT / "backend/data/history_slots.csv.gz")
    demo = demo.sort_values(["ts", "machine"])
    write_csv(demo, ROOT / "replayer/replayer/data/demo_minutes.csv.gz")
    write_csv(slots, ROOT / "analysis/out/slots.csv.gz")
    write_json({s: r[2] for s, r in results.items()}, ROOT / "analysis/reports/data_quality.json")


if __name__ == "__main__":
    main()
