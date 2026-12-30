const MSK_OFFSET_MS = 3 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

const WEEKDAY_ALIASES = {
  'воскресенье': 0, 'вс': 0, 'неділя': 0, 'нд': 0, 'sunday': 0, 'sun': 0,
  'понедельник': 1, 'пн': 1, 'понеділок': 1, 'monday': 1, 'mon': 1,
  'вторник': 2, 'вт': 2, 'вівторок': 2, 'tuesday': 2, 'tue': 2,
  'среда': 3, 'ср': 3, 'середа': 3, 'wednesday': 3, 'wed': 3,
  'четверг': 4, 'чт': 4, 'четвер': 4, 'thursday': 4, 'thu': 4,
  'пятница': 5, 'пт': 5, 'пʼятниця': 5, "п'ятниця": 5, 'friday': 5, 'fri': 5,
  'суббота': 6, 'сб': 6, 'субота': 6, 'saturday': 6, 'sat': 6
};

function parseWeekday(dayInput) {
  if (dayInput === null || dayInput === undefined || dayInput === '') return null;
  if (typeof dayInput === 'number' && Number.isInteger(dayInput) && dayInput >= 0 && dayInput <= 6) {
    return dayInput;
  }
  const raw = String(dayInput).trim().toLowerCase();
  if (/^[0-6]$/.test(raw)) return parseInt(raw, 10);
  return Object.prototype.hasOwnProperty.call(WEEKDAY_ALIASES, raw) ? WEEKDAY_ALIASES[raw] : null;
}

/**
 * Computes the next upcoming Unix timestamp (seconds) for an MSK (UTC+3) weekday + HH:MM time.
 */
export function computeNextMskTimestamp(dayInput, timeStr, nowMs = Date.now()) {
  const rawTime = String(timeStr || '').trim();
  if (!rawTime) return null;

  const existingTag = rawTime.match(/<t:(\d+)(?::[tTdDfFR])?>/);
  if (existingTag && existingTag[1]) {
    const parsed = parseInt(existingTag[1], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  const timeMatch = rawTime.match(/^(\d{1,2})\s*[:.\-\s]\s*(\d{2})$/);
  if (!timeMatch) return null;

  const hours = parseInt(timeMatch[1], 10);
  const minutes = parseInt(timeMatch[2], 10);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  const nowMsk = new Date(nowMs + MSK_OFFSET_MS);
  const y = nowMsk.getUTCFullYear();
  const m = nowMsk.getUTCMonth();
  const d = nowMsk.getUTCDate();
  const targetDay = parseWeekday(dayInput);

  let daysToAdd = 0;
  if (targetDay !== null) {
    daysToAdd = (targetDay - nowMsk.getUTCDay() + 7) % 7;
  }

  let targetMskMs = Date.UTC(y, m, d + daysToAdd, hours, minutes, 0, 0);
  if (targetMskMs <= nowMsk.getTime()) {
    targetMskMs += (targetDay !== null ? 7 : 1) * DAY_MS;
  }

  return Math.floor((targetMskMs - MSK_OFFSET_MS) / 1000);
}

/**
 * Formats a Unix timestamp (seconds) matching Discord's <t:UNIX:style> display.
 */
export function formatDiscordTimestamp(unixSec, style = 'f', locale = 'ru-RU') {
  const ts = Number(unixSec);
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const date = new Date(ts * 1000);

  if (style === 'R') {
    const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
    const absSec = Math.abs(diffSec);
    try {
      const rtf = new Intl.RelativeTimeFormat(locale || 'ru-RU', { numeric: 'auto' });
      if (absSec < 60) return rtf.format(diffSec, 'second');
      const diffMin = Math.round(diffSec / 60);
      if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
      const diffHours = Math.round(diffSec / 3600);
      if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
      const diffDays = Math.round(diffSec / 86400);
      if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
      const diffMonths = Math.round(diffDays / 30);
      if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
      return rtf.format(Math.round(diffDays / 365), 'year');
    } catch {
      const h = Math.round(absSec / 3600);
      return diffSec >= 0 ? `через ${h} ч.` : `${h} ч. назад`;
    }
  }

  try {
    if (style === 't') {
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    }
    if (style === 'T') {
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    if (style === 'd') {
      return date.toLocaleDateString(locale);
    }
    if (style === 'D') {
      return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
    }
    if (style === 'F') {
      return date.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return date.toISOString();
  }
}
