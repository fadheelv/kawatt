from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from kawatt.config import Settings, get_settings
from kawatt.db import get_session
from kawatt.schemas import AlertKind, AlertPage, Forecasts, Health, Series, Summary
from kawatt.services import read

router = APIRouter(tags=["read"])
Db = Annotated[Session, Depends(get_session)]


@router.get("/summary")
def get_summary(session: Db, settings: Annotated[Settings, Depends(get_settings)]) -> Summary:
    return read.summary(session, settings.tariff_idr_per_kwh)


@router.get("/machines/{slug}/series")
def get_series(
    slug: str,
    session: Db,
    start: Annotated[AwareDatetime | None, Query(alias="from")] = None,
    end: Annotated[AwareDatetime | None, Query(alias="to")] = None,
) -> Series:
    try:
        return read.series(session, slug, start, end)
    except read.UnknownMachine:
        raise HTTPException(404, "Unknown machine") from None
    except read.InvalidRequest as error:
        raise HTTPException(422, str(error)) from None


@router.get("/alerts")
def get_alerts(
    session: Db,
    machine: str | None = None,
    kind: AlertKind | None = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> AlertPage:
    try:
        return read.alerts(session, machine, kind, cursor, limit)
    except read.UnknownMachine:
        raise HTTPException(404, "Unknown machine") from None
    except read.InvalidRequest as error:
        raise HTTPException(422, str(error)) from None


@router.get("/forecasts")
def get_forecasts(session: Db) -> Forecasts:
    return read.forecasts(session)


@router.get("/health")
def get_health(session: Db, response: Response) -> Health:
    try:
        run = read.demo_run(session)
    except SQLAlchemyError:
        response.status_code = 503
        return Health(api="ok", database="down", last_ingest_at=None)
    return Health(api="ok", database="ok", last_ingest_at=run.last_ingest_at if run else None)
