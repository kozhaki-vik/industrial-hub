export function sanitizePathForLog(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/([A-Za-z]:\\Users\\)([^\\/\s?#&"']+)/gi, '$1<user>')
    .replace(/([A-Za-z]:\/Users\/)([^\\/\s?#&"']+)/gi, '$1<user>')
    .replace(/(\/(?:Users|home)\/)([^\\/\s?#&"']+)/g, '$1<user>');
}

export function getSafeCurrentRoute() {
  if (typeof window === 'undefined' || !window.location) return 'unknown';
  try {
    if (window.location.protocol === 'file:') {
      const hashRoute = (window.location.hash || '#/').replace(/^#/, '') || '/';
      return `app://${sanitizePathForLog(hashRoute)}`;
    }
    return sanitizePathForLog(window.location.href);
  } catch {
    return 'unknown';
  }
}
