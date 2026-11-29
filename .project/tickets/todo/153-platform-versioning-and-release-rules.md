# 153 — Platform versioning and release rules (v0.1 baseline)

**Status:** todo

## Goal

Define and enforce a single AgentOS versioning workflow so Cursor/Claude agents handle version bumps correctly on `dev` (staging) and `main` (user-facing production), starting from **v0.1**.

## Depends on

- Ticket **31** / **32** docs+skills setup — done
- Existing git workflow skill (`agentos-git-workflow`) — update in this ticket

## Scope

1. **Versioning policy** — document SemVer policy with display shorthand:
   - Display: `v0.1`, `v0.2`, `v0.3`...
   - Package/tag: `0.1.0`, `0.2.0`, `0.3.0`...
   - Major for architectural/breaking shifts: `1.0.0`, `2.0.0`...
2. **Baseline alignment** — set workspace package versions to `0.1.0` where still `0.0.0`.
3. **CHANGELOG contract** — add/standardize root changelog format and release section flow:
   - `dev`: maintain next release section / unreleased content
   - `main`: finalize dated release notes for shipped version
4. **Agent PR rules (`dev`)** — require explicit version-impact classification in PR body (`none|patch|minor|major`), and bump versions on `dev` for non-`none` changes.
5. **Agent PR rules (`main`)** — DEPLOYMENT PRs only; no fresh bump train start in deployment PR; tag only after merge to `main` (`vX.Y.Z`).
6. **Skill updates** — update both:
   - `.agents/skills/agentos-git-workflow/SKILL.md`
   - `.cursor/skills/agentos-git-workflow/SKILL.md`
     with a required `## Version` PR-body section for both ticket PRs and deployment PRs.
7. **Docs linkage** — reference this policy from docs where release/deploy workflow is described.

## Done when

- [ ] Versioning policy documented with examples (`v0.1` progression and major jump criteria)
- [ ] Workspace versions aligned to `0.1.0` baseline
- [ ] Root changelog added/updated with agreed structure
- [ ] Git workflow skill updated in both skill locations with dev/main version rules
- [ ] PR templates/examples include required version-impact block
- [ ] Tagging rule documented: tags are created on `main` release only
- [ ] `bun run ci` green

## Verify

- Open a sample ticket PR to `dev` and confirm PR body contains:
  - version impact
  - bumped version (if applicable)
  - changelog status
- Open a sample DEPLOYMENT PR description and confirm it includes:
  - shipped version
  - changelog release status
  - post-merge tag instruction (`vX.Y.Z` on `main`)
