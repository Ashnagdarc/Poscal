<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

For changes to storage, journal queries, analytics, caching, uploads or service
boundaries, read `docs/BETA_ARCHITECTURE_RULES.md`. Preserve live user data and
distinguish proposed improvements from deployed behavior.

## Hosting (critical)

- Backend + database: **Convex Cloud (free tier), team `poscal-hq`** since the 2026-12-08
  team move — deployment `decisive-kudu-477`
  (`https://decisive-kudu-477.convex.cloud` /
  `https://decisive-kudu-477.convex.site`).
- Frontend: the Node server (`server/production.ts`, `npm run start:openship`) on the
  Openship VPS serves `poscalfx.com` (`Server: openresty`); Vercel is the second surface,
  and its `poscal-preview.vercel.app` domain did not answer from here on 2026-12-08, so
  treat Vercel as unverified until a build is checked.
- Deploy functions with `npm run convex:deploy:production`, which reads the gitignored
  `.env.convex-cloud-prod-2` (`CONVEX_DEPLOY_KEY`) and requires
  `POSCAL_PRODUCTION_APPROVAL=deploy:decisive-kudu-477`.
- Two backends are **frozen rollback sources** and must never receive a deploy, an import,
  or a frontend build: the previous **Convex Cloud eu-west** deployment
  (`tangible-cricket-414`, key in `.env.convex-cloud-prod`, keep until >=2027-01-05) and the
  old **self-hosted Convex on Openship VPS** (`https://convex.poscalfx.com` /
  `https://convex-http.poscalfx.com`), which is the original rollback source with its data
  untouched. Only reads (`convex export`, `convex run`) are allowed on either, and they need
  `POSCAL_PRODUCTION_APPROVAL`.
- Staging stays self-hosted (`https://convex-staging.poscalfx.com`, `.env.staging.local`).
- `scripts/guard-convex-target.mjs` enforces all of the above; `server/production.ts`
  builds the CSP from the `VITE_CONVEX_URL` / `VITE_CONVEX_SITE_URL` of the build.
- `server/csp.ts` authorizes the pre-paint inline script in `index.html` by SHA-256.
  Editing that script without updating the pin makes browsers refuse it, and the only
  symptom is a theme flash plus a console error. `server/csp.test.ts` recomputes the
  digest from `index.html`, so the suite catches the drift before release.
