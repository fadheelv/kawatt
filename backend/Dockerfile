# Build from the repository root, because the API contains the recording for replays on visits:
# docker build -f backend/Dockerfile .
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY replayer /app/replayer
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend .
RUN uv sync --frozen --no-dev --no-editable && useradd --system kawatt
USER kawatt
ENV PATH="/app/backend/.venv/bin:$PATH" PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && python -m kawatt.seed && exec uvicorn --factory kawatt.main:create_app --host 0.0.0.0 --port $PORT"]
