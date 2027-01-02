/**
 * Deterministic Rust Electricity & Industrial Scheme Calculator.
 * Pure ES Module — zero Node or DOM dependencies.
 */

import {
  RESOURCE_META,
  DEFAULT_CRAFTER_RECIPES,
  RUST_ELECTRIC_COMPONENTS,
  getComponentById,
} from '../data/rustElectricComponents.js';

const CATEGORY_SORT_ORDER = {
  generation: 1,
  battery: 2,
  distribution: 3,
  logic: 4,
  defense: 5,
  sensor: 6,
  industrial: 7,
  storage: 8,
};

const ELECTRIC_FURNACE_DEFAULTS = {
  slots: 3,
  metalPerMinPerSlot: 18,
  sulfurPerMinPerSlot: 36,
  hqmPerMinPerSlot: 9,
};

const OIL_REFINERY_DEFAULTS = {
  crudePerMin: 27,
  lgfPerMin: 81,
  charcoalPerMin: 36,
};

const CONVEYOR_DEFAULTS = {
  itemsPerTick: 60,
  tickSeconds: 5,
  itemsPerMin: 720,
  bottleneckRatio: 0.85,
};

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.round(num);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

/**
 * Safely extract a localized string from either a plain string or a `{ ru, ua, en }` object.
 *
 * @param {string | { ru?: string, ua?: string, uk?: string, en?: string } | null | undefined} value
 * @param {'ru' | 'ua' | 'en' | 'uk'} [lang='ru']
 * @returns {string}
 */
export function getLocalizedText(value, lang = 'ru') {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return '';
  }

  const normalizedLang = lang === 'uk' ? 'ua' : String(lang || 'ru').toLowerCase();
  const preferredKeys =
    normalizedLang === 'ua'
      ? ['ua', 'uk', 'ru', 'en']
      : normalizedLang === 'en'
        ? ['en', 'ru', 'ua', 'uk']
        : ['ru', 'en', 'ua', 'uk'];

  for (let i = 0; i < preferredKeys.length; i += 1) {
    const candidate = value[preferredKeys[i]];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate;
    }
  }

  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) {
    const candidate = value[keys[i]];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate;
    }
  }

  return '';
}

/**
 * Compute effective node counts applying `scalingControls` overrides clamped to `[min, max]`,
 * falling back to each node's base `count`.
 *
 * @param {object | null | undefined} scheme
 * @param {Record<string, number>} [scaleOverrides={}]
 * @returns {Record<string, number>}
 */
export function getEffectiveNodeCounts(scheme, scaleOverrides = {}) {
  const counts = {};
  if (!scheme || typeof scheme !== 'object' || !Array.isArray(scheme.nodes)) {
    return counts;
  }

  const overrides =
    scaleOverrides && typeof scaleOverrides === 'object' && !Array.isArray(scaleOverrides)
      ? scaleOverrides
      : {};

  for (let i = 0; i < scheme.nodes.length; i += 1) {
    const node = scheme.nodes[i];
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !node.id) {
      continue;
    }
    counts[node.id] = clampInt(node.count, 1, 50, 1);
  }

  const controls = Array.isArray(scheme.scalingControls) ? scheme.scalingControls : [];
  for (let i = 0; i < controls.length; i += 1) {
    const ctrl = controls[i];
    if (!ctrl || typeof ctrl !== 'object' || typeof ctrl.key !== 'string' || !ctrl.key) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(overrides, ctrl.key)) {
      continue;
    }
    const rawOverride = overrides[ctrl.key];
    if (rawOverride === undefined || rawOverride === null || rawOverride === '') {
      continue;
    }
    const parsedOverride = Number(rawOverride);
    if (!Number.isFinite(parsedOverride)) {
      continue;
    }

    const min = clampInt(ctrl.min, 1, 50, 1);
    const max = clampInt(ctrl.max, min, 50, Math.max(min, 12));
    const effective = clampInt(parsedOverride, min, max, min);
    const targets = Array.isArray(ctrl.targetNodeIds) ? ctrl.targetNodeIds : [];

    for (let j = 0; j < targets.length; j += 1) {
      const targetId = targets[j];
      if (typeof targetId === 'string' && Object.prototype.hasOwnProperty.call(counts, targetId)) {
        counts[targetId] = effective;
      }
    }
  }

  return counts;
}

