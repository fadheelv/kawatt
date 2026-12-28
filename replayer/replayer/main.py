"""Send recorded readings to the API, 15 factory minutes every 5 seconds, in a loop.

Time passes ten times faster while no machine runs, because there is nothing to see.

Each loop first catches up to SHOWN_FROM without pausing, so visitors arrive at an open alert.
"""

import csv
import gzip
import logging
import os
import time
from collections.abc import Callable, Iterable, Iterator
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from pathlib import Path

import httpx

from replayer.scenarios import FACTORY_TZ, Reading, apply_scenarios

DATA = Path(__file__).resolve().parent.parent / "data" / "demo_minutes.csv.gz"
# The recording for 26 March begins at 09:11 and the last one ends on 3 April at 18:48.
START = datetime(2018, 3, 26, 9, tzinfo=FACTORY_TZ)
END = datetime(2018, 4, 3, 19, tzinfo=FACTORY_TZ)
SHOWN_FROM = datetime(2018, 3, 27, 14, tzinfo=FACTORY_TZ)
STEP = timedelta(minutes=15)
PAUSE_SECONDS = 5
IDLE_PAUSE_SECONDS = 0.5
# One phase. Any limit from 50 to 400 W finds the same idle batches in the recording.
RUNNING_W = 200
MAX_RETRY_SECONDS = 60

log = logging.getLogger("replayer")


class RunReplaced(Exception):
    """Another run took over, so this one cannot continue."""


class RejectedError(Exception):
    """The API refused the request. Sending it again would not help."""


@dataclass(frozen=True)
class Batch:
    clock: datetime
    readings: list[Reading]


def load_readings(path: Path = DATA) -> Iterator[Reading]:
    with gzip.open(path, "rt", newline="") as file:
        for row in csv.DictReader(file):
            ts = datetime.fromisoformat(row["ts"])
            yield Reading(row["machine"], ts, float(row["power_w"]))


def batches(rows: Iterable[Reading], start: datetime, end: datetime) -> Iterator[Batch]:
    """One batch per 15 minutes, including empty ones, so that time also passes in gaps."""
    clock, waiting = start + STEP, []
    for row in rows:
        if row.ts < start:
            continue
        if row.ts >= end:
            break
        while row.ts >= clock:
            yield Batch(clock, waiting)
            clock, waiting = clock + STEP, []
        waiting.append(row)
    while clock <= end:
        yield Batch(clock, waiting)
        clock, waiting = clock + STEP, []


def _post(client: httpx.Client, path: str, body: dict, sleep: Callable[[float], None]) -> dict:
    delay = 1
    while True:
        try:
            response = client.post(path, json=body)
            if response.status_code == 409:
                raise RunReplaced
            if response.is_client_error:
                raise RejectedError(f"{path} answered {response.status_code}: {response.text}")
            if response.is_success:
                return response.json()
            problem = f"status {response.status_code}"
        except httpx.TransportError as error:
            problem = type(error).__name__
        log.warning("%s failed (%s), trying again in %s s", path, problem, delay)
        sleep(delay)
        delay = min(delay * 2, MAX_RETRY_SECONDS)


def replay(
    client: httpx.Client,
    start: datetime,
    items: Iterable[Batch],
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    run_id = _post(client, "/runs", {"start": start.isoformat()}, sleep)["run_id"]
    log.info("run %s started", run_id)
    for batch in items:
        readings = [{**asdict(r), "ts": r.ts.isoformat()} for r in batch.readings]
        body = {"run_id": run_id, "clock": batch.clock.isoformat(), "readings": readings}
        _post(client, "/ingest", body, sleep)
        if batch.clock >= SHOWN_FROM:
            running = any(r.power_w >= RUNNING_W for r in batch.readings)
            sleep(PAUSE_SECONDS if running else IDLE_PAUSE_SECONDS)
    log.info("run %s finished", run_id)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    # httpx logs every request at INFO level.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    headers = {"X-API-Key": os.environ["INGEST_API_KEY"]}
    with httpx.Client(base_url=os.environ["API_URL"], headers=headers, timeout=30) as client:
        while True:
            try:
                replay(client, START, batches(apply_scenarios(load_readings()), START, END))
            except RunReplaced:
                # During a deploy the old replayer overlaps with the new one. Waiting gives
                # the host time to stop it, instead of the two replacing each other's runs.
                log.warning("the run was replaced, starting a new one in a minute")
                time.sleep(60)


if __name__ == "__main__":
    main()
