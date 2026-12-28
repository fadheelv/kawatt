import { Component, type ReactNode } from 'react'

/** Catches pages that fail to load, for example in a tab left open across an update. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="rounded-lg bg-panel p-6 sm:p-8">
        <h1 className="text-2xl font-bold">This page couldn't load</h1>
        <p className="mt-2">Kawatt may have been updated since you opened it.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 cursor-pointer rounded border border-ink-soft px-4 py-2 font-medium hover:bg-raised"
        >
          Reload
        </button>
      </div>
    )
  }
}
