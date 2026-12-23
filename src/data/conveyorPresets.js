/**
 * Conveyor Preset Profiles skeleton (Solo / Squad / Clan).
 * Minimal valid starter boxes are included so profile switching works end-to-end;
 * full curated item lists will be filled in later.
 */

export const CONVEYOR_PRESET_PROFILES = [
  {
    id: 'solo',
    labelKey: 'conv_preset_solo',
    descKey: 'conv_preset_solo_desc',
    labelRu: 'Соло',
    labelUa: 'Соло',
    labelEn: 'Solo',
    categories: [
      { id: 'preset_solo_weapons', label: 'Оружие', labelUa: 'Зброя', labelEn: 'Weapons' },
      { id: 'preset_solo_attire', label: 'Одежда', labelUa: 'Одяг', labelEn: 'Attire' },
    ],
    templates: [
      {
        id: 'preset_solo_box_weapons',
        title: 'Оружие (Соло)',
        titleUa: 'Зброя (Соло)',
        titleEn: 'Weapons (Solo)',
        categoryId: 'preset_solo_weapons',
        isFavorite: false,
        sortOrder: 0,
        copyCount: 0,
        items: [
          { itemShortname: 'rifle.ak', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'smg.thompson', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'pistol.semiauto', min: 0, max: 0, buffer: 0 },
        ],
      },
      {
        id: 'preset_solo_box_attire',
        title: 'Одежда (Соло)',
        titleUa: 'Одяг (Соло)',
        titleEn: 'Attire (Solo)',
        categoryId: 'preset_solo_attire',
        isFavorite: false,
        sortOrder: 1,
        copyCount: 0,
        items: [
          { itemShortname: 'hazmatsuit', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'roadsign.jacket', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'coffeecan.helmet', min: 0, max: 0, buffer: 0 },
        ],
      },
    ],
  },
  {
    id: 'squad',
    labelKey: 'conv_preset_squad',
    descKey: 'conv_preset_squad_desc',
    labelRu: 'Пачка',
    labelUa: 'Пачка',
    labelEn: 'Squad',
    categories: [
      { id: 'preset_squad_t3', label: 'Тир-3', labelUa: 'Тір-3', labelEn: 'Tier-3' },
      { id: 'preset_squad_t2', label: 'Тир-2', labelUa: 'Тір-2', labelEn: 'Tier-2' },
      { id: 'preset_squad_t1', label: 'Тир-1', labelUa: 'Тір-1', labelEn: 'Tier-1' },
    ],
    templates: [
      {
        id: 'preset_squad_box_t3',
        title: 'Тир-3 (Пачка)',
        titleUa: 'Тір-3 (Пачка)',
        titleEn: 'Tier-3 (Squad)',
        categoryId: 'preset_squad_t3',
        isFavorite: false,
        sortOrder: 0,
        copyCount: 0,
        items: [
          { itemShortname: 'rifle.ak', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'rifle.bolt', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'smg.mp5', min: 0, max: 0, buffer: 0 },
        ],
      },
      {
        id: 'preset_squad_box_t2',
        title: 'Тир-2 (Пачка)',
        titleUa: 'Тір-2 (Пачка)',
        titleEn: 'Tier-2 (Squad)',
        categoryId: 'preset_squad_t2',
        isFavorite: false,
        sortOrder: 1,
        copyCount: 0,
        items: [
          { itemShortname: 'rifle.semiauto', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'smg.thompson', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'smg.2', min: 0, max: 0, buffer: 0 },
        ],
      },
      {
        id: 'preset_squad_box_t1',
        title: 'Тир-1 (Пачка)',
        titleUa: 'Тір-1 (Пачка)',
        titleEn: 'Tier-1 (Squad)',
        categoryId: 'preset_squad_t1',
        isFavorite: false,
        sortOrder: 2,
        copyCount: 0,
        items: [
          { itemShortname: 'pistol.revolver', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'shotgun.double', min: 0, max: 0, buffer: 0 },
        ],
      },
    ],
  },
  {
    id: 'clan',
    labelKey: 'conv_preset_clan',
    descKey: 'conv_preset_clan_desc',
    labelRu: 'Клан',
    labelUa: 'Клан',
    labelEn: 'Clan',
    categories: [
      { id: 'preset_clan_helmets', label: 'Шлемы', labelUa: 'Шоломи', labelEn: 'Helmets' },
      { id: 'preset_clan_chests', label: 'Нагрудники', labelUa: 'Нагрудники', labelEn: 'Chest Armor' },
    ],
    templates: [
      {
        id: 'preset_clan_box_helmets',
        title: 'Шлемы (Клан)',
        titleUa: 'Шоломи (Клан)',
        titleEn: 'Helmets (Clan)',
        categoryId: 'preset_clan_helmets',
        isFavorite: false,
        sortOrder: 0,
        copyCount: 0,
        items: [
          { itemShortname: 'metal.facemask', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'coffeecan.helmet', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'heavy.plate.helmet', min: 0, max: 0, buffer: 0 },
        ],
      },
      {
        id: 'preset_clan_box_chests',
        title: 'Нагрудники (Клан)',
        titleUa: 'Нагрудники (Клан)',
        titleEn: 'Chest Armor (Clan)',
        categoryId: 'preset_clan_chests',
        isFavorite: false,
        sortOrder: 1,
        copyCount: 0,
        items: [
          { itemShortname: 'metal.plate.torso', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'roadsign.jacket', min: 0, max: 0, buffer: 0 },
          { itemShortname: 'heavy.plate.jacket', min: 0, max: 0, buffer: 0 },
        ],
      },
    ],
  },
];

export function getPresetProfileById(id) {
  return CONVEYOR_PRESET_PROFILES.find((p) => p.id === id) || null;
}

export function getLocalizedPresetCategoryLabel(cat, lang = 'ru') {
  if (!cat) return '';
  const l = String(lang || 'ru').toLowerCase();
  if (l.startsWith('en') && cat.labelEn) return cat.labelEn;
  if ((l.startsWith('ua') || l.startsWith('uk')) && cat.labelUa) return cat.labelUa;
  return cat.label || '';
}

export function applyPresetProfile(
  profileId,
  mode = 'merge',
  currentTemplates = [],
  currentCategories = [],
  _lang = 'ru'
) {
  const profile = getPresetProfileById(profileId);
  if (!profile) {
    return { templates: currentTemplates, categories: currentCategories };
  }

  const presetCats = profile.categories.map((c) => ({
    id: c.id,
    label: c.label,
    labelUa: c.labelUa,
    labelEn: c.labelEn,
  }));

  const presetTpls = profile.templates.map((tpl) => ({
    ...tpl,
    items: (tpl.items || []).map((i) => ({ ...i })),
  }));

  if (mode === 'replace') {
    return {
      templates: presetTpls,
      categories: presetCats,
    };
  }

  // Merge: add missing categories and templates without deleting user items
  const existingCatIds = new Set((currentCategories || []).map((c) => c.id));
  const mergedCats = [
    ...presetCats.filter((c) => !existingCatIds.has(c.id)),
    ...(currentCategories || []),
  ];

  const existingTplIds = new Set((currentTemplates || []).map((t) => t.id));
  const mergedTpls = [
    ...presetTpls.filter((t) => !existingTplIds.has(t.id)),
    ...(currentTemplates || []),
  ];

  return {
    templates: mergedTpls,
    categories: mergedCats,
  };
}
