set -e
cd /app/backend
export PATH="/app/backend/.venv/bin:$PATH"
alembic upgrade head
python -m kawatt.seed

# The replayer keeps trying until the API answers. If it ever stops, start it again.
(
  cd /app/replayer
  while true; do
    API_URL="http://127.0.0.1:$PORT" .venv/bin/python -m replayer.main || true
    sleep 10
  done
) &

exec uvicorn --factory kawatt.main:create_app --host 0.0.0.0 --port "$PORT"
