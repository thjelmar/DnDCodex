/**
 * True on the dev site and Cloudflare previews (dev.dndcodex.pages.dev, <hash>.dndcodex.pages.dev).
 * False on the live site and the old address, dndcodex.pages.dev itself.
 */
export function isPreviewSite(host: string = window.location.hostname): boolean {
  return host.endsWith('.dndcodex.pages.dev')
}
