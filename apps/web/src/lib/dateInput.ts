import type { Locale } from '@/types/common.types';

export type DatePickerMode = 'date' | 'datetime-local';

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const DMY_DATE_RE = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/;
const DMY_DATETIME_RE = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})[\s,T]+(\d{1,2}):(\d{2})$/;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidTime(hour: number, minute: number): boolean {
  return Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function todayVnIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function nowVnTime(now: Date = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return {
    hour: Number.isFinite(hour) ? hour % 24 : 0,
    minute: Number.isFinite(minute) ? minute % 60 : 0,
  };
}

export function parseDateValue(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const isoMatch = ISO_DATE_RE.exec(text);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? toIsoDate(year, month, day) : null;
  }

  const dmyMatch = DMY_DATE_RE.exec(text);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isValidCalendarDate(year, month, day) ? toIsoDate(year, month, day) : null;
  }

  const digits = text.replace(/\D/g, '');
  if (digits.length === 8) {
    const day = Number(digits.slice(0, 2));
    const month = Number(digits.slice(2, 4));
    const year = Number(digits.slice(4, 8));
    if (isValidCalendarDate(year, month, day)) return toIsoDate(year, month, day);
  }

  return null;
}

export function parseDateTimeValue(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const isoMatch = ISO_DATETIME_RE.exec(text);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    if (isValidCalendarDate(year, month, day) && isValidTime(hour, minute)) {
      return `${toIsoDate(year, month, day)}T${pad2(hour)}:${pad2(minute)}`;
    }
    return null;
  }

  const dmyMatch = DMY_DATETIME_RE.exec(text);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hour = Number(dmyMatch[4]);
    const minute = Number(dmyMatch[5]);
    if (isValidCalendarDate(year, month, day) && isValidTime(hour, minute)) {
      return `${toIsoDate(year, month, day)}T${pad2(hour)}:${pad2(minute)}`;
    }
    return null;
  }

  const digits = text.replace(/\D/g, '');
  if (digits.length === 12) {
    const day = Number(digits.slice(0, 2));
    const month = Number(digits.slice(2, 4));
    const year = Number(digits.slice(4, 8));
    const hour = Number(digits.slice(8, 10));
    const minute = Number(digits.slice(10, 12));
    if (isValidCalendarDate(year, month, day) && isValidTime(hour, minute)) {
      return `${toIsoDate(year, month, day)}T${pad2(hour)}:${pad2(minute)}`;
    }
  }

  return null;
}

export function parsePickerValue(raw: string, mode: DatePickerMode): string | null {
  return mode === 'datetime-local' ? parseDateTimeValue(raw) : parseDateValue(raw);
}

export function normalizeIncomingIso(raw: string | number | readonly string[] | undefined, mode: DatePickerMode): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (mode === 'datetime-local') {
    const parsed = parseDateTimeValue(trimmed);
    return parsed ?? '';
  }
  const parsed = parseDateValue(trimmed.slice(0, 10));
  return parsed ?? '';
}

