import { Link, useLocation } from 'react-router-dom'
import { tabCurrent, type Tab } from '../lib/menu'

/** A row of subtabs, or of pills: the pages of one place in the side menu (T-269). */
export function SubTabs({
  base,
  tabs,
  label,
  pills = false,
  extra,
}: {
  base: string
  tabs: Tab[]
  label: string
  pills?: boolean
  /** A link at the right end of the row ("Manage tags"). */
  extra?: Tab
}) {
  const path = useLocation().pathname
  const sub = path.startsWith(base) ? path.slice(base.length).replace(/^\/+/, '') : ''
  // A deeper route (the library's Manage page) keeps its tab current.
  const current = (t: Tab) => tabCurrent(t, sub) || (!!t.to && sub.startsWith(`${t.to}/`))
  const link = (t: Tab, className: string) => (
    <Link
      key={t.to}
      to={t.to ? `${base}/${t.to}` : base}
      className={`${className}${current(t) ? ' active' : ''}`}
      aria-current={current(t) ? 'page' : undefined}
    >
      {t.label}
    </Link>
  )
  return (
    <nav className={pills ? 'subpills' : 'subtabs'} aria-label={label}>
      {tabs.map((t) => link(t, ''))}
      {extra && link(extra, 'subtabs-extra')}
    </nav>
  )
}