/**
 * Resolve recipe definitions for Industrial Crafter calculations.
 */
function resolveCrafterRecipes(profileRecipes) {
  if (!Array.isArray(profileRecipes) || profileRecipes.length === 0) {
    return DEFAULT_CRAFTER_RECIPES;
  }

  const byKey = {};
  for (let i = 0; i < DEFAULT_CRAFTER_RECIPES.length; i += 1) {
    const recipe = DEFAULT_CRAFTER_RECIPES[i];
    byKey[recipe.id.toLowerCase()] = recipe;
    if (recipe.outputShortname) {
      byKey[recipe.outputShortname.toLowerCase()] = recipe;
    }
  }

  const resolved = [];
  const seen = new Set();

  for (let i = 0; i < profileRecipes.length; i += 1) {
    const raw = profileRecipes[i];
    if (typeof raw !== 'string') continue;
    const key = raw.trim().toLowerCase();
    const matched = byKey[key];
    if (matched && !seen.has(matched.id)) {
      seen.add(matched.id);
      resolved.push(matched);
    }
  }

  return resolved.length > 0 ? resolved : DEFAULT_CRAFTER_RECIPES;
}

/**
 * Calculate comprehensive deterministic power, battery, craft-cost, and industrial
 * production metrics for an ElectricSchemeV1 object at any scaling override.
 *
 * @param {object | null | undefined} scheme
 * @param {Record<string, number>} [scaleOverrides={}]
 */
