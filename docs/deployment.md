# Free deployment

| Part | Host | Why there |
|---|---|---|
| Web app and snapshot | Vercel | Always available, also when the API or database is down |
| API | Vercel, as a second project | Runs FastAPI on the free plan |
| PostgreSQL | Neon, free plan | Free, and sleeps when nobody uses it |

## How it runs without a background worker

Vercel starts the API for a request and stops it afterwards, so the replayer can't run there. Visits move the replay instead. Every open page asks for `/summary` every five seconds, and the API then first stores the batches that became due ([`services/playback.py`](../backend/kawatt/services/playback.py)). The batches, their order and their speed are those of the replayer.

- **Many visitors share one replay.** A lock in the database lets one request move it. The others don't wait.
- **Without visitors it stands still.** After a break of 15 minutes, the next visitor starts at 27 March 14:00 again, while a simulated alert is open.
- **Starting again is quick.** The API removes what came after that moment instead of calculating the first day again. A test compares the result with a new replay, row by row.
- **Nobody can send readings.** `POST /runs` and `POST /ingest` don't exist in this mode, so it needs no API key.

The web app waits 2.5 seconds for the API and then shows a snapshot, with a notice that says so. It switches to live data as soon as the replay runs. If a monthly limit is used up, the snapshot stays until the limit resets.

## Set up

1. **Neon:** create a project in Singapore with PostgreSQL 16. Copy the connection string with *connection pooling* switched **off**, because the pooler rejects the time zone option that the API sends.
2. **Vercel, web app:** import the repository, set the root directory to `web`, and deploy. Note the address. Until step 4 the site shows the snapshot.
3. **Vercel, API:** import the same repository again as `kawatt-api`, with the root directory `backend`. Before deploying, add for *Production*:
   - `DATABASE_URL`: the string from step 1
   - `WEB_ORIGIN`: the address from step 2 without a slash at the end

   The build creates the tables and loads the machines and their history. Then open `/summary` on the new address once. The very first visit stores the first day, which can take up to a minute.
4. **Vercel, web app again:** add `VITE_API_URL` with the address of the API, and redeploy.

Secrets belong only in the hosts' settings, never in the repository. Every deploy of the API clears the replay, so that the next visit follows the new rules. Only `main` is deployed for the API, because previews would share its database.

## Update the snapshot

Do this when the API's answers change shape. Start the local stack, then run `npm run record-snapshot` in `web/`. It saves 27 March 14:00, the moment where visitors join each new replay, so restart the replayer right after you start it: `docker compose restart replayer`.
