import { Factory } from '../components/Factory'
import { OpenAlert } from '../components/OpenAlert'
import { StateNotice } from '../components/StateNotice'
import { useFactoryDay, useSummary } from '../lib/api'

export function Overview() {
  const { data, isError } = useSummary()
  const day = useFactoryDay().data
  return (
    <>
      <StateNotice summary={data} failed={isError} />
      {!data && !isError && <p>Loading…</p>}
      {data?.state === 'waiting' && (
        <div>
          <h1 className="text-2xl font-semibold">Waiting for data</h1>
          <p className="mt-2">A new replay is starting. The first readings arrive in seconds.</p>
        </div>
      )}
      {data && data.state !== 'waiting' && (
        <>
          <OpenAlert names={new Map(data.machines.map((m) => [m.slug, m.name]))} />
          <Factory summary={data} day={day} />
        </>
      )}
    </>
  )
}
