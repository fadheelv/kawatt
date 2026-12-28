# Architecture

## Parts

| Folder | Job |
|---|---|
| `backend/kawatt/domain` | Energy, factory time, alert rules and forecast. Plain functions without a database. |
| `backend/kawatt/services` | Applies those functions to stored data. |
| `backend/kawatt/api` | HTTP: validation, errors and the API key. |
| `replayer` | Plays the role of the sensors. It only knows the public API. |
| `analysis` | Prepares the dataset and measures the rules and the forecast, using the same `domain` functions as the API. |
| `web` | Read-only React app. |

## Decisions

**The replayer sends its clock with every batch.** A silent sensor sends nothing, so without a clock nobody would notice. Empty batches let time pass through gaps in the recording.

**A primary key on run, machine and minute makes ingestion repeatable.** The first value for a minute wins, and conflicts are ignored. A row lock on the run makes concurrent batches take turns, so alerts are evaluated in order.

**Idle time passes faster.** In 42% of the shown time every machine is off, once for a whole day. The replayer then waits half a second between batches instead of five. It sends the same batches with the same times, so energy, alerts and forecasts are not affected.

**Work happens inside the request, without a queue.** Six machines send one batch every five seconds and a batch takes milliseconds. A queue would add a second place for data to get lost. It becomes worthwhile when batches arrive faster than one worker can handle them.

**A new run deletes the previous one.** The demo restarts about every 35 minutes. This keeps the database small, and a replayer that was replaced gets `409` instead of mixing its data into the new run. History from before the demo is a separate run that stays.

**On free hosting, visits move the replay.** There is no background worker, so `GET /summary` first stores the batches that became due, through the same ingestion code. A `GET` that writes is unusual. It is safe here because the elapsed time decides how much is stored, not the number of requests. See [deployment.md](deployment.md).

**The web app polls.** Data changes every five seconds, so a WebSocket would add connection handling without a visible benefit. Polling stops in hidden tabs.

**The usual power is a median.** It comes from the last 480 slots in which the machine ran. The limit is the higher of 15% above the median and three times the normal variation. High slots don't count toward the median until an alert has lasted three days, when the new level is probably permanent.

**Medians and hourly sums are calculated in the database.** Sending the 480 values behind every median to the API used most of the database traffic, which free hosting limits. Tests compare the results with the Python rules that the analysis uses.

**One request draws the overview's day.** `/factory/day` returns 96 slots for all six machines, about 4 KB. The browser adds them up, so looking back in time needs no further requests.

**Forecasts keep their hours.** The daily total hides the closed hours, so the 24 hourly values are stored too and drawn next to the measured power. Forecasts made before this was added have no hours, and the chart leaves the line out.

**The web app never mixes live data and the snapshot.** One switch decides the source for every request, so a page can't show two moments at once.

**One factor turns one phase into three.** Stored values stay as measured. `total_kw` in `domain/energy.py` is the only place that multiplies.

## Errors

| Situation | Result |
|---|---|
| Batch sent twice | `200`, nothing changes |
| One invalid reading | `422`, nothing from the batch is stored |
| Missing or wrong API key | `401` |
| The run was replaced | `409`, the replayer starts a new run |
| API unreachable or failing | The replayer sends the same batch again after 1, 2, 4… up to 60 seconds |
| API asleep or down | The web app shows a labelled snapshot, and goes live when the replay runs |
| Replayer stopped | The web app shows the time of the last data |
| Database down | `/health` answers `503` |
