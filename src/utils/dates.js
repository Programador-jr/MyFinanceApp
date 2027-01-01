function isValidObjectId(value) {
  return /^[a-f\d]{24}$/i.test(String(value || "").trim());
}

function parseTzOffsetMinutes(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  // Clamp valid IANA timezone offsets (-14h to +14h)
  return Math.max(-840, Math.min(840, Math.trunc(n)));
}

/**
 * Returns half-open UTC date range [start, endExclusive) for a calendar month.
 * tzOffsetMinutes follows JS Date.getTimezoneOffset() convention (e.g. BRT UTC-3 = 180).
 */
function getMonthRange(year, month, tzOffsetMinutes = 0) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12 || y < 1970 || y > 2200) {
    return null;
  }

  const offsetMs = parseTzOffsetMinutes(tzOffsetMinutes) * 60 * 1000;
  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0) + offsetMs);
  const endExclusive = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) + offsetMs);
  return { start, endExclusive };
}

function getYearRange(year, tzOffsetMinutes = 0) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1970 || y > 2200) {
    return null;
  }

  const offsetMs = parseTzOffsetMinutes(tzOffsetMinutes) * 60 * 1000;
  const start = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0) + offsetMs);
  const endExclusive = new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0, 0) + offsetMs);
  return { start, endExclusive };
}

function parseDateSafe(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  const raw = String(value).trim();
  if (!raw) return null;

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]) - 1;
    const day = Number(ymd[3]);
    const parsed = new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Adds months without JS Date overflow (e.g. Jan 31 + 1 month => Feb 28/29).
 */
function addMonthsClamped(baseDate, months = 1) {
  const date = parseDateSafe(baseDate);
  if (!date) return null;

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();
  const ms = date.getUTCMilliseconds();

  const totalMonths = year * 12 + month + Math.trunc(Number(months) || 0);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay, hours, minutes, seconds, ms));
}

function addYearsClamped(baseDate, years = 1) {
  return addMonthsClamped(baseDate, (Math.trunc(Number(years) || 0)) * 12);
}

function toUtcDateKey(dateLike = new Date()) {
  const date = parseDateSafe(dateLike) || new Date();
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

module.exports = {
  isValidObjectId,
  parseTzOffsetMinutes,
  getMonthRange,
  getYearRange,
  parseDateSafe,
  addMonthsClamped,
  addYearsClamped,
  toUtcDateKey,
};
