export const GRID_COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const MIN_FLOORS = 1;
export const MAX_FLOORS = 16;
export const METERS_PER_FLOOR = 3;
export const MAST_HEIGHT_M = 7;
export const MAX_TURBINE_RW = 150;

export const TERRAIN_CONFIGS = {
  plain: { id: 'plain', baseMin: 26, avgOffset: 28, maxOffset: 62 },
  hill: { id: 'hill', baseMin: 38, avgOffset: 28, maxOffset: 66 },
  mountain: { id: 'mountain', baseMin: 48, avgOffset: 28, maxOffset: 70 },
  water: { id: 'water', baseMin: 32, avgOffset: 28, maxOffset: 64 },
};

export function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function normalizeAngle(deg) {
  return ((deg % 360) + 360) % 360;
}

export function getGridSquare(x, y) {
  const colIdx = clamp(Math.floor(((x + 1) / 2) * GRID_COLS.length), 0, GRID_COLS.length - 1);
  const rowIdx = clamp(Math.floor(((y + 1) / 2) * 10) + 1, 1, 10);
  return `${GRID_COLS[colIdx]}${rowIdx}`;
}

export function getCardinalKey(deg) {
  const norm = normalizeAngle(deg);
  const dirs = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  const idx = Math.round(norm / 45) % 8;
  return dirs[idx];
}

export function getMapZoneKey(x, y) {
  const r = Math.hypot(x, y);
  if (r < 0.14) return 'center';
  const angleFromCenter = normalizeAngle(Math.atan2(x, -y) * (180 / Math.PI));
  const zones = ['north', 'ne', 'east', 'se', 'south', 'sw', 'west', 'nw'];
  const idx = Math.round(angleFromCenter / 45) % 8;
  return zones[idx];
}

/**
 * Calculates optimal solar panel azimuth range and output estimates
 * based on normalized map coordinates x, y in [-1, 1] (W=-1..E=+1, N=-1..S=+1).
 */
export function calculateSolarRecommendation({ x = 0.4, y = -0.4, goal = 'max_output', panelCount = 1 } = {}) {
  const cx = clamp(Number(x) || 0, -1, 1);
  const cy = clamp(Number(y) || 0, -1, 1);
  const count = clamp(Math.round(Number(panelCount) || 1), 1, 8);
  const r = Math.hypot(cx, cy);
  const isCenter = r < 0.14;

  // Bearing from base toward solar focal center (0, 0)
  let baseAngle = 0;
  if (!isCenter) {
    const dx = -cx;
    const dy = -cy;
    baseAngle = normalizeAngle(Math.atan2(dx, -dy) * (180 / Math.PI));
  }

  let centerAngle = Math.round(baseAngle);
  let halfSpread = isCenter ? 30 : 25;
  let efficiency = Math.round(92 + Math.min(r, 1) * 6);
  let peakPerPanel = 20;
  let avgPerPanel = Number((16.5 + Math.min(r, 1) * 1.5).toFixed(1));

  if (goal === 'stable_charge') {
    halfSpread = 35;
    if (!isCenter) {
      // Slightly pull bearing toward closer East (90) / West (270) horizon for steadier full-day curve
      const targetHorizon = baseAngle < 180 ? 90 : 270;
      let diff = targetHorizon - baseAngle;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      const shift = clamp(diff * 0.25, -12, 12);
      centerAngle = Math.round(normalizeAngle(baseAngle + shift));
    } else {
      centerAngle = 0;
    }
    efficiency = Math.round(86 + (1 - Math.min(r, 1) * 0.3) * 8);
    peakPerPanel = 19;
    avgPerPanel = Number((15.2 + (1 - Math.min(r, 1) * 0.2) * 1.3).toFixed(1));
  }

  centerAngle = normalizeAngle(centerAngle);
  const startAngle = Math.round(normalizeAngle(centerAngle - halfSpread));
  const endAngle = Math.round(normalizeAngle(centerAngle + halfSpread));
  const sectorWidth = halfSpread * 2;

  return {
    centerAngle,
    startAngle,
    endAngle,
    sectorWidth,
    cardinalKey: getCardinalKey(centerAngle),
    zoneKey: getMapZoneKey(cx, cy),
    gridSquare: getGridSquare(cx, cy),
    efficiency,
    peakPerPanel,
    avgPerPanel,
    totalPeak: peakPerPanel * count,
    totalAvg: Number((avgPerPanel * count).toFixed(1)),
    panelCount: count,
    isCenter,
  };
}

