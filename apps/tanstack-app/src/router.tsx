import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import { NotFound } from './components/not-found'
import { stripLocalePrefix } from './lib/i18n-path'

export function getRouter() {
  const router = createRouter({
    routeTree,
    // The editor homepage always opens at the top instead of restoring an old view.
    scrollRestoration: ({ location }) => stripLocalePrefix(location.pathname) !== '/',
    // Unmatched URLs (incl. /body-editor/extra) are handled at the root: HTTP 404,
    // our noindex NotFound page, and no partially-matched page's head/canonical.
    notFoundMode: 'root',
    defaultNotFoundComponent: NotFound,
  })

  const resetHomepageScroll = () => {
    if (typeof window === 'undefined') return
    if (stripLocalePrefix(window.location.pathname) === '/' && !window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    }
  }

  router.subscribe('onRendered', resetHomepageScroll)
  if (typeof window !== 'undefined') {
    // Back/forward cache can restore a document without rendering the router again.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) resetHomepageScroll()
    })
  }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
