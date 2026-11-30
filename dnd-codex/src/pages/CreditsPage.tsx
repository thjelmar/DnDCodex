import { TOKEN_ICON_AUTHORS, TOKEN_ICON_CATALOG } from '../lib/tokenIcons'

export function CreditsPage() {
  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h1 className="mb-0">Credits</h1>
          <div className="subtitle">Artwork and data D&amp;D Codex builds on.</div>
        </div>
      </div>
      <section className="card" style={{ maxWidth: 720 }}>
        <h2>Logo and app icons</h2>
        <p>
          The Squonk’s Table logo and the app icons are drawn by hand by the site owner. No generative AI was used to
          make or change them.
        </p>
      </section>
      <section className="card" style={{ maxWidth: 720, marginTop: 16 }}>
        <h2>Token and fantasy icons</h2>
        <p>
          The default token icons, and the fantasy-themed interface icons (dice, crossed swords, shield, skull, castle,
          crown, gem, coins, tankard, church, scroll, village, and temple), are human-made icons from{' '}
          <a href="https://game-icons.net" target="_blank" rel="noopener noreferrer">game-icons.net</a>, licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">Creative Commons Attribution 3.0</a>.
          D&amp;D Codex recolors them but doesn’t otherwise change them. {TOKEN_ICON_CATALOG.length} icons are bundled.
        </p>
        <ul>
          {TOKEN_ICON_AUTHORS.map((a) => (
            <li key={a.name}>
              Icons made by{' '}
              <a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a>. Available on{' '}
              <a href="https://game-icons.net" target="_blank" rel="noopener noreferrer">game-icons.net</a>.
            </li>
          ))}
        </ul>
      </section>
      <section className="card" style={{ maxWidth: 720, marginTop: 16 }}>
        <h2>Interface icons</h2>
        <p>
          Everyday interface icons, such as notes, map, calendar, settings, and upload, come from{' '}
          <a href="https://lucide.dev" target="_blank" rel="noopener noreferrer">Lucide</a>, licensed under the{' '}
          <a href="https://github.com/lucide-icons/lucide/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">ISC License</a>.
        </p>
        <p className="muted small">
          Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other
          copyright (c) for Lucide are held by Lucide Contributors 2022. Permission to use, copy, modify, and/or distribute
          this software for any purpose with or without fee is hereby granted, provided that the above copyright notice
          and this permission notice appear in all copies. The software is provided “as is” and the author disclaims all
          warranties with regard to this software.
        </p>
      </section>
    </div>
  )
}