export function getFloorGain(floors) {
  const f = clamp(Math.round(floors), MIN_FLOORS, MAX_FLOORS);
  const linearFloors = Math.min(f, 12) - 1;
  const highFloors = Math.max(0, f - 12);
  return linearFloors * 6 + highFloors * 3;
}

export function getPowerAtFloors(floors, terrain = 'plain') {
  const cfg = TERRAIN_CONFIGS[terrain] || TERRAIN_CONFIGS.plain;
  const f = clamp(Math.round(floors), MIN_FLOORS, MAX_FLOORS);
  const gain = getFloorGain(f);

  const minPower = Math.min(130, Math.round(cfg.baseMin + gain));
  const avgPower = Math.min(146, Math.round(minPower + cfg.avgOffset * (1 - (f - 1) * 0.012)));
  const maxPower = Math.min(MAX_TURBINE_RW, Math.round(minPower + cfg.maxOffset * (1 - (f - 1) * 0.015)));

  return { minPower, avgPower, maxPower };
}

export function calculateWindTurbine({ targetPower = 80, terrain = 'plain' } = {}) {
  const safeTarget = clamp(Math.round(Number(targetPower) || 20), 10, 300);
  const validTerrain = TERRAIN_CONFIGS[terrain] ? terrain : 'plain';
  const maxAtCap = getPowerAtFloors(MAX_FLOORS, validTerrain);

  let recommendedFloors = MAX_FLOORS;
  let exceedsSingleTurbine = true;

  for (let f = MIN_FLOORS; f <= MAX_FLOORS; f += 1) {
    const out = getPowerAtFloors(f, validTerrain);
    if (out.minPower >= safeTarget) {
      recommendedFloors = f;
      exceedsSingleTurbine = false;
      break;
    }
  }

  const { minPower, avgPower, maxPower } = getPowerAtFloors(recommendedFloors, validTerrain);
  const maxGuaranteedForTerrain = maxAtCap.minPower;
  const turbinesNeeded = exceedsSingleTurbine ? Math.ceil(safeTarget / maxGuaranteedForTerrain) : 1;

  if (exceedsSingleTurbine && turbinesNeeded > 1) {
    const perTurbineTarget = Math.ceil(safeTarget / turbinesNeeded);
    let perTurbineFloors = MAX_FLOORS;
    for (let f = MIN_FLOORS; f <= MAX_FLOORS; f += 1) {
      if (getPowerAtFloors(f, validTerrain).minPower >= perTurbineTarget) {
        perTurbineFloors = f;
        break;
      }
    }
    const perOut = getPowerAtFloors(perTurbineFloors, validTerrain);
    return {
      recommendedFloors: perTurbineFloors,
      towerHeightMeters: perTurbineFloors * METERS_PER_FLOOR,
      rotorHeightMeters: perTurbineFloors * METERS_PER_FLOOR + MAST_HEIGHT_M,
      minPower: perOut.minPower,
      avgPower: perOut.avgPower,
      maxPower: perOut.maxPower,
      netMinPower: Math.max(0, perOut.minPower - 1),
      exceedsSingleTurbine,
      maxGuaranteedForTerrain,
      turbinesNeeded,
      windLevel: perOut.minPower >= 95 ? 'high' : perOut.minPower >= 60 ? 'medium' : 'low',
    };
  }

  return {
    recommendedFloors,
    towerHeightMeters: recommendedFloors * METERS_PER_FLOOR,
    rotorHeightMeters: recommendedFloors * METERS_PER_FLOOR + MAST_HEIGHT_M,
    minPower,
    avgPower,
    maxPower,
    netMinPower: Math.max(0, minPower - 1),
    exceedsSingleTurbine,
    maxGuaranteedForTerrain,
    turbinesNeeded,
    windLevel: minPower >= 95 ? 'high' : minPower >= 60 ? 'medium' : 'low',
  };
}

/**
 * SVG polar helper: 0 deg = North (12 o'clock), clockwise positive.
 */
export function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function describeArc(cx, cy, r, startAngle, endAngle) {
  const sweep = normalizeAngle(endAngle - startAngle);
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = sweep > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function describeSector(cx, cy, r, startAngle, endAngle) {
  const sweep = normalizeAngle(endAngle - startAngle);
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = sweep > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}
