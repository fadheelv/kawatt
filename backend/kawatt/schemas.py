"""Shapes of the read API. All power values are three-phase totals in kW."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

AlertKind = Literal["high_usage", "off_hours", "offline"]
Status = Literal["offline", "off_hours", "high_usage", "off", "normal"]


class Today(BaseModel):
    kwh: float | None
    completeness: float
    scenario: bool = False  # contains simulated energy


class Estimate(BaseModel):
    kwh: float
    low: float | None
    high: float | None


class MachineNow(BaseModel):
    slug: str
    name: str
    status: Status
    kw: float | None
    usual_kw: float | None
    scenario: bool = False  # the power or an open alert is simulated


class Summary(BaseModel):
    state: Literal["waiting", "running", "stopped"]
    factory_time: datetime | None
    last_ingest_at: datetime | None
    today: Today
    tomorrow: Estimate | None
    tariff_idr_per_kwh: float | None
    open_alerts: int
    machines: list[MachineNow]


class Point(BaseModel):
    ts: datetime
    kw: float | None
    usual_kw: float | None
    upper_kw: float | None
    scenario: bool


class DayTotal(BaseModel):
    day: date
    kwh: float | None
    completeness: float
    scenario: bool  # contains simulated energy


class Series(BaseModel):
    slug: str
    name: str
    points: list[Point]
    daily: list[DayTotal]


class AlertItem(BaseModel):
    id: int
    kind: AlertKind
    machine: str | None
    opened_at: datetime
    closed_at: datetime | None
    kw: float | None
    usual_kw: float | None
    scenario: bool
    reason: str


class AlertPage(BaseModel):
    items: list[AlertItem]
    next_cursor: str | None


class ForecastItem(Estimate):
    machine: str | None


class Forecasts(BaseModel):
    day: date | None
    model_version: str
    items: list[ForecastItem]


class MachineDay(BaseModel):
    slug: str
    name: str
    today_kwh: float | None
    kw: list[float | None]  # one value per slot, from FactoryDay.start


class FactoryDay(BaseModel):
    """The last 24 hours of every machine, and what was expected for the current day."""

    start: datetime | None
    midnight: datetime | None
    end: datetime | None  # the next midnight
    machines: list[MachineDay]
    simulated: list[bool]  # one value per slot, true when any machine was simulated
    expected_kw: list[float] | None  # factory hours 0 to 23, predicted the day before


class Stats(BaseModel):
    """What the pipeline handled in the current replay."""

    replay_from: datetime | None
    readings: int
    slots: int
    alerts: int


class Health(BaseModel):
    api: str
    database: str
    last_ingest_at: datetime | None
