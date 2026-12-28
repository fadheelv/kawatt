"""Evaluate the alert rules for one finished slot."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, true
from sqlalchemy.orm import Session

from kawatt.domain.energy import SLOT
from kawatt.domain.factory_time import is_closed_window
from kawatt.domain.rules import (
    EXCLUDE_FOR,
    OFFLINE_AFTER,
    WINDOW_SLOTS,
    Baseline,
    baseline_from,
    is_high,
    is_running,
)
from kawatt.models import Alert, EnergySlot, Machine, Reading, ReplayRun

AlertKey = tuple[int | None, str]


@dataclass
class _Context:
    session: Session
    run: ReplayRun
    slot: datetime
    open_alerts: dict[AlertKey, Alert]

    @property
    def end(self) -> datetime:
        return self.slot + SLOT

    def open(self, machine_id: int | None, kind: str, row: EnergySlot | None = None) -> None:
        if (machine_id, kind) in self.open_alerts:
            return
        alert = Alert(
            run_id=self.run.id,
            machine_id=machine_id,
            kind=kind,
            opened_at=self.end,
            value_kw=row.avg_kw_phase if row else None,
            baseline_kw=row.baseline_kw if row else None,
            scenario=row.scenario if row else False,
        )
        self.session.add(alert)
        self.open_alerts[machine_id, kind] = alert

    def close(self, machine_id: int | None, kind: str, at: datetime | None = None) -> None:
        alert = self.open_alerts.pop((machine_id, kind), None)
        if alert is not None:
            alert.closed_at = at or self.end


def evaluate_slot(session: Session, run: ReplayRun, slot: datetime) -> None:
    machines = session.scalars(select(Machine).order_by(Machine.id)).all()
    still_open = select(Alert).where(Alert.run_id == run.id, Alert.closed_at.is_(None))
    alerts = {(a.machine_id, a.kind): a for a in session.scalars(still_open)}
    ctx = _Context(session, run, slot, alerts)

    recent = session.scalars(
        select(EnergySlot)
        .where(EnergySlot.run_id == run.id, EnergySlot.ts.in_([slot - SLOT, slot]))
        .execution_options(populate_existing=True)
    )
    # A slot without enough minutes says nothing about the machine, so it counts as missing.
    valid = {(row.machine_id, row.ts): row for row in recent if row.avg_kw_phase is not None}
    pool_runs = session.scalars(
        select(ReplayRun.id).where((ReplayRun.kind == "history") | (ReplayRun.id == run.id))
    ).all()
    for machine in machines:
        row = valid.get((machine.id, slot))
        if row is not None:
            _high_usage(ctx, machine, row, valid.get((machine.id, slot - SLOT)), pool_runs)
        _off_hours(ctx, machine, row)
    _offline(ctx, machines)
    session.flush()


def usual_power(
    session: Session, runs: list[int], machine: Machine, before: datetime
) -> Baseline | None:
    """Calculated in the database, so that 480 values don't travel for every slot."""
    window = (
        select(EnergySlot.avg_kw_phase.label("kw"))
        .where(
            EnergySlot.run_id.in_(runs),
            EnergySlot.machine_id == machine.id,
            EnergySlot.ts < before,
            EnergySlot.avg_kw_phase > machine.on_threshold_kw,
            EnergySlot.excluded.is_(False),
        )
        .order_by(EnergySlot.ts.desc())
        .limit(WINDOW_SLOTS)
        .cte("recent")
    )
    middle = select(
        func.count().label("slots"),
        func.percentile_cont(0.5).within_group(window.c.kw).label("kw"),
    ).cte("middle")
    deviation = func.percentile_cont(0.5).within_group(func.abs(window.c.kw - middle.c.kw))
    row = session.execute(
        select(middle.c.slots, middle.c.kw, deviation)
        .join_from(window, middle, true())
        .group_by(middle.c.slots, middle.c.kw)
    ).one_or_none()
    return baseline_from(*row) if row else None


def _high_usage(
    ctx: _Context,
    machine: Machine,
    row: EnergySlot,
    previous: EnergySlot | None,
    pool_runs: list[int],
) -> None:
    usual = usual_power(ctx.session, pool_runs, machine, ctx.slot)
    row.baseline_kw = usual.median if usual else None
    if not machine.high_usage_enabled:
        return
    row.upper_kw = usual.upper if usual else None
    running = is_running(row.avg_kw_phase, machine.on_threshold_kw)
    row.is_high = running and is_high(row.avg_kw_phase, usual)
    if row.is_high and previous is not None and previous.is_high:
        ctx.open(machine.id, "high_usage", row)
    elif not row.is_high and previous is not None and not previous.is_high:
        ctx.close(machine.id, "high_usage")
    alert = ctx.open_alerts.get((machine.id, "high_usage"))
    row.excluded = row.is_high and (alert is None or ctx.end - alert.opened_at < EXCLUDE_FOR)


def _off_hours(ctx: _Context, machine: Machine, row: EnergySlot | None) -> None:
    if not is_closed_window(ctx.slot):
        ctx.close(machine.id, "off_hours", at=ctx.slot)
    elif row is not None:
        if is_running(row.avg_kw_phase, machine.on_threshold_kw):
            ctx.open(machine.id, "off_hours", row)
        else:
            ctx.close(machine.id, "off_hours")


def _offline(ctx: _Context, machines: list[Machine]) -> None:
    last_reading = (
        select(Reading.ts)
        .where(
            Reading.run_id == ctx.run.id,
            Reading.machine_id == Machine.id,
            Reading.ts < ctx.end,
        )
        .order_by(Reading.ts.desc())
        .limit(1)
        .correlate(Machine)
        .scalar_subquery()
    )
    last = dict(ctx.session.execute(select(Machine.id, last_reading)).all())
    silent = {m.id for m in machines if ctx.end - (last[m.id] or ctx.run.start) >= OFFLINE_AFTER}
    everything = len(silent) == len(machines)
    for machine in machines:
        if machine.id in silent and not everything:
            ctx.open(machine.id, "offline")
        else:
            ctx.close(machine.id, "offline")
    if everything:
        ctx.open(None, "offline")
    else:
        ctx.close(None, "offline")
