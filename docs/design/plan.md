# Kawatt Implementation Plan

**Goal:** A public, no-login web app that replays real factory power data through an ingestion API, shows energy use per machine, raises alerts, and forecasts tomorrow's kWh.

**Architecture:** A replayer posts one-minute readings to a FastAPI service, which stores them in PostgreSQL, builds 15-minute slots, and evaluates alert rules in the same transaction. Rules and forecasts are pure functions shared by the API and the offline analysis. A read-only React app polls the API every 5 seconds.

**Tech Stack:** Python 3.12 (managed by `uv`), FastAPI, SQLAlchemy 2, Alembic, psycopg 3, PostgreSQL 16, pytest; pandas and scikit-learn in `analysis/` only; React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query, Recharts, Vitest, Playwright; Docker Compose, GitHub Actions.

**Spec:** `docs/design/design.md`

## Global Constraints

- The repository root is the folder that contains `docs/`. Folders: `backend/`, `replayer/`, `web/`, `analysis/`.
- UI, README, code and API messages are in English. The spec is in Indonesian.
- No code is copied from the Kerry v1 project.
- Store timestamps in UTC. Factory-local time is `America/Sao_Paulo`.
- Slot = 15 minutes; valid only with at least 10 distinct minutes of data.
- `kWh = average single-phase kW × 3 × 0.25`. The factor 3 exists only in `kawatt/domain/energy.py`.
- Missing data is `null` in the API and a gap in charts, never `0`.
- Injected data is always labelled `Simulated scenario`.
- Banner on every page: `Public data from a factory in Brazil, replayed. Not live.`
- Attribution on the About page and in the README: IMDELD, DOI `10.21227/cg5v-dk02`, Creative Commons Attribution.
- Raw CSV files, API keys and database URLs are never committed.
- Do not describe the forecast as accurate AI. Published numbers come from `analysis/` output.

## Review Focus

1. A visitor opens the page in the first seconds of a new run: show `Waiting for data`, not zeros or an error. (Task 8, Task 10)
2. A visitor's browser is in Jakarta: every time shown is factory time and says so. (Task 10)
3. Two replayers run at once: the replaced run's batches get `409` and cannot alter the active run. (Task 6)
4. A machine draws almost constant power, so normal variation is zero: only the 15% rule applies and nothing crashes. (Task 3)
5. The local hour repeated when daylight saving ended on 18 Feb 2018: both hours are kept because keys are UTC. (Task 1, Task 2)

## Shared Names

| Slug | Display name | High-usage rule |
|---|---|---|
| `pelletizer-1`, `pelletizer-2` | Pelletizer 1, 2 | on |
| `exhaust-fan-1`, `exhaust-fan-2` | Exhaust Fan 1, 2 | on |
| `contactor-1`, `contactor-2` | Double-pole Contactor 1, 2 | off |

Alert kinds: `high_usage`, `off_hours`, `offline`. Machine statuses, highest priority first: `offline`, `off_hours`, `high_usage`, `off`, `normal`.

---

### Task 1: Energy and factory-time rules

**Files:**
- Create: `.gitignore`, `backend/pyproject.toml`, `backend/kawatt/__init__.py`, `backend/kawatt/domain/energy.py`, `backend/kawatt/domain/factory_time.py`
- Test: `backend/tests/domain/test_energy.py`, `backend/tests/domain/test_factory_time.py`

**Interfaces:**
- Produces in `energy.py`: `slot_start(ts: datetime) -> datetime`; `@dataclass(frozen=True) SlotEnergy(avg_kw_phase: float | None, kwh: float | None, minutes: int)`; `compute_slot(watts_by_minute: Mapping[datetime, float]) -> SlotEnergy`; `total_kw(kw_phase: float) -> float`
- Produces in `factory_time.py`: `to_factory(ts: datetime) -> datetime`; `factory_day_bounds(day: date) -> tuple[datetime, datetime]` (UTC, end exclusive); `is_closed_window(ts: datetime) -> bool`

