import type { ReactNode } from 'react'
import { PageTitle, Section, Stat } from '../components/Page'
import alerts from '../reports/alerts.json'
import quality from '../reports/data_quality.json'
import forecast from '../reports/forecast.json'

const NAMES = {
  'pelletizer-1': 'Pelletizer 1',
  'pelletizer-2': 'Pelletizer 2',
  'exhaust-fan-1': 'Exhaust Fan 1',
  'exhaust-fan-2': 'Exhaust Fan 2',
  'contactor-1': 'Double-pole Contactor 1',
  'contactor-2': 'Double-pole Contactor 2',
} as const

const METHODS = {
  same_as_yesterday: 'Same as yesterday',
  weekday_hour_mean: 'Average for the weekday and hour (used here)',
  gradient_boosting: 'Gradient boosting',
} as const

const slugs = Object.keys(NAMES) as (keyof typeof NAMES)[]
const methods = Object.keys(METHODS) as (keyof typeof METHODS)[]
const percent = (share: number | null) => (share === null ? '–' : `${(share * 100).toFixed(1)}%`)

export function About() {
  const factory = forecast.series.factory
  const coverage = slugs.map((slug) => quality[slug].coverage_of_seconds)
  const average = Math.round((coverage.reduce((a, b) => a + b, 0) / coverage.length) * 100)
  const rows = slugs.reduce((sum, slug) => sum + quality[slug].rows, 0)
  return (
    <article className="leading-relaxed">
      <PageTitle title="About the data">
        <p>
          Kawatt shows how much energy each machine in a factory uses, and points out when something
          is unusual. This demo replays real measurements from an animal feed factory in Brazil,
          recorded from October 2017 to April 2018. Fifteen factory minutes pass every five seconds,
          and ten times faster while every machine is off. The replay restarts after about 35
          minutes.
        </p>
        <p>
          Two events are made up, so there is always something to see: Pelletizer 1 uses 30% more
          power on 27 March, and Exhaust Fan 2 runs in the evening of 28 March. The app labels their
          alerts, power and energy as simulated, and the forecast ignores them.
        </p>
      </PageTitle>
      <div className="mb-10 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Stat label="Readings in the recording" value={`${(rows / 1e6).toFixed(1)} million`}>
            <p>One per machine and second, before cleaning</p>
          </Stat>
        </div>
        <Stat label="Machines" value={String(slugs.length)}>
          <p>The milling machines had too little data</p>
        </Stat>
        <Stat label="Time with readings" value={`${average}%`}>
          <p>Of October 2017 to April 2018</p>
        </Stat>
      </div>

      <Section title="Source">
        <p className="max-w-prose">
          <ExternalLink href="https://doi.org/10.21227/cg5v-dk02">
            IMDELD: Industrial Machines Dataset for Electrical Load Disaggregation
          </ExternalLink>
          , available under a{' '}
          <ExternalLink href="https://creativecommons.org/licenses/by/4.0/">
            Creative Commons Attribution
          </ExternalLink>{' '}
          licence. The readings were cleaned and averaged per minute for this demo.
        </p>
      </Section>

      <Section title="Limits">
        <ul className="max-w-prose list-disc space-y-2 pl-5">
          <li>
            The sensors measured one of three phases. The dataset describes the factory's load as
            balanced, so totals here are that phase times three. They are estimates.
          </li>
          <li>
            {`Readings exist for about ${average}% of the period. Gaps stay gaps and are never counted as zero.`}
          </li>
          <li>
            The dataset has no fault labels. An alert means unusual power, not a broken machine.
          </li>
          <li>
            The forecast doesn't know about holidays. It was far too high on Good Friday, 30 March.
          </li>
        </ul>
      </Section>

      <Section title="How alerts work">
        <p className="max-w-prose">
          High usage means two 15-minute readings in a row that are at least 15% above the machine's
          usual power and outside its normal variation. Machines should also be off on weekdays from
          17:00 to 21:00, when electricity costs more. A sensor that is silent for 30 minutes raises
          an alert too.
        </p>
        <p className="mt-3 max-w-prose">
          To test the high usage rule, extra power was added to real two-hour periods in which the
          machine kept running. The table shows how many of those periods from 26 March to 3 April
          raised an alert. Without extra power, an alert comes from something else in the recording.
        </p>
        <Table
          head={['Machine', 'No extra', '20% more', '30% more', '50% more', 'Unexplained alerts']}
        >
          {slugs.map((slug) => {
            const { rule_enabled, demo } = alerts[slug]
            return (
              <Row key={slug} name={NAMES[slug]}>
                {rule_enabled
                  ? [
                      percent(demo.detected['+0%']),
                      percent(demo.detected['+20%']),
                      percent(demo.detected['+30%']),
                      percent(demo.detected['+50%']),
                      String(demo.natural_events),
                    ]
                  : ['Rule off', 'Rule off', 'Rule off', 'Rule off', '–']}
              </Row>
            )
          })}
        </Table>
        <p className="mt-3 max-w-prose text-sm text-ink-soft">
          The rule is off for the contactors because it missed most increases of 30%. The tested
          periods overlap, and the rule was first explored on the whole dataset, so expect somewhat
          lower results elsewhere.
        </p>
      </Section>

      <Section title="How good is the forecast?">
        <p className="max-w-prose">
          {`Three methods predicted the whole factory on ${factory.compared_hours} hours they had not seen. Lower is better. The simple average is used because it is easy to explain and had the lowest hourly error. Gradient boosting was better at daily totals.`}
        </p>
        <Table head={['Method', 'Hourly error', 'Daily error']}>
          {methods.map((method) => (
            <Row key={method} name={METHODS[method]}>
              {[percent(factory.hourly_error[method]), percent(factory.daily_error[method])]}
            </Row>
          ))}
        </Table>
        <p className="mt-3 max-w-prose">
          {`The likely range aims to contain 80% of days. It contained ${Math.round(factory.range_contained_actual * factory.range_days)} of ${factory.range_days} test days, which are too few days to judge it.`}
        </p>
      </Section>
    </article>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="font-medium underline underline-offset-4">
      {children}
    </a>
  )
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full max-w-3xl text-left">
        <thead className="text-sm">
          <tr>
            {head.map((label, i) => (
              <th
                key={label}
                scope="col"
                className={`py-2 pr-4 font-medium ${i ? 'text-right' : ''}`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function Row({ name, children }: { name: string; children: string[] }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-2 pr-4 font-medium">
        {name}
      </th>
      {children.map((value, i) => (
        <td key={i} className="py-2 pr-4 text-right whitespace-nowrap">
          {value}
          {value.endsWith('%') && (
            <span className="mt-1 ml-auto block h-1.5 w-10 bg-line sm:w-20" aria-hidden="true">
              <span className="block h-full bg-ink" style={{ width: value }} />
            </span>
          )}
        </td>
      ))}
    </tr>
  )
}
