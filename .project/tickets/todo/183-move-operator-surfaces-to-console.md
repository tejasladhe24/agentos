# 183 — Move operator plans / usage / keys into console

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 2  
**Depends on:** **182**, **177** / **178** (plans matrix + AI spend)

## Goal

Relocate **deployment-operator** Settings (plans CRUD, cross-org AI usage, platform email/SMS/AI keys) from the product Shell into the **console**.

## Scope

1. Console pages wrapping existing plans/AI/notifications operator APIs
2. Hide or gate those entries in product Settings for `system_admin` (prefer console deep-links)
3. Keep org-admin “Your plan” comparison (**177**) in product workspace
4. Live UI QA for console + product Settings

## Done when

- [ ] Operators manage plans/usage/keys in console only
- [ ] Product Shell retains tenant-facing plan view
- [ ] `bun run ci` green

## Verify

- As system_admin, plans editor is console; as org_admin, only comparison matrix in product Settings