- [ ] **Step 1:** `uv` and Python 3.12 are not installed on this Mac. After the user agrees, install `uv` with `brew install uv`; it downloads Python 3.12 itself. Run `git init`, then add `.gitignore` covering `.env*` (except `.env.example`), `analysis/raw/`, `analysis/out/`, `node_modules/`, `.venv/`. Create the `uv` project with `pytest` and `ruff`.
- [ ] **Step 2: Write failing tests**

```python
def test_slot_energy_applies_three_phases():
    s = compute_slot({T0 + timedelta(minutes=i): 20_000.0 for i in range(15)})
    assert (s.avg_kw_phase, s.kwh, s.minutes) == (20.0, 15.0, 15)

def test_slot_with_nine_minutes_is_missing_not_zero():
    s = compute_slot({T0 + timedelta(minutes=i): 20_000.0 for i in range(9)})
    assert s == SlotEnergy(None, None, 9)

def test_repeated_dst_hour_keeps_two_distinct_utc_slots():
    a, b = datetime(2018, 2, 18, 1, 30, tzinfo=UTC), datetime(2018, 2, 18, 2, 30, tzinfo=UTC)
    assert to_factory(a).hour == to_factory(b).hour == 23
    assert slot_start(a) != slot_start(b)

@pytest.mark.parametrize("local,closed", [
    ("2018-03-28 16:59", False), ("2018-03-28 17:00", True),
    ("2018-03-28 20:59", True), ("2018-03-28 21:00", False),
    ("2018-03-31 18:00", False),   # Saturday
])
def test_closed_window(local, closed):
    assert is_closed_window(factory(local)) is closed
```

Also assert that `slot_start` raises `ValueError` for a datetime without a timezone.

- [ ] **Step 3:** Run `cd backend && uv run pytest tests/domain -v`. Expected: FAIL on import.
- [ ] **Step 4:** Implement both modules using `zoneinfo`.
- [ ] **Step 5:** Run the same command. Expected: PASS.
- [ ] **Step 6:** Commit: `add energy and factory time rules`.

### Task 2: Repeatable data preparation

**Files:**
- Create: `analysis/pyproject.toml` (depends on `../backend`), `analysis/prepare.py`, `analysis/README.md`
- Create by running: `backend/data/machines.json`, `backend/data/history_slots.csv.gz`, `replayer/data/demo_minutes.csv.gz`, `analysis/out/slots.csv.gz`, `analysis/reports/data_quality.json`
- Test: `analysis/tests/test_prepare.py`

**Interfaces:**
- Consumes: `compute_slot`, `slot_start`
- Produces: `clean_seconds(df: DataFrame, max_w: float) -> tuple[DataFrame, dict[str, int]]`; `to_minutes(df: DataFrame) -> DataFrame`
- CSV columns, UTC times: demo minutes `machine,ts,power_w`; slots `machine,ts,avg_kw_phase,kwh,minutes`
- `machines.json`: `slug,name,kind,on_threshold_kw,high_usage_enabled`

Rules: drop repeated timestamps, keeping the first. Drop values below -50 W or above 1.5 × that machine's 99th percentile, with the percentile computed only from data before 26 Mar 2018. Set values from -50 to 0 W to 0. A minute needs at least 30 seconds of data. `on_threshold_kw` is 10% of the pre-26-March 95th percentile. History ends before 26 Mar 2018 factory time; the demo covers 26 Mar to 3 Apr.

- [ ] **Step 1: Write failing tests** with small in-memory frames: `test_duplicate_seconds_keep_first`, `test_small_negative_becomes_zero` (-20 → 0), `test_spike_and_large_negative_are_dropped_and_counted` (counts equal 1 each), `test_minute_with_29_seconds_is_absent`, `test_offsets_minus02_and_minus03_convert_to_utc`.
- [ ] **Step 2:** Run `cd analysis && uv run pytest -v`. Expected: FAIL.
- [ ] **Step 3:** Implement. CLI: `uv run python prepare.py --raw <folder>`. Process machines in separate processes, at most three at a time, reading only `timestamp` and `active_power`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Run the CLI on the extracted dataset. Expected: six machines, no milling machines; `data_quality.json` lists rows, duplicates, dropped values and coverage per machine; no demo readings between 2 Apr 00:45 and 06:45 factory time, give or take one slot.
- [ ] **Step 6:** Commit code, reports and the two small data folders: `add repeatable data preparation`.

