import React, { useState, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Sun, Compass, MapPin, RotateCcw, Zap, ShieldCheck, Lightbulb } from 'lucide-react';
import {
  GRID_COLS,
  calculateSolarRecommendation,
  polarToCartesian,
  describeArc,
  describeSector,
  clamp,
  normalizeAngle,
} from '../../utils/electricityMath';
import RustItemIcon from '../RustItemIcon';
import rustIslandMapImg from '../../assets/rust/rust-island-map.jpg';

const MAP_SIZE = 400;
const MAP_PAD = 28;
const INNER_SIZE = MAP_SIZE - MAP_PAD * 2; // 344

const MAP_MONUMENT_PINS = [
  { id: 'oil_large', x: 0.87, y: -0.72, label: 'L-OIL', color: '#ef4444' },
  { id: 'oil_small', x: -0.84, y: 0.72, label: 'S-OIL', color: '#f97316' },
  { id: 'dome', x: 0.14, y: -0.22, label: 'DOME', color: '#eab308' },
  { id: 'airfield', x: -0.34, y: 0.25, label: 'AIR', color: '#38bdf8' },
  { id: 'silo', x: 0.48, y: 0.08, label: 'SILO', color: '#a855f7' },
];

const COMPASS_CARDINAL_LABELS = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

function signedAngleDelta(targetDeg, originDeg) {
  let d = normalizeAngle(targetDeg - originDeg);
  if (d > 180) d -= 360;
  return d;
}

