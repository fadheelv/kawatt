# Kawatt

Machine-level energy monitoring for factories. The name joins the Indonesian word *kawat* (wire) and watt.

**[Open the demo](https://kawatt.vercel.app)**, no account needed.

Kawatt collects power readings from machines, turns them into energy, and points out when something is unusual: a machine that uses more than it normally does, one that runs while the factory is closed, or a sensor that has gone silent. It also estimates how much energy the next day will need.

![Overview: a chart of the last 24 hours whose stacked power flows on as one wire per machine](docs/images/overview.png)

The demo replays public measurements from a factory in Brazil. It is not live, and two events are simulated and labelled as such.

Press Play or move along the chart on the overview to see how the power was divided at any moment of the last 24 hours. The page *How it works* follows one reading from the sensor to the alert, with values from the running replay.

## Run it

You need Docker. Ports 5174, 8000 and 5433 must be free.

```bash
docker compose up --build
```

Open http://localhost:5174. The first readings arrive within seconds. The replay catches up to the first alert, then fifteen factory minutes pass every five seconds. While every machine is off, which is 42% of the time, it goes ten times faster. A full replay takes about 35 minutes.

## How it works

```mermaid
flowchart LR
  R[Replayer] -- "POST /ingest, one batch per 15 minutes" --> A[FastAPI]
  A <--> D[(PostgreSQL)]
  W[React app] -- "GET, every 5 seconds" --> A
```

Each batch is handled in one database transaction: store the readings, update the 15-minute energy slots, evaluate the alert rules, and refresh the forecast at midnight. See [docs/architecture.md](docs/architecture.md) for the decisions behind this.

Things I paid attention to:

- **Sending a batch twice changes nothing.** The full replay test sends every batch twice and compares the energy with the recording.
- **Late data is accepted.** It corrects the energy of the slot it belongs to.
- **Missing data is not zero.** Gaps stay visible, and totals show how much data they are based on.
- **Simulated data is labelled.** Alerts, power and energy that contain it say so, and the forecast leaves it out.
- **Many visitors at once.** Requests wait for a free database connection without blocking each other, and a test covers it.
- **Time zones.** Everything is stored in UTC. Days and closing hours follow the factory's clock, including the repeated hour when daylight saving ended.

## Results

All numbers come from [`analysis/reports`](analysis/reports), which the scripts in [`analysis`](analysis) produce.

**High-usage alerts.** Extra power was added to real two-hour periods, from 26 March to 3 April 2018, in which the machine kept running. The table shows how many raised an alert. Shorter runs were not tested.

| Machine | No extra | 20% more | 30% more | 50% more |
|---|---:|---:|---:|---:|
| Pelletizer 1 | 0.0% | 93.5% | 97.0% | 100.0% |
| Pelletizer 2 | 0.0% | 46.0% | 89.5% | 97.0% |
| Exhaust Fan 1 | 4.5% | 100.0% | 100.0% | 100.0% |
| Exhaust Fan 2 | 3.5% | 100.0% | 100.0% | 100.0% |

Each fan also had two high-usage events in that period that were not added. Their cause is unknown. The rule is off for the two contactors, where it missed most increases of 30%.

**Forecast.** Error for the whole factory, predicting only from earlier days.

| Method | Hourly | Daily |
|---|---:|---:|
| Same as yesterday | 53.3% | 36.5% |
| Average for the weekday and hour (used) | 28.4% | 21.6% |
| Gradient boosting | 33.9% | 18.5% |

The average is used because it is easy to explain and has the lowest hourly error, although gradient boosting is better at daily totals. The range shown should contain 80% of days. It contained 16 of 17 test days, which are too few to judge it.

## Limits

- Only one of three phases was measured. Totals assume a balanced load, which is how the dataset describes the factory.
- Readings cover about 40% of the period, and nothing was recorded from 24 February to 25 March.
- The dataset has no fault labels, so an alert means unusual power, not a broken machine.
- I explored the alert rule on the whole dataset before choosing it, and the tested periods overlap. The results above are therefore not a fully independent test.
- The forecast doesn't know about holidays. It was far too high on Good Friday, 30 March.

## Hosting

The demo is built to run on free plans, where no program can run in the background. There the API moves the replay itself, while somebody has the page open. Until it answers, the web app shows a labelled snapshot. See [docs/deployment.md](docs/deployment.md).

## Development

You need [uv](https://docs.astral.sh/uv/) and Node.js 24.

```bash
cp .env.example .env
docker compose up -d --wait db
(cd backend && uv run pytest)
(cd replayer && uv run pytest)
(cd analysis && uv run pytest)
(cd web && npm ci && npm test -- --run)
```

With the full stack running, `npm run e2e` in `web/` checks the pages in a browser. It needs `npx playwright install chromium` once.

To rebuild the data files and reports from the raw dataset, use the one command in [analysis/README.md](analysis/README.md).

## Data

P. Bandeira de Mello Martins, V. Barbosa Nascimento, A. R. de Freitas, P. Bittencourt e Silva and R. Guimarães Duarte Pinto, *Industrial Machines Dataset for Electrical Load Disaggregation* (IMDELD), IEEE DataPort, 2018, [doi:10.21227/cg5v-dk02](https://doi.org/10.21227/cg5v-dk02), Creative Commons Attribution. This repository contains a cleaned version, averaged per minute and per 15 minutes.
