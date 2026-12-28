import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { MoreThanUsual } from '../components/MoreThanUsual'
import { PageTitle, Section, Stat } from '../components/Page'
import { StateNotice } from '../components/StateNotice'
import { SimulatedLabel } from '../components/SimulatedLabel'
import { StatusBadge } from '../components/StatusBadge'
import {
  useAlerts,
  useFactoryDay,
  useStats,
  useSummary,
  type Alert,
  type FactoryDay,
  type Summary,
} from '../lib/api'
import { measuredHours, workedExample, type Example } from '../lib/day'
import { formatFactoryTime, formatKw, formatKwh, formatPeriod } from '../lib/format'
import { SOURCE_CODE } from '../lib/links'

/** The shape the replayer sends. The numbers are the ones a pelletizer usually has. */
const BATCH = `{
  "run_id": 7,
  "clock": "2018-03-28T09:15:00-03:00",
  "readings": [
    {
      "machine": "pelletizer-1",
      "ts": "2018-03-28T09:00:00-03:00",
      "power_w": 84500,
      "scenario": false
    },
    …
  ]
}`

const count = (value: number) => value.toLocaleString('en-US')

export function HowItWorks() {
  const stats = useStats().data
  const summary = useSummary()
  const names = new Map(summary.data?.machines.map((m) => [m.slug, m.name]))
  const day = useFactoryDay().data
  const example = day ? workedExample(day) : null
  const alert = useAlerts({}, 5).data?.pages[0]?.items[0]
  return (
    <article>
      <StateNotice summary={summary.data} failed={summary.isError} />
      <PageTitle title="How it works">
        <p>
          From a sensor on a machine to an alert on this page. The counts, the alert and the
          forecast below come from the replay.
        </p>
      </PageTitle>
      {stats?.replay_from && (
        <div className="mb-10">
          <div className="relative mb-4 h-3" aria-hidden="true">
            <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink" />
            {/* A new key starts the movement again, so it runs once whenever readings arrive. */}
            <span key={stats.readings} className="batch absolute top-0 size-3 bg-machine-2" />
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
            <Stat label="Machines measured" value={count(summary.data?.machines.length ?? 6)} />
            <Stat label="Readings stored" value={count(stats.readings)} />
            <Stat label="15-minute slots" value={count(stats.slots)} />
            <Stat label="Alerts raised" value={count(stats.alerts)} />
          </div>
          <p className="text-sm text-ink-soft">
            {`Since the replay began at ${formatFactoryTime(stats.replay_from)}, factory time. The mark on the line moves when new readings arrive.`}
          </p>
        </div>
      )}

      <div className="leading-relaxed">
        <ol>
          <Step
            title="Sensors send readings"
            exhibit={<Code title="POST /ingest, shortened example" text={BATCH} />}
          >
            <p>
              A small program plays the part of the sensors. Every five seconds it sends 15 minutes
              of recorded power, one value per machine and minute. It goes faster while every
              machine is off. It only knows the public API and needs a key, as a real gateway in a
              factory would. In this free demo it runs inside the API instead, and only while
              somebody has the page open.
            </p>
          </Step>
          <Step
            title="Readings become energy"
            exhibit={
              example && (
                <WorkedExample example={example} name={names.get('pelletizer-1') ?? example.name} />
              )
            }
          >
            <p>
              The readings of a machine are averaged per 15 minutes. The sensors measured one of
              three phases, so the average is multiplied by three, and by a quarter of an hour.
            </p>
          </Step>
          <Step
            title="Rules look for trouble"
            exhibit={alert && <LatestAlert alert={alert} names={names} />}
          >
            <p>
              Each finished slot is compared with the machine's usual power, which is the median of
              the last 480 slots in which it ran. Two high slots in a row raise an alert, so a short
              peak doesn't. The same step notices machines that run during closed hours and sensors
              that went silent. <PageLink to="/about">How well the rules work</PageLink>
            </p>
          </Step>
          <Step
            title="At midnight, the next day is estimated"
            exhibit={day?.expected_kw && <ExpectedHours day={day} hours={day.expected_kw} />}
          >
            <p>
              The forecast averages the same weekday and hour in earlier weeks. That is easy to
              explain, and it had a lower hourly error than a gradient boosting model on the days
              used for testing.
            </p>
          </Step>
          <Step
            title="This page asks for changes"
            exhibit={summary.data && <Answer summary={summary.data} />}
          >
            <p>
              Every five seconds, and not while the tab is hidden. If the server is asleep, you see
              a saved moment with a label until live data is back.
            </p>
          </Step>
        </ol>
        <Section title="When something goes wrong">
          <dl className="grid gap-x-12 gap-y-5 sm:grid-cols-2">
            <Case title="Only half of the work succeeds">
              Storing a batch, calculating its energy, checking the rules and making the forecast
              happen in one database transaction. Either all of it is saved, or none.
            </Case>
            <Case title="A batch arrives twice">
              Sending a batch twice changes nothing. A test sends the whole replay twice and
              compares the energy with the recording.
            </Case>
            <Case title="Data arrives late">It corrects the energy of the slot it belongs to.</Case>
            <Case title="A sensor goes silent">
              The gap stays a gap and never counts as zero. After 30 minutes there is an alert.
            </Case>
            <Case title="One reading is invalid">
              The whole batch is refused, so nothing is half saved.
            </Case>
            <Case title="The server can't be reached">
              The sensor program sends the same batch again after 1, 2, 4 and up to 60 seconds.
            </Case>
          </dl>
        </Section>
        <Section title="Built with">
          <dl className="grid gap-x-12 gap-y-5 sm:grid-cols-2">
            <Case title="Server">Python, FastAPI, SQLAlchemy and PostgreSQL</Case>
            <Case title="Web app">React, TypeScript, Tailwind CSS and TanStack Query</Case>
            <Case title="Analysis">pandas and scikit-learn</Case>
            <Case title="Checks">
              pytest, Vitest and Playwright run on every push with GitHub Actions
            </Case>
          </dl>
          <a
            href={SOURCE_CODE}
            className="mt-6 inline-block rounded-md bg-ink px-4 py-2 font-medium text-paper hover:bg-ink-soft"
          >
            Read the source code
          </a>
        </Section>
      </div>
    </article>
  )
}

