// 統一處理 YYYY-MM-DD 本地日期與純日期運算，避免在 UTC+8 等非 UTC 時區
// 因 new Date().toISOString().slice(0, 10) 或本地/UTC 混用造成日期位移。

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface IsoDateParts {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
}

export function parseIsoDateParts(iso: string | null | undefined): IsoDateParts | null {
  if (typeof iso !== 'string') return null;
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidIsoDate(iso: string | null | undefined): iso is string {
  return parseIsoDateParts(iso) !== null;
}

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localTodayIso(now: Date = new Date()): string {
  return formatLocalDate(now);
}

function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addCalendarDaysIso(iso: string, days: number): string | null {
  const parts = parseIsoDateParts(iso);
  if (!parts || !Number.isFinite(days)) return null;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + Math.trunc(days)));
  return formatUtcDate(date);
}

export function calendarDaysBetweenIso(startIso: string, endIso: string): number | null {
  const start = parseIsoDateParts(startIso);
  const end = parseIsoDateParts(endIso);
  if (!start || !end) return null;
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

// 取得該日期所屬週的週一（以週一為一週起點）。
export function startOfWeekIso(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = date.getUTCDay(); // 0=日, 1=一 ... 6=六
  const diffToMonday = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diffToMonday);
  return formatUtcDate(date);
}
