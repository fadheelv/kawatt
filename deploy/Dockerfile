# API and replayer in one container, because free hosting has no background workers.
# Build from the repository root: docker build -f deploy/Dockerfile .
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock backend/
RUN cd backend && uv sync --frozen --no-dev --no-install-project
COPY replayer/pyproject.toml replayer/uv.lock replayer/
RUN cd replayer && uv sync --frozen --no-dev --no-install-project
COPY backend backend
RUN cd backend && uv sync --frozen --no-dev --no-editable
COPY replayer replayer
COPY deploy/start.sh .
RUN useradd --system kawatt
USER kawatt
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "start.sh"]
