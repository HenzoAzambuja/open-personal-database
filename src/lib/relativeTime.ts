const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function parseTimestamp(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes("T") ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a stored timestamp as a short relative label in Brazilian Portuguese.
 * SQLite timestamps without a timezone marker are interpreted as UTC, matching
 * the rest of the application's date helpers.
 */
export function formatRelativeTime(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return "—";
  const parsed = parseTimestamp(value);
  if (!parsed) return value;

  const diff = now.getTime() - parsed.getTime();
  if (!Number.isFinite(diff) || diff < MINUTE_MS) return "agora";
  if (diff < HOUR_MS) return `há ${Math.floor(diff / MINUTE_MS)} min`;
  if (diff < DAY_MS) return `há ${Math.floor(diff / HOUR_MS)} h`;

  const days = Math.floor(diff / DAY_MS);
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  return parsed.toLocaleDateString("pt-BR");
}
