"""Send recorded readings to the API, 15 factory minutes every 5 seconds, in a loop.

Time passes ten times faster while no machine runs, because there is nothing to see.

Each loop first catches up to SHOWN_FROM without pausing, so visitors arrive at an open alert.
"""

import logging
import os
import time
from collections.abc import Callable, Iterable
from dataclasses import asdict
from datetime import datetime

import httpx

from replayer.schedule import SHOWN_FROM, START, Batch, demo_batches, pause_after

MAX_RETRY_SECONDS = 60

log = logging.getLogger("replayer")


class RunReplaced(Exception):
    """Another run took over, so this one cannot continue."""


class RejectedError(Exception):
    """The API refused the request. Sending it again would not help."""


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
            sleep(pause_after(batch))
    log.info("run %s finished", run_id)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    # httpx logs every request at INFO level.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    headers = {"X-API-Key": os.environ["INGEST_API_KEY"]}
    with httpx.Client(base_url=os.environ["API_URL"], headers=headers, timeout=30) as client:
        while True:
            try:
                replay(client, START, demo_batches())
            except RunReplaced:
                # During a deploy the old replayer overlaps with the new one. Waiting gives
                # the host time to stop it, instead of the two replacing each other's runs.
                log.warning("the run was replaced, starting a new one in a minute")
                time.sleep(60)


if __name__ == "__main__":
    main()
