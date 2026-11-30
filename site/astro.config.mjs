import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'

// The bare domain is the canonical host. www redirects to it (Cloudflare Redirect Rule).
export default defineConfig({
  site: 'https://squonkstable.com',
  trailingSlash: 'always',
  compressHTML: false, // the default strips the space before a link that starts a new source line
  build: { format: 'directory' },
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
})
