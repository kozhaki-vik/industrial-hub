export const GRID_COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const MIN_FLOORS = 1;
export const MAX_FLOORS = 16;
export const METERS_PER_FLOOR = 3;
export const MAST_HEIGHT_M = 7;
export const MAX_TURBINE_RW = 150;

export const TERRAIN_CONFIGS = {
  plain: { id: 'plain', baseMin: 26, avgOffset: 28, maxOffset: 62, rawBonus: 0 },
  hill: { id: 'hill', baseMin: 38, avgOffset: 28, maxOffset: 66, rawBonus: 4 },
  mountain: { id: 'mountain', baseMin: 48, avgOffset: 28, maxOffset: 70, rawBonus: 9 },
  water: { id: 'water', baseMin: 32, avgOffset: 28, maxOffset: 64, rawBonus: 2 },
};

/**
 * Empirical Wind Turbine output table based on 146 hours of testing
 * (Korrektor #6065, Megalodab #8793, RGB Sandbox / discord.rustrician.io).
 * Usable Energy (W) represents max continuous battery load (~80% charging efficiency).
 */
export const WIND_POWER_EMPIRICAL_TABLE = [
  { floor: 0, label: 'GRND', avgRawW: 67.7, usableW: 54, precision: 'measured' },
  { floor: 1, label: '1', avgRawW: 72, usableW: 57, precision: 'extrapolated' },
  { floor: 2, label: '2', avgRawW: 76.3, usableW: 61, precision: 'measured' },
  {
    floor: 3,
    label: '3',
    avgRawW: 80.7,
    usableW: 64,
    precision: 'extrapolated',
    turretMilestone: { turrets: 6, branches: 5, loadW: 61 },
  },
  { floor: 4, label: '4', avgRawW: 85, usableW: 68, precision: 'measured' },
  { floor: 5, label: '5', avgRawW: 89.4, usableW: 71, precision: 'extrapolated' },
  {
    floor: 6,
    label: '6',
    avgRawW: 93.8,
    usableW: 75,
    precision: 'measured',
    turretMilestone: { turrets: 7, branches: 6, loadW: 71 },
  },
  { floor: 7, label: '7', avgRawW: 97.9, usableW: 78, precision: 'extrapolated' },
  {
    floor: 8,
    label: '8',
    avgRawW: 101.9,
    usableW: 81,
    precision: 'measured',
    stoneFrames: 8,
    stoneCost: 1200,
    stonePerW: 8,
    costTier: 'optimal',
  },
  {
    floor: 9,
    label: '9',
    avgRawW: 106,
    usableW: 85,
    precision: 'extrapolated',
    turretMilestone: { turrets: 8, branches: 7, loadW: 81 },
  },
  { floor: 10, label: '10', avgRawW: 110, usableW: 88, precision: 'measured' },
  { floor: 11, label: '11', avgRawW: 114, usableW: 91, precision: 'extrapolated' },
  {
    floor: 12,
    label: '12',
    avgRawW: 117.8,
    usableW: 94,
    precision: 'measured',
    stoneFrames: 26,
    stoneCost: 3900,
    stonePerW: 33,
    costTier: 'expensive',
    turretMilestone: { turrets: 9, branches: 8, loadW: 91 },
  },
  {
    floor: 13,
    label: '13',
    avgRawW: 121.6,
    usableW: 97,
    precision: 'projected',
    costTier: 'projected',
    turretMilestone: { turrets: 9, splitters: 4, loadW: 95 },
  },
  {
    floor: 14,
    label: '14',
    avgRawW: 125.4,
    usableW: 100,
    precision: 'projected',
    costTier: 'projected',
  },
];

export const WIND_TURRET_PRESETS = [
  { id: 't6', floor: 3, turrets: 6, branches: 5, switches: 1, splitters: 0, loadW: 61, avgRawW: 80.7, usableW: 64 },
  { id: 't7', floor: 6, turrets: 7, branches: 6, switches: 1, splitters: 0, loadW: 71, avgRawW: 93.8, usableW: 75 },
  { id: 't8', floor: 9, turrets: 8, branches: 7, switches: 1, splitters: 0, loadW: 81, avgRawW: 106, usableW: 85 },
  { id: 't9', floor: 12, turrets: 9, branches: 8, switches: 1, splitters: 0, loadW: 91, avgRawW: 117.8, usableW: 94 },
];

