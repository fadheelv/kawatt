/* global process, fetch, setTimeout, console */
// Saves one moment of a running API for visitors who arrive while the server sleeps.
// Usage: npm run record-snapshot (waits until the local replay reaches the moment)
import { mkdir, writeFile } from 'node:fs/promises'

const API = process.env.API_URL ?? 'http://localhost:8000'
// Where the live replay begins (SHOWN_FROM in the replayer), so that it goes on from here.
const MOMENT = Date.parse('2018-03-27T14:00:00-03:00')
const DAY = 24 * 3_600_000
const FEB_END = Date.parse('2018-02-24T00:00:00-03:00')

const get = async (path) => {
  const response = await fetch(API + path)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response.json()
}
const query = (from, to) =>
  `?from=${new Date(from).toISOString()}${to ? `&to=${new Date(to).toISOString()}` : ''}`

let summary = await get('/summary')
while (Date.parse(summary.factory_time) !== MOMENT) {
  await new Promise((resolve) => setTimeout(resolve, 1000))
  summary = await get('/summary')
}
const files = {
  summary,
  alerts: await get('/alerts?limit=100'),
  forecasts: await get('/forecasts'),
  day: await get('/factory/day'),
  stats: await get('/stats'),
}
await Promise.all(
  summary.machines.map(async ({ slug }) => {
    const path = `/machines/${slug}/series`
    files[`series-${slug}-48h`] = await get(path)
    files[`series-${slug}-7d`] = await get(path + query(MOMENT - 7 * DAY))
    files[`series-${slug}-feb`] = await get(path + query(FEB_END - 5 * DAY, FEB_END))
  }),
)
if ((await get('/summary')).factory_time !== summary.factory_time) {
  throw new Error('The replay moved on while recording. Run this again.')
}
await mkdir('public/snapshot', { recursive: true })
for (const [name, content] of Object.entries(files)) {
  await writeFile(`public/snapshot/${name}.json`, JSON.stringify(content) + '\n')
}
console.log(`Saved ${Object.keys(files).length} files for ${summary.factory_time}`)
