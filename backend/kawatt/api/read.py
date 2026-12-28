from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AfterValidator, AwareDatetime
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from kawatt.config import Settings, get_settings
from kawatt.db import get_sessions
from kawatt.schemas import (
    AlertKind,
    AlertPage,
    FactoryDay,
    Forecasts,
    Health,
    Series,
    Stats,
    Summary,
)
from kawatt.services import read
from kawatt.services.playback import advance

router = APIRouter(tags=["read"])
Sessions = Annotated[sessionmaker[Session], Depends(get_sessions)]


def _usual_year(value: AwareDatetime) -> AwareDatetime:
    # At the ends of the calendar, a change of time zone or a range overflows.
    if not 1970 <= value.year <= 2100:
        raise ValueError("must be between 1970 and 2100")
    return value


Time = Annotated[AwareDatetime, AfterValidator(_usual_year)]


@router.get("/summary")
def get_summary(
    sessions: Sessions, settings: Annotated[Settings, Depends(get_settings)]
) -> Summary:
    if settings.replay_on_visit:
        with sessions.begin() as session:
            advance(session, datetime.now(UTC))
    with sessions() as session:
        return read.summary(session, settings.tariff_idr_per_kwh)


@router.get("/factory/day")
def get_factory_day(sessions: Sessions) -> FactoryDay:
    with sessions() as session:
        return read.factory_day(session)


@router.get("/stats")
def get_stats(sessions: Sessions) -> Stats:
    with sessions() as session:
        return read.stats(session)


@router.get("/machines/{slug}/series")
def get_series(
    slug: str,
    sessions: Sessions,
    start: Annotated[Time | None, Query(alias="from")] = None,
    end: Annotated[Time | None, Query(alias="to")] = None,
) -> Series:
    try:
        with sessions() as session:
            return read.series(session, slug, start, end)
    except read.UnknownMachine:
        raise HTTPException(404, "Unknown machine") from None
    except read.InvalidRequest as error:
        raise HTTPException(422, str(error)) from None


@router.get("/alerts")
def get_alerts(
    sessions: Sessions,
    machine: str | None = None,
    kind: AlertKind | None = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> AlertPage:
    try:
        with sessions() as session:
            return read.alerts(session, machine, kind, cursor, limit)
    except read.UnknownMachine:
        raise HTTPException(404, "Unknown machine") from None
    except read.InvalidRequest as error:
        raise HTTPException(422, str(error)) from None


@router.get("/forecasts")
def get_forecasts(sessions: Sessions) -> Forecasts:
    with sessions() as session:
        return read.forecasts(session)


@router.get("/health")
def get_health(sessions: Sessions, response: Response) -> Health:
    try:
        with sessions() as session:
            run = read.demo_run(session)
    except SQLAlchemyError:
        response.status_code = 503
        return Health(api="ok", database="down", last_ingest_at=None)
    return Health(api="ok", database="ok", last_ingest_at=run.last_ingest_at if run else None)
