# 178 — Platform AI limits as USD spend credits

**Status:** in-progress  
**Depends on:** 124, 125  
**Related:** 177 (comparison matrix AI row)

## Goal

Replace plan limit `aiTokensPerMonth` with a Cursor-style **monthly USD credit** (`aiSpendCentsPerMonth`). Platform AI usage draws down at **model API list prices** (tokens × $/1M → cents). Org BYOK still skips the gate.

## Scope

1. **Schema** — `aiSpendCentsPerMonth`; accept legacy `aiTokensPerMonth` on read once (map/drop)
2. **Meter** — `ai.platform.spend_cents` (+ optional `ai.org.spend_cents`); keep token fields on `ai.usage` audit
3. **Price table** — static provider+model → $/1M in/out; unknown models → conservative default; round **up** to cents
4. **Gate** — enforce spend cents; soft-warn / copy in dollars
5. **Operator UI + docs** — plans create field, builtins/cookbook

## Done when

- [x] Limits + metering in cents
- [x] Gate blocks when spend ≥ limit; BYOK skips
- [x] Docs + tests + `bun run ci` green

## Verify

- Plan with `$1.00` credit (100 cents): platform calls stop after spend; org key continues
