import type { AnyRouter } from '@tanstack/react-router'

/**
 * The entry script this page loaded. Vite names it by content hash, so it
 * identifies the build; the server sends its own in X-App-Version (see
 * buildVersion in internal/app/version.go). Off in dev, where Vite serves
 * the source and the two never match.
 */
const loaded = import.meta.env.PROD
  ? (document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null)
  : null

let stale = false
let checking = false

/**
 * Records the server's build from an API response. A mismatch is confirmed
 * with an uncached request first, since a response from the browser cache
 * (the catalog is cacheable) can carry the build from before a deploy.
 */
export function noteServerVersion(version: string | null) {
  if (!loaded || !version || version === loaded || stale || checking) return
  checking = true
  fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' })
    .then((res) => {
      const current = res.headers.get('X-App-Version')
      if (current && current !== loaded) stale = true
    })
    .catch(() => {})
    .finally(() => {
      checking = false
    })
}

/**
 * Once a deploy has made this tab's code stale, reloads the page after the
 * next page change, so open tabs pick up new code without losing anything
 * mid-edit. Waiting until the router has updated the address (onResolved)
 * keeps history entries and #fragments intact; the app is one bundle, so the
 * old code can still render the page for that moment.
 */
export function reloadOnNewVersion(router: AnyRouter) {
  return router.subscribe('onResolved', ({ fromLocation, pathChanged }) => {
    if (stale && fromLocation && pathChanged) window.location.reload()
  })
}
