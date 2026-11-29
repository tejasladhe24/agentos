/** Known ids shown in Auth Settings badges / selects. */
const KNOWN_LABELS: Record<string, string> = {
  system_admin: 'System Admin',
  org_admin: 'Org Admin',
  org_member: 'Org Member',
  external_viewer: 'External Viewer',
  // Legacy aliases that may still appear in older rows.
  operator: 'Operator',
  admin: 'Admin',
  owner: 'Owner',
  member: 'Member',
  viewer: 'Viewer',
  reviewer: 'Reviewer',
  sales: 'Sales',
  oidc: 'OIDC',
  saml: 'SAML',
  verified: 'Verified',
  pending: 'Pending',
};

const ACRONYMS = new Set(['oidc', 'saml', 'sso', 'api', 'rbac', 'hitl']);

/**
 * Turn machine ids (`org_admin`, `oidc`) into display labels
 * (`Org Admin`, `OIDC`). Unknown tokens are title-cased on `_` / `-` / space.
 */
export function formatAccountLabel(raw: string): string {
  const key = raw.trim();
  if (!key) return raw;
  const known = KNOWN_LABELS[key.toLowerCase()];
  if (known) return known;

  return key
    .split(/[_\s-]+/)
    .filter((part) => part.length > 0)
    .map((part) => {
      const lower = part.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}
