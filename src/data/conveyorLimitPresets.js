/**
 * Preset quick-pick limit values for Conveyor Editor (Buf / Min / Max).
 * Strictly limited to the explicitly configured item groups.
 * Returns null for all other items.
 */

const SYRINGE_PRESETS = [2, 4, 6, 8, 12, 18];
const BANDAGE_PRESETS = [3];
const AMMO_556_9MM_PRESETS = [40, 50, 60, 80, 90, 128, 256, 384, 512];
const SMALL_COVER_PRESETS = [1, 2, 3];
const GRENADE_SMOKE_PRESETS = [3, 6, 9];
const RESOURCE_PRESETS = [20, 50, 100, 200, 500, 1000];
const HQM_PRESETS = [2, 5, 10, 25, 50, 100];
const ORE_PRESETS = [8, 10, 12, 20, 25, 50];
const HQM_ORE_OIL_PRESETS = [3, 5, 10];

const ITEM_LIMIT_PRESETS = new Map([
  // Syringes
  ['syringe.medical', SYRINGE_PRESETS],

  // Bandages
  ['bandage', BANDAGE_PRESETS],
  ['medical.honey.bandage', BANDAGE_PRESETS],

  // 5.56 and 9mm ammo
  ['ammo.rifle', AMMO_556_9MM_PRESETS],
  ['ammo.rifle.hv', AMMO_556_9MM_PRESETS],
  ['ammo.rifle.incendiary', AMMO_556_9MM_PRESETS],
  ['ammo.rifle.explosive', AMMO_556_9MM_PRESETS],
  ['ammo.pistol', AMMO_556_9MM_PRESETS],
  ['ammo.pistol.hv', AMMO_556_9MM_PRESETS],
  ['ammo.pistol.fire', AMMO_556_9MM_PRESETS],

  // Small covers / barricades ONLY (no wall.external.high*)
  ['barricade.wood.cover', SMALL_COVER_PRESETS],
  ['barricade.wood', SMALL_COVER_PRESETS],
  ['barricade.woodwire', SMALL_COVER_PRESETS],
  ['barricade.stone', SMALL_COVER_PRESETS],
  ['barricade.concrete', SMALL_COVER_PRESETS],
  ['barricade.metal', SMALL_COVER_PRESETS],
  ['barricade.sandbags', SMALL_COVER_PRESETS],
  ['barricade.sandbags.half', SMALL_COVER_PRESETS],
  ['barricade.sandbags.three.quarter', SMALL_COVER_PRESETS],
  ['barricade.sandbags.pillbox', SMALL_COVER_PRESETS],
  ['barricade.medieval', SMALL_COVER_PRESETS],

  // Grenades & smokes
  ['grenade.f1', GRENADE_SMOKE_PRESETS],
  ['grenade.beancan', GRENADE_SMOKE_PRESETS],
  ['grenade.smoke', GRENADE_SMOKE_PRESETS],
  ['grenade.flashbang', GRENADE_SMOKE_PRESETS],
  ['grenade.molotov', GRENADE_SMOKE_PRESETS],
  ['grenade.bee', GRENADE_SMOKE_PRESETS],

  // Resources (excluding HQM, ores, crude oil)
  ['metal.fragments', RESOURCE_PRESETS],
  ['wood', RESOURCE_PRESETS],
  ['stones', RESOURCE_PRESETS],
  ['lowgradefuel', RESOURCE_PRESETS],
  ['cloth', RESOURCE_PRESETS],
  ['leather', RESOURCE_PRESETS],
  ['gunpowder', RESOURCE_PRESETS],
  ['sulfur', RESOURCE_PRESETS],
  ['charcoal', RESOURCE_PRESETS],
  ['scrap', RESOURCE_PRESETS],
  ['fat.animal', RESOURCE_PRESETS],
  ['bone.fragments', RESOURCE_PRESETS],
  ['fertilizer', RESOURCE_PRESETS],
  ['horsedung', RESOURCE_PRESETS],
  ['plantfiber', RESOURCE_PRESETS],
  ['explosives', RESOURCE_PRESETS],

  // HQM (refined)
  ['metal.refined', HQM_PRESETS],

  // Sulfur & Metal ore
  ['sulfur.ore', ORE_PRESETS],
  ['metal.ore', ORE_PRESETS],

  // HQM ore & Crude oil
  ['hq.metal.ore', HQM_ORE_OIL_PRESETS],
  ['crude.oil', HQM_ORE_OIL_PRESETS],
]);

export function getItemLimitPresets(shortname) {
  if (typeof shortname !== 'string') return null;
  const key = shortname.trim().toLowerCase();
  if (!key) return null;
  return ITEM_LIMIT_PRESETS.get(key) || null;
}
