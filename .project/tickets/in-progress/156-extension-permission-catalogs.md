# 156 — Extension permission catalogs

**Status:** in-progress  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Let each extension declare itself as a **permission resource** with a fixed set of **actions**, so the policy editor can list resource → actions without free-text guessing.

## Depends on

- Epic **154**
- Ticket **101** (extension-registered settings / meta scanning) — done
- Ticket **155** (fixed roles) — can proceed in parallel after role IDs are known, but catalog API should not depend on portfolio roles

## Scope

1. **`meta.json` schema** — add a `permissions` (or `resource`) block, e.g.:

   ```json
   {
     "permissions": {
       "resource": "files",
       "label": "Files",
       "actions": [
         { "id": "read", "label": "View files" },
         { "id": "write", "label": "Upload, edit, delete" }
       ]
     }
   }
   ```

   Effective permission ids: `<resource>.<action>` (e.g. `files.read`).

2. **Registry / scan** — parse into `ExtensionMeta`; expose on scanned extensions; reject invalid ids.
3. **Catalog API** — `GET /api/ext/auth/permission-catalog` (or gateway registry field) returns the union of catalogs from **enabled** builtins + customer extensions (respect later plan enablement from **124** when present).
4. **Seed builtins** — declare catalogs for at least: `auth`, `files`, `audit`, `secrets`, `notifications`/`email`, `ai`, and other builtins that already check string permissions.
5. **Docs** — `extensions.md` + concepts: how FDEs declare permissions; naming rules (`^[a-z][a-z0-9_]*$` resource/action).

## Out of scope

- Permission groups / assignment (**157**)
- Policy editor UI (**158**)
- Changing every route to use new names (aliases OK if renaming; full enforcement pass is **159**)

## Done when

- [x] Meta schema + scanner + types
- [x] Aggregated catalog endpoint (or registry payload) usable by Settings
- [x] Builtins above ship catalogs matching today’s string permissions
- [x] Tests: invalid meta rejected; catalog lists files/ai actions
- [x] Docs updated
- [x] `bun run ci` green

## Verify

- With Files + AI enabled, catalog returns `files.read` / `files.write` and AI actions with labels
