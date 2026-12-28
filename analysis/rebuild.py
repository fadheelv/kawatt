"""Rebuild every data file and every published number from the raw dataset."""

import argparse
import shutil
from pathlib import Path

import evaluate_alerts
import evaluate_forecast
from prepare import ROOT, prepare


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", type=Path, required=True)
    prepare(parser.parse_args().raw)
    evaluate_alerts.main()
    evaluate_forecast.main()
    for report in (ROOT / "analysis/reports").glob("*.json"):
        shutil.copy(report, ROOT / "web/src/reports")


if __name__ == "__main__":
    main()
