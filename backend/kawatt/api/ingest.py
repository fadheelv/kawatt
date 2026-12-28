from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AfterValidator, AwareDatetime, BaseModel, Field
from sqlalchemy.orm import Session, sessionmaker

from kawatt.auth import require_api_key
from kawatt.db import get_sessions
from kawatt.services.ingest import (
    IngestBatch,
    InvalidBatch,
    ReadingIn,
    RunNotActive,
    ingest_batch,
    start_run,
)

router = APIRouter(dependencies=[Depends(require_api_key)], tags=["ingest"])
Sessions = Annotated[sessionmaker[Session], Depends(get_sessions)]
MAX_READINGS = 500


def _whole_minute(value: AwareDatetime) -> AwareDatetime:
    if value.second or value.microsecond:
        raise ValueError("must be a whole minute")
    return value


class RunRequest(BaseModel):
    start: AwareDatetime


class RunResponse(BaseModel):
    run_id: int


class ReadingBody(BaseModel):
    machine: str = Field(max_length=40)
    ts: Annotated[AwareDatetime, AfterValidator(_whole_minute)]
    power_w: float = Field(ge=0, le=10_000_000, allow_inf_nan=False)
    scenario: bool = False


class IngestRequest(BaseModel):
    run_id: int
    clock: AwareDatetime
    readings: list[ReadingBody] = Field(max_length=MAX_READINGS)


class IngestResponse(BaseModel):
    inserted: int
    duplicates: int
    clock: AwareDatetime


@router.post("/runs", status_code=201)
def create_run(body: RunRequest, sessions: Sessions) -> RunResponse:
    with sessions.begin() as session:
        run_id = start_run(session, body.start)
    return RunResponse(run_id=run_id)


@router.post("/ingest")
def ingest(body: IngestRequest, sessions: Sessions) -> IngestResponse:
    readings = [ReadingIn(r.machine, r.ts, r.power_w, r.scenario) for r in body.readings]
    try:
        with sessions.begin() as session:
            result = ingest_batch(session, IngestBatch(body.run_id, body.clock, readings))
    except RunNotActive:
        raise HTTPException(409, "This run is no longer active. Start a new one.") from None
    except InvalidBatch as error:
        raise HTTPException(422, str(error)) from None
    return IngestResponse(
        inserted=result.inserted, duplicates=result.duplicates, clock=result.clock
    )
