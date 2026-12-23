import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  SlidersHorizontal,
  RotateCcw,
  Minus,
  Plus,
  Zap,
  BatteryCharging,
  AlertTriangle,
  Flame,
  Droplets,
  Wrench,
  GitBranch,
  CheckCircle2,
  Package,
  Cpu,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { getLocalizedText } from '../../utils/schemeCalculator';
import { defaultConveyors } from '../../data/defaultConveyors';
import { getConfigKey } from '../../services/store';
import { useNotification } from '../../contexts/NotificationContext';
import { RustItemIcon } from './SchemeCanvas';

function formatCountLabel(t, key, fallback, count) {
  const txt = t(key, fallback, { count });
  if (/\{\{/.test(txt)) return `${count} ${fallback}`;
  if (txt.includes(String(count))) return txt;
  return `${count} ${txt}`;
}

function getConveyorLocalizedTitle(tpl, lang) {
  if (!tpl) return '';
  const def = defaultConveyors.find((d) => d.id === tpl.id);
  const norm = lang === 'uk' ? 'ua' : String(lang || 'ru').toLowerCase();
  if (norm === 'en') {
    if (def?.titleEn && (!tpl.titleEn || tpl.titleEn === tpl.title)) return def.titleEn;
    return tpl.titleEn || def?.titleEn || tpl.title || '';
  }
  if (norm === 'ua') {
    if (def?.titleUa && (!tpl.titleUa || tpl.titleUa === tpl.title)) return def.titleUa;
    return tpl.titleUa || def?.titleUa || tpl.title || '';
  }
  return tpl.title || def?.title || '';
}

export default function SchemeCalculatorPanel({
  scheme,
  scaleOverrides = {},
  onScaleChange,
  onResetScale,
  metrics,
  lang = 'ru',
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const [copiedFilter, setCopiedFilter] = useState(false);

  const scalingControls = useMemo(
    () => (Array.isArray(scheme?.scalingControls) ? scheme.scalingControls : []),
    [scheme]
  );

  const hasCustomScale = useMemo(() => {
    for (let i = 0; i < scalingControls.length; i += 1) {
      const ctrl = scalingControls[i];
      if (!ctrl || !ctrl.key) continue;
      const defVal = ctrl.defaultCount ?? ctrl.min ?? 1;
      const curVal = scaleOverrides[ctrl.key];
      if (curVal !== undefined && curVal !== defVal) {
        return true;
      }
    }
    return false;
  }, [scalingControls, scaleOverrides]);

  const linkedConveyor = useMemo(() => {
    const targetId = scheme?.linkedConveyorId;
    if (!targetId) return null;
    const saved = getConfigKey('conveyorTemplates');
    if (Array.isArray(saved)) {
      const foundSaved = saved.find((c) => c && c.id === targetId);
      if (foundSaved) return foundSaved;
    }
    return defaultConveyors.find((c) => c.id === targetId) || null;
  }, [scheme]);

  const handleCopyLinkedFilter = async () => {
    if (!linkedConveyor || !Array.isArray(linkedConveyor.items)) return;

    const rustJson = linkedConveyor.items.map((item) => ({
      TargetItemName: item.itemShortname,
      TargetCategory: null,
      MaxAmountInOutput: item.max || 0,
      BufferAmount: item.buffer || 0,
      MinAmountInInput: item.min || 0,
      IsBlueprint: false,
      BufferTransferRemaining: 0,
      Min: item.min || 0,
      Max: item.max || 0,
    }));

    try {
      await navigator.clipboard.writeText(JSON.stringify(rustJson));
      setCopiedFilter(true);
      setTimeout(() => setCopiedFilter(false), 2000);
      addNotification(
        t('elec_schemes_filter_copied', 'Фильтр конвейера скопирован в буфер обмена'),
        'success',
        3500
      );
    } catch {
      // Clipboard blocked in non-secure context
    }
  };

  if (!scheme || !metrics) return null;

  const { power, production, craftCostList, componentsSummary, totalComponentCount } = metrics;

  const unitH = t('elec_schemes_unit_h', 'ч');
  const unitM = t('elec_schemes_unit_m', 'мин');
  const unitMin = t('elec_schemes_unit_min', 'мин');
  const unitHr = t('elec_schemes_unit_hr', 'ч');
  const unitSec = t('elec_schemes_unit_s', 'с');

  const autonomyLabel = power.autonomyFormatted
    ? power.autonomyFormatted.hours > 0
      ? `${power.autonomyFormatted.hours}${unitH} ${power.autonomyFormatted.minutes}${unitM}`
      : `${power.autonomyFormatted.minutes}${unitM}`
    : power.totalBatteryCapacityRwm > 0 && power.totalConsumption === 0
      ? '∞'
      : t('elec_schemes_battery_none', 'Нет батарей');

  const balanceBadgeStyles =
    power.status === 'surplus'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
      : power.status === 'balanced'
        ? 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
        : 'bg-red-500/12 text-red-700 dark:text-red-400 border-red-500/30';

  const balanceStatusText =
    power.status === 'surplus'
      ? t('elec_schemes_power_surplus', 'Профицит')
      : power.status === 'balanced'
        ? t('elec_schemes_power_balanced', 'Баланс')
        : t('elec_schemes_power_deficit', 'Дефицит');

  const conveyorUtilClamped = production.conveyor
    ? Math.min(100, Math.max(0, production.conveyor.utilizationPct))
    : 0;
  const conveyorBarColor = production.conveyor?.hasBottleneck
    ? 'bg-red-500'
    : conveyorUtilClamped >= 65
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  return (
    <div className="space-y-4">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-orange-500 shrink-0" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('elec_schemes_calc_title', 'Калькулятор схемы')}
          </h4>
        </div>
      </div>

      {/* Scaling Controls */}
      {scalingControls.length > 0 && (
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('elec_schemes_scaling_title', 'Масштабирование схемы')}
            </span>
            {hasCustomScale && (
              <button
                type="button"
                onClick={onResetScale}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {t('elec_schemes_scaling_reset', 'Сбросить')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {scalingControls.map((ctrl) => {
              const min = Number(ctrl.min) || 1;
              const max = Number(ctrl.max) || Math.max(min, 12);
              const defVal = Number(ctrl.defaultCount) || min;
              const currentVal =
                scaleOverrides[ctrl.key] !== undefined ? Number(scaleOverrides[ctrl.key]) : defVal;

              return (
                <div
                  key={ctrl.key}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {getLocalizedText(ctrl.label, lang)}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={currentVal <= min}
                        onClick={() => onScaleChange(ctrl.key, Math.max(min, currentVal - 1))}
                        className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        aria-label="-"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="min-w-[2.4rem] text-center px-2 py-0.5 rounded-lg bg-orange-500/12 border border-orange-500/25 text-xs font-black font-mono text-orange-600 dark:text-orange-400">
                        ×{currentVal}
                      </span>
                      <button
                        type="button"
                        disabled={currentVal >= max}
                        onClick={() => onScaleChange(ctrl.key, Math.min(max, currentVal + 1))}
                        className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        aria-label="+"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={1}
                      value={currentVal}
                      onChange={(e) => onScaleChange(ctrl.key, Number(e.target.value))}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] font-mono text-slate-400">
                      <span>{min}</span>
                      <span>{max}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Power Balance Card */}
      <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Zap className="w-3.5 h-3.5 text-orange-500" />
            <span>{t('elec_schemes_power_balance', 'Баланс энергии')}</span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${balanceBadgeStyles}`}
          >
            <span>{balanceStatusText}</span>
            <span className="font-mono">
              {power.balance > 0 ? `+${power.balance}` : power.balance} rW
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Generation */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {t('elec_schemes_power_gen', 'Генерация')}
            </div>
            <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
              {power.totalGeneration} <span className="text-xs font-bold">rW</span>
            </div>
            {power.peakGeneration > power.totalGeneration && (
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-mono">
                {t('elec_schemes_power_peak', 'Пик')}: {power.peakGeneration} rW
              </div>
            )}
          </div>

          {/* Consumption */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {t('elec_schemes_power_draw', 'Потребление')}
            </div>
            <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
              {power.totalConsumption} <span className="text-xs font-bold">rW</span>
            </div>
          </div>

          {/* Battery Autonomy */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <BatteryCharging className="w-3.5 h-3.5 text-sky-500" />
              <span>{t('elec_schemes_battery_autonomy', 'Автономность батарей')}</span>
            </div>
            <div className="text-lg font-black font-mono text-sky-600 dark:text-sky-400 mt-0.5">
              {autonomyLabel}
            </div>
            {power.totalBatteryCapacityRwm > 0 && (
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-mono">
                {power.totalBatteryCapacityRwm.toLocaleString()} rWm • max {power.maxBatteryOutputRw} rW
              </div>
            )}
          </div>
        </div>

        {/* Battery Overload Alert */}
        {power.batteryOverloaded && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <span className="font-bold">
                {t(
                  'elec_schemes_battery_overload',
                  'Перегрузка батарей! Потребление превышает максимальную отдачу батарей.'
                )}
              </span>{' '}
              <span className="font-mono font-bold">
                ({power.totalConsumption} rW &gt; {power.maxBatteryOutputRw} rW)
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Industrial Production & Throughput Card */}
      {production.hasAnyProduction && (
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t('elec_schemes_prod_title', 'Производительность и пропускная способность')}
          </div>

          {/* Smelting Production */}
          {production.smelting && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Flame className="w-4 h-4 text-orange-500" />
                  <span>{t('elec_schemes_prod_smelting', 'Плавка руды')}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-orange-500/12 text-orange-600 dark:text-orange-400 font-mono text-[11px]">
                    ×{production.smelting.furnaceCount}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {formatCountLabel(t, 'elec_schemes_prod_slots', 'слотов', production.smelting.totalSlots)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[11px] text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                      <th className="text-left font-semibold pb-2" />
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_per_min', 'В мин')}
                      </th>
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_per_hr', 'В час')}
                      </th>
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_time_1000', '1000 руды')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {[
                      {
                        key: 'metal',
                        shortname: 'metal.fragments',
                        label: t('elec_schemes_prod_metal', 'Металл'),
                        perMin: production.smelting.metalPerMin,
                        perHour: production.smelting.metalPerHour,
                        time1000: production.smelting.timeFor1000MetalMin,
                      },
                      {
                        key: 'sulfur',
                        shortname: 'sulfur',
                        label: t('elec_schemes_prod_sulfur', 'Сера'),
                        perMin: production.smelting.sulfurPerMin,
                        perHour: production.smelting.sulfurPerHour,
                        time1000: production.smelting.timeFor1000SulfurMin,
                      },
                      {
                        key: 'hqm',
                        shortname: 'metal.refined',
                        label: t('elec_schemes_prod_hqm', 'МВК'),
                        perMin: production.smelting.hqmPerMin,
                        perHour: production.smelting.hqmPerHour,
                        time1000: production.smelting.timeFor1000HqmMin,
                      },
                    ].map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                            <RustItemIcon shortname={row.shortname} className="w-5 h-5" />
                            <span>{row.label}</span>
                          </div>
                        </td>
                        <td className="py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                          {row.perMin}
                        </td>
                        <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                          {row.perHour.toLocaleString()}
                        </td>
                        <td className="py-2 text-right font-mono text-orange-600 dark:text-orange-400 font-semibold">
                          {row.time1000 !== null ? `${row.time1000} ${unitMin}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Oil Refining Production */}
          {production.oil && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Droplets className="w-4 h-4 text-amber-500" />
                <span>{t('elec_schemes_prod_oil', 'Переработка нефти (НПЗ)')}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 font-mono text-[11px]">
                  ×{production.oil.refineryCount}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[11px] text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                      <th className="text-left font-semibold pb-2" />
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_per_min', 'В мин')}
                      </th>
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_per_hr', 'В час')}
                      </th>
                      <th className="text-right font-semibold pb-2">
                        {t('elec_schemes_prod_time_1000', 'На 1000')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    <tr>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                          <RustItemIcon shortname="crude.oil" className="w-5 h-5" />
                          <span>{t('elec_schemes_prod_crude', 'Сырая нефть')}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                        -{production.oil.crudePerMin}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        -{production.oil.crudePerHour.toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono text-amber-600 dark:text-amber-400 font-semibold">
                        {production.oil.timeFor1000CrudeMin !== null
                          ? `${production.oil.timeFor1000CrudeMin} ${unitMin}`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                          <RustItemIcon shortname="lowgradefuel" className="w-5 h-5" />
                          <span>{t('elec_schemes_prod_lgf', 'ТНК')}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        +{production.oil.lgfPerMin}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        +{production.oil.lgfPerHour.toLocaleString()}
                      </td>
                      <td className="py-2 text-right text-slate-400">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                          <RustItemIcon shortname="charcoal" className="w-5 h-5" />
                          <span>{t('elec_schemes_prod_charcoal', 'Уголь')}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                        +{production.oil.charcoalPerMin}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        +{production.oil.charcoalPerHour.toLocaleString()}
                      </td>
                      <td className="py-2 text-right text-slate-400">—</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Auto-Crafting Production */}
          {production.autocraft && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Wrench className="w-4 h-4 text-emerald-500" />
                <span>{t('elec_schemes_prod_autocraft', 'Автокрафт')}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 font-mono text-[11px]">
                  ×{production.autocraft.crafterCount}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {production.autocraft.recipes.map((recipe) => {
                  const stackDuration =
                    recipe.minutesPerStack !== null && recipe.minutesPerStack >= 1
                      ? `${recipe.minutesPerStack} ${unitMin}`
                      : recipe.secondsPerStack !== null
                        ? `${recipe.secondsPerStack} ${unitSec}`
                        : '—';

                  return (
                    <div
                      key={recipe.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800"
                    >
                      <RustItemIcon shortname={recipe.outputShortname} className="w-8 h-8" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {getLocalizedText(recipe.label, lang)}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {recipe.itemsPerMin}/{unitMin}
                          </span>
                          <span>
                            {recipe.itemsPerHour.toLocaleString()}/{unitHr}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                          {t('elec_schemes_prod_stack_time', 'Стак')} (×{recipe.stackSize}):{' '}
                          <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                            {stackDuration}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Conveyor Sorting & Flow */}
          {production.conveyor && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <GitBranch className="w-4 h-4 text-teal-500" />
                  <span>{t('elec_schemes_prod_conveyor', 'Пропускная способность конвейеров')}</span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {formatCountLabel(
                      t,
                      'elec_schemes_prod_branches',
                      'веток',
                      production.conveyor.branches
                    )}
                  </span>
                </div>

                {production.conveyor.hasBottleneck ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/12 text-red-700 dark:text-red-400 border border-red-500/30">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {t('elec_schemes_prod_bottleneck', 'Узкое горлышко — добавьте конвейер')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('elec_schemes_prod_flow_ok', 'Поток в норме')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('elec_schemes_prod_capacity', 'Макс. поток')}
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {production.conveyor.totalThroughputPerMin.toLocaleString()}{' '}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t('elec_schemes_prod_items_min', 'шт/мин')}
                    </span>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('elec_schemes_prod_load', 'Нагрузка')}
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {production.conveyor.estimatedLoadPerMin.toLocaleString()}{' '}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t('elec_schemes_prod_items_min', 'шт/мин')} ({production.conveyor.utilizationPct}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-300 ${conveyorBarColor}`}
                  style={{ width: `${conveyorUtilClamped}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Craft Cost & Components Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Total Craft Cost */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Package className="w-3.5 h-3.5 text-orange-500" />
            <span>{t('elec_schemes_craft_cost', 'Стоимость крафта')}</span>
          </div>

          {craftCostList.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {t('elec_schemes_craft_free', 'Без затрат ресурсов')}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {craftCostList.map((res) => (
                <div
                  key={res.resourceId}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
                >
                  <RustItemIcon shortname={res.shortname} className="w-5 h-5" fallbackType="box" />
                  <div className="leading-tight">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {getLocalizedText(res.label, lang)}
                    </div>
                    <div className="text-xs font-black font-mono text-slate-900 dark:text-slate-100">
                      {res.amount.toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Components Breakdown */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Cpu className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('elec_schemes_components_list', 'Список компонентов')}</span>
            </div>
            <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
              {totalComponentCount}
            </span>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {componentsSummary.map((entry) => (
              <div
                key={entry.componentId}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RustItemIcon shortname={entry.component.shortname} className="w-6 h-6" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {getLocalizedText(entry.component.name, lang)}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {entry.component.category === 'generation' && entry.totalPowerOutput > 0 && (
                    <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      +{entry.totalPowerOutput} rW
                    </span>
                  )}
                  {entry.totalPowerDraw > 0 && (
                    <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                      -{entry.totalPowerDraw} rW
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-black text-slate-700 dark:text-slate-200">
                    ×{entry.count}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Linked Conveyor Template Action */}
      {linkedConveyor && (
        <div className="bg-orange-500/8 dark:bg-orange-500/10 rounded-2xl border border-orange-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex -space-x-1.5 shrink-0">
              {(linkedConveyor.items || []).slice(0, 3).map((item, idx) => (
                <div
                  key={`${item.itemShortname}-${idx}`}
                  className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-orange-500/30 flex items-center justify-center p-1"
                >
                  <RustItemIcon shortname={item.itemShortname} className="w-6 h-6" fallbackType="box" />
                </div>
              ))}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {getConveyorLocalizedTitle(linkedConveyor, lang)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {formatCountLabel(t, 'elec_schemes_items_count', 'предм.', (linkedConveyor.items || []).length)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLinkedFilter}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {copiedFilter ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{t('elec_schemes_copy_filter', 'Скопировать фильтр')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/conveyors')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('elec_schemes_open_conveyor', 'Открыть конвейеры')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