### Task 3: Alert rules and their evaluation

**Files:**
- Create: `backend/kawatt/domain/rules.py`, `analysis/evaluate_alerts.py`
- Create by running: `analysis/reports/alerts.json`
- Test: `backend/tests/domain/test_rules.py`

**Interfaces:**
- Produces: `@dataclass(frozen=True) Baseline(median: float, upper: float)`; `baseline(previous_running_kw: Sequence[float]) -> Baseline | None`; `is_high(kw: float, b: Baseline | None) -> bool`; `is_running(kw: float, on_threshold_kw: float) -> bool`
- Constants: `WINDOW_SLOTS = 480`, `MIN_SLOTS = 96`, `RATIO = 1.15`, `MAD_FACTOR = 3`, `OFFLINE_AFTER = timedelta(minutes=30)`, `EXCLUDE_FOR = timedelta(days=3)`

`upper = max(median × 1.15, median + 3 × 1.4826 × MAD)`, where MAD is the median absolute deviation over the same window. A slot is high when `kw > upper`.

- [ ] **Step 1: Write failing tests**

```python
def test_no_baseline_before_96_slots():
    assert baseline([10.0] * 95) is None and is_high(99.0, None) is False

def test_constant_power_uses_only_the_ratio():
    b = baseline([10.0] * 96)
    assert b == Baseline(median=10.0, upper=11.5)
    assert not is_high(11.5, b) and is_high(11.51, b)

def test_only_last_480_slots_count():
    assert baseline([100.0] * 50 + [10.0] * 480).median == 10.0

def test_noisy_machine_needs_more_than_15_percent():
    assert baseline([8.0, 12.0] * 48).upper > 11.5
```

- [ ] **Step 2:** Run `uv run pytest tests/domain/test_rules.py -v`. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Implement `evaluate_alerts.py`. For each machine, inject +20%, +30% and +50% for eight consecutive running slots at 200 fixed-seed positions. Report detection rate (two consecutive high slots inside the window) and natural events. Report 26 Mar – 3 Apr separately from earlier data, and record how many distinct start positions were available.
- [ ] **Step 4:** Run it. Expected: `alerts.json` has all six machines and both periods. If either pelletizer or fan detects less than 80% at +30% in the later period, stop and show the numbers to the user before changing any threshold.
- [ ] **Step 5:** Commit: `add alert rules and evaluation`.

### Task 4: Forecast and backtest

**Files:**
- Create: `backend/kawatt/domain/forecast.py`, `analysis/evaluate_forecast.py`
- Create by running: `analysis/reports/forecast.json`
- Test: `backend/tests/domain/test_forecast.py`

**Interfaces:**
- Produces: `@dataclass(frozen=True) HourEnergy(ts: datetime, kwh: float)`; `@dataclass(frozen=True) DayForecast(day: date, kwh: float, low: float | None, high: float | None)`; `forecast_day(history: Sequence[HourEnergy], day: date) -> DayForecast | None`; `MODEL_VERSION = "weekday-hour-mean-1"`

An hour's kWh is its average valid slot × 4 and needs at least 3 valid slots. The forecast sums 24 averages keyed by factory weekday and hour. A key with fewer than 3 samples falls back to weekday/weekend and hour, then to hour. Return `None` with fewer than 14 days that have data. The range adds the 10th and 90th percentiles of past daily errors, each from a forecast using only earlier days and measured only on days with at least 22 known hours. With fewer than 10 errors, `low` and `high` are `None`. Clamp `low` at 0.

