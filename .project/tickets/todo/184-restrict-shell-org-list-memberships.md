# 184 — Restrict product Shell org list to memberships

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 2  
**Depends on:** **182**, ADR [008](../../docs/adr/008-client-project-tenant-capability.md)

## Goal

Product Shell `session.orgs` / Organization settings show **memberships only**. Cross-tenant browse and enter-org live in the **console**.

## Scope

1. Session payload: stop injecting `listAllOrganizations` into product Shell for `system_admin`
2. Console API/UI: list tenants/orgs + enter-org (preserve `auth.operator.enter_org` audit)
3. Tests: system_admin in product Shell sees memberships; console still lists all
4. Docs: enter-org vs impersonation (builtins.md)

## Done when

- [ ] Product Organization UI is membership-scoped
- [ ] Console can enter any org
- [ ] `bun run ci` green

## Verify

- system_admin with no memberships: empty org list in product Shell; full list in console
