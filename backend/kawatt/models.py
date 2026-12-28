"""Tables. Every *_kw column holds single-phase kW, as recorded by the sensors."""

from datetime import date, datetime

from sqlalchemy import (
    ARRAY,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    Identity,
    Index,
    MetaData,
    String,
    false,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {datetime: DateTime(timezone=True)}


class Machine(Base):
    __tablename__ = "machines"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    slug: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(40))
    on_threshold_kw: Mapped[float]
    high_usage_enabled: Mapped[bool]


class ReplayRun(Base):
    __tablename__ = "replay_runs"
    __table_args__ = (CheckConstraint("kind IN ('history', 'demo')", name="kind"),)

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    # One history run, which stays, and one demo run, which each new replay replaces.
    kind: Mapped[str] = mapped_column(String(10), unique=True)
    # Factory time the run began at, and the factory time it has reached.
    start: Mapped[datetime]
    clock: Mapped[datetime]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_ingest_at: Mapped[datetime | None]


class Reading(Base):
    __tablename__ = "readings"

    run_id: Mapped[int] = mapped_column(
        ForeignKey("replay_runs.id", ondelete="CASCADE"), primary_key=True
    )
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    ts: Mapped[datetime] = mapped_column(primary_key=True)
    power_w: Mapped[float]
    scenario: Mapped[bool] = mapped_column(server_default=false())


class EnergySlot(Base):
    __tablename__ = "energy_slots"
    __table_args__ = (
        CheckConstraint("minutes BETWEEN 0 AND 15", name="minutes"),
        CheckConstraint("(avg_kw_phase IS NULL) = (kwh IS NULL)", name="both_or_neither"),
    )

    run_id: Mapped[int] = mapped_column(
        ForeignKey("replay_runs.id", ondelete="CASCADE"), primary_key=True
    )
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    ts: Mapped[datetime] = mapped_column(primary_key=True)
    avg_kw_phase: Mapped[float | None]
    kwh: Mapped[float | None]
    minutes: Mapped[int]
    baseline_kw: Mapped[float | None]
    upper_kw: Mapped[float | None]
    is_high: Mapped[bool] = mapped_column(server_default=false())
    excluded: Mapped[bool] = mapped_column(server_default=false())
    scenario: Mapped[bool] = mapped_column(server_default=false())


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (
        CheckConstraint("kind IN ('high_usage', 'off_hours', 'offline')", name="kind"),
        CheckConstraint("closed_at >= opened_at", name="closed_after_opened"),
        Index(
            "uq_alerts_open",
            "run_id",
            "machine_id",
            "kind",
            unique=True,
            postgresql_where=text("closed_at IS NULL"),
            postgresql_nulls_not_distinct=True,
        ),
        Index("ix_alerts_run_id_opened_at_id", "run_id", "opened_at", "id"),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("replay_runs.id", ondelete="CASCADE"))
    # No machine means every sensor.
    machine_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))
    kind: Mapped[str] = mapped_column(String(20))
    opened_at: Mapped[datetime]
    closed_at: Mapped[datetime | None]
    value_kw: Mapped[float | None]
    baseline_kw: Mapped[float | None]
    scenario: Mapped[bool] = mapped_column(server_default=false())


class Forecast(Base):
    __tablename__ = "forecasts"
    __table_args__ = (
        Index(
            "uq_forecasts_machine_id_day_model_version",
            "machine_id",
            "day",
            "model_version",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    # No machine means the whole factory.
    machine_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))
    day: Mapped[date]
    model_version: Mapped[str] = mapped_column(String(40))
    kwh: Mapped[float]
    low: Mapped[float | None]
    high: Mapped[float | None]
    # Factory hours 0 to 23. They add up to kwh.
    hourly_kwh: Mapped[list[float] | None] = mapped_column(ARRAY(Double))