- [ ] **Step 1: Write failing tests:** `test_flat_history_forecasts_24_times_hourly_value` (2 kWh/h → 48), `test_future_data_does_not_change_forecast` (append 1000 kWh/h on and after `day`; result is equal), `test_sunday_uses_sunday_pattern`, `test_fewer_than_14_days_returns_none`, `test_few_errors_gives_no_range`, `test_low_is_never_negative`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Implement `evaluate_forecast.py`: compare same-as-yesterday, this model, and gradient boosting on identical hours in the last 24 days that have data, in three blocks of 8, training only on earlier data. Report hourly weighted absolute percentage error, daily error, and how often the range contained the actual day.
- [ ] **Step 4:** Run it. Expected: `forecast.json` contains all three methods for each machine and the whole factory. Record the results as they are, including any case where gradient boosting wins or range coverage misses 80%.
- [ ] **Step 5:** Commit: `add daily forecast and backtest`.

### Task 5: Database and history

**Files:**
- Create: `docker-compose.yml` (service `db`), `backend/kawatt/config.py`, `backend/kawatt/db.py`, `backend/kawatt/models.py`, `backend/alembic/`, `backend/kawatt/seed.py`, `.env.example`
- Test: `backend/tests/conftest.py`, `backend/tests/test_seed.py`

**Interfaces:**
- Produces: `Settings(database_url, ingest_api_key, web_origin, tariff_idr_per_kwh: float | None)`; `get_session()`; `seed(session: Session, data_dir: Path) -> None`
- Tables:
  - `machines(id, slug UNIQUE, name, kind, on_threshold_kw, high_usage_enabled)`
  - `replay_runs(id, kind 'history'|'demo', status 'active'|'retired', clock, started_at, last_ingest_at)`; at most one active demo and one history run, each enforced by a partial unique index
  - `readings(run_id, machine_id, ts, power_w, scenario)`; primary key is the first three
  - `energy_slots(run_id, machine_id, ts, avg_kw_phase NULL, kwh NULL, minutes, baseline_kw NULL, upper_kw NULL, is_high, excluded, scenario)`; primary key is the first three
  - `alerts(id, run_id, machine_id NULL, kind, opened_at, closed_at NULL, value_kw NULL, baseline_kw NULL, scenario)`; one open alert per run, machine and kind, with a null machine meaning all sensors
  - `forecasts(machine_id NULL, day, model_version, kwh, low NULL, high NULL)`; one per machine, day and version, with a null machine meaning the whole factory
- Every `*_kw` column holds single-phase kW. Every timestamp has a timezone. Children of a run are deleted with it.

- [ ] **Step 1:** Make `conftest.py` use `TEST_DATABASE_URL`, refuse a database whose name does not end in `_test`, run migrations once, and roll back after each test.
- [ ] **Step 2: Write failing tests:** `test_seed_twice_gives_same_counts`, `test_second_active_demo_run_is_rejected`, `test_second_open_all_sensors_alert_is_rejected` (null machine).
- [ ] **Step 3:** Run `docker compose up -d db && uv run pytest tests/test_seed.py -v`. Expected: FAIL. Implement models, migration and seed. Run again. Expected: PASS.
- [ ] **Step 4:** Commit: `add database schema and history seed`.

### Task 6: Runs and ingestion

**Files:**
- Create: `backend/kawatt/main.py`, `backend/kawatt/auth.py`, `backend/kawatt/api/ingest.py`, `backend/kawatt/services/ingest.py`
- Test: `backend/tests/api/test_ingest.py`

**Interfaces:**
- Produces: `POST /runs {start: datetime} -> 201 {run_id}`, which retires and deletes the previous demo run in one transaction
- Produces: `POST /ingest {run_id, clock, readings: [{machine, ts, power_w, scenario}]} -> {inserted, duplicates, clock}`
- Produces: `ingest_batch(session: Session, batch: IngestBatch) -> IngestResult`, with `IngestResult(inserted: int, duplicates: int, clock: datetime, closed_slots: list[datetime])`
- Both routes need the header `X-API-Key`.

`clock` is the factory time the replayer has reached. A batch may have no readings, which is how time advances through a gap. In one transaction: lock the run row, insert readings with conflicts ignored, recompute touched slots, move the clock forward only, and return slots that ended between the old and new clock. The first value received for a minute wins.

- [ ] **Step 1: Write failing tests**