export const WIND_SPLITTER_REFERENCE = {
  id: 't9_splitters',
  floor: 13,
  turrets: 9,
  splitters: 4,
  switches: 1,
  loadW: 95,
  usableW: 97,
  avgRawW: 121.6,
};

export function getEmpiricalWindRow(floor) {
  const idx = clamp(Math.round(Number(floor) || 0), 0, WIND_POWER_EMPIRICAL_TABLE.length - 1);
  return WIND_POWER_EMPIRICAL_TABLE[idx];
}

export function calculateEmpiricalWind({ targetUsableW = null, selectedFloor = null, terrain = 'plain' } = {}) {
  const validTerrain = TERRAIN_CONFIGS[terrain] ? terrain : 'plain';
  const rawBonus = TERRAIN_CONFIGS[validTerrain].rawBonus || 0;

  let chosenRow;
  let exceedsSingleTurbine = false;

  if (selectedFloor !== null && selectedFloor !== undefined) {
    chosenRow = getEmpiricalWindRow(selectedFloor);
  } else {
    const safeTarget = clamp(Math.round(Number(targetUsableW) || 75), 50, 300);
    chosenRow = WIND_POWER_EMPIRICAL_TABLE.find(
      (row) => Math.min(100, Math.floor(Math.min(MAX_TURBINE_RW, row.avgRawW + rawBonus) * 0.8)) >= safeTarget
    );
    if (!chosenRow) {
      chosenRow = WIND_POWER_EMPIRICAL_TABLE[WIND_POWER_EMPIRICAL_TABLE.length - 1];
      exceedsSingleTurbine = true;
    }
  }

  const adjustedRawW = Number(Math.min(MAX_TURBINE_RW, chosenRow.avgRawW + rawBonus).toFixed(1));
  const adjustedUsableW = rawBonus === 0
    ? chosenRow.usableW
    : Math.min(100, Math.floor(adjustedRawW * 0.8));

  const requestedW = targetUsableW !== null && targetUsableW !== undefined
    ? clamp(Math.round(Number(targetUsableW) || adjustedUsableW), 50, 300)
    : adjustedUsableW;

  const maxRow = WIND_POWER_EMPIRICAL_TABLE[WIND_POWER_EMPIRICAL_TABLE.length - 1];
  const maxUsableForTerrain = rawBonus === 0
    ? maxRow.usableW
    : Math.min(100, Math.floor(Math.min(MAX_TURBINE_RW, maxRow.avgRawW + rawBonus) * 0.8));

  if (requestedW > maxUsableForTerrain) {
    exceedsSingleTurbine = true;
  }

  const turbinesNeeded = exceedsSingleTurbine ? Math.ceil(requestedW / maxUsableForTerrain) : 1;
  const maxTurretsBranch = Math.max(0, Math.floor((adjustedUsableW - 1) / 10));

  return {
    floor: chosenRow.floor,
    label: chosenRow.label,
    precision: chosenRow.precision,
    costTier: chosenRow.costTier || null,
    stoneFrames: chosenRow.stoneFrames || null,
    stoneCost: chosenRow.stoneCost || null,
    stonePerW: chosenRow.stonePerW || null,
    turretMilestone: chosenRow.turretMilestone || null,
    avgRawW: adjustedRawW,
    baseAvgRawW: chosenRow.avgRawW,
    usableW: adjustedUsableW,
    baseUsableW: chosenRow.usableW,
    rawBonus,
    towerHeightMeters: chosenRow.floor * METERS_PER_FLOOR,
    rotorHeightMeters: chosenRow.floor * METERS_PER_FLOOR + MAST_HEIGHT_M,
    maxTurretsBranch,
    exceedsSingleTurbine,
    turbinesNeeded,
    maxUsableForTerrain,
    windLevel: adjustedUsableW >= 88 ? 'high' : adjustedUsableW >= 68 ? 'medium' : 'low',
  };
}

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
