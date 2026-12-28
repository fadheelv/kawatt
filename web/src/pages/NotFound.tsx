import { Link } from '../components/PageLink'

export function NotFound({ what = 'page' }: { what?: 'page' | 'machine' }) {
  return (
    <div>
      <h1 className="text-4xl font-semibold tracking-tight">This {what} doesn't exist</h1>
      <p className="mt-2">
        See all machines on the{' '}
        <Link to="/" className="font-semibold underline">
          overview
        </Link>
        .
      </p>
    </div>
  )
}