```python
def test_same_batch_twice_changes_nothing(client, run):
    first = post_batch(client, run, minutes=15); before = slot_rows()
    again = post_batch(client, run, minutes=15)
    assert again.json()["inserted"] == 0 and again.json()["duplicates"] == 90
    assert slot_rows() == before

def test_one_bad_row_rejects_whole_batch(client, run):
    r = post_batch(client, run, minutes=15, replace_last={"machine": "unknown"})
    assert r.status_code == 422 and count_readings() == 0
```

Also: `test_late_minutes_complete_a_missing_slot` (9 minutes, then 6 → valid kWh), `test_empty_batch_advances_clock`, `test_old_clock_does_not_move_back`, `test_retired_run_gets_409`, `test_missing_or_wrong_key_gets_401`, `test_rejects_naive_time_nan_reading_after_clock_and_more_than_500_rows` (each 422), `test_two_concurrent_identical_batches_store_90_rows`.

- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement, comparing keys with `hmac.compare_digest`. Run again. Expected: PASS.
- [ ] **Step 3:** Commit: `add idempotent ingestion`.

### Task 7: Alerts and forecasts during ingestion

**Files:**
- Create: `backend/kawatt/services/alerts.py`, `backend/kawatt/services/forecasts.py`
- Modify: `backend/kawatt/services/ingest.py` (call both inside the same transaction)
- Test: `backend/tests/services/test_alerts.py`, `backend/tests/services/test_forecasts.py`

**Interfaces:**
- Consumes: `closed_slots`, `baseline`, `is_high`, `is_running`, `forecast_day`
- Produces: `evaluate_slot(session: Session, run: ReplayRun, slot: datetime) -> None`; `refresh_forecasts(session: Session, run: ReplayRun, day: date) -> None`

Decisions:
- Baselines read running, non-excluded slots from the history run plus the active run.
- `high_usage` opens on the second of two adjacent high slots and closes after two adjacent valid slots that are not high. A missing slot neither opens nor closes it.
- High slots get `excluded = true` until their alert has been open for 3 days.
- `off_hours` opens on a running slot in the closed window. It closes when the machine is off or the window ends.
- `offline` opens when a machine's last reading in this run, or the run start, is at least 30 minutes behind the clock. If all six are offline, close the individual alerts and open one with a null machine.
- Late data corrects energy but does not open or close past alerts.
- An alert is a simulated scenario if the slot that opened it is.
- Forecast for tomorrow is computed on the first batch of a run and whenever the clock passes factory midnight.

- [ ] **Step 1: Write failing alert tests:** one test for each decision above, plus `test_contactor_never_gets_high_usage`, `test_saturday_evening_opens_nothing`, `test_repeated_batch_opens_no_second_alert`, `test_all_sensors_offline_is_one_alert`, `test_long_high_usage_stops_being_excluded_after_3_days`.
- [ ] **Step 2: Write failing forecast tests:** `test_first_batch_creates_seven_forecasts` (six machines and the factory), `test_midnight_creates_next_day`, `test_restarted_run_overwrites_not_duplicates`.
- [ ] **Step 3:** Run the tests. Expected: FAIL. Implement. Run the full backend suite. Expected: PASS.
- [ ] **Step 4:** Commit: `evaluate alerts and forecasts on ingestion`.

### Task 8: Read API

**Files:**
- Create: `backend/kawatt/api/read.py`, `backend/kawatt/schemas.py`
- Test: `backend/tests/api/test_read.py`

**Interfaces (all power values are three-phase totals):**
- `GET /summary -> {state: 'waiting'|'running'|'stopped', factory_time, last_ingest_at, today: {kwh, completeness}, tomorrow: {kwh, low, high} | null, tariff_idr_per_kwh | null, open_alerts, machines: [{slug, name, status, kw | null, usual_kw | null}]}`
- `GET /machines/{slug}/series?from&to -> {points: [{ts, kw | null, usual_kw | null, upper_kw | null, scenario}], daily: [{day, kwh, completeness}]}`; defaults to the last 48 factory hours, maximum 31 days
- `GET /alerts?machine&kind&cursor&limit -> {items: [{id, kind, machine | null, opened_at, closed_at, kw, usual_kw, scenario, reason}], next_cursor}`; newest first, `limit` at most 100
- `GET /forecasts -> {day, model_version, items: [{machine | null, kwh, low, high}]}`
- `GET /health -> 200 {api, database, last_ingest_at}`, or `503` if the database is down

