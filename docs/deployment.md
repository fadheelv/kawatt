# Free deployment

| Part | Host | Why there |
|---|---|---|
| Web app and snapshot | Vercel | Always available, also when the API sleeps |
| API and replayer, in one container | Render, free web service | Free hosting has no background workers |
| PostgreSQL | Neon, free plan | Doesn't expire, unlike Render's free database |

## What visitors notice

Render stops the container after 15 minutes without requests, and starts it again on the next one, which takes about a minute. The web app waits 2.5 seconds for the API and then shows a snapshot, with a notice that says so. It keeps asking and switches to live data as soon as the replay runs.

Each start begins a new replay. The replayer sends the first day without pausing, so visitors arrive while a simulated alert is open.

If a monthly limit is used up, the snapshot stays until the limit resets. A visit of 30 minutes moves an estimated 23 MB out of the database, so Neon's 5 GB cover roughly 200 separate visits a month.

## Set up

1. **Neon:** create a project in Singapore with PostgreSQL 16. Copy the connection string with *connection pooling* switched **off**, because the pooler rejects the time zone option that the API sends.
2. **Vercel:** import the repository, set the root directory to `web`, and deploy. Note the address. Until step 4 the site shows the snapshot.
3. **Render:** choose *New → Blueprint* and pick the repository. Enter:
   - `DATABASE_URL`: the string from step 1
   - `WEB_ORIGIN`: the Vercel address without a slash at the end

   Render generates `INGEST_API_KEY` itself.
4. **Vercel again:** add `VITE_API_URL` with the Render address, and redeploy.

Secrets belong only in the hosts' settings, never in the repository.

## Try the container locally

```bash
docker build -f deploy/Dockerfile -t kawatt-free .
```

## Update the snapshot

Do this when the API's answers change shape. Start the local stack, then run `npm run record-snapshot` in `web/`. It saves 27 March 14:00, the moment where visitors join each new replay, so restart the replayer right after you start it: `docker compose restart replayer`.
