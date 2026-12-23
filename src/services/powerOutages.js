export const POWER_OUTAGES_API_BASE = 'https://industrial-hub.duckdns.org/api/power-outages';

export const DEFAULT_POWER_OUTAGES_CONFIG = {
  region: 'kyiv',
  queue: '1.1',
  remindersEnabled: false,
  remind15Min: true,
  remind5Min: true,
  remindEmergency: true,
  remindPowerOn: false,
  soundEnabled: true,
  overlayPosition: 'top-center'
};

export const REGION_NAMES_EN = {
  kyiv: 'Kyiv',
  kyiv_region: 'Kyiv Region',
  dnipro: 'Dnipropetrovsk Region (DTEK)',
  dnipro_cek: 'Dnipropetrovsk Region (CEK)',
  odesa: 'Odesa Region',
  lviv: 'Lviv Region',
  kharkiv: 'Kharkiv Region',
  poltava: 'Poltava Region',
  cherkasy: 'Cherkasy Region',
  zaporizhzhia: 'Zaporizhzhia Region',
  vinnytsia: 'Vinnytsia Region',
  zhytomyr: 'Zhytomyr Region',
  rivne: 'Rivne Region',
  khmelnytskyi: 'Khmelnytskyi Region',
  ivano_frankivsk: 'Ivano-Frankivsk Region',
  zakarpattia: 'Zakarpattia Region',
  ternopil: 'Ternopil Region',
  chernihiv: 'Chernihiv Region',
  kirovohrad: 'Kirovohrad Region',
  volyn: 'Volyn Region',
  sumy: 'Sumy Region',
  mykolaiv: 'Mykolaiv Region',
  chernivtsi: 'Chernivtsi Region'
};

const STANDARD_QUEUES = [
  '1.1', '1.2', '2.1', '2.2', '3.1', '3.2',
  '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'
];

const CHERNIVTSI_QUEUES = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'
];

export const FALLBACK_REGIONS = [
  { id: 'kyiv', nameUk: 'м. Київ', nameRu: 'г. Киев', operator: 'ДТЕК Київські електромережі (YASNO)', defaultQueues: STANDARD_QUEUES },
  { id: 'kyiv_region', nameUk: 'Київська область', nameRu: 'Киевская область', operator: 'ДТЕК Київські регіональні електромережі', defaultQueues: STANDARD_QUEUES },
  { id: 'dnipro', nameUk: 'Дніпропетровська область (ДТЕК ДнЕМ)', nameRu: 'Днепропетровская область (ДТЭК ДнЭМ)', operator: 'ДТЕК Дніпровські електромережі (YASNO)', defaultQueues: STANDARD_QUEUES },
  { id: 'dnipro_cek', nameUk: 'Дніпропетровська область (ЦЕК)', nameRu: 'Днепропетровская область (ЦЭК)', operator: 'ПрАТ «ПЕЕМ «ЦЕК» (YASNO)', defaultQueues: STANDARD_QUEUES },
  { id: 'odesa', nameUk: 'Одеська область', nameRu: 'Одесская область', operator: 'ДТЕК Одеські електромережі', defaultQueues: STANDARD_QUEUES },
  { id: 'lviv', nameUk: 'Львівська область', nameRu: 'Львовская область', operator: 'ПрАТ «Львівобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'kharkiv', nameUk: 'Харківська область', nameRu: 'Харьковская область', operator: 'АТ «Харківобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'poltava', nameUk: 'Полтавська область', nameRu: 'Полтавская область', operator: 'АТ «Полтаваобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'cherkasy', nameUk: 'Черкаська область', nameRu: 'Черкасская область', operator: 'ПАТ «Черкасиобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'zaporizhzhia', nameUk: 'Запорізька область', nameRu: 'Запорожская область', operator: 'ПАТ «Запоріжжяобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'vinnytsia', nameUk: 'Вінницька область', nameRu: 'Винницкая область', operator: 'АТ «Вінницяобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'zhytomyr', nameUk: 'Житомирська область', nameRu: 'Житомирская область', operator: 'АТ «Житомиробленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'rivne', nameUk: 'Рівненська область', nameRu: 'Ровенская область', operator: 'ПрАТ «Рівнеобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'khmelnytskyi', nameUk: 'Хмельницька область', nameRu: 'Хмельницкая область', operator: 'АТ «Хмельницькобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'ivano_frankivsk', nameUk: 'Івано-Франківська область', nameRu: 'Ивано-Франковская область', operator: 'АТ «Прикарпаттяобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'zakarpattia', nameUk: 'Закарпатська область', nameRu: 'Закарпатская область', operator: 'ПрАТ «Закарпаттяобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'ternopil', nameUk: 'Тернопільська область', nameRu: 'Тернопольская область', operator: 'АТ «Тернопільобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'chernihiv', nameUk: 'Чернігівська область', nameRu: 'Черниговская область', operator: 'АТ «Чернігівобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'kirovohrad', nameUk: 'Кіровоградська область', nameRu: 'Кировоградская область', operator: 'ПрАТ «Кіровоградобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'volyn', nameUk: 'Волинська область', nameRu: 'Волынская область', operator: 'ПрАТ «Волиньобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'sumy', nameUk: 'Сумська область', nameRu: 'Сумская область', operator: 'АТ «Сумиобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'mykolaiv', nameUk: 'Миколаївська область', nameRu: 'Николаевская область', operator: 'АТ «Миколаївобленерго»', defaultQueues: STANDARD_QUEUES },
  { id: 'chernivtsi', nameUk: 'Чернівецька область', nameRu: 'Черновицкая область', operator: 'АТ «Чернівціобленерго»', defaultQueues: CHERNIVTSI_QUEUES }
];

