# Body Editor URL consolidation

`/body-editor` is retired in favor of `/`. `apps/tanstack-app/src/lib/url-policy.ts` normalizes the retired path before returning a canonical target; `src/start.ts` issues HTTP 301 for GET and HEAD before rendering HTML. Trailing-slash and default-English-prefix variants go directly to home, retaining query parameters. Unsupported locales and unmatched descendants retain 404 behavior.

The legacy file route has a redirect-only `beforeLoad` fallback for client navigation, with no head or content component. Its standalone SEO definition and sitemap entry are removed. The existing `bodyEditor` navigation key now resolves to home in `src/lib/tools.ts`, updating header/footer, related links and generated homepage links without leaving redirecting internal links. The explicit homepage preparation link also points to home.

Verify with `curl -I <origin>/body-editor` (301, Location `<origin>/`), `GET <origin>/sitemap.xml` (200, no retired URL), and `body-editor-redirect.spec.ts`. Production verification requires deploying these changes; local passing results do not imply the live domain has changed.