`state` is `waiting` when the run has no completed slot, and `stopped` when the last ingestion is more than 60 real seconds old. Completeness is valid slots divided by slots elapsed today.

- [ ] **Step 1: Write failing tests:** `test_new_run_is_waiting_with_null_values`, `test_stopped_after_60_seconds`, `test_missing_slots_are_null_points` (every 15 minutes is present), `test_status_priority`, `test_power_is_three_phase_total` (20 kW stored → 60), `test_range_over_31_days_or_reversed_is_422`, `test_unknown_machine_is_404`, `test_alert_pages_do_not_repeat_when_new_alert_arrives`, `test_only_configured_origin_allowed`, `test_health_503_without_database`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement with a fixed number of queries per route. Run again. Expected: PASS.
- [ ] **Step 3:** Commit: `add read API`.

### Task 9: Replayer and full local stack

**Files:**
- Create: `replayer/pyproject.toml`, `replayer/replayer/scenarios.py`, `replayer/replayer/main.py`, `replayer/Dockerfile`, `backend/Dockerfile`
- Modify: `docker-compose.yml` (add `api`, which migrates and seeds at start, and `replayer`)
- Test: `replayer/tests/test_scenarios.py`, `replayer/tests/test_main.py`, `backend/tests/test_demo_end_to_end.py`

**Interfaces:**
- Produces: `apply_scenarios(rows: Iterable[Reading]) -> Iterator[Reading]`; `batches(rows, start, end) -> Iterator[Batch]`; `run(client, batches, sleep) -> None`

Scenarios in factory time: `pelletizer-1` × 1.3 on 27 Mar 13:00–15:00; `exhaust-fan-2` set to 5,500 W on 28 Mar 18:00–19:00. Each batch covers 15 factory minutes and is sent every 5 seconds. Network errors and 5xx retry after 1, 2, 4… up to 60 seconds with the same batch. A `409` or the end of the data starts a new run. A `401` or `422` stops with an error.

- [ ] **Step 1: Write failing tests:** `test_only_scheduled_rows_are_changed_and_flagged`, `test_gap_produces_empty_batches`, `test_retry_sends_identical_batch`, `test_delay_stops_growing_at_60_seconds`, `test_409_starts_new_run`, `test_401_stops`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3: Write the end-to-end test** that sends the whole demo with no delay and asserts: a simulated `high_usage` alert for Pelletizer 1; a simulated `off_hours` alert for Exhaust Fan 2; one all-sensors `offline` alert on 2 April; no `off_hours` alert on Saturday 31 March; the same final kWh when every batch is sent twice. Mark it `slow` and run it in its own CI job.
- [ ] **Step 4:** Run it. Expected: PASS. If a scenario does not raise its alert, show the user the slot values before changing the rule or the scenario.
- [ ] **Step 5:** Run `docker compose up --build` and request `/summary`. Expected: `state` becomes `running`.
- [ ] **Step 6:** Commit: `add replayer and local stack`.

### Task 10: Web overview

**Files:**
- Create: `web/` (Vite React TypeScript), `web/src/lib/api.ts`, `web/src/lib/format.ts`, `web/src/components/{AppShell,DemoBanner,StatusBadge,StateNotice}.tsx`, `web/src/pages/Overview.tsx`
- Test: `web/src/lib/format.test.ts`, `web/src/pages/Overview.test.tsx`

**Interfaces:**
- Consumes: Task 8 responses; base URL from `VITE_API_URL`
- Produces: `useSummary()`, `useSeries(slug, range)`, `useAlerts(filters)`, `useForecasts()`; `formatFactoryTime(iso: string): string`; `formatKwh(v: number | null): string`, where null is `–`

Before writing UI, use the frontend-design skill. The page must read as a compact operations screen, work at 375 px width, and never use color alone to show status.

