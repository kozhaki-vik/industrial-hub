import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Wind,
  Trees,
  TrendingUp,
  Mountain,
  Waves,
  Layers,
  AlertTriangle,
  Lightbulb,
  Gauge,
} from 'lucide-react';
import { calculateWindTurbine, clamp } from '../../utils/electricityMath';

const TERRAINS = [
  { id: 'plain', icon: Trees },
  { id: 'hill', icon: TrendingUp },
  { id: 'mountain', icon: Mountain },
  { id: 'water', icon: Waves },
];

const POWER_PRESETS = [
  { value: 50, key: 'elec_wind_preset_small' },
  { value: 80, key: 'elec_wind_preset_medium' },
  { value: 100, key: 'elec_wind_preset_turrets' },
  { value: 115, key: 'elec_wind_preset_max' },
];

export default function WindTurbineTab() {
  const { t } = useTranslation();
  const [targetPower, setTargetPower] = useState(80);
  const [targetPowerDraft, setTargetPowerDraft] = useState('80');
  const [terrain, setTerrain] = useState('plain');

  const calc = useMemo(
    () => calculateWindTurbine({ targetPower, terrain }),
    [targetPower, terrain]
  );

  const commitPowerValue = (raw) => {
    const parsed = parseInt(String(raw || '').trim(), 10);
    const next = Number.isFinite(parsed) ? clamp(parsed, 15, 150) : 80;
    setTargetPower(next);
    setTargetPowerDraft(String(next));
  };

  const handleNumberChange = (e) => {
    const raw = e.target.value;
    setTargetPowerDraft(raw);
    if (raw === '') return;
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 15 && parsed <= 150) {
      setTargetPower(parsed);
    }
  };

  // Dynamic Tower SVG Layout (viewBox 360x480)
  const SVG_W = 360;
  const SVG_H = 480;
  const GROUND_Y = 420;
  const TOWER_X = 148;
  const TOWER_W = 84;
  const MAX_TOWER_PX = 292;
  const floors = calc.recommendedFloors;
  const floorH = Math.min(34, Math.floor(MAX_TOWER_PX / Math.max(floors, 1)));
  const towerPxHeight = floors * floorH;
  const towerTopY = GROUND_Y - towerPxHeight;

  // Turbine hub position above top floor
  const MAST_PX = 42;
  const hubX = TOWER_X + TOWER_W / 2;
  const hubY = towerTopY - MAST_PX;

  const spinDuration = calc.windLevel === 'high' ? '1.7s' : calc.windLevel === 'medium' ? '2.6s' : '3.8s';
  const streakDuration = calc.windLevel === 'high' ? '2.8s' : calc.windLevel === 'medium' ? '4.0s' : '5.4s';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Left column: Inputs & Calculation Results */}
      <div className="xl:col-span-6 space-y-4">
        {/* Desired Power Input + Slider */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <label
                htmlFor="wind-target-power"
                className="block text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                {t('elec_wind_target_power_label')}
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('elec_wind_target_power_hint')}
              </p>
            </div>
            <div className="relative flex items-center shrink-0">
              <input
                id="wind-target-power"
                type="number"
                min={15}
                max={150}
                value={targetPowerDraft}
                onChange={handleNumberChange}
                onBlur={(e) => commitPowerValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') commitPowerValue(e.currentTarget.value); }}
                className="w-24 pl-3 pr-9 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-right font-mono font-black text-base text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition-colors"
              />
              <span className="absolute right-3 text-xs font-bold text-slate-400 pointer-events-none">
                rW
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <input
              type="range"
              min={20}
              max={125}
              step={1}
              value={clamp(targetPower, 20, 125)}
              onChange={(e) => {
                const next = Number(e.target.value);
                setTargetPower(next);
                setTargetPowerDraft(String(next));
              }}
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-400">
              <span>20 rW</span>
              <span>50 rW</span>
              <span>80 rW</span>
              <span>100 rW</span>
              <span>125 rW</span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              {t('elec_wind_presets_label')}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {POWER_PRESETS.map((preset) => {
                const isActive = targetPower === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setTargetPower(preset.value)}
                    className={`px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-orange-400'
                    }`}
                  >
                    <div className="text-xs font-black font-mono">{preset.value} rW</div>
                    <div className={`text-[10px] truncate mt-0.5 ${isActive ? 'text-white/90' : 'text-slate-400'}`}>
                      {t(preset.key)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Terrain Selector */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
            {t('elec_wind_terrain_label')}
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {TERRAINS.map(({ id, icon: Icon }) => {
              const isSelected = terrain === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTerrain(id)}
                  className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-orange-500/10 border-orange-500 text-slate-900 dark:text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-tight">
                      {t(`elec_wind_terrain_${id}`)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {t(`elec_wind_terrain_${id}_desc`)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Recommended Height + Power Breakdown */}
        <div className="bg-sky-50/60 dark:bg-slate-900 rounded-2xl border border-sky-200/80 dark:border-sky-500/25 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                {t('elec_wind_recommended_height')}
              </span>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-4xl font-black tracking-tight text-slate-900 dark:text-white">
                  {calc.recommendedFloors}
                </span>
                <span className="text-lg font-bold text-slate-600 dark:text-slate-300">
                  {t('elec_wind_floors_unit')}
                </span>
              </div>
            </div>
            <div className="text-right space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-sky-200/60 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
                ≈ {calc.towerHeightMeters} {t('elec_wind_meters_unit')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('elec_wind_rotor_height')}: ~{calc.rotorHeightMeters} {t('elec_wind_meters_unit')}
              </div>
            </div>
          </div>

          {calc.exceedsSingleTurbine && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <div>
                <div className="font-bold">{t('elec_wind_exceeds_warning_title')}</div>
                <div className="mt-0.5">
                  {t('elec_wind_exceeds_warning_desc', {
                    max: calc.maxGuaranteedForTerrain,
                    count: calc.turbinesNeeded,
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Min / Avg / Max Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200/80 dark:border-emerald-500/25 p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('elec_wind_min_power')}
              </div>
              <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {calc.minPower} <span className="text-xs font-bold">rW</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-sky-200/80 dark:border-sky-500/25 p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('elec_wind_avg_power')}
              </div>
              <div className="text-xl font-black text-sky-600 dark:text-sky-400 mt-0.5">
                {calc.avgPower} <span className="text-xs font-bold">rW</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-amber-500/25 p-3 text-center">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('elec_wind_max_power')}
              </div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                {calc.maxPower} <span className="text-xs font-bold">rW</span>
              </div>
            </div>
          </div>
        </div>

        {/* Practical Rust Tips */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Lightbulb className="w-4 h-4 text-sky-500 shrink-0" />
            {t('elec_wind_tips_title')}
          </div>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
            <li>{t('elec_wind_tip_clearance')}</li>
            <li>{t('elec_wind_tip_netting')}</li>
            <li>{t('elec_wind_tip_battery')}</li>
          </ul>
        </div>
      </div>

      {/* Right column: Dynamic Animated SVG Tower Visualization */}
      <div className="xl:col-span-6 flex flex-col">
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex-1 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-sky-500 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {t('elec_wind_tower_title')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('elec_wind_tower_subtitle')}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300 text-xs font-bold">
              <Gauge className="w-3.5 h-3.5" />
              {t(`elec_wind_speed_${calc.windLevel}`)}
            </span>
          </div>

          <div className="relative flex-1 flex items-center justify-center">
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className="w-full max-w-[420px] h-auto rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-inner"
            >
              <defs>
                <linearGradient id="sky-grad-light" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.65" />
                  <stop offset="65%" stopColor="#e0f2fe" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#f8fafc" stopOpacity="0.95" />
                </linearGradient>
                <linearGradient id="sky-grad-dark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0c4a6e" stopOpacity="0.55" />
                  <stop offset="65%" stopColor="#0f172a" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#020617" stopOpacity="1" />
                </linearGradient>
              </defs>

              {/* Sky background */}
              <rect width={SVG_W} height={SVG_H} fill="url(#sky-grad-light)" className="dark:hidden" />
              <rect width={SVG_W} height={SVG_H} fill="url(#sky-grad-dark)" className="hidden dark:block" />

              {/* Subtle Blueprint Horizontal Grid */}
              {[80, 140, 200, 260, 320, 380].map((gy) => (
                <line
                  key={`sky-grid-${gy}`}
                  x1="0"
                  y1={gy}
                  x2={SVG_W}
                  y2={gy}
                  className="stroke-slate-400/15 dark:stroke-slate-600/20"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              ))}

              {/* Animated Wind Streamlines */}
              <g>
                {[
                  { y: 78, w: 58, delay: '0s' },
                  { y: 128, w: 46, delay: '1.1s' },
                  { y: 186, w: 52, delay: '2.2s' },
                  { y: 248, w: 42, delay: '0.6s' },
                ].map((streak, i) => (
                  <line
                    key={`streak-${i}`}
                    x1="0"
                    y1={streak.y}
                    x2={streak.w}
                    y2={streak.y}
                    className="stroke-sky-500/45 dark:stroke-sky-400/40 animate-wind-streak"
                    strokeWidth="2"
                    strokeLinecap="round"
                    style={{ animationDuration: streakDuration, animationDelay: streak.delay }}
                  />
                ))}
              </g>

              {/* Dynamic Terrain Backdrop at Bottom */}
              {terrain === 'plain' && (
                <g className="transition-opacity duration-300">
                  <rect x="0" y={GROUND_Y} width={SVG_W} height={SVG_H - GROUND_Y} className="fill-emerald-500/25 dark:fill-emerald-950/80" />
                  <line x1="0" y1={GROUND_Y} x2={SVG_W} y2={GROUND_Y} className="stroke-emerald-600/60 dark:stroke-emerald-500/50" strokeWidth="2.5" />
                  {/* Small trees */}
                  {[44, 72, 294, 322].map((tx) => (
                    <g key={`tree-${tx}`}>
                      <polygon
                        points={`${tx},${GROUND_Y - 26} ${tx - 10},${GROUND_Y - 5} ${tx + 10},${GROUND_Y - 5}`}
                        className="fill-emerald-600/45 dark:fill-emerald-700/60"
                      />
                      <rect x={tx - 2} y={GROUND_Y - 5} width="4" height="5" className="fill-amber-900/50" />
                    </g>
                  ))}
                </g>
              )}

              {terrain === 'hill' && (
                <g className="transition-opacity duration-300">
                  <path
                    d={`M 0 ${SVG_H} L 0 ${GROUND_Y + 22} Q 190 ${GROUND_Y - 26} ${SVG_W} ${GROUND_Y + 26} L ${SVG_W} ${SVG_H} Z`}
                    className="fill-emerald-500/30 dark:fill-emerald-950/85 stroke-emerald-600/60 dark:stroke-emerald-500/50"
                    strokeWidth="2"
                  />
                  <path
                    d={`M 0 ${GROUND_Y + 34} Q 190 ${GROUND_Y + 4} ${SVG_W} ${GROUND_Y + 38}`}
                    fill="none"
                    className="stroke-emerald-600/25 dark:stroke-emerald-400/20"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />
                </g>
              )}

              {terrain === 'mountain' && (
                <g className="transition-opacity duration-300">
                  <polygon
                    points={`0,${SVG_H} 0,${GROUND_Y + 38} 96,${GROUND_Y + 6} 140,${GROUND_Y} 240,${GROUND_Y} 288,${GROUND_Y + 12} ${SVG_W},${GROUND_Y + 42} ${SVG_W},${SVG_H}`}
                    className="fill-slate-400/45 dark:fill-slate-800 stroke-slate-500/60 dark:stroke-slate-600"
                    strokeWidth="2"
                  />
                  {/* Snow cap accents */}
                  <polygon
                    points={`96,${GROUND_Y + 6} 140,${GROUND_Y} 240,${GROUND_Y} 270,${GROUND_Y + 8} 218,${GROUND_Y + 18} 170,${GROUND_Y + 10} 126,${GROUND_Y + 18}`}
                    className="fill-white/70 dark:fill-slate-200/20"
                  />
                </g>
              )}

              {terrain === 'water' && (
                <g className="transition-opacity duration-300">
                  {/* Underwater foundation stilts */}
                  <rect x={TOWER_X + 8} y={GROUND_Y} width="7" height="58" className="fill-stone-500/70 dark:fill-slate-600" />
                  <rect x={TOWER_X + TOWER_W - 15} y={GROUND_Y} width="7" height="58" className="fill-stone-500/70 dark:fill-slate-600" />
                  {/* Water surface */}
                  <rect x="0" y={GROUND_Y + 6} width={SVG_W} height={SVG_H - GROUND_Y - 6} className="fill-sky-400/40 dark:fill-sky-900/75" />
                  <path
                    d={`M 0 ${GROUND_Y + 6} Q 45 ${GROUND_Y + 1} 90 ${GROUND_Y + 6} T 180 ${GROUND_Y + 6} T 270 ${GROUND_Y + 6} T 360 ${GROUND_Y + 6}`}
                    fill="none"
                    className="stroke-sky-500 dark:stroke-sky-400"
                    strokeWidth="2"
                  />
                  <path
                    d={`M 20 ${GROUND_Y + 26} Q 65 ${GROUND_Y + 22} 110 ${GROUND_Y + 26} M 210 ${GROUND_Y + 34} Q 255 ${GROUND_Y + 30} 300 ${GROUND_Y + 34}`}
                    fill="none"
                    className="stroke-sky-500/50 dark:stroke-sky-300/35"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </g>
              )}

              {/* Left Elevation Ruler */}
              <g className="transition-opacity duration-300 ease-out">
                <line
                  x1="62"
                  y1={towerTopY}
                  x2="62"
                  y2={GROUND_Y}
                  className="stroke-orange-500/70 dark:stroke-orange-400/70"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <line x1="56" y1={towerTopY} x2={TOWER_X - 4} y2={towerTopY} className="stroke-orange-500/60" strokeWidth="1" strokeDasharray="3 3" />
                <line x1="56" y1={GROUND_Y} x2="68" y2={GROUND_Y} className="stroke-orange-500/80" strokeWidth="1.5" />

                <text x="50" y={GROUND_Y + 3} textAnchor="end" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono font-bold">
                  0{t('elec_wind_meters_unit')}
                </text>
                <text x="50" y={towerTopY + 4} textAnchor="end" className="fill-orange-600 dark:fill-orange-400 text-[11px] font-mono font-black">
                  {calc.towerHeightMeters}{t('elec_wind_meters_unit')}
                </text>
              </g>

              {/* Foundation Slab */}
              <rect
                x={TOWER_X - 8}
                y={GROUND_Y - 5}
                width={TOWER_W + 16}
                height="9"
                rx="2"
                className="fill-stone-500 dark:fill-slate-600 stroke-stone-700/50 dark:stroke-slate-400/40"
                strokeWidth="1"
              />

              {/* Stacked Numbered Floors (1 .. N) */}
              {Array.from({ length: floors }).map((_, idx) => {
                const floorNumber = idx + 1;
                const y = GROUND_Y - 5 - floorNumber * floorH;
                const isEven = floorNumber % 2 === 0;
                const badgeSize = floorH >= 22 ? 15 : 13;

                return (
                  <g key={`floor-${floorNumber}`} className="transition-opacity duration-300 ease-out">
                    {/* Floor body */}
                    <rect
                      x={TOWER_X}
                      y={y}
                      width={TOWER_W}
                      height={floorH}
                      className={
                        isEven
                          ? 'fill-slate-200/95 dark:fill-slate-800/95 stroke-slate-400 dark:stroke-slate-600'
                          : 'fill-white/95 dark:fill-slate-850 stroke-slate-400 dark:stroke-slate-600'
                      }
                      strokeWidth="1.2"
                    />
                    {/* Structural X cross-bracing */}
                    <line
                      x1={TOWER_X + 3}
                      y1={y + 2}
                      x2={TOWER_X + TOWER_W - 3}
                      y2={y + floorH - 2}
                      className="stroke-slate-300/80 dark:stroke-slate-700/80"
                      strokeWidth="1"
                    />
                    <line
                      x1={TOWER_X + TOWER_W - 3}
                      y1={y + 2}
                      x2={TOWER_X + 3}
                      y2={y + floorH - 2}
                      className="stroke-slate-300/80 dark:stroke-slate-700/80"
                      strokeWidth="1"
                    />
                    {/* Floor ceiling slab highlight */}
                    <line
                      x1={TOWER_X}
                      y1={y}
                      x2={TOWER_X + TOWER_W}
                      y2={y}
                      className="stroke-slate-500/70 dark:stroke-slate-500/80"
                      strokeWidth="1.6"
                    />

                    {/* Crisp Floor Number Badge on right edge of tower */}
                    <rect
                      x={TOWER_X + TOWER_W + 7}
                      y={y + (floorH - badgeSize) / 2}
                      width={floorNumber >= 10 ? 22 : 18}
                      height={badgeSize}
                      rx="4"
                      className={
                        floorNumber === floors
                          ? 'fill-orange-500'
                          : 'fill-slate-200 dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-700'
                      }
                      strokeWidth={floorNumber === floors ? 0 : 0.8}
                    />
                    <text
                      x={TOWER_X + TOWER_W + 7 + (floorNumber >= 10 ? 11 : 9)}
                      y={y + floorH / 2 + 3.5}
                      textAnchor="middle"
                      className={
                        floorNumber === floors
                          ? 'fill-white text-[9.5px] font-black font-mono'
                          : 'fill-slate-700 dark:fill-slate-300 text-[9px] font-bold font-mono'
                      }
                    >
                      {floorNumber}
                    </text>
                  </g>
                );
              })}

              {/* Wind Turbine Assembly on Top of Floor N */}
              <g className="transition-opacity duration-300 ease-out">
                {/* Roof Mounting Pad */}
                <rect
                  x={TOWER_X + 12}
                  y={towerTopY - 9}
                  width={TOWER_W - 24}
                  height="5"
                  rx="1.5"
                  className="fill-slate-600 dark:fill-slate-400"
                />
                {/* Steel Mast */}
                <polygon
                  points={`${hubX - 4},${towerTopY - 9} ${hubX + 4},${towerTopY - 9} ${hubX + 2.2},${hubY} ${hubX - 2.2},${hubY}`}
                  className="fill-slate-500 dark:fill-slate-300"
                />
                {/* Nacelle & Tail Vane */}
                <rect
                  x={hubX - 6}
                  y={hubY - 4}
                  width="18"
                  height="8"
                  rx="3"
                  className="fill-slate-700 dark:fill-slate-200"
                />
                <polygon
                  points={`${hubX + 12},${hubY} ${hubX + 22},${hubY - 7} ${hubX + 22},${hubY + 4}`}
                  className="fill-orange-500"
                />

                {/* 3 Rotating Turbine Blades */}
                <g
                  style={{
                    transformOrigin: `${hubX}px ${hubY}px`,
                    animationDuration: spinDuration,
                  }}
                  className="animate-turbine-spin"
                >
                  {[0, 120, 240].map((angle) => (
                    <g key={`blade-${angle}`} transform={`rotate(${angle} ${hubX} ${hubY})`}>
                      <path
                        d={`M ${hubX} ${hubY} L ${hubX - 3.2} ${hubY - 12} L ${hubX - 1.2} ${hubY - 44} L ${hubX + 1.8} ${hubY - 44} L ${hubX + 2.6} ${hubY - 10} Z`}
                        className="fill-white dark:fill-slate-100 stroke-slate-500 dark:stroke-slate-500"
                        strokeWidth="1"
                      />
                      <line
                        x1={hubX}
                        y1={hubY - 34}
                        x2={hubX}
                        y2={hubY - 42}
                        className="stroke-orange-500"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </g>
                  ))}
                </g>

                {/* Hub Cap */}
                <circle
                  cx={hubX}
                  cy={hubY}
                  r="4.5"
                  className="fill-orange-500 stroke-white dark:stroke-slate-900"
                  strokeWidth="1.5"
                />

                {/* Floating Output Badge beside Turbine */}
                <g transform={`translate(${Math.min(254, hubX + 34)}, ${Math.max(24, hubY - 14)})`}>
                  <rect
                    x="0"
                    y="0"
                    width="96"
                    height="32"
                    rx="8"
                    className="fill-white/95 dark:fill-slate-900/95 stroke-sky-400/70 dark:stroke-sky-500/60"
                    strokeWidth="1.2"
                  />
                  <text x="48" y="13" textAnchor="middle" className="fill-sky-600 dark:fill-sky-400 text-[10px] font-black font-mono">
                    {calc.minPower}–{calc.maxPower} rW
                  </text>
                  <text x="48" y="25" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-semibold">
                    {calc.recommendedFloors} {t('elec_wind_floor_short')} • {calc.towerHeightMeters}{t('elec_wind_meters_unit')}
                  </text>
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
