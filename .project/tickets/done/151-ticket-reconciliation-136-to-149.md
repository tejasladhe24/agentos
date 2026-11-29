# 151 — Ticket reconciliation: promote covered in-progress → done (136–139, 141–149)

**Status:** done

## Goal

Run the **ticket reconciliation** process for the Shell UI, event-bus, auth, and storage batch: move in-progress tickets whose implementations are merged into `dev` from `in-progress/` → `done/`, and set `**Status:** done`.

## Depends on

- None (process chore). User-authorized reconciliation for the covered batch.

## Candidates

Verified against git history on `dev`. **150** stays in `in-progress/` (WIP on `feat/150-default-org-on-signup`, not merged). Nothing else in `todo/` is implemented; those tickets stay in `todo/`.

| Ticket  | Title                                                         | Commit / PR                |
| ------- | ------------------------------------------------------------- | -------------------------- |
| **136** | Full-page Approvals and Extensions Manager                    | `2044369` feat(136) (#132) |
| **137** | Global right sheet contribution (`ui/right-sheet`)            | `c282fea` feat(137) (#129) |
| **138** | Notifications right-sheet inbox UI                            | `cc8f79f` feat(138) (#131) |
| **139** | Extension errors/warnings → notifications inbox               | `f79c608` feat(139) (#130) |
| **141** | Events builtin auth + org scope                               | `8841f76` feat(141) (#135) |
| **142** | Shell-brokered extension UI event bus                         | `f18f175` feat(142) (#136) |
| **143** | Replace `BroadcastChannel` with bus-backed shared state       | `cd2e276` feat(143) (#137) |
| **144** | Remove cross-extension direct calls                           | `b9f5ffd` feat(144) (#138) |
| **145** | Frontend performance (HITL events, lazy frames, theme)        | `8e10a9e` feat(145) (#139) |
| **146** | UI and code consistency cleanup                               | `233ccad` feat(146) (#140) |
| **147** | Auth email verification                                       | `a0fbb25` feat(147) (#142) |
| **148** | Postgres-only storage (remove SQLite defaults)                | `bcdf55c` feat(148) (#143) |
| **149** | Forward email/SMS provider env; fail closed without provider  | `eb45f5b` fix(149) (#144)  |

Unchecked / partial boxes left as-is in the moved files:

- **136** — three live-navigation Done-when boxes still unchecked (code + unit tests merged; live UI check was pending)
- **137**–**139** — Done-when boxes were never ticked in the ticket files; PRs merged with code evidence present
- **146** — `tmp/twilio-recovery-code.txt` not deleted (needs a human to confirm the vault copy); deliberate leftovers noted under “As built”

**140** remains in `todo/` (durable functions runtime — not started).

## Done when

- [x] Each covered ticket file is moved `in-progress/` → `done/`
- [x] Each moved file has `**Status:** done`
- [x] Incomplete tickets remain: `todo/` unchanged for unimplemented work; `in-progress/` keeps **150**
- [x] [`.project/tickets/README.md`](../README.md) open-set note updated
- [x] No product code changes — docs/ticket-folder moves only

## Covered in this reconciliation

- Promoted **136**–**139**, **141**–**149** → `done/` with `**Status:** done`
- `in-progress/` retains **150** only
- `todo/` unchanged (none of those tickets are implemented)