Copy: `Waiting for data`; `Demo paused. Last data: {time}`; `Can't reach the server. Retrying…`; `{n}% of today's data received`; statuses `Normal`, `Off`, `High usage`, `Running during closed hours`, `No sensor data`; label `Estimated 3-phase total`.

- [ ] **Step 1: Write failing tests:** `test formats factory time the same with TZ=Asia/Jakarta` (`2018-03-28T17:15:00Z` → `Wed 28 Mar, 14:15`), `null power renders – and not 0`, `waiting state shows no totals`, `stopped state shows last data time`, `API failure keeps last values and shows retry notice`, `forecast without range shows one number marked as estimate`, `cost is hidden without a tariff`.
- [ ] **Step 2:** Run `cd web && npm test -- --run`. Expected: FAIL. Implement with 5-second polling that pauses in hidden tabs. Run again. Expected: PASS.
- [ ] **Step 3:** Open it against the local stack at 1280 px and 375 px. Expected: no horizontal scrolling and no console errors.
- [ ] **Step 4:** Commit: `add overview page`.

### Task 11: Machine, alerts and about pages

**Files:**
- Create: `web/src/pages/{Machine,Alerts,About}.tsx`, `web/src/components/PowerChart.tsx`, `web/public/reports/` (copied from `analysis/reports/` by `npm run sync-reports`)
- Test: matching `*.test.tsx` files, `web/e2e/demo.spec.ts`

**Interfaces:**
- Consumes: Task 10 hooks and formatters; report JSON from Tasks 2–4

Decisions: chart lines break at null values; the normal range appears only where `upper_kw` exists; simulated periods are shaded and labelled. Alert filters live in the URL. The About page covers source, licence, method, results and limits, including: one of three phases measured, about 40% coverage, no fault labels, and holidays not modelled.

- [ ] **Step 1: Write failing tests:** `null points split the line`, `simulated alert shows its label`, `all-sensors alert says All sensors`, `filters survive reload`, `unknown machine shows a not-found message`, `About shows values from the report files`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Write the Playwright test: Overview → Pelletizer 1 → Alerts → About, with the banner present on every page. Run `npm run e2e` against the local stack. Expected: PASS.
- [ ] **Step 4:** Commit: `add machine, alerts and about pages`.

### Task 12: CI and README

**Files:**
- Create: `.github/workflows/ci.yml`, `README.md`, `docs/architecture.md`

- [ ] **Step 1:** Add parallel CI jobs: Python lint and tests with PostgreSQL 16; the slow end-to-end test; web lint, type check, unit tests and build; Playwright on the Compose stack. Full data preparation does not run in CI.
- [ ] **Step 2:** Write the README: what it does, screenshot, demo link, system diagram, how to run locally, how to download the dataset, results from `analysis/reports/`, limits, attribution. State that rule thresholds were first explored on the full dataset, so the later-period result is not a fully independent test.
- [ ] **Step 3:** Follow the README from a clean clone. Expected: `docker compose up` shows a working demo with no undocumented step.
- [ ] **Step 4:** Commit: `add CI and documentation`.

### Task 13: Public demo

**Files:**
- Create: `web/vercel.json`, `docs/deployment.md`
- Modify: `README.md` (demo link)

- [ ] **Step 1:** Compare current prices and free limits of hosts that can run an API, an always-on worker and PostgreSQL. Give the user one recommendation with its monthly cost. The user creates accounts, enters payment details and approves publishing.
- [ ] **Step 2:** Check the Indonesian industrial tariff against an official source and record its link and date. If none is found, leave the tariff unset so cost stays hidden.
- [ ] **Step 3:** After approval, deploy the API, replayer, database and web, with secrets set only in the hosts' settings.
- [ ] **Step 4:** Check the public demo in a private window: data without login, `POST /ingest` without a key returns `401`, another origin is refused by CORS, and the replayer recovers after an API restart.
- [ ] **Step 5:** Watch one full loop, about 70 minutes. Expected: a new run starts and old readings are gone.
- [ ] **Step 6:** Commit: `document public deployment`.
