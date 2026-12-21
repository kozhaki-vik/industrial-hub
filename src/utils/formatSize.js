const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

/**
 * Formats byte count strictly into MB or GB (never KB/B/TB).
 * - 0 bytes -> "0 МБ" / "0 MB"
 * - > 0 and < 1 MB -> "1 МБ" / "1 MB"
 * - >= 1 MB and < 1 GB -> integer MB (e.g. "800 МБ"), or "1,0 ГБ" if rounded to 1024
 * - >= 1 GB -> 1 decimal place in GB (e.g. "5,1 ГБ", "10,2 ГБ")
 */
export function formatStorageSize(bytes, { mbLabel = 'МБ', gbLabel = 'ГБ', decimalSeparator = ',' } = {}) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) {
    return `0 ${mbLabel}`;
  }
  if (num < MB) {
    return `1 ${mbLabel}`;
  }
  if (num < GB) {
    const mb = Math.round(num / MB);
    if (mb >= 1024) {
      return `1${decimalSeparator}0 ${gbLabel}`;
    }
    return `${mb} ${mbLabel}`;
  }
  const gb = (num / GB).toFixed(1).replace('.', decimalSeparator);
  return `${gb} ${gbLabel}`;
}
