/**
 * Fire-and-forget anonymized conveyor template submission.
 * Sends ONLY game filter settings (name, optional categoryName, items, source).
 * Never sends user_id, email, HWID, or any personal data.
 */

const TELEMETRY_URL = 'https://industrial-hub.duckdns.org/api/conveyors/telemetry';

export function submitConveyorTemplateTelemetry(conveyorData, categoryName = '') {
  try {
    if (!conveyorData || typeof conveyorData !== 'object') return;
    const name = String(conveyorData.title || conveyorData.titleEn || conveyorData.titleUa || '').trim();
    const rawItems = Array.isArray(conveyorData.items) ? conveyorData.items : [];
    if (!name || rawItems.length === 0) return;

    const items = rawItems
      .slice(0, 30)
      .map((i) => ({
        itemShortname: i.itemShortname ? String(i.itemShortname).slice(0, 80) : null,
        targetCategory: i.targetCategory ? String(i.targetCategory).slice(0, 40) : null,
        targetCategoryId:
          i.targetCategoryId !== undefined && i.targetCategoryId !== null && Number.isFinite(Number(i.targetCategoryId))
            ? Number(i.targetCategoryId)
            : null,
        min: Math.max(0, Math.floor(Number(i.min) || 0)),
        max: Math.max(0, Math.floor(Number(i.max) || 0)),
        buffer: Math.max(0, Math.floor(Number(i.buffer) || 0)),
      }))
      .filter((i) => i.itemShortname || i.targetCategory);

    if (items.length === 0) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;

    fetch(TELEMETRY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.slice(0, 120),
        categoryName: categoryName ? String(categoryName).trim().slice(0, 80) : undefined,
        items,
        source: 'desktop',
      }),
      signal: controller ? controller.signal : undefined,
    })
      .catch(() => {})
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  } catch {
    // Strictly silent fire-and-forget
  }
}
