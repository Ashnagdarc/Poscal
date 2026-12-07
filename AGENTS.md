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

- Frontend: Vercel and/or Openship **Poscal** project.
- Backend + database: **Convex Cloud (free tier), eu-west-1** since the 2026-12-07
  cutover — deployment `tangible-cricket-414`
  (`https://tangible-cricket-414.eu-west-1.convex.cloud` /
  `https://tangible-cricket-414.eu-west-1.convex.site`).
- Deploy functions with `npm run convex:deploy:production`, which reads the gitignored
  `.env.convex-cloud-prod` (`CONVEX_DEPLOY_KEY`) and requires
  `POSCAL_PRODUCTION_APPROVAL=deploy:tangible-cricket-414`.
- The old **self-hosted Convex on Openship VPS** (`https://convex.poscalfx.com` /
  `https://convex-http.poscalfx.com`) is **frozen**: it keeps its data untouched as the
  rollback source, so never deploy functions to it, import into it, or point a frontend
  build at it. Only reads (`convex export`, `convex run`) are allowed, and they need
  `POSCAL_PRODUCTION_APPROVAL`.
- Staging stays self-hosted (`https://convex-staging.poscalfx.com`, `.env.staging.local`).
- `scripts/guard-convex-target.mjs` enforces all of the above; `server/production.ts`
  builds the CSP from the cloud hosts.
