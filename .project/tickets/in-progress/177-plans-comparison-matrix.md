# 177 — Plans comparison matrix (Settings → Plan)

**Status:** in-progress  
**Depends on:** 124, 125  
**Related:** 178 (AI spend cents — preferred before/with this so the AI row is dollars)

## Goal

Replace the single-plan field list in Settings → Plan (`org-plan`) with a **feature × plan** comparison table. The current plan’s column shows **used / limit**; other plan columns show **limit only**.

## Scope

1. **API** — `GET /api/ext/plans/comparison`
   - `plans[]` (non-archived), `currentPlanId`, `orgId`, `plansDisabled`
   - `usage`: `seatsUsed`, `storageBytesUsed`, `aiUsed` (spend cents after **178**)
2. **UI** — rewrite `OrgPlanSection`: matrix rows Seats / Storage / AI; highlight current plan column; current-plan extensions summary
3. **Tests** — comparison payload; used/limit vs limit-only formatting

## Done when

- [x] Comparison API + org-plan matrix
- [x] Current column used/limit; other columns limits only
- [x] Tests + `bun run ci` green

## Verify

- Settings → Plan shows all plans as columns; current plan shows usage against limits
