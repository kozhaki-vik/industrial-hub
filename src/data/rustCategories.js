/**
 * Standard Rust item categories used by Industrial Conveyors (TargetCategory)
 * and monochrome icon paths inside industrial-hub-assets/categories/<key>.png
 */

export const CDN_CATEGORIES_BASE =
  'https://raw.githubusercontent.com/kozhaki-vik/industrial-hub-assets/main/categories';

export const RUST_ITEM_CATEGORIES = [
  { key: 'weapons', rustCategoryId: 0, labelRu: 'Оружие', labelUa: 'Зброя', labelEn: 'Weapons' },
  { key: 'construction', rustCategoryId: 1, labelRu: 'Строительство', labelUa: 'Будівництво', labelEn: 'Construction' },
  { key: 'items', rustCategoryId: 2, labelRu: 'Предметы', labelUa: 'Предмети', labelEn: 'Items' },
  { key: 'resources', rustCategoryId: 3, labelRu: 'Ресурсы', labelUa: 'Ресурси', labelEn: 'Resources' },
  { key: 'attire', rustCategoryId: 4, labelRu: 'Одежда', labelUa: 'Одяг', labelEn: 'Attire' },
  { key: 'tools', rustCategoryId: 5, labelRu: 'Инструменты', labelUa: 'Інструменти', labelEn: 'Tools' },
  { key: 'medical', rustCategoryId: 6, labelRu: 'Медицина', labelUa: 'Медицина', labelEn: 'Medical' },
  { key: 'food', rustCategoryId: 7, labelRu: 'Еда', labelUa: 'Їжа', labelEn: 'Food' },
  { key: 'ammunition', rustCategoryId: 8, labelRu: 'Патроны', labelUa: 'Набої', labelEn: 'Ammunition' },
  { key: 'traps', rustCategoryId: 9, labelRu: 'Ловушки', labelUa: 'Пастки', labelEn: 'Traps' },
  { key: 'misc', rustCategoryId: 10, labelRu: 'Разное', labelUa: 'Різне', labelEn: 'Misc' },
  { key: 'components', rustCategoryId: 13, labelRu: 'Компоненты', labelUa: 'Компоненти', labelEn: 'Components' },
  { key: 'electrical', rustCategoryId: 16, labelRu: 'Электрика', labelUa: 'Електрика', labelEn: 'Electrical' },
  { key: 'fun', rustCategoryId: 17, labelRu: 'Развлечения', labelUa: 'Розваги', labelEn: 'Fun' },
];

const BY_KEY = new Map(RUST_ITEM_CATEGORIES.map((c) => [c.key, c]));
const BY_ID = new Map(RUST_ITEM_CATEGORIES.map((c) => [c.rustCategoryId, c]));

const SIDEBAR_TO_RUST_KEY = {
  weapons: 'weapons',
  explosives: 'weapons',
  clothing: 'attire',
  auto_locker: 'attire',
  resources: 'resources',
  auto_smelt: 'resources',
  ammo: 'ammunition',
  components: 'components',
  food: 'food',
  farming: 'food',
  auto_craft: 'items',
  misc_category: 'misc',
  preset_solo_weapons: 'weapons',
  preset_solo_attire: 'attire',
  preset_squad_t3: 'weapons',
  preset_squad_t2: 'weapons',
  preset_squad_t1: 'weapons',
  preset_clan_helmets: 'attire',
  preset_clan_chests: 'attire',
};

export function getRustCategoryByKey(key) {
  if (!key) return null;
  return BY_KEY.get(String(key).toLowerCase()) || null;
}

export function getRustCategoryById(id) {
  if (id === null || id === undefined || id === '') return null;
  const num = Number(id);
  if (!Number.isFinite(num)) return null;
  return BY_ID.get(num) || null;
}

export function getRustCategoryLabel(catOrKey, lang = 'ru') {
  const cat = typeof catOrKey === 'string' ? getRustCategoryByKey(catOrKey) : catOrKey;
  if (!cat) return typeof catOrKey === 'string' ? catOrKey : '';
  const l = String(lang || 'ru').toLowerCase();
  if (l.startsWith('en')) return cat.labelEn;
  if (l.startsWith('ua') || l.startsWith('uk')) return cat.labelUa;
  return cat.labelRu;
}

export function getRustCategoryIconUrl(key, isElectron = false) {
  const clean = String(key || '').trim().toLowerCase();
  if (!clean) return '';
  const encoded = encodeURIComponent(clean);
  if (isElectron) {
    return `hub-asset://categories/${encoded}.png`;
  }
  return `${CDN_CATEGORIES_BASE}/${encoded}.png`;
}

export function mapSidebarCategoryToRustKey(categoryId) {
  if (!categoryId) return null;
  return SIDEBAR_TO_RUST_KEY[String(categoryId)] || null;
}
