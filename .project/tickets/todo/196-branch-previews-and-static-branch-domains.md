# 196 — Per-branch preview deployments & static free branch domains

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **188** (internal CF deploy service), **194** (project environments), **195** (env deploy targets), ADR [007](../../docs/adr/007-platform-console-cloudflare-substrate.md)

## Goal

Give every git branch **per-branch preview deployments** hosted on a **dynamic, immutable deployment URL**, plus the option to bind a **free static platform subdomain** (Vercel `*.vercel.app`-style) to any branch so every new successful push/deploy on that branch automatically updates and is viewable at that stable URL.

## Scope

1. **Dynamic per-deployment URLs**
   - Every deployment (triggered by git push, CLI, or console) on any branch builds and deploys to a unique immutable URL on the platform wildcard domain (e.g. `<project>-<deploy-id>.<platform-domain>`).
   - Previous deployments remain reachable at their dynamic URLs until pruned by retention policy (enables inspection and rollback).
2. **Static free branch domains (aliases)**
   - Clients can assign one or more free static subdomains on the platform domain (e.g. `<chosen-slug>.<platform-domain>`) to a specific git branch of a project.
   - Subdomain uniqueness check across the platform (reserved slugs blocked, DNS-label validation, lowercase alphanumeric + hyphens).
   - Option to enable/disable or reassign/unbind a static branch domain from the console or CLI.
3. **Atomic alias update on deploy**
   - When a deployment on branch `B` reaches `ready`, every static branch domain bound to `(projectId, B)` atomically repoints to the new deployment target.
   - Failed builds/deploys never break the existing live deployment behind the static branch domain.
4. **Routing on hidden Cloudflare substrate**
   - Wildcard DNS + edge Worker routing table resolves both dynamic deployment hostnames and static branch alias hostnames to the target deployment's container/upstream without requiring per-branch DNS propagation waits.
   - Zero Cloudflare UI or Wrangler steps exposed to clients.
5. **Environment & secrets inheritance**
   - Branch preview deployments default to the project's `development` (or designated preview) environment config/secrets unless a branch is explicitly mapped to `release-candidate` or `production` (**194**/**195**).
6. **Console UI & APIs**
   - APIs: list deployments by branch; create/update/delete branch domain alias; validate subdomain availability.
   - Console: Project → Deployments (filter by branch, show dynamic URL + active alias badge) and Project → Domains (bind a free static `<slug>.<platform-domain>` to any branch).

## Out of scope

- Bring-your-own apex/custom domains with customer DNS verification (follow-up / white-label **126**).
- Multi-region active-active routing.

## Done when

- [ ] Pushing/deploying to any branch produces a reachable dynamic deployment URL
- [ ] A client can bind a free static `<slug>.<platform-domain>` to a branch (with uniqueness validation)
- [ ] Subsequent successful deploys on that branch automatically update the static branch URL to serve the new build
- [ ] Failed deploys leave the static branch URL serving the last good deployment
- [ ] Console UI displays both dynamic deployment URLs and bound static branch domains
- [ ] `bun run ci` green

## Verify

- Deploy branch `feat/demo` twice → two distinct dynamic URLs both resolve to their respective builds
- Bind static free domain `my-demo-branch.<platform-domain>` to `feat/demo` → points to deploy #2
- Push deploy #3 to `feat/demo` → static domain automatically serves deploy #3 while deploy #2's dynamic URL still serves deploy #2
- Push a failing build to `feat/demo` → static domain continues serving deploy #3