const SOURCE_LABELS = {
  yasno_api: 'YASNO API',
  uapowerguardkit_github: 'DTEK / UA PowerGuard',
  baskerville_github: 'DTEK Open Data',
  oe_outage_data: 'Oblenergo Open Data',
  eos_ua_github: 'EOS UA Open Data',
  gpv_zoe_github: 'Zaporizhzhiaoblenergo',
  gpv_voe_github: 'Vinnytsiaoblenergo'
};

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRegions() {
  const data = await fetchJsonWithTimeout(`${POWER_OUTAGES_API_BASE}/regions`);
  if (!data || !data.success || !Array.isArray(data.regions)) {
    throw new Error(data?.error || 'Failed to load regions');
  }
  return data.regions;
}

export async function fetchSchedule(region, queue) {
  const params = new URLSearchParams({ region: region || 'kyiv' });
  if (queue) params.set('queue', queue);
  const data = await fetchJsonWithTimeout(`${POWER_OUTAGES_API_BASE}/schedule?${params.toString()}`);
  if (!data || !data.success) {
    throw new Error(data?.error || 'Failed to load schedule');
  }
  return data;
}

export function getRegionDisplayName(regionObj, lang = 'ru') {
  if (!regionObj) return '';
  const l = String(lang || 'ru').toLowerCase();
  if (l.startsWith('ua') || l.startsWith('uk')) {
    return regionObj.nameUk || regionObj.nameRu || regionObj.id;
  }
  if (l.startsWith('en')) {
    return REGION_NAMES_EN[regionObj.id] || regionObj.nameUk || regionObj.id;
  }
  return regionObj.nameRu || regionObj.nameUk || regionObj.id;
}

export function getSourceDisplayName(source) {
  if (!source) return '—';
  return SOURCE_LABELS[source] || source;
}

const kyivFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

export function getKyivTimeInfo(nowMs = Date.now()) {
  const parts = kyivFormatter.formatToParts(new Date(nowMs));
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  let hours = Number(map.hour) || 0;
  if (hours === 24) hours = 0;
  const minutes = Number(map.minute) || 0;
  const seconds = Number(map.second) || 0;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    hours,
    minutes,
    seconds,
    totalMinutes: hours * 60 + minutes + seconds / 60,
    hhmm: `${pad(hours)}:${pad(minutes)}`
  };
}

export function computeLiveStatus(todaySchedule, tomorrowSchedule, nowMs = Date.now()) {
  const allSlots = [
    ...(todaySchedule?.slots || []),
    ...(tomorrowSchedule?.slots || [])
  ]
    .map((s) => ({
      ...s,
      startMs: Date.parse(s.startsAt),
      endMs: Date.parse(s.endsAt)
    }))
    .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const stitched = [];
  for (const s of allSlots) {
    const prev = stitched[stitched.length - 1];
    if (prev && prev.type === s.type && Math.abs(s.startMs - prev.endMs) <= 60 * 1000) {
      prev.endMs = Math.max(prev.endMs, s.endMs);
      prev.endsAt = s.endsAt;
      prev.end = s.end;
    } else {
      stitched.push({ ...s });
    }
  }

  let currentStatus = 'unknown';
  let nextEvent = null;
  let activeSlot = null;
  let upcomingSlot = null;

  if (todaySchedule?.status === 'emergency_shutdowns') {
    currentStatus = 'emergency';
  } else {
    activeSlot = stitched.find((s) => nowMs >= s.startMs && nowMs < s.endMs) || null;
    if (activeSlot) {
      if (activeSlot.type === 'emergency') currentStatus = 'emergency';
      else if (activeSlot.type === 'possible') currentStatus = 'possible_off';
      else currentStatus = 'off';

      const remainingMs = Math.max(0, activeSlot.endMs - nowMs);
      nextEvent = {
        type: 'on',
        startsAt: activeSlot.endsAt,
        time: activeSlot.end,
        remainingMs,
        inMinutes: Math.max(0, Math.round(remainingMs / 60000)),
        slotType: activeSlot.type
      };
    } else {
      if (todaySchedule?.status === 'schedule_applies' || todaySchedule?.status === 'no_outages') {
        currentStatus = 'on';
      } else {
        currentStatus = 'unknown';
      }

      upcomingSlot = stitched.find((s) => s.startMs > nowMs) || null;
      if (upcomingSlot) {
        const remainingMs = Math.max(0, upcomingSlot.startMs - nowMs);
        nextEvent = {
          type: 'off',
          startsAt: upcomingSlot.startsAt,
          time: upcomingSlot.start,
          remainingMs,
          inMinutes: Math.max(0, Math.round(remainingMs / 60000)),
          slotType: upcomingSlot.type
        };
      }
    }
  }

  return { currentStatus, nextEvent, activeSlot, upcomingSlot };
}

export function calculateTotalOutageMinutes(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return 0;
  return slots.reduce((sum, s) => {
    const start = Number(s.startMinute);
    const end = Number(s.endMinute);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      return sum + (end - start);
    }
    return sum;
  }, 0);
}

export function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatDurationMinutes(totalMins, { h = 'ч', m = 'м' } = {}) {
  const mins = Math.max(0, Math.round(totalMins));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem} ${m}`;
  if (rem === 0) return `${hours} ${h}`;
  return `${hours} ${h} ${rem} ${m}`;
}
