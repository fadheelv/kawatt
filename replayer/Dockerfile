FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . .
RUN useradd --system kawatt
USER kawatt
ENV PATH="/app/.venv/bin:$PATH"
CMD ["python", "-m", "replayer.main"]
