import { Link } from 'react-router'

export function NotFound({ what = 'page' }: { what?: 'page' | 'machine' }) {
  return (
    <div className="rounded-lg bg-paper p-6 sm:p-8">
      <h1 className="text-2xl font-semibold">This {what} doesn't exist</h1>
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