export function calculateSchemeMetrics(scheme, scaleOverrides = {}) {
  const nodeCounts = getEffectiveNodeCounts(scheme, scaleOverrides);
  const nodes = scheme && Array.isArray(scheme.nodes) ? scheme.nodes : [];
  const profile =
    scheme && scheme.productionProfile && typeof scheme.productionProfile === 'object'
      ? scheme.productionProfile
      : {};

  // Aggregate counts by canonical componentId
  const componentCounts = {};
  let totalComponentCount = 0;

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node || typeof node !== 'object' || typeof node.id !== 'string') continue;
    const comp = getComponentById(node.componentId);
    if (!comp) continue;

    const count = nodeCounts[node.id] || 1;
    componentCounts[comp.id] = (componentCounts[comp.id] || 0) + count;
    totalComponentCount += count;
  }

  // Build componentsSummary, craftCost, power totals, and production accumulators
  const componentsSummary = [];
  const craftCost = {};

  let totalGeneration = 0;
  let peakGeneration = 0;
  let totalConsumption = 0;
  let totalBatteryCapacityRwm = 0;
  let maxBatteryOutputRw = 0;

  let furnaceCount = 0;
  let smeltingSlots = 0;
  let metalPerMin = 0;
  let sulfurPerMin = 0;
  let hqmPerMin = 0;

  let refineryCount = 0;
  let crudePerMin = 0;
  let lgfPerMin = 0;
  let charcoalPerMin = 0;

  let crafterCount = 0;
  let crafterSpeedSum = 0;

  let conveyorCount = 0;
  let conveyorItemsPerTick = CONVEYOR_DEFAULTS.itemsPerTick;
  let conveyorTickSeconds = CONVEYOR_DEFAULTS.tickSeconds;
  let conveyorItemsPerMin = CONVEYOR_DEFAULTS.itemsPerMin;

  const componentIds = Object.keys(componentCounts);
  for (let i = 0; i < componentIds.length; i += 1) {
    const componentId = componentIds[i];
    const count = componentCounts[componentId];
    const component = RUST_ELECTRIC_COMPONENTS[componentId];
    if (!component || count <= 0) continue;

    const totalPowerDraw = (component.powerDraw || 0) * count;
    const totalPowerOutput = (component.powerOutput || 0) * count;
    const groupCraftCost = {};

    if (component.craftCost && typeof component.craftCost === 'object') {
      const resKeys = Object.keys(component.craftCost);
      for (let j = 0; j < resKeys.length; j += 1) {
        const resId = resKeys[j];
        const unitAmount = Number(component.craftCost[resId]);
        if (!Number.isFinite(unitAmount) || unitAmount <= 0) continue;
        const groupAmount = Math.round(unitAmount * count);
        groupCraftCost[resId] = groupAmount;
        craftCost[resId] = (craftCost[resId] || 0) + groupAmount;
      }
    }

    componentsSummary.push({
      componentId,
      component,
      count,
      totalPowerDraw,
      totalPowerOutput,
      craftCost: groupCraftCost,
    });

    // Power & battery accumulation
    if (component.category === 'generation') {
      totalGeneration += (component.powerOutput || 0) * count;
      peakGeneration += (component.maxPowerOutput || component.powerOutput || 0) * count;
    } else if (component.category === 'battery') {
      totalBatteryCapacityRwm += (component.batteryCapacity || 0) * count;
      maxBatteryOutputRw += (component.powerOutput || 0) * count;
    }
    totalConsumption += totalPowerDraw;

    // Industrial production accumulation
    const prod = component.production;
    if (prod && typeof prod === 'object') {
      if (prod.type === 'smelting') {
        furnaceCount += count;
        smeltingSlots += (prod.slots || 0) * count;
        metalPerMin += (prod.metalPerMin || 0) * count;
        sulfurPerMin += (prod.sulfurPerMin || 0) * count;
        hqmPerMin += (prod.hqmPerMin || 0) * count;
      } else if (prod.type === 'oil') {
        refineryCount += count;
        crudePerMin += (prod.crudePerMin || 0) * count;
        lgfPerMin += (prod.lgfPerMin || 0) * count;
        charcoalPerMin += (prod.charcoalPerMin || 0) * count;
      } else if (prod.type === 'crafter') {
        crafterCount += count;
        crafterSpeedSum += (prod.speedMultiplier || 1) * count;
      } else if (prod.type === 'conveyor') {
        conveyorCount += count;
        if (prod.itemsPerTick) conveyorItemsPerTick = prod.itemsPerTick;
        if (prod.tickSeconds) conveyorTickSeconds = prod.tickSeconds;
        if (prod.itemsPerMin) conveyorItemsPerMin = prod.itemsPerMin;
      }
    }
  }

  // Deterministic sort for componentsSummary
  componentsSummary.sort((a, b) => {
    const catA = CATEGORY_SORT_ORDER[a.component.category] || 99;
    const catB = CATEGORY_SORT_ORDER[b.component.category] || 99;
    if (catA !== catB) return catA - catB;
    if (b.totalPowerOutput !== a.totalPowerOutput) return b.totalPowerOutput - a.totalPowerOutput;
    if (b.totalPowerDraw !== a.totalPowerDraw) return b.totalPowerDraw - a.totalPowerDraw;
    if (b.count !== a.count) return b.count - a.count;
    return a.componentId.localeCompare(b.componentId);
  });

  // Sorted craftCostList
  const craftCostList = Object.keys(craftCost)
    .filter((resId) => craftCost[resId] > 0)
    .map((resId) => {
      const meta = RESOURCE_META[resId];
      return {
        resourceId: resId,
        shortname: meta ? meta.shortname : resId,
        label: meta ? meta.label : { ru: resId, ua: resId, en: resId },
        amount: craftCost[resId],
      };
    })
    .sort((a, b) => {
      const orderA = RESOURCE_META[a.resourceId] ? RESOURCE_META[a.resourceId].sortOrder : 999;
      const orderB = RESOURCE_META[b.resourceId] ? RESOURCE_META[b.resourceId].sortOrder : 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.resourceId.localeCompare(b.resourceId);
    });

  // Power metrics (apply Rust's 80% battery charging efficiency when batteries buffer loads)
  const rawGeneration = totalGeneration;
  const batteryEfficiencyFactor = totalBatteryCapacityRwm > 0 ? 0.8 : 1;
  const effectiveGeneration = totalBatteryCapacityRwm > 0
    ? Math.floor(totalGeneration * batteryEfficiencyFactor)
    : totalGeneration;
  const balance = effectiveGeneration - totalConsumption;
  const status = balance > 0 ? 'surplus' : balance === 0 ? 'balanced' : 'deficit';
  const batteryOverloaded = totalBatteryCapacityRwm > 0 && totalConsumption > maxBatteryOutputRw;
  const autonomyMinutes =
    totalBatteryCapacityRwm > 0 && totalConsumption > 0
      ? round1(totalBatteryCapacityRwm / totalConsumption)
      : null;
  const autonomyHours = autonomyMinutes !== null ? round2(autonomyMinutes / 60) : null;
  let autonomyFormatted = null;
  if (autonomyMinutes !== null) {
    const wholeMinutes = Math.round(autonomyMinutes);
    autonomyFormatted = {
      hours: Math.floor(wholeMinutes / 60),
      minutes: wholeMinutes % 60,
    };
  }

  const power = {
    totalGeneration,
    rawGeneration,
    effectiveGeneration,
    batteryEfficiencyFactor,
    peakGeneration,
    totalConsumption,
    balance,
    status,
    totalBatteryCapacityRwm,
    maxBatteryOutputRw,
    batteryOverloaded,
    autonomyMinutes,
    autonomyHours,
    autonomyFormatted,
  };

  // Production: Smelting (also respects productionProfile.smeltingSlots when no furnace nodes exist)
  const profileSmeltingSlots =
    Number.isFinite(Number(profile.smeltingSlots)) && Number(profile.smeltingSlots) > 0
      ? Math.round(Number(profile.smeltingSlots))
      : 0;

  if (furnaceCount === 0 && profileSmeltingSlots > 0) {
    smeltingSlots = profileSmeltingSlots;
    furnaceCount = Math.max(1, Math.ceil(profileSmeltingSlots / ELECTRIC_FURNACE_DEFAULTS.slots));
    metalPerMin = profileSmeltingSlots * ELECTRIC_FURNACE_DEFAULTS.metalPerMinPerSlot;
    sulfurPerMin = profileSmeltingSlots * ELECTRIC_FURNACE_DEFAULTS.sulfurPerMinPerSlot;
    hqmPerMin = profileSmeltingSlots * ELECTRIC_FURNACE_DEFAULTS.hqmPerMinPerSlot;
  }

  let smelting = null;
  if (smeltingSlots > 0 && furnaceCount > 0) {
    const mMin = round1(metalPerMin);
    const sMin = round1(sulfurPerMin);
    const hMin = round1(hqmPerMin);
    smelting = {
      furnaceCount,
      totalSlots: smeltingSlots,
      metalPerMin: mMin,
      metalPerHour: Math.round(mMin * 60),
      sulfurPerMin: sMin,
      sulfurPerHour: Math.round(sMin * 60),
      hqmPerMin: hMin,
      hqmPerHour: Math.round(hMin * 60),
      timeFor1000MetalMin: mMin > 0 ? round1(1000 / mMin) : null,
      timeFor1000SulfurMin: sMin > 0 ? round1(1000 / sMin) : null,
      timeFor1000HqmMin: hMin > 0 ? round1(1000 / hMin) : null,
    };
  }

  // Production: Oil Refining (respects productionProfile.refineryCount fallback)
  const profileRefineries =
    Number.isFinite(Number(profile.refineryCount)) && Number(profile.refineryCount) > 0
      ? Math.round(Number(profile.refineryCount))
      : 0;

  if (refineryCount === 0 && profileRefineries > 0) {
    refineryCount = profileRefineries;
    crudePerMin = profileRefineries * OIL_REFINERY_DEFAULTS.crudePerMin;
    lgfPerMin = profileRefineries * OIL_REFINERY_DEFAULTS.lgfPerMin;
    charcoalPerMin = profileRefineries * OIL_REFINERY_DEFAULTS.charcoalPerMin;
  }

  let oil = null;
  if (refineryCount > 0) {
    const cMin = round1(crudePerMin);
    const lMin = round1(lgfPerMin);
    const chMin = round1(charcoalPerMin);
    oil = {
      refineryCount,
      crudePerMin: cMin,
      crudePerHour: Math.round(cMin * 60),
      lgfPerMin: lMin,
      lgfPerHour: Math.round(lMin * 60),
      charcoalPerMin: chMin,
      charcoalPerHour: Math.round(chMin * 60),
      timeFor1000CrudeMin: cMin > 0 ? round1(1000 / cMin) : null,
    };
  }

  // Production: Autocraft
  let autocraft = null;
  if (crafterCount > 0) {
    const effectiveCrafterPower = crafterSpeedSum > 0 ? crafterSpeedSum : crafterCount;
    const recipeDefs = resolveCrafterRecipes(profile.crafterRecipes);
    const recipes = recipeDefs.map((recipe) => {
      const itemsPerSec = (recipe.outputPerCraft / recipe.craftSeconds) * effectiveCrafterPower;
      const itemsPerMin = round1(itemsPerSec * 60);
      const itemsPerHour = Math.round(itemsPerMin * 60);
      const rawSecondsPerStack = itemsPerSec > 0 ? recipe.stackSize / itemsPerSec : null;
      const secondsPerStack =
        rawSecondsPerStack !== null ? round1(rawSecondsPerStack) : null;
      const minutesPerStack =
        rawSecondsPerStack !== null ? round2(rawSecondsPerStack / 60) : null;

      return {
        id: recipe.id,
        label: recipe.label,
        outputShortname: recipe.outputShortname,
        outputPerCraft: recipe.outputPerCraft,
        craftSeconds: recipe.craftSeconds,
        itemsPerMin,
        itemsPerHour,
        stackSize: recipe.stackSize,
        secondsPerStack,
        minutesPerStack,
      };
    });

    autocraft = {
      crafterCount,
      recipes,
    };
  }

  // Production: Conveyor throughput & bottleneck detection
  const profileBranches =
    Number.isFinite(Number(profile.conveyorBranches)) && Number(profile.conveyorBranches) > 0
      ? Math.round(Number(profile.conveyorBranches))
      : 0;
  const branches = conveyorCount > 0 ? conveyorCount : profileBranches;

  let conveyor = null;
  if (branches > 0) {
    const totalThroughputPerMin = branches * conveyorItemsPerMin;

    // Estimate realistic total industrial item traffic across input + output pipes:
    // - Smelting: Metal Ore in + Metal Fragments out (2 * metalPerMin)
    // - Oil: Crude Oil in + LGF out + Charcoal out
    // - Autocraft: Peak active recipe input + output (~2 * max recipe output rate)
    let estimatedLoadPerMin = 0;
    if (smelting) {
      estimatedLoadPerMin += Math.max(smelting.metalPerMin, smelting.sulfurPerMin) * 2;
    }
    if (oil) {
      estimatedLoadPerMin += oil.crudePerMin + oil.lgfPerMin + oil.charcoalPerMin;
    }
    if (autocraft && autocraft.recipes.length > 0) {
      let maxCraftRate = 0;
      for (let i = 0; i < autocraft.recipes.length; i += 1) {
        if (autocraft.recipes[i].itemsPerMin > maxCraftRate) {
          maxCraftRate = autocraft.recipes[i].itemsPerMin;
        }
      }
      estimatedLoadPerMin += maxCraftRate * 2;
    }

    estimatedLoadPerMin = Math.round(estimatedLoadPerMin);
    const utilizationPct =
      totalThroughputPerMin > 0 ? round1((estimatedLoadPerMin / totalThroughputPerMin) * 100) : 0;
    const hasBottleneck =
      totalThroughputPerMin > 0 &&
      estimatedLoadPerMin > totalThroughputPerMin * CONVEYOR_DEFAULTS.bottleneckRatio;

    conveyor = {
      conveyorCount,
      branches,
      itemsPerTick: conveyorItemsPerTick,
      tickSeconds: conveyorTickSeconds,
      itemsPerMinPerBranch: conveyorItemsPerMin,
      totalThroughputPerMin,
      estimatedLoadPerMin,
      utilizationPct,
      hasBottleneck,
    };
  }

  const production = {
    hasAnyProduction: Boolean(smelting || oil || autocraft || conveyor),
    smelting,
    oil,
    autocraft,
    conveyor,
  };

  return {
    nodeCounts,
    totalComponentCount,
    componentsSummary,
    craftCost,
    craftCostList,
    power,
    production,
  };
}
