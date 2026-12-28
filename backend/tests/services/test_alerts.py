from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import insert, select

from kawatt.models import Alert, EnergySlot, Machine, ReplayRun

SLOT = timedelta(minutes=15)
MORNING = datetime(2018, 3, 28, 12, tzinfo=UTC)  # Wednesday 09:00 at the factory
CLOSING = datetime(2018, 3, 28, 20, tzinfo=UTC)  # Wednesday 17:00
SATURDAY = datetime(2018, 3, 31, 20, tzinfo=UTC)  # Saturday 17:00


class Factory:
    """Sends slots to the API. Machines run at 10 kW unless told otherwise."""

    def __init__(self, client, session, machines, batch):
        self.client, self.session, self.batch = client, session, batch
        self.ids = {slug: m.id for slug, m in machines.items()}
        self.slugs = {v: k for k, v in self.ids.items()}

    def begin(self, start, history_slots=200):
        history = ReplayRun(kind="history", start=start - SLOT * history_slots, clock=start)
        self.session.add(history)
        self.session.flush()
        rows = [
            {
                "run_id": history.id,
                "machine_id": machine_id,
                "ts": start - SLOT * (i + 1),
                "avg_kw_phase": 10.0,
                "kwh": 7.5,
                "minutes": 15,
            }
            for i in range(history_slots)
            for machine_id in self.ids.values()
        ]
        if rows:
            self.session.execute(insert(EnergySlot), rows)
        self.session.commit()
        self.run = self.client.post("/runs", json={"start": start.isoformat()}).json()["run_id"]
        self.now = start
        return self

    def send(self, slots=1, missing=(), scenario=False, **kw):
        """One request per slot. pelletizer_1=12 means 12 kW; missing sends nothing."""
        for _ in range(slots):
            body = self.batch(self.run, start=self.now)
            sent = []
            for reading in body["readings"]:
                slug = reading["machine"]
                if missing == "all" or slug in missing:
                    continue
                key = slug.replace("-", "_")
                reading["power_w"] = kw.get(key, 10.0) * 1000
                reading["scenario"] = scenario and key in kw
                sent.append(reading)
            self.last_body = {**body, "readings": sent}
            assert self.client.post("/ingest", json=self.last_body).status_code == 200
            self.now += SLOT
        return self

    def alerts(self):
        rows = self.session.scalars(select(Alert).order_by(Alert.id)).all()
        return [(a.kind, self.slugs.get(a.machine_id), a.opened_at, a.closed_at) for a in rows]

    def slot(self, slug, ts):
        self.session.expire_all()
        return self.session.get(EnergySlot, (self.run, self.ids[slug], ts))


@pytest.fixture
def factory(client, session, machines, batch):
    return Factory(client, session, machines, batch)


def test_high_usage_opens_on_second_high_slot(factory):
    factory.begin(MORNING).send(pelletizer_1=12)
    assert factory.alerts() == []
    factory.send(pelletizer_1=12)
    assert factory.alerts() == [("high_usage", "pelletizer-1", MORNING + SLOT * 2, None)]


def test_high_usage_stores_power_and_usual_power(factory, session):
    factory.begin(MORNING).send(2, pelletizer_1=12)
    alert = session.scalar(select(Alert))
    assert (alert.value_kw, alert.baseline_kw, alert.scenario) == (12.0, 10.0, False)
    slot = factory.slot("pelletizer-1", MORNING)
    assert (slot.baseline_kw, slot.upper_kw, slot.is_high) == (10.0, 11.5, True)


def test_high_usage_closes_after_two_normal_slots(factory):
    factory.begin(MORNING).send(2, pelletizer_1=12).send(1)
    assert factory.alerts()[0][3] is None
    factory.send(1)
    assert factory.alerts()[0][3] == MORNING + SLOT * 4


def test_missing_slot_neither_opens_nor_closes_high_usage(factory):
    factory.begin(MORNING).send(pelletizer_1=12).send(missing=["pelletizer-1"])
    factory.send(pelletizer_1=12)
    assert factory.alerts() == []
    factory.send(pelletizer_1=12)
    assert len(factory.alerts()) == 1
    factory.send(1).send(missing=["pelletizer-1"]).send(1)
    assert factory.alerts()[0][3] is None


def test_high_slots_do_not_raise_the_usual_power(factory):
    factory.begin(MORNING, history_slots=96).send(20, pelletizer_1=20)
    slot = factory.slot("pelletizer-1", MORNING + SLOT * 19)
    assert (slot.baseline_kw, slot.upper_kw, slot.excluded) == (10.0, 11.5, True)


def test_long_high_usage_stops_being_excluded_after_3_days(factory):
    factory.begin(MORNING).send(2, pelletizer_1=12)
    opened = MORNING + SLOT * 2
    factory.send(int(timedelta(days=3) / SLOT), pelletizer_1=12)
    last_excluded = factory.slot("pelletizer-1", opened + timedelta(days=3) - SLOT * 2)
    first_counted = factory.slot("pelletizer-1", opened + timedelta(days=3) - SLOT)
    assert last_excluded.excluded and last_excluded.is_high
    assert first_counted.is_high and not first_counted.excluded


