import React from 'react'
import LoadingState from './LoadingState.jsx'
import EmptyState from './EmptyState.jsx'
import CommandButton from './CommandButton.jsx'

export default function PremiumTable({
  columns = [],
  data = [],
  loading = false,
  emptyMessage = 'No data available',
  renderRow,
  pagination,
  searchPlaceholder = 'Search...',
  searchValue = '',
  onSearchChange,
  actions,
  className = '',
  style = {},
  ...props
}) {
  return (
    <div className={`space-y-4 ${className}`} style={style} {...props}>
      {/* Table Toolbar */}
      {(onSearchChange || actions) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          {onSearchChange && (
            <div className="relative flex-1 max-w-md">
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                className="premium-input pl-10"
              />
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                  stroke="currentColor"
                  className="w-4 h-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.603 10.603z"
                  />
                </svg>
              </span>
            </div>
          )}
          {actions && <div className="flex items-center gap-2 self-end sm:self-auto">{actions}</div>}
        </div>
      )}

      {/* Main Table Panel */}
      <div className="premium-table-container sl-3d-card sl-scrollbar-metal overflow-hidden">
        {loading ? (
          <div className="p-12">
            <LoadingState message="Fetching records..." />
          </div>
        ) : data.length === 0 ? (
          <EmptyState title="No Records" description={emptyMessage} />
        ) : (
          <div className="overflow-x-auto">
            <table className="premium-table sl-table-3d">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      style={{ width: col.width }}
                      className={col.className || ''}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.map((item, index) =>
                  renderRow ? (
                    renderRow(item, index)
                  ) : (
                    <tr key={item.id || index} className="sl-table-row-3d">
                      {columns.map((col) => (
                        <td key={col.key}>
                          {item[col.key] !== undefined ? String(item[col.key]) : ''}
                        </td>
                      ))}
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Controls */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between px-2">
          <span className="text-xs text-slate-400 font-medium">
            Page {pagination.currentPage} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <CommandButton
              variant="secondary"
              size="sm"
              disabled={pagination.currentPage <= 1}
              onClick={() => pagination.onPageChange(pagination.currentPage - 1)}
            >
              Previous
            </CommandButton>
            <CommandButton
              variant="secondary"
              size="sm"
              disabled={pagination.currentPage >= pagination.totalPages}
              onClick={() => pagination.onPageChange(pagination.currentPage + 1)}
            >
              Next
            </CommandButton>
          </div>
        </div>
      )}
    </div>
  )
}
