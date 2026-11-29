# 161 — Chore: Secrets page centered max-width layout

**Status:** in-progress

## Goal

Update the **Secrets** extension page so its content sits in a **centered, max-width column** matching the Approvals page (`mx-auto` + `max-w-screen-md`), instead of stretching full-bleed across the workspace.

## Depends on

- Ticket **98** (Secrets manager UI) — done
- Ticket **136** (Approvals full-page layout reference) — done

## Scope

1. **Layout** — In `packages/core/builtins/secrets/ui/components/secrets-manager.tsx` (and/or the secrets `ui/page.tsx` wrapper if needed), wrap page content in the same centered container pattern used by Approvals (`packages/core/builtins/hitl/ui/page.tsx`): outer full-height background + inner `mx-auto w-full max-w-screen-md` column with padding.
2. **Parity** — Keep existing Secrets behavior (toolbar, table, dialogs, master-key banner, forbidden/error/loading states); this ticket is layout-only.
3. **Tests** — Adjust or add a unit assertion that the Secrets page renders `max-w-screen-md` (mirror Approvals page test).

## Out of scope

- Redesigning Secrets table/toolbar UX or copy
- Applying the same layout to other builtins (audit, email, files, etc.) unless already matching

## Done when

- [x] Secrets page content is centered with `max-w-screen-md` like Approvals
- [x] Unit test covers the max-width container
- [x] `bun run ci` green

## Verify

- `bun run ci`
- Local `agentos dev` → open Secrets → confirm content is centered and capped at screen-md width (not full-bleed)