export default function SolarPanelTab() {
  const { t } = useTranslation();
  // Default point in NE quadrant so the compass immediately showcases ~200° - 250°
  const [coords, setCoords] = useState({ x: 0.45, y: -0.45 });
  const [goal, setGoal] = useState('max_output'); // 'max_output' | 'stable_charge'
  const [panelCount, setPanelCount] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const svgRef = useRef(null);

  const result = useMemo(
    () => calculateSolarRecommendation({ x: coords.x, y: coords.y, goal, panelCount }),
    [coords.x, coords.y, goal, panelCount]
  );

  const recommendedBattery = useMemo(() => {
    if (panelCount >= 3) {
      return {
        shortname: 'electric.battery.rechargable.large',
        labelKey: 'elec_solar_rec_battery_large',
        fallback: 'Большая батарея (100 rW)',
      };
    }
    return {
      shortname: 'electric.battery.rechargable.medium',
      labelKey: 'elec_solar_rec_battery_medium',
      fallback: 'Средняя батарея (50 rW)',
    };
  }, [panelCount]);

  const updateCoordsFromPointer = (e) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * MAP_SIZE;
    const py = ((e.clientY - rect.top) / rect.height) * MAP_SIZE;
    const nx = clamp(((px - MAP_PAD) / INNER_SIZE) * 2 - 1, -0.96, 0.96);
    const ny = clamp(((py - MAP_PAD) / INNER_SIZE) * 2 - 1, -0.96, 0.96);
    setCoords({ x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) });
  };

  const handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateCoordsFromPointer(e);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    updateCoordsFromPointer(e);
  };

  const handlePointerUp = (e) => {
    if (isDragging) {
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Marker position in SVG map coordinates
  const markerX = MAP_PAD + ((coords.x + 1) / 2) * INNER_SIZE;
  const markerY = MAP_PAD + ((coords.y + 1) / 2) * INNER_SIZE;
  const markerLeftPct = (markerX / MAP_SIZE) * 100;
  const markerTopPct = (markerY / MAP_SIZE) * 100;

  // Mini directional cone on map
  const mapConePath = describeSector(markerX, markerY, 44, result.startAngle, result.endAngle);
  const mapCenterTip = polarToCartesian(markerX, markerY, 46, result.centerAngle);

  // Compass geometry (260x260)
  const COMP_CX = 130;
  const COMP_CY = 130;
  const COMP_R = 92;
  const sectorPath = describeSector(COMP_CX, COMP_CY, COMP_R - 4, result.startAngle, result.endAngle);
  const arcPath = describeArc(COMP_CX, COMP_CY, COMP_R, result.startAngle, result.endAngle);
  const startRay = polarToCartesian(COMP_CX, COMP_CY, COMP_R + 4, result.startAngle);
  const endRay = polarToCartesian(COMP_CX, COMP_CY, COMP_R + 4, result.endAngle);
  const startLabelPos = polarToCartesian(COMP_CX, COMP_CY, COMP_R + 20, result.startAngle);
  const endLabelPos = polarToCartesian(COMP_CX, COMP_CY, COMP_R + 20, result.endAngle);

  // In-game Rust top-bar HUD compass strip (±75° window around centerAngle)
  const hudStrip = useMemo(() => {
    const halfWindow = 75;
    const ticks = [];
    const baseStep = Math.floor((result.centerAngle - halfWindow) / 5) * 5;
    for (let deg = baseStep; deg <= result.centerAngle + halfWindow + 5; deg += 5) {
      const wrapped = normalizeAngle(deg);
      const delta = signedAngleDelta(wrapped, result.centerAngle);
      if (delta < -halfWindow || delta > halfWindow) continue;
      const pct = ((delta + halfWindow) / (halfWindow * 2)) * 100;
      const cardinal = COMPASS_CARDINAL_LABELS[wrapped] || null;
      const isMajor = wrapped % 15 === 0;
      ticks.push({ deg: wrapped, pct, cardinal, isMajor });
    }
    const bandHalf = (result.sectorWidth / 2 / (halfWindow * 2)) * 100;
    return {
      ticks,
      bandLeftPct: clamp(50 - bandHalf, 0, 100),
      bandWidthPct: clamp(bandHalf * 2, 4, 100),
    };
  }, [result.centerAngle, result.sectorWidth]);

  // Semicircular efficiency gauge (220x124)
  const GAUGE_CX = 110;
  const GAUGE_CY = 104;
  const GAUGE_R = 78;
  const gaugeBgPath = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, 270, 90);
  const gaugeProgressEnd = (270 + (result.efficiency / 100) * 180) % 360;
  const gaugeProgressPath = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, 270, gaugeProgressEnd);

  const cardinalLabel = t(`elec_solar_dir_${result.cardinalKey}`);
  const zoneLabel = t(`elec_solar_zone_${result.zoneKey}`);

  const tipBody = result.isCenter
    ? t('elec_solar_tip_center')
    : goal === 'stable_charge'
      ? t('elec_solar_tip_stable', {
          start: result.startAngle,
          end: result.endAngle,
          dir: cardinalLabel,
        })
      : t('elec_solar_tip_max', {
          start: result.startAngle,
          end: result.endAngle,
          dir: cardinalLabel,
        });

  // Precompute compass tick marks
  const compassTicks = useMemo(() => {
    const ticks = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const isMajor = deg % 45 === 0;
      const isMid = deg % 15 === 0;
      const rOuter = COMP_R;
      const rInner = isMajor ? COMP_R - 10 : isMid ? COMP_R - 6 : COMP_R - 3;
      const p1 = polarToCartesian(COMP_CX, COMP_CY, rInner, deg);
      const p2 = polarToCartesian(COMP_CX, COMP_CY, rOuter, deg);
      ticks.push({ deg, isMajor, isMid, p1, p2 });
    }
    return ticks;
  }, []);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Left column: Interactive Rust Map + Controls */}
      <div className="xl:col-span-6 space-y-4">
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <RustItemIcon shortname="map" fallbackIcon={MapPin} className="w-5 h-5" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {t('elec_solar_map_title')}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/10 border border-orange-500/25 text-orange-600 dark:text-orange-400 text-xs font-bold font-mono">
                {t('elec_solar_grid_square')}: {result.gridSquare}
              </span>
              <button
                type="button"
                onClick={() => setCoords({ x: 0, y: 0 })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                title={t('elec_solar_reset_center')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('elec_solar_reset_center')}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            {t('elec_solar_map_hint')}
          </p>

          {/* Interactive Rust Procedural Island Map */}
          <div className="relative w-full max-w-[460px] mx-auto aspect-square select-none rounded-xl overflow-hidden border border-slate-700/80 shadow-inner bg-[#12202c]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-full cursor-crosshair touch-none block"
            >
              <defs>
                <radialGradient id="rust-map-vignette" cx="50%" cy="50%" r="65%">
                  <stop offset="68%" stopColor="#08121c" stopOpacity="0" />
                  <stop offset="100%" stopColor="#08121c" stopOpacity="0.48" />
                </radialGradient>
                <clipPath id="rust-map-inner-clip">
                  <rect x={MAP_PAD} y={MAP_PAD} width={INNER_SIZE} height={INNER_SIZE} rx="4" />
                </clipPath>
              </defs>

              {/* Outer tactical dark Rust frame */}
              <rect width={MAP_SIZE} height={MAP_SIZE} fill="#12202c" />

              {/* Real Rust-style satellite island map */}
              <g clipPath="url(#rust-map-inner-clip)">
                <image
                  href={rustIslandMapImg}
                  x={MAP_PAD}
                  y={MAP_PAD}
                  width={INNER_SIZE}
                  height={INNER_SIZE}
                  preserveAspectRatio="xMidYMid slice"
                />
                <rect
                  x={MAP_PAD}
                  y={MAP_PAD}
                  width={INNER_SIZE}
                  height={INNER_SIZE}
                  fill="url(#rust-map-vignette)"
                />
              </g>

              {/* Subtle East -> West sun trajectory arc */}
              <path
                d={`M ${MAP_PAD + INNER_SIZE - 8} ${MAP_SIZE / 2} Q ${MAP_SIZE / 2} ${MAP_PAD + INNER_SIZE * 0.28} ${MAP_PAD + 8} ${MAP_SIZE / 2}`}
                fill="none"
                stroke="#fbbf24"
                strokeOpacity="0.55"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <circle cx={MAP_PAD + INNER_SIZE - 8} cy={MAP_SIZE / 2} r="4.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1" />
              <circle cx={MAP_PAD + 8} cy={MAP_SIZE / 2} r="4" fill="#f59e0b" fillOpacity="0.85" stroke="#0f172a" strokeWidth="1" />

              {/* 10x10 Rust tactical map grid */}
              {Array.from({ length: 11 }).map((_, idx) => {
                const pos = MAP_PAD + (idx * INNER_SIZE) / 10;
                const isBorder = idx === 0 || idx === 10;
                return (
                  <g key={`grid-${idx}`}>
                    <line
                      x1={pos}
                      y1={MAP_PAD}
                      x2={pos}
                      y2={MAP_SIZE - MAP_PAD}
                      stroke="#f8fafc"
                      strokeOpacity={isBorder ? 0.45 : 0.18}
                      strokeWidth={isBorder ? 1.2 : 0.7}
                    />
                    <line
                      x1={MAP_PAD}
                      y1={pos}
                      x2={MAP_SIZE - MAP_PAD}
                      y2={pos}
                      stroke="#f8fafc"
                      strokeOpacity={isBorder ? 0.45 : 0.18}
                      strokeWidth={isBorder ? 1.2 : 0.7}
                    />
                  </g>
                );
              })}

              {/* Grid coordinates A-J & 1-10 */}
              {GRID_COLS.map((letter, idx) => {
                const cx = MAP_PAD + (idx + 0.5) * (INNER_SIZE / 10);
                return (
                  <text
                    key={`col-${letter}`}
                    x={cx}
                    y={MAP_PAD - 7}
                    textAnchor="middle"
                    className="fill-slate-300 text-[9px] font-bold font-mono"
                  >
                    {letter}
                  </text>
                );
              })}
              {Array.from({ length: 10 }).map((_, idx) => {
                const cy = MAP_PAD + (idx + 0.5) * (INNER_SIZE / 10) + 3;
                return (
                  <text
                    key={`row-${idx + 1}`}
                    x={MAP_PAD - 10}
                    y={cy}
                    textAnchor="middle"
                    className="fill-slate-300 text-[9px] font-bold font-mono"
                  >
                    {idx + 1}
                  </text>
                );
              })}

              {/* Subtle Rust monument markers */}
              {MAP_MONUMENT_PINS.map((m) => {
                const mx = MAP_PAD + ((m.x + 1) / 2) * INNER_SIZE;
                const my = MAP_PAD + ((m.y + 1) / 2) * INNER_SIZE;
                return (
                  <g key={m.id} className="pointer-events-none">
                    <circle cx={mx} cy={my} r="4" fill={m.color} fillOpacity="0.9" stroke="#0f172a" strokeWidth="1" />
                    <rect
                      x={mx - 15}
                      y={my + 6}
                      width="30"
                      height="10"
                      rx="3"
                      fill="#0f172a"
                      fillOpacity="0.72"
                    />
                    <text
                      x={mx}
                      y={my + 13.5}
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize="6.5"
                      fontWeight="700"
                    >
                      {m.label}
                    </text>
                  </g>
                );
              })}

              {/* Map center reticle */}
              <circle
                cx={MAP_SIZE / 2}
                cy={MAP_SIZE / 2}
                r="5"
                fill="none"
                stroke="#f8fafc"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <line x1={MAP_SIZE / 2 - 8} y1={MAP_SIZE / 2} x2={MAP_SIZE / 2 + 8} y2={MAP_SIZE / 2} stroke="#f8fafc" strokeOpacity="0.3" strokeWidth="0.9" />
              <line x1={MAP_SIZE / 2} y1={MAP_SIZE / 2 - 8} x2={MAP_SIZE / 2} y2={MAP_SIZE / 2 + 8} stroke="#f8fafc" strokeOpacity="0.3" strokeWidth="0.9" />

              {/* Cardinal Direction Badges */}
              <g>
                <rect x="188" y="3" width="24" height="14" rx="4" className="fill-orange-500" />
                <text x="200" y="13" textAnchor="middle" className="fill-white text-[9px] font-extrabold font-mono">
                  N
                </text>

                <rect x="188" y="383" width="24" height="14" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="0.7" />
                <text x="200" y="393" textAnchor="middle" className="fill-slate-200 text-[9px] font-bold font-mono">
                  S
                </text>

                <rect x="380" y="193" width="17" height="14" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="0.7" />
                <text x="388.5" y="203" textAnchor="middle" className="fill-slate-200 text-[9px] font-bold font-mono">
                  E
                </text>

                <rect x="3" y="193" width="17" height="14" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="0.7" />
                <text x="11.5" y="203" textAnchor="middle" className="fill-slate-200 text-[9px] font-bold font-mono">
                  W
                </text>
              </g>

              {/* Base Optimal Azimuth Cone on Map */}
              <g className="pointer-events-none">
                <path d={mapConePath} fill="#fbbf24" fillOpacity="0.34" stroke="#f59e0b" strokeWidth="1.2" />
                <line
                  x1={markerX}
                  y1={markerY}
                  x2={mapCenterTip.x}
                  y2={mapCenterTip.y}
                  stroke="#fef08a"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx={markerX} cy={markerY} r="14" fill="#f97316" fillOpacity="0.22" stroke="#fb923c" strokeWidth="1" />
              </g>
            </svg>

            {/* Real Rust Tool Cupboard (TC) base pin overlay */}
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-950/90 border-2 border-orange-500 flex items-center justify-center shadow-md"
              style={{ left: `${markerLeftPct}%`, top: `${markerTopPct}%` }}
            >
              <RustItemIcon shortname="cupboard.tool" className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Goal & Panel Count Controls */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {t('elec_solar_goal_label')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setGoal('max_output')}
                className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  goal === 'max_output'
                    ? 'bg-orange-500/10 border-orange-500 text-slate-900 dark:text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    goal === 'max_output'
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-500'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200/70 dark:border-slate-700/70 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <RustItemIcon shortname="electric.solarpanel.large" fallbackIcon={Zap} className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-sm font-bold leading-tight">{t('elec_solar_goal_max')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {t('elec_solar_goal_max_desc')}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setGoal('stable_charge')}
                className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  goal === 'stable_charge'
                    ? 'bg-orange-500/10 border-orange-500 text-slate-900 dark:text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    goal === 'stable_charge'
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-500'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200/70 dark:border-slate-700/70 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <RustItemIcon shortname="electric.battery.rechargable.medium" fallbackIcon={ShieldCheck} className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-sm font-bold leading-tight">{t('elec_solar_goal_stable')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {t('elec_solar_goal_stable_desc')}
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <RustItemIcon shortname="electric.solarpanel.large" className="w-4 h-4" />
                {t('elec_solar_panels_count')}
              </span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setPanelCount(count)}
                    className={`w-10 h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      panelCount === count
                        ? 'bg-orange-500 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-orange-400'
                    }`}
                  >
                    {count}x
                  </button>
                ))}
              </div>
            </div>

            {/* Recommended Rust pairing badges */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                <RustItemIcon shortname={recommendedBattery.shortname} className="w-4 h-4" />
                <span>{t(recommendedBattery.labelKey, recommendedBattery.fallback)}</span>
              </span>
              {panelCount >= 2 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 font-semibold">
                  <RustItemIcon shortname="electrical.combiner" className="w-4 h-4" />
                  <span>
                    {panelCount - 1}× {t('elec_solar_root_combiner_badge', 'Объединитель (Root Combiner)')}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right column: Optimal Angle Callout + HUD Compass Strip + 360° Compass + Gauge + Tips */}
      <div className="xl:col-span-6 space-y-4">
        {/* Primary Result Banner + In-Game Rust Top-Bar Compass HUD */}
        <div className="bg-amber-50/70 dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-500/25 p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <RustItemIcon shortname="compass" fallbackIcon={Compass} className="w-5 h-5" />
                {t('elec_solar_optimal_direction')}
              </span>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-amber-200/60 dark:border-slate-700">
                {zoneLabel}
              </span>
            </div>

            <div className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white mt-1">
              {result.startAngle}° – {result.endAngle}°
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>
                {cardinalLabel} ({result.cardinalKey.toUpperCase()})
              </span>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <span>
                {t('elec_solar_center_angle')}: <strong className="text-slate-900 dark:text-white">{result.centerAngle}°</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <span>
                {t('elec_solar_sector_width')}: <strong className="text-slate-900 dark:text-white">{result.sectorWidth}°</strong>
              </span>
            </div>
          </div>

          {/* In-Game Rust Top-Bar Tactical Compass Strip */}
          <div className="rounded-xl bg-[#111820] border border-slate-700/80 px-3 pt-2 pb-2.5 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>{t('elec_solar_hud_compass_label', 'Компас HUD (как в Rust)')}</span>
              <span className="text-amber-400 font-bold">{result.centerAngle}° {result.cardinalKey.toUpperCase()}</span>
            </div>
            <div className="relative h-10 overflow-hidden select-none">
              {/* Optimal sector band */}
              <div
                className="absolute top-1 bottom-1 rounded-sm bg-emerald-500/20 border-x border-emerald-400/70"
                style={{ left: `${hudStrip.bandLeftPct}%`, width: `${hudStrip.bandWidthPct}%` }}
              />
              {/* Ticks */}
              {hudStrip.ticks.map((tk) => (
                <div
                  key={`hud-${tk.deg}`}
                  className="absolute top-0 bottom-0 flex flex-col items-center -translate-x-1/2"
                  style={{ left: `${tk.pct}%` }}
                >
                  <div
                    className={`w-[1px] ${
                      tk.cardinal
                        ? 'h-3 bg-amber-300'
                        : tk.isMajor
                          ? 'h-2.5 bg-slate-300/80'
                          : 'h-1.5 bg-slate-500/70'
                    }`}
                  />
                  {(tk.cardinal || tk.isMajor) && (
                    <span
                      className={`mt-1 text-[9px] font-mono leading-none ${
                        tk.cardinal
                          ? tk.cardinal === 'N'
                            ? 'text-orange-400 font-black'
                            : 'text-amber-200 font-extrabold'
                          : 'text-slate-400 font-semibold'
                      }`}
                    >
                      {tk.cardinal || tk.deg}
                    </span>
                  )}
                </div>
              ))}
              {/* Center aim chevron */}
              <div className="absolute left-1/2 -translate-x-1/2 bottom-0 w-0 h-0 border-l-[5px] border-r-[5px] border-b-[6px] border-l-transparent border-r-transparent border-b-orange-500" />
            </div>
          </div>
        </div>

        {/* Compass + Semicircular Efficiency Gauge */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 360° Compass with Solar Panel Center Icon */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col items-center">
            <div className="w-full flex items-center justify-between mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('elec_solar_compass_title')}
              </span>
              <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                {result.centerAngle}°
              </span>
            </div>

            <div className="relative w-full max-w-[240px] aspect-square">
              <svg viewBox="0 0 260 260" className="w-full h-full">
                {/* Outer compass ring */}
                <circle
                  cx={COMP_CX}
                  cy={COMP_CY}
                  r={COMP_R}
                  className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
                  strokeWidth="2"
                />
                <circle
                  cx={COMP_CX}
                  cy={COMP_CY}
                  r={COMP_R - 22}
                  fill="none"
                  className="stroke-slate-200/70 dark:stroke-slate-800"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {/* Highlighted Optimal Sector Wedge */}
                <path d={sectorPath} className="fill-amber-400/25 dark:fill-amber-400/20" />

                {/* Thick Optimal Range Arc */}
                <path
                  d={arcPath}
                  fill="none"
                  className="stroke-amber-500 dark:stroke-amber-400"
                  strokeWidth="7"
                  strokeLinecap="round"
                />

                {/* Boundary Dashed Rays */}
                <line
                  x1={COMP_CX}
                  y1={COMP_CY}
                  x2={startRay.x}
                  y2={startRay.y}
                  className="stroke-amber-600/70 dark:stroke-amber-400/70"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <line
                  x1={COMP_CX}
                  y1={COMP_CY}
                  x2={endRay.x}
                  y2={endRay.y}
                  className="stroke-amber-600/70 dark:stroke-amber-400/70"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />

                {/* Ticks */}
                {compassTicks.map(({ deg, isMajor, isMid, p1, p2 }) => (
                  <line
                    key={`tick-${deg}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    className={
                      isMajor
                        ? 'stroke-slate-500 dark:stroke-slate-400'
                        : isMid
                          ? 'stroke-slate-400/80 dark:stroke-slate-500'
                          : 'stroke-slate-300 dark:stroke-slate-700'
                    }
                    strokeWidth={isMajor ? 1.8 : 1}
                  />
                ))}

                {/* Cardinal Letters inside rim */}
                <text x={COMP_CX} y={COMP_CY - COMP_R + 22} textAnchor="middle" className="fill-orange-500 text-xs font-black">
                  N
                </text>
                <text x={COMP_CX + COMP_R - 18} y={COMP_CY + 4} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-xs font-bold">
                  E
                </text>
                <text x={COMP_CX} y={COMP_CY + COMP_R - 14} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-xs font-bold">
                  S
                </text>
                <text x={COMP_CX - COMP_R + 18} y={COMP_CY + 4} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-xs font-bold">
                  W
                </text>

                {/* Start & End Angle Callout Labels */}
                <text
                  x={startLabelPos.x}
                  y={startLabelPos.y + 3}
                  textAnchor="middle"
                  className="fill-amber-700 dark:fill-amber-300 text-[10px] font-extrabold font-mono"
                >
                  {result.startAngle}°
                </text>
                <text
                  x={endLabelPos.x}
                  y={endLabelPos.y + 3}
                  textAnchor="middle"
                  className="fill-amber-700 dark:fill-amber-300 text-[10px] font-extrabold font-mono"
                >
                  {result.endAngle}°
                </text>

                {/* Rotating Center Pointer */}
                <g
                  style={{
                    transform: `rotate(${result.centerAngle}deg)`,
                    transformOrigin: `${COMP_CX}px ${COMP_CY}px`,
                  }}
                  className="transition-transform duration-300 ease-out"
                >
                  <polygon
                    points={`${COMP_CX},${COMP_CY - 64} ${COMP_CX - 8},${COMP_CY - 22} ${COMP_CX + 8},${COMP_CY - 22}`}
                    className="fill-orange-500"
                  />
                  <polygon
                    points={`${COMP_CX},${COMP_CY + 34} ${COMP_CX - 5},${COMP_CY + 20} ${COMP_CX + 5},${COMP_CY + 20}`}
                    className="fill-slate-300 dark:fill-slate-600"
                  />
                </g>

                {/* Center Hub */}
                <circle
                  cx={COMP_CX}
                  cy={COMP_CY}
                  r="22"
                  className="fill-white dark:fill-slate-900 stroke-orange-500"
                  strokeWidth="2.5"
                />
              </svg>

              {/* Rotating Solar Panel Rust icon inside hub */}
              <div
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-300 ease-out"
                style={{ transform: `translate(-50%, -50%) rotate(${result.centerAngle}deg)` }}
              >
                <RustItemIcon shortname="electric.solarpanel.large" fallbackIcon={Sun} className="w-8 h-8" />
              </div>
            </div>
          </div>

          {/* Semicircular Efficiency Gauge + Output Metrics */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('elec_solar_efficiency_title')}
              </span>
              <RustItemIcon shortname="electric.solarpanel.large" fallbackIcon={Sun} className="w-5 h-5" />
            </div>

            <div className="flex flex-col items-center my-1">
              <svg viewBox="0 0 220 124" className="w-full max-w-[220px] h-auto">
                {/* Background semicircular arc */}
                <path
                  d={gaugeBgPath}
                  fill="none"
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                {/* Filled progress semicircular arc */}
                <path
                  d={gaugeProgressPath}
                  fill="none"
                  className="stroke-amber-500 dark:stroke-amber-400 transition-[stroke,opacity] duration-300"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <text
                  x={GAUGE_CX}
                  y={GAUGE_CY - 16}
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-white text-2xl font-black"
                >
                  {result.efficiency}%
                </text>
                <text
                  x={GAUGE_CX}
                  y={GAUGE_CY + 4}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold"
                >
                  {t('elec_solar_daylight_efficiency')}
                </text>
                <text x="26" y={GAUGE_CY + 16} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                  0%
                </text>
                <text x="194" y={GAUGE_CY + 16} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
                  100%
                </text>
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-2">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 text-center">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('elec_solar_est_peak')}
                </div>
                <div className="text-lg font-black text-amber-600 dark:text-amber-400">
                  {result.totalPeak} rW
                </div>
                {panelCount > 1 && (
                  <div className="text-[10px] text-slate-400">
                    {result.peakPerPanel} rW × {panelCount}
                  </div>
                )}
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 text-center">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('elec_solar_est_avg')}
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  ~{result.totalAvg} rW
                </div>
                {panelCount > 1 && (
                  <div className="text-[10px] text-slate-400">
                    ~{result.avgPerPanel} rW × {panelCount}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Installation Tip Card */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
            {t('elec_solar_tip_title')}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {tipBody}
          </p>
          {panelCount >= 2 && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2 leading-relaxed">
              {t('elec_solar_tip_two_panels')}
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800 pt-2 leading-relaxed">
            {t('elec_solar_tip_rust_note')}
          </p>
        </div>
      </div>
    </div>
  );
}