export function formatIsoForDisplay(iso: string, mode: DatePickerMode): string {
  if (!iso) return '';
  if (mode === 'datetime-local') {
    const match = ISO_DATETIME_RE.exec(iso.trim());
    if (!match) return '';
    return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
  }
  const match = ISO_DATE_RE.exec(iso.trim().slice(0, 10));
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function parseTypedSegments(raw: string, mode: DatePickerMode) {
  let day = '';
  let month = '';
  let year = '';
  let hour = '';
  let minute = '';
  let stage: 'day' | 'month' | 'year' | 'hour' | 'minute' = 'day';

  for (const ch of raw) {
    const isDigit = ch >= '0' && ch <= '9';
    const isDateSep = ch === '/' || ch === '-' || ch === '.';
    const isTimeSep = ch === ':';
    const isSpace = ch === ' ' || ch === 'T';

    if (stage === 'day') {
      if (isDigit) {
        if (day.length === 0) {
          if (ch >= '4' && ch <= '9') {
            day = `0${ch}`;
            stage = 'month';
          } else {
            day = ch;
          }
        } else {
          if (day === '0' && ch === '0') continue;
          day += ch;
          stage = 'month';
        }
      } else if (isDateSep && day.length === 1 && day !== '0') {
        day = `0${day}`;
        stage = 'month';
      }
      continue;
    }

    if (stage === 'month') {
      if (isDigit) {
        if (month.length === 0) {
          if (ch >= '2' && ch <= '9') {
            month = `0${ch}`;
            stage = 'year';
          } else {
            month = ch;
          }
        } else {
          if (month === '0' && ch === '0') continue;
          month += ch;
          stage = 'year';
        }
      } else if (isDateSep && month.length === 1 && month !== '0') {
        month = `0${month}`;
        stage = 'year';
      }
      continue;
    }

    if (stage === 'year') {
      if (isDigit) {
        year += ch;
        if (year.length === 4) {
          if (mode === 'datetime-local') stage = 'hour';
          else break;
        }
      } else if (isSpace && year.length === 4 && mode === 'datetime-local') {
        stage = 'hour';
      }
      continue;
    }

    if (stage === 'hour') {
      if (isDigit) {
        if (hour.length === 0) {
          if (ch >= '3' && ch <= '9') {
            hour = `0${ch}`;
            stage = 'minute';
          } else {
            hour = ch;
          }
        } else {
          hour += ch;
          stage = 'minute';
        }
      } else if (isTimeSep && hour.length === 1) {
        hour = `0${hour}`;
        stage = 'minute';
      }
      continue;
    }

    if (stage === 'minute') {
      if (isDigit) {
        minute += ch;
        if (minute.length === 2) break;
      }
    }
  }

  return { day, month, year, hour, minute };
}

export function formatTypedDateInput(nextRaw: string, prevDisplay: string, mode: DatePickerMode): string {
  const trimmed = nextRaw.trim();
  if (!trimmed) return '';

  // Immediate conversion if user pastes an ISO date or datetime string.
  if (mode === 'datetime-local' && ISO_DATETIME_RE.test(trimmed)) {
    const parsed = parseDateTimeValue(trimmed);
    if (parsed) return formatIsoForDisplay(parsed, 'datetime-local');
  }
  if (mode === 'date' && ISO_DATE_RE.test(trimmed)) {
    const parsed = parseDateValue(trimmed);
    if (parsed) return formatIsoForDisplay(parsed, 'date');
  }

  // Natural backspace from the end: keep erased prefix without snapping separators or padding back.
  if (nextRaw.length < prevDisplay.length && prevDisplay.startsWith(nextRaw)) {
    return nextRaw;
  }

  // Deleting inside the string without adding new characters.
  if (nextRaw.length < prevDisplay.length && !/\d/.test(nextRaw)) {
    return '';
  }

  const { day, month, year, hour, minute } = parseTypedSegments(nextRaw, mode);
  if (!day) return '';

  if (mode === 'date') {
    if (day.length < 2) return day;
    if (!month) return `${day}/`;
    if (month.length < 2) return `${day}/${month}`;
    if (!year) return `${day}/${month}/`;
    return `${day}/${month}/${year}`;
  }

  if (day.length < 2) return day;
  if (!month) return `${day}/`;
  if (month.length < 2) return `${day}/${month}`;
  if (!year) return `${day}/${month}/`;
  if (year.length < 4) return `${day}/${month}/${year}`;
  if (!hour) return `${day}/${month}/${year} `;
  if (hour.length < 2) return `${day}/${month}/${year} ${hour}`;
  if (!minute) return `${day}/${month}/${year} ${hour}:`;
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

export function isIsoDateInBounds(isoDate: string, min?: string, max?: string): boolean {
  const day = isoDate.slice(0, 10);
  if (!ISO_DATE_RE.test(day)) return false;
  const minDay = min?.trim().slice(0, 10);
  const maxDay = max?.trim().slice(0, 10);
  if (minDay && ISO_DATE_RE.test(minDay) && day < minDay) return false;
  if (maxDay && ISO_DATE_RE.test(maxDay) && day > maxDay) return false;
  return true;
}

export function isIsoValueInBounds(isoValue: string, mode: DatePickerMode, min?: string, max?: string): boolean {
  if (!isIsoDateInBounds(isoValue, min, max)) return false;
  if (mode === 'datetime-local') {
    const minVal = min?.trim();
    const maxVal = max?.trim();
    if (minVal && ISO_DATETIME_RE.test(minVal) && isoValue < minVal.slice(0, 16)) return false;
    if (maxVal && ISO_DATETIME_RE.test(maxVal) && isoValue > maxVal.slice(0, 16)) return false;
  }
  return true;
}

export function buildCalendarMonth(year: number, month: number, todayIso: string = todayVnIso()): CalendarCell[] {
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6.
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const startDate = new Date(Date.UTC(year, month - 1, 1 - startOffset));
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i++) {
    const current = new Date(startDate.getTime() + i * 86400000);
    const y = current.getUTCFullYear();
    const m = current.getUTCMonth() + 1;
    const d = current.getUTCDate();
    const iso = toIsoDate(y, m, d);
    cells.push({
      iso,
      day: d,
      inMonth: y === year && m === month,
      isToday: iso === todayIso,
    });
  }
  return cells;
}

export function buildYearOptions(min?: string, max?: string, referenceYear?: number): number[] {
  const fallbackYear = referenceYear ?? Number(todayVnIso().slice(0, 4));
  const minYearParsed = min && /^\d{4}/.test(min) ? Number(min.slice(0, 4)) : 1900;
  const maxYearParsed = max && /^\d{4}/.test(max) ? Number(max.slice(0, 4)) : fallbackYear + 10;
  const low = Math.max(1900, Math.min(minYearParsed, maxYearParsed));
  const high = Math.min(2100, Math.max(minYearParsed, maxYearParsed));
  const years: number[] = [];
  for (let y = high; y >= low; y--) {
    years.push(y);
  }
  return years;
}

export function weekdayShortLabels(locale: Locale): readonly string[] {
  switch (locale) {
    case 'vi':
      return ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    case 'zh':
      return ['一', '二', '三', '四', '五', '六', '日'];
    case 'ko':
      return ['월', '화', '수', '목', '금', '토', '일'];
    case 'en':
    default:
      return ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  }
}

export function monthShortLabels(locale: Locale): readonly string[] {
  if (locale === 'vi') {
    return Array.from({ length: 12 }, (_, idx) => `Thg ${idx + 1}`);
  }
  if (locale === 'zh') {
    return Array.from({ length: 12 }, (_, idx) => `${idx + 1}月`);
  }
  if (locale === 'ko') {
    return Array.from({ length: 12 }, (_, idx) => `${idx + 1}월`);
  }
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
}
