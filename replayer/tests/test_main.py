import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from replayer.main import (
    SHOWN_FROM,
    Batch,
    RejectedError,
    RunReplaced,
    batches,
    load_readings,
    replay,
)
from replayer.scenarios import Reading, apply_scenarios

T0 = datetime(2018, 3, 28, 12, tzinfo=UTC)
STEP = timedelta(minutes=15)


def readings(*minutes: int) -> list[Reading]:
    return [Reading("pelletizer-1", T0 + timedelta(minutes=m), 1000.0) for m in minutes]


class Api:
    """Answers POST /runs with 201 and every /ingest with the next scripted answer."""

    def __init__(self, *answers):
        self.answers, self.bodies, self.waits = list(answers), [], []

    def __call__(self, request):
        if request.url.path == "/runs":
            return httpx.Response(201, json={"run_id": 7})
        self.bodies.append(json.loads(request.content))
        answer = self.answers.pop(0) if self.answers else 200
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(answer, json={})

    def replay(self, items):
        client = httpx.Client(transport=httpx.MockTransport(self), base_url="http://api.test")
        replay(client, T0, items, self.waits.append)


def test_gap_produces_empty_batches():
    result = list(batches(readings(0, 14, 45), T0, T0 + STEP * 4))
    assert [len(b.readings) for b in result] == [2, 0, 0, 1]
    assert [b.clock for b in result] == [T0 + STEP * i for i in (1, 2, 3, 4)]


def test_readings_outside_the_replay_are_skipped():
    result = list(batches(readings(-1, 0, 15), T0, T0 + STEP))
    assert [[r.ts for r in b.readings] for b in result] == [[T0]]


def test_sends_run_clock_and_flag():
    api = Api()
    api.replay([Batch(T0 + STEP, readings(0))])
    assert api.bodies == [
        {
            "run_id": 7,
            "clock": "2018-03-28T12:15:00+00:00",
            "readings": [
                {
                    "machine": "pelletizer-1",
                    "ts": "2018-03-28T12:00:00+00:00",
                    "power_w": 1000.0,
                    "scenario": False,
                }
            ],
        }
    ]
    assert api.waits == [5]


def test_retry_sends_identical_batch():
    api = Api(503, httpx.ConnectError("down"), 200)
    api.replay([Batch(T0 + STEP, readings(0, 1))])
    assert len(api.bodies) == 3
    assert api.bodies[0] == api.bodies[1] == api.bodies[2]
    assert api.waits == [1, 2, 5]


def test_delay_stops_growing_at_60_seconds():
    api = Api(*[500] * 9)
    api.replay([Batch(T0 + STEP, readings(0))])
    assert api.waits == [1, 2, 4, 8, 16, 32, 60, 60, 60, 5]


def test_409_starts_new_run():
    with pytest.raises(RunReplaced):
        Api(409).replay([Batch(T0 + STEP, [])])


@pytest.mark.parametrize("status", [401, 422])
def test_401_and_422_stop(status):
    api = Api(status)
    with pytest.raises(RejectedError, match=str(status)):
        api.replay([Batch(T0 + STEP, [])])
    assert len(api.bodies) == 1


def test_recorded_data_is_in_time_order_with_six_machines():
    rows = list(load_readings())
    times = [r.ts for r in rows]
    assert times == sorted(times)
    assert len({r.machine for r in rows}) == 6


def test_catches_up_to_the_first_alert_without_waiting():
    api = Api()
    shown = SHOWN_FROM
    api.replay([Batch(shown + STEP * i, readings(0)) for i in (-1, 0, 1)])
    assert len(api.bodies) == 3
    assert api.waits == [5, 5]


def test_first_view_comes_after_the_first_simulated_alert_opened():
    simulated = [r.ts for r in apply_scenarios(load_readings()) if r.scenario]
    # Two slots of 15 minutes open the alert.
    assert min(simulated) + STEP * 2 <= SHOWN_FROM < max(simulated)


def test_time_passes_faster_while_no_machine_runs():
    off = [Reading("pelletizer-1", T0, 20.0), Reading("exhaust-fan-1", T0, 0.0)]
    one_runs = [*off, Reading("exhaust-fan-2", T0, 5500.0)]
    api = Api()
    api.replay([Batch(T0, off), Batch(T0, []), Batch(T0, one_runs)])
    assert len(api.bodies) == 3
    assert api.waits == [0.5, 0.5, 5]


def test_the_simulated_run_during_closed_hours_is_shown_at_normal_speed():
    evening = datetime(2018, 3, 28, 21, tzinfo=UTC)  # 18:00 at the factory
    rows = apply_scenarios(load_readings())
    api = Api()
    api.replay(batches(rows, evening, evening + timedelta(hours=1)))
    assert api.waits == [5, 5, 5, 5]
