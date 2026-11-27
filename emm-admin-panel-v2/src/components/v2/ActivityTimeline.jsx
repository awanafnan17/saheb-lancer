import React from 'react'

export default function ActivityTimeline({ items = [], className = '' }) {
  const timelineItems = items || []
  if (timelineItems.length === 0) {
    return (
      <div className="text-center py-6 text-xs text-slate-500 font-medium">
        No recent activities recorded.
      </div>
    )
  }

  return (
    <div className={`flow-root ${className}`}>
      <ul className="-mb-8">
        {timelineItems.map((item, itemIdx) => (
          <li key={item.id || itemIdx}>
            <div className="relative pb-8">
              {itemIdx !== timelineItems.length - 1 ? (
                <span
                  className="absolute top-4 left-4 -ml-px h-full w-0.5 bg-white/5"
                  aria-hidden="true"
                />
              ) : null}
              <div className="relative flex space-x-3">
                <div>
                  <span
                    className={`h-8 w-8 rounded-full flex items-center justify-center ring-4 ring-slate-900 border ${
                      item.type === 'lock'
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        : item.type === 'unlock'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : item.type === 'token'
                        ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                        : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                    }`}
                  >
                    {item.icon ? (
                      <item.icon className="w-4 h-4" />
                    ) : item.type === 'lock' ? (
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
                          d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                        />
                      </svg>
                    ) : (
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
                          d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    )}
                  </span>
                </div>
                <div className="flex-1 min-w-0 pt-1.5 flex justify-between space-x-4">
                  <div>
                    <p className="text-sm text-slate-200">
                      {item.content}{' '}
                      {item.target && (
                        <span className="font-semibold text-white">{item.target}</span>
                      )}
                    </p>
                    {item.details && (
                      <p className="text-xs text-slate-400 mt-1 font-medium bg-white/[0.02] border border-white/5 rounded px-2 py-1 inline-block">
                        {item.details}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-xs whitespace-nowrap text-slate-400 font-medium">
                    <time dateTime={item.datetime}>{item.time}</time>
                  </div>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
