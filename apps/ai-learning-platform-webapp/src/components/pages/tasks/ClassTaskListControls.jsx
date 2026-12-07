import { textButtonClass } from '../../ui/styles.js'

export default function ClassTaskListControls({ list }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      {list.error && (
        <p role="alert" className="text-rose-700">
          {list.error}
        </p>
      )}
      {list.loading && <span role="status">Loading…</span>}
      {list.page > 1 && (
        <button
          className={textButtonClass}
          disabled={list.loading}
          onClick={() => list.setPage(list.page - 1)}
        >
          Previous page
        </button>
      )}
      {list.hasMore && (
        <button
          className={textButtonClass}
          disabled={list.loading}
          onClick={() => list.setPage(list.page + 1)}
        >
          Next page
        </button>
      )}
      <button
        className={textButtonClass}
        disabled={list.loading}
        onClick={list.refresh}
      >
        Refresh
      </button>
    </div>
  )
}