function Step(props: { title: string; exhibit?: ReactNode; children: ReactNode }) {
  return (
    <li>
      <Section title={props.title}>
        <div className="grid gap-x-12 gap-y-4 lg:grid-cols-2">
          {props.children}
          {props.exhibit && <div className="min-w-0">{props.exhibit}</div>}
        </div>
      </Section>
    </li>
  )
}

function Exhibit(props: { title: string; testId?: string; children: ReactNode }) {
  return (
    <figure data-testid={props.testId} className="rounded-md bg-shade px-4 py-3">
      <figcaption className="text-sm text-ink-soft">{props.title}</figcaption>
      {props.children}
    </figure>
  )
}

function Code({ title, text }: { title: string; text: string }) {
  return (
    <Exhibit title={title}>
      <pre className="mt-2 overflow-x-auto text-[13px] leading-snug" tabIndex={0}>
        {text}
      </pre>
    </Exhibit>
  )
}

function Answer({ summary }: { summary: Summary }) {
  const { state, factory_time, today, open_alerts } = summary
  const text = JSON.stringify({ state, factory_time, today, open_alerts }, null, 2)
  return <Code title="Part of the last answer to GET /summary" text={text} />
}

function WorkedExample({ example, name }: { example: Example; name: string }) {
  const time = formatFactoryTime(new Date(example.time).toISOString())
  return (
    <Exhibit testId="worked-example" title={`${name}, 15 minutes from ${time}`}>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
        <dt>Average of the measured phase</dt>
        <dd className="text-right font-semibold">{formatKw(example.phaseKw)}</dd>
        <dt>Times three phases</dt>
        <dd className="text-right font-semibold">{formatKw(example.kw)}</dd>
        <dt>Times a quarter of an hour</dt>
        <dd className="text-right font-semibold">{formatKwh(example.kwh)}</dd>
      </dl>
    </Exhibit>
  )
}

function LatestAlert({ alert, names }: { alert: Alert; names: Map<string, string> }) {
  const time = alert.closed_at
    ? formatPeriod(alert.opened_at, alert.closed_at)
    : `since ${formatFactoryTime(alert.opened_at)}`
  return (
    <Exhibit title={`The latest alert, ${time}`}>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <StatusBadge status={alert.kind} />
        <span className="font-semibold">
          {alert.machine ? (names.get(alert.machine) ?? alert.machine) : 'All sensors'}
        </span>
        {alert.scenario && <SimulatedLabel />}
      </div>
      <p className="mt-1">{alert.reason}</p>
      <MoreThanUsual alert={alert} />
    </Exhibit>
  )
}

function ExpectedHours({ day, hours }: { day: FactoryDay; hours: number[] }) {
  const measured = measuredHours(day)
  const largest = Math.max(1, ...hours, ...measured.map((kw) => kw ?? 0))
  const total = hours.reduce((a, b) => a + b, 0)
  const date = formatFactoryTime(day.midnight!).split(',')[0]
  return (
    <Exhibit title={`${formatKwh(total)} expected on ${date}`}>
      <div className="mt-3 flex h-28 gap-0.5 border-b border-line-dark" aria-hidden="true">
        {hours.map((kw, hour) => (
          <span key={hour} className="relative flex-1">
            <span
              className="absolute inset-x-0 bottom-0 bg-line-dark"
              style={{ height: `${(kw / largest) * 100}%` }}
            />
            {measured[hour] != null && (
              <span
                className="absolute inset-x-0 h-1 translate-y-1/2 bg-ink"
                style={{ bottom: `${(measured[hour] / largest) * 100}%` }}
              />
            )}
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-soft" aria-hidden="true">
        <span>00:00</span>
        <span>12:00</span>
        <span>24:00</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
        <span className="flex items-center gap-2">
          <span className="size-3 bg-line-dark" /> Expected
        </span>
        <span className="flex items-center gap-2">
          <span className="h-1 w-4 bg-ink" /> Measured so far
        </span>
      </div>
    </Exhibit>
  )
}

function Case({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-semibold">{title}</dt>
      <dd className="text-ink-soft">{children}</dd>
    </div>
  )
}

function PageLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-medium whitespace-nowrap underline underline-offset-4">
      {children}
    </Link>
  )
}
