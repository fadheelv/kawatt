from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from kawatt.api import ingest, read
from kawatt.config import Settings, get_settings


async def _validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    # The default handler echoes the input, which fails when the input is NaN.
    detail = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in error.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(title="Kawatt", description="Machine-level energy monitoring for factories.")
    app.dependency_overrides[get_settings] = lambda: settings
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_middleware(CORSMiddleware, allow_origins=[settings.web_origin], allow_methods=["GET"])
    if settings.ingest_api_key:
        app.include_router(ingest.router)
    app.include_router(read.router)
    return app
