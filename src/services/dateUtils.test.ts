import { describe, expect, it } from 'vitest';
import {
  addCalendarDaysIso,
  calendarDaysBetweenIso,
  formatLocalDate,
  isValidIsoDate,
  startOfWeekIso,
} from './dateUtils';

describe('dateUtils', () => {
  it('formats local calendar date without shifting backward in UTC+8 early morning', () => {
    // 2026-07-20 00:30 local time
    const localEarlyMorning = new Date(2026, 6, 20, 0, 30, 0);
    expect(formatLocalDate(localEarlyMorning)).toBe('2026-07-20');
  });

  it('computes Monday-to-Sunday week bounds accurately regardless of timezone', () => {
    // 2026-07-20 is Monday, 2026-07-26 is Sunday
    expect(startOfWeekIso('2026-07-20')).toBe('2026-07-20');
    expect(addCalendarDaysIso(startOfWeekIso('2026-07-20'), 6)).toBe('2026-07-26');

    expect(startOfWeekIso('2026-07-22')).toBe('2026-07-20');
    expect(startOfWeekIso('2026-07-26')).toBe('2026-07-20');
    expect(addCalendarDaysIso(startOfWeekIso('2026-07-26'), 6)).toBe('2026-07-26');
  });

  it('validates ISO dates strictly and rejects impossible calendar dates', () => {
    expect(isValidIsoDate('2026-07-20')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate('not-a-date')).toBe(false);
  });

  it('calculates calendar day differences safely', () => {
    expect(calendarDaysBetweenIso('2026-07-03', '2026-07-06')).toBe(3);
    expect(calendarDaysBetweenIso('2026-07-06', '2026-07-03')).toBe(0);
    expect(calendarDaysBetweenIso('2026-07-03', '')).toBeNull();
  });
});
