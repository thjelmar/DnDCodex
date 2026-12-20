import { Outlet } from 'react-router-dom'
import { SubTabs } from '../components/SubTabs'
import { libraryAvailable } from '../lib/battleLibrary'
import { myMapsAvailable } from '../lib/myMaps'

/** The Game Master tools, one subtab each (T-269). Each keeps its old /tools/... address. */
export function ToolsLayout() {
  const tabs = [
    { to: 'generators', label: 'Generators' },
    { to: 'templates', label: 'Templates' },
    { to: 'encounters', label: 'Encounters' },
    { to: 'combat', label: 'Combat' },
    ...(libraryAvailable() ? [{ to: 'battlemaps', label: 'Battle map library' }] : []),
    ...(myMapsAvailable() ? [{ to: 'mymaps', label: 'My maps' }] : []),
  ]
  return (
    <>
      <div className="content tools-tabs">
        <SubTabs base="/tools" tabs={tabs} label="Tools pages" />
      </div>
      <Outlet />
    </>
  )
}
