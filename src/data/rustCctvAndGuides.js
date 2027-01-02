/**
 * Curated Rust monument CCTV codes, Seismic Sensor vibration tiers (1/2/3 rW),
 * and recommended community video guides for electricity and TC mechanics.
 */

import monumentMissileSiloImg from '../assets/rust/monument-missile-silo.jpg';

export const MONUMENT_CCTV_CAMERAS = [
  {
    id: 'large_oil_rig',
    name: {
      ru: 'Большая нефтяная платформа',
      ua: 'Велика нафтова платформа',
      en: 'Large Oil Rig',
    },
    preview: './presets/banners/rust_oil_rig.jpg',
    codes: [
      'OILRIG2L6D',
      'OILRIG2L6C',
      'OILRIG2L6B',
      'OILRIG2L6A',
      'OILRIG2EXHAUST',
      'OILRIG2HELI',
      'OILRIG2L5',
      'OILRIG2L4',
      'OILRIG2L3B',
      'OILRIG2L3A',
      'OILRIG2L2',
      'OILRIG2L1',
      'OILRIG2DOCK',
    ],
  },
  {
    id: 'small_oil_rig',
    name: {
      ru: 'Малая нефтяная платформа',
      ua: 'Мала нафтова платформа',
      en: 'Small Oil Rig',
    },
    preview: './presets/banners/rust_oil_rig.jpg',
    codes: [
      'OILRIG1L4',
      'OILRIG1L3',
      'OILRIG1L2',
      'OILRIG1L1',
      'OILRIG1DOCK',
      'OILRIG1HELI',
    ],
  },
  {
    id: 'dome',
    name: {
      ru: 'Сфера',
      ua: 'Сфера',
      en: 'The Dome',
    },
    preview: './presets/banners/rust_dome.webp',
    codes: ['DOME1', 'DOMETOP'],
  },
  {
    id: 'airfield',
    name: {
      ru: 'Аэродром',
      ua: 'Аеродром',
      en: 'Airfield',
    },
    preview: './presets/banners/rust_airfield.webp',
    codes: ['AIRFIELDGARAGE'],
  },
  {
    id: 'missile_silo',
    name: {
      ru: 'Ракетная пусковая шахта',
      ua: 'Ракетна пускова шахта',
      en: 'Missile Silo',
    },
    preview: monumentMissileSiloImg,
    codes: [
      'SILOEXIT1',
      'SILOSHIPPING',
      'SILOEXIT2',
      'SILOTOWER',
      'SILOMISSILE',
    ],
  },
];

export const SEISMIC_VIBRATION_TIERS = [
  {
    level: 1,
    powerRw: 1,
    color: 'emerald',
    label: {
      ru: 'Лёгкая вибрация',
      ua: 'Легка вібрація',
      en: 'Light Vibration',
    },
    hint: {
      ru: 'Гранаты, мины, скоростные/самонаводящиеся/огненные ракеты и падение миникоптера.',
      ua: 'Гранати, міни, швидкісні/самонавідні/вогняні ракети та падіння мінікоптера.',
      en: 'Grenades, landmines, HV/Homing/Incendiary rockets, and crashing minicopters.',
    },
    items: [
      { shortname: 'grenade.f1', label: { ru: 'Граната F1', ua: 'Граната F1', en: 'F1 Grenade' } },
      { shortname: 'grenade.beancan', label: { ru: 'Бобовая граната', ua: 'Бобова граната', en: 'Beancan Grenade' } },
      { shortname: 'trap.landmine', label: { ru: 'Мина', ua: 'Міна', en: 'Landmine' } },
      { shortname: 'ammo.rocket.hv', label: { ru: 'Скоростная ракета (HV)', ua: 'Швидкісна ракета (HV)', en: 'HV Rocket' } },
      { shortname: 'ammo.rocket.seeker', label: { ru: 'Самонавод. ракета', ua: 'Самонавідна ракета', en: 'Homing Missile' } },
      { shortname: 'ammo.rocket.fire', label: { ru: 'Огненная ракета', ua: 'Вогняна ракета', en: 'Incendiary Rocket' } },
      { shortname: 'minicopter', label: { ru: 'Миникоптер', ua: 'Мінікоптер', en: 'Minicopter' } },
    ],
  },
  {
    level: 2,
    powerRw: 2,
    color: 'amber',
    label: {
      ru: 'Средняя вибрация',
      ua: 'Середня вібрація',
      en: 'Medium Vibration',
    },
    hint: {
      ru: 'Сачели, торпеды, разрывные 5.56 и 40мм фугасные гранаты.',
      ua: 'Сачелі, торпеди, розривні 5.56 та 40мм фугасні гранати.',
      en: 'Satchel charges, torpedoes, explosive 5.56 ammo, and 40mm HE grenades.',
    },
    items: [
      { shortname: 'explosive.satchel', label: { ru: 'Сачель', ua: 'Сачель', en: 'Satchel Charge' } },
      { shortname: 'submarine.torpedo.straight', label: { ru: 'Торпеда', ua: 'Торпеда', en: 'Torpedo' } },
      { shortname: 'ammo.rifle.explosive', label: { ru: 'Разрывной 5.56', ua: 'Розривний 5.56', en: 'Explosive 5.56' } },
      { shortname: 'ammo.grenadelauncher.he', label: { ru: '40мм HE граната', ua: '40мм HE граната', en: '40mm HE Grenade' } },
    ],
  },
  {
    level: 3,
    powerRw: 3,
    color: 'red',
    label: {
      ru: 'Тяжёлый рейд',
      ua: 'Важкий рейд',
      en: 'Heavy Raid',
    },
    hint: {
      ru: 'РСЗО (MLRS), обычные ракеты и взрывчатка C4 — гарантированный полноценный рейд.',
      ua: 'РСЗВ (MLRS), звичайні ракети та вибухівка C4 — гарантований повноцінний рейд.',
      en: 'MLRS rockets, standard rockets, and C4 — confirmed full-scale raid.',
    },
    items: [
      { shortname: 'ammo.rocket.mlrs', label: { ru: 'Ракета MLRS', ua: 'Ракета MLRS', en: 'MLRS Rocket' } },
      { shortname: 'ammo.rocket.basic', label: { ru: 'Ракета', ua: 'Ракета', en: 'Rocket' } },
      { shortname: 'explosive.timed', label: { ru: 'C4', ua: 'C4', en: 'Timed Explosive (C4)' } },
    ],
  },
];

