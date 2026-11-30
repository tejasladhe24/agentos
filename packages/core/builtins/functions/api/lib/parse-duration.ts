const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/**
 * Parse durations like `7d`, `30m`, `500ms`. Falls back to 7 days.
 */
export function parseDurationMs(
  input: string | number | undefined,
  fallbackMs = 7 * 86_400_000,
): number {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0) {
    return input;
  }
  if (typeof input !== 'string') return fallbackMs;
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/i);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  const factor = UNIT_MS[unit];
  if (!factor || !Number.isFinite(amount)) return fallbackMs;
  return Math.floor(amount * factor);
}
