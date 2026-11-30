/**
 * Resolve a dotted path against an event envelope.
 * Supports `data.foo.bar` and top-level keys on the payload wrapper.
 */
export function getPathValue(root: unknown, path: string): unknown {
  if (!path) return undefined;
  const parts = path.split('.').filter(Boolean);
  let cur: unknown = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function pathEquals(
  root: unknown,
  path: string,
  expected: unknown,
): boolean {
  const actual = getPathValue(root, path);
  return (
    Object.is(actual, expected) ||
    JSON.stringify(actual) === JSON.stringify(expected)
  );
}