export const USEFUL_VIDEO_GUIDES = [
  {
    id: 'guide_autosmelt',
    videoId: '_W99y6EU2oc',
    url: 'https://youtu.be/_W99y6EU2oc',
    thumbnailUrl: 'https://i.ytimg.com/vi/_W99y6EU2oc/hqdefault.jpg',
    author: 'x-tremespeed',
    rustIcon: 'electric.furnace',
    tag: { ru: 'Автоплавка', ua: 'Автоплавлення', en: 'Auto-Smelting' },
    title: {
      ru: 'Полный гайд по автоплавке (Ultimate Auto Smelter)',
      ua: 'Повний гайд з автоплавлення (Ultimate Auto Smelter)',
      en: 'Ultimate Auto Smelter Guide | Rust',
    },
    description: {
      ru: 'Оптимальная разводка электропечей, конвейеров и автоотключения плавки без лишнего расхода батареи.',
      ua: 'Оптимальне розведення електропечей, конвеєрів та автовідключення плавлення без зайвої витрати батареї.',
      en: 'Optimal electric furnace, conveyor, and auto-shutoff layout without wasting battery power.',
    },
  },
  {
    id: 'guide_electricity_full',
    videoId: 'LRI-BCyAVpk',
    url: 'https://youtu.be/LRI-BCyAVpk',
    thumbnailUrl: 'https://i.ytimg.com/vi/LRI-BCyAVpk/hqdefault.jpg',
    author: 'Woodcock',
    rustIcon: 'wiretool',
    tag: { ru: 'Электричество', ua: 'Електрика', en: 'Electricity' },
    title: {
      ru: 'Полный гайд по электричеству [Rust/Раст]',
      ua: 'Повний гайд з електрики [Rust/Раст]',
      en: 'Complete Rust Electricity Guide (RU)',
    },
    description: {
      ru: 'Подробный разбор панелей, ветряков, батарей, бранчей, сплиттеров и логических схем с нуля.',
      ua: 'Детальний розбір панелей, вітряків, батарей, бранчів, сплітерів і логічних схем із нуля.',
      en: 'In-depth breakdown of solar panels, turbines, batteries, branches, splitters, and logic circuits.',
    },
  },
  {
    id: 'guide_disconnect_tc',
    videoId: '7uajbB9sd8o',
    url: 'https://youtu.be/7uajbB9sd8o',
    thumbnailUrl: 'https://i.ytimg.com/vi/7uajbB9sd8o/hqdefault.jpg',
    author: 'GameLightz',
    rustIcon: 'cupboard.tool',
    tag: { ru: 'Внешние шкафы', ua: 'Зовнішні шафи', en: 'External TCs' },
    outdatedNote: {
      ru: 'Классическая концепция — проверяйте актуальность механики на текущем патче.',
      ua: 'Класична концепція — перевіряйте актуальність механіки на поточному патчі.',
      en: 'Classic concept — marked outdated; verify on the current Rust patch.',
    },
    title: {
      ru: 'Отключаемые внешние шкафы (Disconnectable TCs)',
      ua: 'Зовнішні шафи з від’єднанням (Disconnectable TCs)',
      en: 'Disconnectable TCs on Uneven Terrain',
    },
    description: {
      ru: 'Идея отключаемых внешних шкафов на неровном рельефе для защиты от гриферства и потери основы.',
      ua: 'Ідея зовнішніх шаф із від’єднанням на нерівному рельєфі для захисту від гриферства й втрати основи.',
      en: 'Building disconnectable external tool cupboards across uneven ground to protect main TC privilege.',
    },
  },
  {
    id: 'guide_tc_mechanics',
    videoId: 'U7t_o7HASjg',
    url: 'https://youtu.be/U7t_o7HASjg',
    thumbnailUrl: 'https://i.ytimg.com/vi/U7t_o7HASjg/hqdefault.jpg',
    author: 'Woodcock',
    rustIcon: 'cupboard.tool',
    tag: { ru: 'Механика шкафов', ua: 'Механіка шаф', en: 'TC Mechanics' },
    title: {
      ru: 'Полный разбор системы шкафов [Rust/Раст]',
      ua: 'Повний розбір системи шаф [Rust/Раст]',
      en: 'Deep Dive into Tool Cupboard Mechanics (RU)',
    },
    description: {
      ru: 'Как работают радиус привилегий, приоритет шкафов, защита от застройки и гниение (upkeep/decay).',
      ua: 'Як працюють радіус привілеїв, пріоритет шаф, захист від забудови та гниття (upkeep/decay).',
      en: 'How building privilege radius, TC priority, external anti-griefing, and upkeep/decay work.',
    },
  },
];
