import React, { useState, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Sun, Compass, MapPin, RotateCcw, Sparkles, ShieldCheck, Lightbulb } from 'lucide-react';
import {
  GRID_COLS,
  calculateSolarRecommendation,
  polarToCartesian,
  describeArc,
  describeSector,
  clamp,
} from '../../utils/electricityMath';

const MAP_SIZE = 400;
const MAP_PAD = 32;
const INNER_SIZE = MAP_SIZE - MAP_PAD * 2; // 336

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

  // Mini directional cone on map
  const mapConePath = describeSector(markerX, markerY, 34, result.startAngle, result.endAngle);
  const mapCenterTip = polarToCartesian(markerX, markerY, 36, result.centerAngle);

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
              <MapPin className="w-4 h-4 text-orange-500 shrink-0" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {t('elec_solar_map_title')}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/10 border border-orange-500/25 text-orange-600 dark:text-orange-400 text-xs font-bold">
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

          {/* Interactive SVG Rust Island Map */}
          <div className="relative w-full max-w-[460px] mx-auto aspect-square select-none">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 shadow-inner cursor-crosshair touch-none"
            >
              <defs>
                <radialGradient id="rust-ocean-light" cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.30" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0.45" />
                </radialGradient>
                <radialGradient id="rust-ocean-dark" cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor="#0c4a6e" stopOpacity="0.75" />
                  <stop offset="100%" stopColor="#082f49" stopOpacity="0.95" />
                </radialGradient>
                <clipPath id="rust-island-clip">
                  <path d="M 108 78 C 145 52, 225 48, 278 68 C 320 84, 344 130, 342 182 C 340 232, 326 286, 286 318 C 242 350, 168 354, 118 326 C 72 300, 56 244, 60 186 C 64 134, 76 100, 108 78 Z" />
                </clipPath>
              </defs>

              {/* Ocean backdrop */}
              <rect width={MAP_SIZE} height={MAP_SIZE} className="fill-sky-100 dark:fill-slate-900" />
              <rect width={MAP_SIZE} height={MAP_SIZE} fill="url(#rust-ocean-light)" className="dark:hidden" />
              <rect width={MAP_SIZE} height={MAP_SIZE} fill="url(#rust-ocean-dark)" className="hidden dark:block" />

              {/* Shallow shoreline halo */}
              <path
                d="M 102 72 C 144 44, 228 40, 284 62 C 328 79, 352 128, 350 183 C 348 236, 333 292, 291 325 C 244 358, 165 362, 112 332 C 64 305, 48 246, 52 185 C 56 130, 69 94, 102 72 Z"
                className="fill-sky-300/40 dark:fill-cyan-500/15"
              />

              {/* Island base + biomes */}
              <g clipPath="url(#rust-island-clip)">
                {/* Temperate grass base */}
                <rect x="40" y="40" width="320" height="320" className="fill-emerald-200/90 dark:fill-emerald-950/90" />

                {/* Northern Snow biome */}
                <path
                  d="M 40 40 L 360 40 L 360 140 C 300 156, 240 132, 182 146 C 126 158, 86 136, 40 148 Z"
                  className="fill-slate-100/95 dark:fill-slate-300/25"
                />

                {/* Southern/SE Desert biome */}
                <path
                  d="M 150 265 C 215 245, 285 235, 360 220 L 360 365 L 115 365 C 122 320, 128 282, 150 265 Z"
                  className="fill-amber-200/85 dark:fill-amber-900/45"
                />

                {/* Subtle inland lake */}
                <ellipse cx="165" cy="182" rx="18" ry="12" className="fill-sky-300/75 dark:fill-sky-900/80" />

                {/* Topographic contour rings */}
                <path
                  d="M 135 128 C 178 106, 244 106, 276 136 C 306 164, 304 226, 272 260 C 236 296, 164 294, 128 262 C 96 232, 96 156, 135 128 Z"
                  fill="none"
                  className="stroke-slate-600/20 dark:stroke-slate-300/15"
                  strokeWidth="1.2"
                />
                <path
                  d="M 164 156 C 194 142, 232 146, 250 172 C 266 196, 260 232, 232 248 C 202 264, 164 256, 150 232 C 136 206, 140 170, 164 156 Z"
                  fill="none"
                  className="stroke-slate-600/20 dark:stroke-slate-300/15"
                  strokeWidth="1.2"
                />

                {/* Stylized Rust ring road */}
                <path
                  d="M 122 140 C 155 96, 252 94, 290 138 C 322 176, 316 250, 274 286 C 228 322, 148 318, 114 274 C 84 234, 92 178, 122 140 Z"
                  fill="none"
                  className="stroke-stone-500/45 dark:stroke-amber-200/25"
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />
              </g>

              {/* Island shore outline */}
              <path
                d="M 108 78 C 145 52, 225 48, 278 68 C 320 84, 344 130, 342 182 C 340 232, 326 286, 286 318 C 242 350, 168 354, 118 326 C 72 300, 56 244, 60 186 C 64 134, 76 100, 108 78 Z"
                fill="none"
                className="stroke-amber-700/45 dark:stroke-slate-400/35"
                strokeWidth="2"
              />

              {/* Subtle East -> West sun arc reference */}
              <path
                d="M 358 200 Q 200 135 42 200"
                fill="none"
                className="stroke-amber-500/45 dark:stroke-amber-400/35"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <circle cx="352" cy="198" r="4.5" className="fill-amber-400" />
              <circle cx="48" cy="198" r="4" className="fill-amber-500/70" />

              {/* 10x10 Rust map grid */}
              {Array.from({ length: 11 }).map((_, idx) => {
                const pos = MAP_PAD + (idx * INNER_SIZE) / 10;
                return (
                  <g key={`grid-${idx}`}>
                    <line
                      x1={pos}
                      y1={MAP_PAD}
                      x2={pos}
                      y2={MAP_SIZE - MAP_PAD}
                      className="stroke-slate-700/20 dark:stroke-slate-200/15"
                      strokeWidth={idx === 0 || idx === 10 ? 1.2 : 0.75}
                    />
                    <line
                      x1={MAP_PAD}
                      y1={pos}
                      x2={MAP_SIZE - MAP_PAD}
                      y2={pos}
                      className="stroke-slate-700/20 dark:stroke-slate-200/15"
                      strokeWidth={idx === 0 || idx === 10 ? 1.2 : 0.75}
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
                    y={MAP_PAD - 8}
                    textAnchor="middle"
                    className="fill-slate-600 dark:fill-slate-400 text-[9px] font-bold"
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
                    className="fill-slate-600 dark:fill-slate-400 text-[9px] font-bold"
                  >
                    {idx + 1}
                  </text>
                );
              })}

              {/* Map center reticle */}
              <circle
                cx={MAP_SIZE / 2}
                cy={MAP_SIZE / 2}
                r="4"
                fill="none"
                className="stroke-slate-600/40 dark:stroke-slate-300/35"
                strokeWidth="1"
              />

              {/* Cardinal Direction Badges */}
              <g>
                <rect x="188" y="4" width="24" height="16" rx="5" className="fill-orange-500" />
                <text x="200" y="15.5" textAnchor="middle" className="fill-white text-[10px] font-extrabold">
                  N
                </text>

                <rect x="188" y="380" width="24" height="16" rx="5" className="fill-slate-800/80 dark:fill-slate-700" />
                <text x="200" y="391.5" textAnchor="middle" className="fill-white text-[10px] font-bold">
                  S
                </text>

                <rect x="376" y="192" width="20" height="16" rx="5" className="fill-slate-800/80 dark:fill-slate-700" />
                <text x="386" y="203.5" textAnchor="middle" className="fill-white text-[10px] font-bold">
                  E
                </text>

                <rect x="4" y="192" width="20" height="16" rx="5" className="fill-slate-800/80 dark:fill-slate-700" />
                <text x="14" y="203.5" textAnchor="middle" className="fill-white text-[10px] font-bold">
                  W
                </text>
              </g>

              {/* Base Marker + Optimal Azimuth Cone on Map */}
              <g>
                <path d={mapConePath} className="fill-amber-400/35 stroke-amber-500/70" strokeWidth="1" />
                <line
                  x1={markerX}
                  y1={markerY}
                  x2={mapCenterTip.x}
                  y2={mapCenterTip.y}
                  className="stroke-amber-500 dark:stroke-amber-400"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx={markerX} cy={markerY} r="11" className="fill-orange-500/20" />
                <circle
                  cx={markerX}
                  cy={markerY}
                  r="6.5"
                  className="fill-orange-500 stroke-white dark:stroke-slate-900"
                  strokeWidth="2"
                />
              </g>
            </svg>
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
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    goal === 'max_output'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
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
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    goal === 'stable_charge'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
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

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-200/70 dark:border-slate-800">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('elec_solar_panels_count')}
            </span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setPanelCount(count)}
                  className={`w-9 h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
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
        </div>
      </div>

      {/* Right column: Optimal Angle Callout + Compass + Semicircular Indicator + Tips */}
      <div className="xl:col-span-6 space-y-4">
        {/* Primary Result Banner */}
        <div className="bg-gradient-to-br from-amber-50 to-orange-50/70 dark:from-amber-950/30 dark:to-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-500/25 p-5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <Compass className="w-4 h-4" />
              {t('elec_solar_optimal_direction')}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-amber-200/60 dark:border-slate-700">
              {zoneLabel}
            </span>
          </div>

          <div className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white mt-1">
            {result.startAngle}° – {result.endAngle}°
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs font-medium text-slate-600 dark:text-slate-300">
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

        {/* Compass + Semicircular Efficiency Gauge */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 360° Compass */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col items-center">
            <div className="w-full flex items-center justify-between mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('elec_solar_compass_title')}
              </span>
              <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                {result.centerAngle}°
              </span>
            </div>

            <svg viewBox="0 0 260 260" className="w-full max-w-[240px] h-auto">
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
                  points={`${COMP_CX},${COMP_CY - 58} ${COMP_CX - 7},${COMP_CY - 8} ${COMP_CX + 7},${COMP_CY - 8}`}
                  className="fill-orange-500"
                />
                <polygon
                  points={`${COMP_CX},${COMP_CY + 24} ${COMP_CX - 5},${COMP_CY + 4} ${COMP_CX + 5},${COMP_CY + 4}`}
                  className="fill-slate-300 dark:fill-slate-600"
                />
              </g>

              {/* Center Hub */}
              <circle
                cx={COMP_CX}
                cy={COMP_CY}
                r="10"
                className="fill-white dark:fill-slate-900 stroke-orange-500"
                strokeWidth="3"
              />
              <circle cx={COMP_CX} cy={COMP_CY} r="3.5" className="fill-amber-400" />
            </svg>
          </div>

          {/* Semicircular Efficiency Gauge + Output Metrics */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('elec_solar_efficiency_title')}
              </span>
              <Sun className="w-4 h-4 text-amber-500" />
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
