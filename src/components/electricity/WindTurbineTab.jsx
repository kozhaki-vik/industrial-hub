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
  Image as ImageIcon,
  X,
  Wrench,
  CheckCircle2,
} from 'lucide-react';
import {
  WIND_POWER_EMPIRICAL_TABLE,
  WIND_TURRET_PRESETS,
  WIND_SPLITTER_REFERENCE,
  calculateEmpiricalWind,
  clamp,
} from '../../utils/electricityMath';
import RustItemIcon from '../RustItemIcon';
import windChartImg from '../../assets/rust/preview-wind-power-chart.png';
import stoneTexImg from '../../assets/rust/texture-stone-vanilla.jpg';
import metalTexImg from '../../assets/rust/texture-metal-vanilla.jpg';

const TERRAINS = [
  { id: 'plain', icon: Trees },
  { id: 'hill', icon: TrendingUp },
  { id: 'mountain', icon: Mountain },
  { id: 'water', icon: Waves },
];

export default function WindTurbineTab() {
  const { t } = useTranslation();
  const [selectedFloor, setSelectedFloor] = useState(8);
  const [targetPower, setTargetPower] = useState(81);
  const [targetPowerDraft, setTargetPowerDraft] = useState('81');
  const [terrain, setTerrain] = useState('plain');
  const [towerMaterial, setTowerMaterial] = useState('stone'); // 'stone' | 'metal' (vanilla, no DLC)
  const [chartOpen, setChartOpen] = useState(false);

  const calc = useMemo(
    () => calculateEmpiricalWind({ targetUsableW: targetPower, selectedFloor, terrain }),
    [targetPower, selectedFloor, terrain]
  );

  const selectFloorDirect = (floorNum) => {
    const clamped = clamp(Math.round(floorNum), 0, 14);
    setSelectedFloor(clamped);
    const preview = calculateEmpiricalWind({ selectedFloor: clamped, terrain });
    setTargetPower(preview.usableW);
    setTargetPowerDraft(String(preview.usableW));
  };

  const applyTargetUsable = (nextW) => {
    const safeW = clamp(Math.round(nextW), 50, 200);
    setTargetPower(safeW);
    setTargetPowerDraft(String(safeW));
    const solved = calculateEmpiricalWind({ targetUsableW: safeW, selectedFloor: null, terrain });
    setSelectedFloor(solved.floor);
  };

  const commitPowerValue = (raw) => {
    const parsed = parseInt(String(raw || '').trim(), 10);
    if (!Number.isFinite(parsed)) {
      setTargetPowerDraft(String(targetPower));
      return;
    }
    applyTargetUsable(parsed);
  };

  const handleNumberChange = (e) => {
    const raw = e.target.value;
    setTargetPowerDraft(raw);
    if (raw === '') return;
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 200) {
      setTargetPower(parsed);
      const solved = calculateEmpiricalWind({ targetUsableW: parsed, selectedFloor: null, terrain });
      setSelectedFloor(solved.floor);
    }
  };

  // Dynamic Tower SVG Layout (viewBox 360x480)
  const SVG_W = 360;
  const SVG_H = 480;
  const GROUND_Y = 422;
  const TOWER_X = 144;
  const TOWER_W = 88;
  const MAX_TOWER_PX = 294;
  const floors = calc.floor;
  const visibleFloors = Math.max(floors, 0);
  const floorH = visibleFloors > 0 ? Math.min(34, Math.floor(MAX_TOWER_PX / visibleFloors)) : 0;
  const towerPxHeight = visibleFloors * floorH;
  const towerTopY = GROUND_Y - 5 - towerPxHeight;

  const MAST_PX = 42;
  const hubX = TOWER_X + TOWER_W / 2;
  const hubY = towerTopY - MAST_PX;

  const spinDuration = calc.windLevel === 'high' ? '1.7s' : calc.windLevel === 'medium' ? '2.5s' : '3.6s';
  const streakDuration = calc.windLevel === 'high' ? '2.6s' : calc.windLevel === 'medium' ? '3.8s' : '5.2s';

  const activePatternId = towerMaterial === 'metal' ? 'wind-tex-metal' : 'wind-tex-stone';
  const activeTexHref = towerMaterial === 'metal' ? metalTexImg : stoneTexImg;

  return (
    <div className="space-y-5">
      {/* Top Interactive Empirical 146h Efficiency Table */}
      <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center shrink-0">
              <RustItemIcon shortname="generator.wind.scrap" fallbackIcon={Wind} className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {t('elec_wind_table_title', 'Эффективность ветряка по этажам (146 часов тестов)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'elec_wind_table_subtitle',
                  'Данные Korrektor #6065 / Megalodab #8793 / Rustrician.io. Нажмите на любой этаж, чтобы выбрать высоту.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setChartOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5 text-orange-500" />
            <span>{t('elec_wind_original_chart_btn', 'Оригинальная схема (инфографика)')}</span>
          </button>
        </div>

        {/* Horizontal 15-column interactive grid */}
        <div className="overflow-x-auto custom-scrollbar pb-1">
          <div className="min-w-[780px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900/95 dark:bg-slate-950 overflow-hidden">
            {/* Header row labels + columns */}
            <div className="grid" style={{ gridTemplateColumns: '150px repeat(15, minmax(42px, 1fr))' }}>
              {/* Label col: AVG RAW */}
              <div className="px-2.5 py-2.5 flex items-center gap-1.5 border-b border-r border-slate-800 bg-slate-900">
                <RustItemIcon shortname="generator.wind.scrap" className="w-5 h-5" />
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-200 leading-tight">
                  {t('elec_wind_row_raw', 'Ср. выход (W)')}
                </span>
              </div>
              {WIND_POWER_EMPIRICAL_TABLE.map((row) => {
                const isSelected = calc.floor === row.floor;
                const isProjected = row.precision === 'projected';
                const isExtrap = row.precision === 'extrapolated';
                return (
                  <button
                    key={`raw-${row.floor}`}
                    type="button"
                    onClick={() => selectFloorDirect(row.floor)}
                    className={`py-2.5 px-1 text-center font-mono text-[11px] font-bold border-b border-r last:border-r-0 border-slate-800 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500/25 text-white'
                        : isProjected
                          ? 'text-red-400 hover:bg-red-500/15'
                          : isExtrap
                            ? 'text-slate-400 hover:bg-slate-800/80'
                            : 'text-slate-100 hover:bg-slate-800/80'
                    }`}
                  >
                    {row.avgRawW}
                  </button>
                );
              })}

              {/* Label col: USABLE ENERGY */}
              <div className="px-2.5 py-2.5 flex items-center gap-1.5 border-b border-r border-slate-800 bg-slate-900">
                <RustItemIcon shortname="electric.battery.rechargable.large" className="w-5 h-5" />
                <div className="leading-tight">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                    {t('elec_wind_row_usable', 'Полезная (W)')}
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {t('elec_wind_row_usable_sub', 'Макс. на батарею')}
                  </div>
                </div>
              </div>
              {WIND_POWER_EMPIRICAL_TABLE.map((row) => {
                const isSelected = calc.floor === row.floor;
                const isProjected = row.precision === 'projected';
                const isOptimal = row.costTier === 'optimal';
                const isExpensive = row.costTier === 'expensive';
                return (
                  <button
                    key={`use-${row.floor}`}
                    type="button"
                    onClick={() => selectFloorDirect(row.floor)}
                    className={`py-2.5 px-1 text-center font-mono text-xs font-black border-b border-r last:border-r-0 border-slate-800 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500 text-white'
                        : isProjected
                          ? 'text-red-400 bg-red-950/20 hover:bg-red-500/20'
                          : isOptimal
                            ? 'text-emerald-300 bg-emerald-950/25 hover:bg-emerald-500/20'
                            : isExpensive
                              ? 'text-amber-300 bg-amber-950/20 hover:bg-amber-500/20'
                              : row.precision === 'extrapolated'
                                ? 'text-lime-400/65 hover:bg-slate-800/80'
                                : 'text-amber-300 hover:bg-slate-800/80'
                    }`}
                  >
                    {row.usableW}
                  </button>
                );
              })}

              {/* Label col: HEIGHT, FLOORS */}
              <div className="px-2.5 py-2 flex items-center gap-1.5 border-r border-slate-800 bg-slate-900">
                <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-300 leading-tight">
                  {t('elec_wind_row_floor', 'Высота (этажи)')}
                </span>
              </div>
              {WIND_POWER_EMPIRICAL_TABLE.map((row) => {
                const isSelected = calc.floor === row.floor;
                const badge =
                  row.costTier === 'optimal'
                    ? 'OPT'
                    : row.costTier === 'expensive'
                      ? 'EXP'
                      : row.turretMilestone
                        ? `${row.turretMilestone.turrets}T`
                        : row.precision === 'projected'
                          ? 'PROJ'
                          : null;
                const badgeCls =
                  row.costTier === 'optimal'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : row.costTier === 'expensive'
                      ? 'bg-amber-500/20 text-amber-300'
                      : row.precision === 'projected'
                        ? 'bg-red-500/20 text-red-300'
                        : 'bg-sky-500/20 text-sky-300';

                return (
                  <button
                    key={`fl-${row.floor}`}
                    type="button"
                    onClick={() => selectFloorDirect(row.floor)}
                    className={`py-2 px-0.5 flex flex-col items-center justify-center gap-0.5 border-r last:border-r-0 border-slate-800 transition-colors cursor-pointer ${
                      isSelected ? 'bg-orange-500/20 text-white' : 'text-slate-300 hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="text-[10px] font-mono font-bold">{row.label}</span>
                    {badge ? (
                      <span className={`px-1 rounded text-[8px] font-extrabold leading-tight ${badgeCls}`}>
                        {badge}
                      </span>
                    ) : (
                      <span className="h-[11px]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Table Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
            {t('elec_wind_legend_optimal', '8 эт. — оптимум (1200 камня, 8/W)')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
            {t('elec_wind_legend_expensive', '12 эт. — дорого отдельно (3900 камня, 33/W)')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-400" />
            {t('elec_wind_legend_projected', '13–14 эт. — расчётные значения (лучше комбинировать)')}
          </span>
          <span className="text-slate-400 dark:text-slate-500">
            • {t('elec_wind_legend_halffloor', 'Полуэтаж даёт примерно +2 rW')}
          </span>
        </div>
      </div>

      {/* 4 Turret Milestone Preset Cards (3 / 6 / 9 / 12 Floors) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {WIND_TURRET_PRESETS.map((preset) => {
          const isActive = calc.floor === preset.floor;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => selectFloorDirect(preset.floor)}
              className={`rounded-2xl border p-3.5 text-left transition-colors cursor-pointer space-y-2 ${
                isActive
                  ? 'bg-orange-500/10 border-orange-500 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-orange-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-900 dark:text-white">
                  {preset.floor} {t('elec_wind_floor_short', 'эт.')} • {preset.turrets} {t('elec_wind_turrets_short', 'турелей')}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-mono font-black">
                  {preset.loadW}W
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <RustItemIcon shortname="smart.switch" className="w-4 h-4" />
                  {preset.switches}×
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <RustItemIcon shortname="electrical.branch" className="w-4 h-4" />
                  {preset.branches}×
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <RustItemIcon shortname="autoturret" className="w-4 h-4" />
                  {preset.turrets}×
                </span>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {preset.avgRawW}W raw → {preset.usableW}W usable
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Calculator & Mechanics (left) + Vanilla Rust Tower SVG (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-6 space-y-4">
          {/* Target Usable Battery Load Input + Floor Slider */}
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
                  {t('elec_wind_usable_hint', 'Макс. постоянная нагрузка на батарею (полезные rW после потерь ~80%)')}
                </p>
              </div>
              <div className="relative flex items-center shrink-0">
                <input
                  id="wind-target-power"
                  type="number"
                  min={50}
                  max={200}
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
              <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>{t('elec_wind_height_slider', 'Высота башни')}</span>
                <span className="font-mono text-orange-600 dark:text-orange-400">
                  {calc.label === 'GRND' ? 'GRND (0)' : `${calc.floor} ${t('elec_wind_floor_short', 'эт.')}`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={14}
                step={1}
                value={calc.floor}
                onChange={(e) => selectFloorDirect(Number(e.target.value))}
                className="w-full accent-orange-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>GRND</span>
                <span>3</span>
                <span>6</span>
                <span className="text-emerald-500 font-bold">8 (OPT)</span>
                <span>12</span>
                <span className="text-red-400">14</span>
              </div>
            </div>
          </div>

          {/* Terrain Selector */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              {t('elec_wind_terrain_label')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {TERRAINS.map(({ id, icon: Icon }) => {
                const isSelected = terrain === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTerrain(id)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500/10 border-orange-500 text-slate-900 dark:text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight">
                        {t(`elec_wind_terrain_${id}`)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {t(`elec_wind_terrain_${id}_desc`)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Summary KPI Card */}
          <div className="bg-sky-50/60 dark:bg-slate-900 rounded-2xl border border-sky-200/80 dark:border-sky-500/25 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  {t('elec_wind_recommended_height')}
                </span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    {calc.label === 'GRND' ? 'GRND' : calc.floor}
                  </span>
                  {calc.label !== 'GRND' && (
                    <span className="text-base font-bold text-slate-600 dark:text-slate-300">
                      {t('elec_wind_floors_unit')}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-sky-200/60 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 font-mono">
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
                      max: calc.maxUsableForTerrain,
                      count: calc.turbinesNeeded,
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-center">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {t('elec_wind_kpi_raw', 'Ср. выход')}
                </div>
                <div className="text-lg font-black text-sky-600 dark:text-sky-400 font-mono">
                  {calc.avgRawW} <span className="text-[10px]">W</span>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 p-2.5 text-center">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {t('elec_wind_kpi_usable', 'На батарею')}
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  {calc.usableW} <span className="text-[10px]">W</span>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-amber-500/30 p-2.5 text-center">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {t('elec_wind_kpi_turrets', 'Турелей')}
                </div>
                <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono">
                  {calc.maxTurretsBranch}
                </div>
              </div>
            </div>
          </div>

          {/* Mechanics Notes: Branches vs Splitters + Combiners + Cost Efficiency */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <RustItemIcon shortname="electrical.branch" className="w-5 h-5" />
                <RustItemIcon shortname="electric.splitter" className="w-5 h-5" />
                <span>{t('elec_wind_branch_title', 'Бранчи vs Сплиттеры')}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'elec_wind_branch_note',
                  'Бранчи не добавляют лишнего расхода в цепочке турелей. Сплиттеры добавляют +1 rW каждый — цельтесь на +1 этаж выше.'
                )}
              </p>
              <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
                {WIND_SPLITTER_REFERENCE.turrets}T + {WIND_SPLITTER_REFERENCE.splitters}× Splitter + Switch = {WIND_SPLITTER_REFERENCE.loadW}W
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-red-200/80 dark:border-red-500/25 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-400">
                <RustItemIcon shortname="electrical.combiner" className="w-5 h-5" />
                <span>{t('elec_wind_combiner_title', 'Осторожно с комбайнерами')}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'elec_wind_combiner_note',
                  'Комбайнеры быстро разгоняют нагрузку батареи до 100 rW. Например, 10 турелей уже тянут 200 rW с 2 объединённых больших батарей.'
                )}
              </p>
            </div>
          </div>

          {/* Standalone Tower Stone Cost Comparison */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <RustItemIcon shortname="stones" className="w-5 h-5" />
              <span>{t('elec_wind_cost_title', 'Стоимость отдельной башни (дешевейший каркас)')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 space-y-0.5">
                <div className="font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  8 {t('elec_wind_floor_short', 'эт.')} — {t('elec_wind_cost_opt_tag', 'Оптимум')}
                </div>
                <div className="font-mono font-bold text-slate-800 dark:text-slate-100">1200 камня → ~102W</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">8 {t('elec_wind_cost_per_w', 'камня/W')} (8 каркасов)</div>
              </div>
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 space-y-0.5">
                <div className="font-black text-amber-700 dark:text-amber-300">
                  12 {t('elec_wind_floor_short', 'эт.')} — {t('elec_wind_cost_exp_tag', 'Дорого')}
                </div>
                <div className="font-mono font-bold text-slate-800 dark:text-slate-100">3900 камня → ~118W</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">33 {t('elec_wind_cost_per_w', 'камня/W')} (26 каркасов)</div>
              </div>
              <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-2.5 space-y-0.5">
                <div className="font-black text-red-700 dark:text-red-300">
                  13–14 {t('elec_wind_floor_short', 'эт.')} — {t('elec_wind_cost_proj_tag', 'Избыточно')}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  {t('elec_wind_cost_proj_note', 'Выгоднее объединить несколько низких ветряков или добавить солнечные панели.')}
                </div>
              </div>
            </div>
          </div>

          {/* 3-Point Troubleshooting Box */}
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              <Wrench className="w-4 h-4 text-amber-500 shrink-0" />
              {t('elec_wind_trouble_title', 'Диагностика проблем (если мигает или гаснет)')}
            </div>
            <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal pl-4">
              <li>{t('elec_wind_trouble_1', 'Что-то перекрывает лопасти ветряка (стена, скала, соседняя постройка).')}</li>
              <li>{t('elec_wind_trouble_2', 'Батарею поставили под полную нагрузку при слабом ветре — отключите выключатель и дайте ей зарядиться.')}</li>
              <li>{t('elec_wind_trouble_3', 'Ошибка в разводке — проверьте параметр Active Usage у батареи, он не должен превышать расчётную полезную мощность.')}</li>
            </ol>
            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              <Lightbulb className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span>{t('elec_wind_tip_roof', 'Ставить ветряк прямо на крышу основной базы почти бесплатно по камню.')}</span>
            </div>
          </div>
        </div>

        {/* Right column: Vanilla Rust Stone/Metal Tower SVG Visualization */}
        <div className="xl:col-span-6 flex flex-col">
          <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex-1 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <RustItemIcon shortname="generator.wind.scrap" fallbackIcon={Wind} className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {t('elec_wind_tower_title')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('elec_wind_tower_subtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Vanilla Rust Material Toggle (NO DLC) */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setTowerMaterial('stone')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      towerMaterial === 'stone'
                        ? 'bg-orange-500 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <RustItemIcon shortname="stones" className="w-3.5 h-3.5" />
                    <span>{t('elec_skin_stone', 'Камень')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTowerMaterial('metal')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      towerMaterial === 'metal'
                        ? 'bg-orange-500 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <RustItemIcon shortname="metal.fragments" className="w-3.5 h-3.5" />
                    <span>{t('elec_skin_metal', 'Металл')}</span>
                  </button>
                </div>

                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                  <Gauge className="w-3.5 h-3.5" />
                  {t(`elec_wind_speed_${calc.windLevel}`)}
                </span>
              </div>
            </div>

            <div className="relative flex-1 flex items-center justify-center">
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full max-w-[420px] h-auto rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-inner"
              >
                <defs>
                  <linearGradient id="sky-grad-light" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.55" />
                    <stop offset="65%" stopColor="#dbeafe" stopOpacity="0.6" />
                    <stop offset="100%" stopColor="#f8fafc" stopOpacity="0.95" />
                  </linearGradient>
                  <linearGradient id="sky-grad-dark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0c4a6e" stopOpacity="0.5" />
                    <stop offset="65%" stopColor="#0f172a" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#020617" stopOpacity="1" />
                  </linearGradient>
                  <pattern id="wind-tex-stone" patternUnits="userSpaceOnUse" width="96" height="96">
                    <image href={stoneTexImg} width="96" height="96" preserveAspectRatio="xMidYMid slice" />
                  </pattern>
                  <pattern id="wind-tex-metal" patternUnits="userSpaceOnUse" width="96" height="96">
                    <image href={metalTexImg} width="96" height="96" preserveAspectRatio="xMidYMid slice" />
                  </pattern>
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

                {/* Dynamic Terrain Backdrop */}
                {terrain === 'plain' && (
                  <g>
                    <rect x="0" y={GROUND_Y} width={SVG_W} height={SVG_H - GROUND_Y} className="fill-emerald-500/25 dark:fill-emerald-950/80" />
                    <line x1="0" y1={GROUND_Y} x2={SVG_W} y2={GROUND_Y} className="stroke-emerald-600/60 dark:stroke-emerald-500/50" strokeWidth="2.5" />
                    {[42, 70, 294, 322].map((tx) => (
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
                  <g>
                    <path
                      d={`M 0 ${SVG_H} L 0 ${GROUND_Y + 22} Q 190 ${GROUND_Y - 26} ${SVG_W} ${GROUND_Y + 26} L ${SVG_W} ${SVG_H} Z`}
                      className="fill-emerald-500/30 dark:fill-emerald-950/85 stroke-emerald-600/60 dark:stroke-emerald-500/50"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {terrain === 'mountain' && (
                  <g>
                    <polygon
                      points={`0,${SVG_H} 0,${GROUND_Y + 38} 96,${GROUND_Y + 6} 140,${GROUND_Y} 240,${GROUND_Y} 288,${GROUND_Y + 12} ${SVG_W},${GROUND_Y + 42} ${SVG_W},${SVG_H}`}
                      className="fill-slate-400/45 dark:fill-slate-800 stroke-slate-500/60 dark:stroke-slate-600"
                      strokeWidth="2"
                    />
                    <polygon
                      points={`96,${GROUND_Y + 6} 140,${GROUND_Y} 240,${GROUND_Y} 270,${GROUND_Y + 8} 218,${GROUND_Y + 18} 170,${GROUND_Y + 10} 126,${GROUND_Y + 18}`}
                      className="fill-white/70 dark:fill-slate-200/20"
                    />
                  </g>
                )}

                {terrain === 'water' && (
                  <g>
                    <rect x={TOWER_X + 8} y={GROUND_Y} width="7" height="58" className="fill-stone-500/70 dark:fill-slate-600" />
                    <rect x={TOWER_X + TOWER_W - 15} y={GROUND_Y} width="7" height="58" className="fill-stone-500/70 dark:fill-slate-600" />
                    <rect x="0" y={GROUND_Y + 6} width={SVG_W} height={SVG_H - GROUND_Y - 6} className="fill-sky-400/40 dark:fill-sky-900/75" />
                    <path
                      d={`M 0 ${GROUND_Y + 6} Q 45 ${GROUND_Y + 1} 90 ${GROUND_Y + 6} T 180 ${GROUND_Y + 6} T 270 ${GROUND_Y + 6} T 360 ${GROUND_Y + 6}`}
                      fill="none"
                      className="stroke-sky-500 dark:stroke-sky-400"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {/* Left Elevation Ruler */}
                <g>
                  <line
                    x1="58"
                    y1={towerTopY}
                    x2="58"
                    y2={GROUND_Y}
                    className="stroke-orange-500/70 dark:stroke-orange-400/70"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  <line x1="52" y1={towerTopY} x2={TOWER_X - 4} y2={towerTopY} className="stroke-orange-500/60" strokeWidth="1" strokeDasharray="3 3" />
                  <line x1="52" y1={GROUND_Y} x2="64" y2={GROUND_Y} className="stroke-orange-500/80" strokeWidth="1.5" />
                  <text x="46" y={GROUND_Y + 3} textAnchor="end" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono font-bold">
                    0{t('elec_wind_meters_unit')}
                  </text>
                  <text x="46" y={towerTopY + 4} textAnchor="end" className="fill-orange-600 dark:fill-orange-400 text-[11px] font-mono font-black">
                    {calc.towerHeightMeters}{t('elec_wind_meters_unit')}
                  </text>
                </g>

                {/* Textured Foundation Slab (Vanilla Stone / Sheet Metal) */}
                <rect
                  x={TOWER_X - 10}
                  y={GROUND_Y - 7}
                  width={TOWER_W + 20}
                  height="11"
                  rx="2"
                  fill={`url(#${activePatternId})`}
                  stroke="#334155"
                  strokeWidth="1.5"
                />

                {/* Stacked Vanilla Rust Floors (1 .. N) */}
                {visibleFloors > 0 &&
                  Array.from({ length: visibleFloors }).map((_, idx) => {
                    const floorNumber = idx + 1;
                    const y = GROUND_Y - 5 - floorNumber * floorH;
                    const badgeSize = floorH >= 22 ? 15 : 13;

                    return (
                      <g key={`floor-${floorNumber}`}>
                        <rect
                          x={TOWER_X}
                          y={y}
                          width={TOWER_W}
                          height={floorH}
                          fill={`url(#${activePatternId})`}
                          stroke="#1e293b"
                          strokeWidth="1.4"
                        />
                        {/* Subtle shading for wall frame depth */}
                        <rect
                          x={TOWER_X}
                          y={y}
                          width={TOWER_W}
                          height={floorH}
                          fill={floorNumber % 2 === 0 ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.06)'}
                        />
                        {/* Wall frame cross-bracing */}
                        <line x1={TOWER_X + 3} y1={y + 2} x2={TOWER_X + TOWER_W - 3} y2={y + floorH - 2} stroke="rgba(15,23,42,0.35)" strokeWidth="1" />
                        <line x1={TOWER_X + TOWER_W - 3} y1={y + 2} x2={TOWER_X + 3} y2={y + floorH - 2} stroke="rgba(15,23,42,0.35)" strokeWidth="1" />
                        <line x1={TOWER_X} y1={y} x2={TOWER_X + TOWER_W} y2={y} stroke="#475569" strokeWidth="1.6" />

                        {/* Floor badge */}
                        <rect
                          x={TOWER_X + TOWER_W + 7}
                          y={y + (floorH - badgeSize) / 2}
                          width={floorNumber >= 10 ? 22 : 18}
                          height={badgeSize}
                          rx="4"
                          className={
                            floorNumber === visibleFloors
                              ? 'fill-orange-500'
                              : 'fill-slate-200 dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-700'
                          }
                          strokeWidth={floorNumber === visibleFloors ? 0 : 0.8}
                        />
                        <text
                          x={TOWER_X + TOWER_W + 7 + (floorNumber >= 10 ? 11 : 9)}
                          y={y + floorH / 2 + 3.5}
                          textAnchor="middle"
                          className={
                            floorNumber === visibleFloors
                              ? 'fill-white text-[9.5px] font-black font-mono'
                              : 'fill-slate-700 dark:fill-slate-300 text-[9px] font-bold font-mono'
                          }
                        >
                          {floorNumber}
                        </text>
                      </g>
                    );
                  })}

                {visibleFloors === 0 && (
                  <text
                    x={TOWER_X + TOWER_W + 12}
                    y={GROUND_Y}
                    className="fill-orange-500 text-[10px] font-mono font-black"
                  >
                    GRND
                  </text>
                )}

                {/* Rust Wind Turbine Assembly on Top */}
                <g>
                  <rect
                    x={TOWER_X + 12}
                    y={towerTopY - 9}
                    width={TOWER_W - 24}
                    height="5"
                    rx="1.5"
                    fill="#334155"
                  />
                  {/* Wooden/steel scrap mast */}
                  <polygon
                    points={`${hubX - 4.5},${towerTopY - 9} ${hubX + 4.5},${towerTopY - 9} ${hubX + 2.4},${hubY} ${hubX - 2.4},${hubY}`}
                    fill="#78350f"
                    stroke="#451a03"
                    strokeWidth="0.9"
                  />
                  {/* Scrap nacelle & tail */}
                  <rect x={hubX - 7} y={hubY - 4.5} width="19" height="9" rx="2.5" fill="#475569" stroke="#1e293b" strokeWidth="1" />
                  <polygon points={`${hubX + 12},${hubY} ${hubX + 23},${hubY - 8} ${hubX + 23},${hubY + 5}`} fill="#b45309" stroke="#451a03" strokeWidth="0.8" />

                  {/* 3 Rotating Blades */}
                  <g
                    style={{ transformOrigin: `${hubX}px ${hubY}px`, animationDuration: spinDuration }}
                    className="animate-turbine-spin"
                  >
                    {[0, 120, 240].map((angle) => (
                      <g key={`blade-${angle}`} transform={`rotate(${angle} ${hubX} ${hubY})`}>
                        <path
                          d={`M ${hubX} ${hubY} L ${hubX - 3.6} ${hubY - 12} L ${hubX - 1.5} ${hubY - 44} L ${hubX + 2.0} ${hubY - 44} L ${hubX + 2.9} ${hubY - 10} Z`}
                          fill="#d6d3d1"
                          stroke="#57534e"
                          strokeWidth="1"
                        />
                        <line x1={hubX} y1={hubY - 34} x2={hubX} y2={hubY - 42} stroke="#c2410c" strokeWidth="2.5" strokeLinecap="round" />
                      </g>
                    ))}
                  </g>

                  <circle cx={hubX} cy={hubY} r="4.5" fill="#ea580c" stroke="#1e293b" strokeWidth="1.5" />

                  {/* Floating HUD Badge */}
                  <g transform={`translate(${Math.min(242, hubX + 32)}, ${Math.max(18, hubY - 18)})`}>
                    <rect
                      x="0"
                      y="0"
                      width="112"
                      height="44"
                      rx="8"
                      fill="#0f172a"
                      fillOpacity="0.92"
                      stroke="#38bdf8"
                      strokeOpacity="0.65"
                      strokeWidth="1.2"
                    />
                    <text x="56" y="14" textAnchor="middle" fill="#38bdf8" fontSize="9.5" fontWeight="800" fontFamily="monospace">
                      {calc.avgRawW}W raw
                    </text>
                    <text x="56" y="27" textAnchor="middle" fill="#34d399" fontSize="10" fontWeight="900" fontFamily="monospace">
                      {calc.usableW}W usable
                    </text>
                    <text x="56" y="38.5" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="700" fontFamily="monospace">
                      {calc.label === 'GRND' ? 'GRND' : `${calc.floor} ${t('elec_wind_floor_short', 'эт.')}`} • {calc.maxTurretsBranch}T
                    </text>
                  </g>
                </g>
              </svg>
            </div>

            {/* Material caption */}
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {towerMaterial === 'stone'
                  ? t('elec_skin_stone_desc', 'Ванильный камень Rust (без DLC)')
                  : t('elec_skin_metal_desc', 'Ванильный листовой металл Rust (без DLC)')}
              </span>
              <span className="font-mono">{activeTexHref ? 'Vanilla Texture' : ''}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Original Infographic Lightbox Modal */}
      {chartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setChartOpen(false)}
        >
          <div
            className="relative max-w-6xl w-full bg-slate-950 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <RustItemIcon shortname="generator.wind.scrap" className="w-5 h-5" />
                <span>{t('elec_wind_original_chart_title', 'Оригинальная инфографика Wind Power (Korrektor #6065)')}</span>
              </div>
              <button
                type="button"
                onClick={() => setChartOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 max-h-[82vh] overflow-auto flex items-center justify-center">
              <img
                src={windChartImg}
                alt="Rust Wind Power 146h test chart"
                className="max-w-full h-auto rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