def test_contactor_never_gets_high_usage(factory):
    factory.begin(MORNING).send(4, contactor_1=30)
    assert factory.alerts() == []
    slot = factory.slot("contactor-1", MORNING)
    assert (slot.baseline_kw, slot.upper_kw, slot.is_high) == (10.0, None, False)


def test_too_little_history_gives_no_high_usage(factory):
    factory.begin(MORNING, history_slots=0).send(4, pelletizer_1=50)
    assert factory.alerts() == []


OFF = dict(
    pelletizer_1=0,
    pelletizer_2=0,
    exhaust_fan_1=0,
    exhaust_fan_2=0,
    contactor_1=0,
    contactor_2=0,
)


def test_off_hours_opens_on_running_slot_and_closes_when_off(factory):
    factory.begin(CLOSING).send(**{**OFF, "contactor_1": 10})
    assert factory.alerts() == [("off_hours", "contactor-1", CLOSING + SLOT, None)]
    factory.send(**OFF)
    assert factory.alerts()[0][3] == CLOSING + SLOT * 2


def test_off_hours_closes_when_window_ends(factory):
    factory.begin(CLOSING + timedelta(hours=3, minutes=45)).send(2, **{**OFF, "contactor_1": 10})
    end_of_window = CLOSING + timedelta(hours=4)
    assert factory.alerts() == [("off_hours", "contactor-1", end_of_window, end_of_window)]


def test_saturday_evening_opens_nothing(factory):
    factory.begin(SATURDAY).send(3)
    assert factory.alerts() == []


def test_offline_opens_after_30_minutes_and_closes_when_data_returns(factory):
    factory.begin(MORNING).send(1).send(2, missing=["contactor-2"])
    assert factory.alerts() == [("offline", "contactor-2", MORNING + SLOT * 3, None)]
    factory.send(1)
    assert factory.alerts()[0][3] == MORNING + SLOT * 4


def test_sensor_that_never_sent_is_offline_30_minutes_after_start(factory):
    factory.begin(MORNING).send(1, missing=["contactor-2"])
    assert factory.alerts() == []
    factory.send(1, missing=["contactor-2"])
    assert factory.alerts() == [("offline", "contactor-2", MORNING + SLOT * 2, None)]


def test_all_sensors_offline_is_one_alert(factory):
    factory.begin(MORNING).send(1).send(4, missing="all")
    assert factory.alerts() == [("offline", None, MORNING + SLOT * 3, None)]
    factory.send(1)
    assert factory.alerts() == [("offline", None, MORNING + SLOT * 3, MORNING + SLOT * 6)]


def test_all_offline_replaces_single_alerts_and_back(factory):
    factory.begin(MORNING).send(1).send(2, missing=["contactor-2"]).send(2, missing="all")
    five = MORNING + SLOT * 5
    assert factory.alerts() == [
        ("offline", "contactor-2", MORNING + SLOT * 3, five),
        ("offline", None, five, None),
    ]
    factory.send(1, missing=["contactor-2"])
    assert factory.alerts()[1:] == [
        ("offline", None, five, five + SLOT),
        ("offline", "contactor-2", five + SLOT, None),
    ]


def test_repeated_batch_opens_no_second_alert(factory, client):
    factory.begin(MORNING).send(2, pelletizer_1=12)
    before = factory.alerts()
    assert client.post("/ingest", json=factory.last_body).status_code == 200
    assert factory.alerts() == before


def test_late_data_fixes_energy_but_not_past_alerts(factory, client):
    factory.begin(MORNING).send(1, missing=["pelletizer-1"], pelletizer_1=12)
    late = factory.batch(factory.run, start=MORNING, watts=12_000.0, slugs=["pelletizer-1"])
    factory.send(1, pelletizer_1=12)
    assert client.post("/ingest", json=late).status_code == 200
    assert factory.slot("pelletizer-1", MORNING).kwh == 9.0
    assert factory.alerts() == []


def test_one_batch_that_covers_an_hour_evaluates_every_slot(factory, client):
    factory.begin(MORNING)
    body = factory.batch(factory.run, minutes=60, watts=12_000.0, slugs=["pelletizer-1"])
    assert client.post("/ingest", json=body).status_code == 200
    high = [a for a in factory.alerts() if a[0] == "high_usage"]
    assert high == [("high_usage", "pelletizer-1", MORNING + SLOT * 2, None)]


def test_alert_from_simulated_slot_is_labelled(factory, session):
    factory.begin(MORNING).send(2, scenario=True, pelletizer_1=13)
    assert session.scalar(select(Alert.scenario)) is True


def test_machine_without_open_alerts_is_untouched_by_others(factory, session):
    factory.begin(MORNING).send(2, pelletizer_1=12)
    named = session.execute(select(Machine.slug).join(Alert, Alert.machine_id == Machine.id))
    assert named.scalars().all() == ["pelletizer-1"]
