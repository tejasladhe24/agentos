import { useEffect, useState, type ReactNode } from 'react';

import { useHostAuth } from '../lib/use-host-auth';

export type CanProps = {
  permission: string;
  children: ReactNode;
  /** Shown when denied or still loading (fail closed). */
  fallback?: ReactNode;
};

export type CanManyProps = {
  permissions: string[];
  children: ReactNode;
  fallback?: ReactNode;
};

/**
 * Resolve whether `permissions` are allowed under `mode`.
 * Empty list → denied. Errors → denied (fail closed).
 */
export async function resolvePermissions(
  can: (permission: string) => Promise<boolean>,
  permissions: readonly string[],
  mode: 'all' | 'any',
): Promise<boolean> {
  const trimmed = permissions.map((p) => p.trim()).filter((p) => p.length > 0);
  if (trimmed.length === 0) return false;
  try {
    if (mode === 'any') {
      const results = await Promise.all(trimmed.map((p) => can(p)));
      return results.some(Boolean);
    }
    for (const permission of trimmed) {
      if (!(await can(permission))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Async permission gate. `null` while loading; then true/false.
 * Fail closed: loading and errors are treated as not allowed by `<Can>`.
 */
export function useCan(
  permissions: readonly string[],
  mode: 'all' | 'any' = 'all',
): boolean | null {
  const auth = useHostAuth();
  const key = `${mode}:${permissions.join('\0')}`;
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    setAllowed(null);
    const list = key
      .slice(key.indexOf(':') + 1)
      .split('\0')
      .filter(Boolean);
    const resolvedMode = key.startsWith('any:') ? 'any' : 'all';
    void resolvePermissions(auth.can, list, resolvedMode).then((ok) => {
      if (!cancelled) setAllowed(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [auth.can, key]);

  return allowed;
}

function CanGate({
  allowed,
  children,
  fallback = null,
}: {
  allowed: boolean | null;
  children: ReactNode;
  fallback?: ReactNode;
}): ReactNode {
  if (allowed !== true) return fallback;
  return children;
}

/** Show children only when `permission` is allowed. Fail closed while loading. */
export function Can({ permission, children, fallback }: CanProps): ReactNode {
  const allowed = useCan([permission], 'all');
  return (
    <CanGate allowed={allowed} fallback={fallback}>
      {children}
    </CanGate>
  );
}

/** Show children when every listed permission is allowed. */
export function CanAll({
  permissions,
  children,
  fallback,
}: CanManyProps): ReactNode {
  const allowed = useCan(permissions, 'all');
  return (
    <CanGate allowed={allowed} fallback={fallback}>
      {children}
    </CanGate>
  );
}

/** Show children when any listed permission is allowed. */
export function CanAny({
  permissions,
  children,
  fallback,
}: CanManyProps): ReactNode {
  const allowed = useCan(permissions, 'any');
  return (
    <CanGate allowed={allowed} fallback={fallback}>
      {children}
    </CanGate>
  );
}
