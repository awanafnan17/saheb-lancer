import React from 'react'

export default function PageHeader({
  title,
  subtitle,
  breadcrumbs = [],
  actions,
  className = '',
  style = {},
  ...props
}) {
  // Defensive display fallback for legacy breadcrumb labels (e.g. if any old EMM labels are dynamically passed)
  const sanitizedBreadcrumbs = (breadcrumbs || []).map(crumb => {
    const val = String(crumb)
    if (val.toUpperCase().includes('EMM')) {
      return val.replace(/SAHEB EMM V2/gi, 'SecureLock')
                .replace(/Saheb EMM/gi, 'SecureLock')
                .replace(/EMM/gi, 'SecureLock')
    }
    return crumb
  })

  return (
    <div
      className={`flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8 ${className}`}
      style={style}
      {...props}
    >
      <div>
        {sanitizedBreadcrumbs.length > 0 && (
          <nav className="flex items-center gap-1.5 text-xs text-slate-400 font-semibold mb-2 uppercase tracking-wider">
            {sanitizedBreadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb}>
                {idx > 0 && <span className="text-slate-600">/</span>}
                <span>{crumb}</span>
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-1">{subtitle}</p>}
      </div>

      {actions && <div className="flex items-center gap-2.5">{actions}</div>}
    </div>
  )
}
