export const FAQ_CATEGORIES = [
  { id: 'all', labelKey: 'faq_cat_all', color: 'slate' },
  { id: 'security', labelKey: 'faq_cat_security', color: 'emerald' },
  { id: 'interface', labelKey: 'faq_cat_interface', color: 'sky' },
  { id: 'tools', labelKey: 'faq_cat_tools', color: 'orange' },
  { id: 'automation', labelKey: 'faq_cat_automation', color: 'amber' },
  { id: 'account', labelKey: 'faq_cat_account', color: 'indigo' },
];

export const FAQ_ITEMS = [
  // --- Security & EAC (4) ---
  {
    id: 'eac_safety',
    category: 'security',
    questionKey: 'faq_q_eac_safety',
    answerKey: 'faq_a_eac_safety',
    tags: [
      'eac', 'еак', 'античит', 'античіт', 'anticheat', 'бан', 'ban', 'безопасность',
      'безпека', 'safety', 'память', 'інжект', 'инжект', 'inject', 'хуки', 'win32',
      'open-source', 'opensource', 'mit', 'github', 'код',
    ],
  },
  {
    id: 'game_detection',
    category: 'security',
    questionKey: 'faq_q_game_detection',
    answerKey: 'faq_a_game_detection',
    tags: [
      'игра', 'гра', 'game', 'steam', 'стим', 'стім', 'запущена', 'автопауза',
      'пауза', 'блокировка', 'блокування', 'rust', 'раст', 'очистка', 'оверлей',
    ],
  },
  {
    id: 'battery_game_pause',
    category: 'security',
    questionKey: 'faq_q_battery_game_pause',
    answerKey: 'faq_a_battery_game_pause',
    tags: [
      'батарея', 'батареї', 'battery', 'заряд', 'мышь', 'миша', 'mouse', 'клавиатура',
      'клавіатура', 'keyboard', 'наушники', 'навушники', 'headset', 'hid', 'bluetooth',
      'ble', 'gatt', '2.4ghz', 'ресивер', 'logitech', 'razer', 'steelseries', 'hyperx',
      'corsair', 'пауза', 'опрос', 'eac', 'антиспам',
    ],
  },
  {
    id: 'windows_smartscreen',
    category: 'security',
    questionKey: 'faq_q_windows_smartscreen',
    answerKey: 'faq_a_windows_smartscreen',
    tags: [
      'windows', 'defender', 'дефендер', 'smartscreen', 'смартскрин', 'вирус',
      'вірус', 'virus', 'virustotal', 'предупреждение', 'попередження', 'exe',
      'антивирус', 'антивірус', 'подпись', 'підпис', 'сертификат', 'сертифікат',
    ],
  },

  // --- Interface & Effects (4) ---
  {
    id: 'seasonal_effects_how',
    category: 'interface',
    questionKey: 'faq_q_seasonal_effects_how',
    answerKey: 'faq_a_seasonal_effects_how',
    tags: [
      'снег', 'сніг', 'snow', 'сугробы', 'замети', 'зима', 'winter', 'листья',
      'листя', 'leaves', 'осень', 'осінь', 'autumn', 'фейерверк', 'феєрверк',
      'fireworks', 'салют', 'новый год', 'новий рік', 'сезонные', 'сезонні', 'оверлей',
    ],
  },
  {
    id: 'seasonal_fps_gpu',
    category: 'interface',
    questionKey: 'faq_q_seasonal_fps_gpu',
    answerKey: 'faq_a_seasonal_fps_gpu',
    tags: [
      'fps', 'фпс', '30', '60', '120', 'лаги', 'лагі', 'тормозит', 'гальмує',
      'lag', 'gpu', 'cpu', 'нагрузка', 'навантаження', 'dpr', 'offscreen', 'спрайты',
      'производительность', 'продуктивність', '2k', '4k', 'снег', 'сніг', 'snow',
    ],
  },
  {
    id: 'seasonal_dpi_windows',
    category: 'interface',
    questionKey: 'faq_q_seasonal_dpi_windows',
    answerKey: 'faq_a_seasonal_dpi_windows',
    tags: [
      'dpi', 'масштаб', 'scaling', 'окна', 'вікна', 'windows', 'enumwindows',
      'dwm', 'сугробы', 'замети', 'осыпается', 'перетаскивание', 'снег', 'сніг',
      'snow', 'монитор', 'монітор', 'перекрывает',
    ],
  },
  {
    id: 'power_outages_overlays',
    category: 'interface',
    questionKey: 'faq_q_power_outages_overlays',
    answerKey: 'faq_a_power_outages_overlays',
    tags: [
      'свет', 'світло', 'отключения', 'відключення', 'power', 'outage', 'график',
      'графік', 'украина', 'україна', 'очередь', 'черга', 'оверлей', 'overlay',
      'трей', 'скрыть', 'приховати', 'уведомление', 'сповіщення', 'фокус',
    ],
  },

  // --- Cleaner, Binds & Gamma (4) ---
  {
    id: 'cleaner_what_cleaned',
    category: 'tools',
    questionKey: 'faq_q_cleaner_what_cleaned',
    answerKey: 'faq_a_cleaner_what_cleaned',
    tags: [
      'очистка', 'очищення', 'cleaner', 'клинер', 'клінер', 'кэш', 'кеш', 'cache',
      'maps', 'карты', 'карти', 'workshop', '252490', 'скины', 'скіни', 'корзина',
      'кошик', 'recycle', 'win32', 'temp', 'шейдеры', 'шейдери', 'steam', 'диск', 'место',
    ],
  },
  {
    id: 'binds_graphics_cfg',
    category: 'tools',
    questionKey: 'faq_q_binds_graphics_cfg',
    answerKey: 'faq_a_binds_graphics_cfg',
    tags: [
      'бинды', 'бінди', 'binds', 'keys.cfg', 'client.cfg', 'cfg', 'конфиг', 'конфіг',
      'графика', 'графіка', 'graphics', 'пресеты', 'пресети', 'бэкап', 'бекап',
      'backup', 'откат', 'восстановить', 'відновити', 'путь', 'шлях', 'папка', 'rust',
    ],
  },
  {
    id: 'gamma_how_works',
    category: 'tools',
    questionKey: 'faq_q_gamma_how_works',
    answerKey: 'faq_a_gamma_how_works',
    tags: [
      'гамма', 'гама', 'gamma', 'ночь', 'ніч', 'night', 'темно', 'ярко', 'яскравість',
      'gdi', 'setdevicegammaramp', 'registerhotkey', 'wh_keyboard_ll', 'кейлоггер',
      'клавиша', 'клавіша', 'end', 'комбинация', 'комбінація', 'монитор', 'монітор',
    ],
  },
  {
    id: 'devices_tray_diagnostics',
    category: 'tools',
    questionKey: 'faq_q_devices_tray_diagnostics',
    answerKey: 'faq_a_devices_tray_diagnostics',
    tags: [
      'батарея', 'батареї', 'battery', 'устройства', 'пристрої', 'devices',
      'трей', 'tray', 'иконка', 'іконка', 'пороги', 'порогі', '15', '10', '5', '3',
      'диагностика', 'діагностика', 'json', 'серийный', 'серійний', 'уведомление',
    ],
  },

  // --- Electricity & Conveyors (4) ---
  {
    id: 'schemes_photo_import',
    category: 'automation',
    questionKey: 'faq_q_schemes_photo_import',
    answerKey: 'faq_a_schemes_photo_import',
    tags: [
      'схема', 'схеми', 'schemes', 'фото', 'скриншот', 'скріншот', 'photo', 'import',
      'импорт', 'імпорт', 'rustrician', 'электрика', 'електрика', 'electricity',
      'провода', 'дроти', 'webp', 'каталог', 'vps',
    ],
  },
  {
    id: 'conveyors_how_to_paste',
    category: 'automation',
    questionKey: 'faq_q_conveyors_how_to_paste',
    answerKey: 'faq_a_conveyors_how_to_paste',
    tags: [
      'конвейер', 'конвеєр', 'conveyor', 'фильтр', 'фільтр', 'shift', 'шифт',
      'вставить', 'вставити', 'копировать', 'копіювати', 'json', 'buf', 'min', 'max',
      'буфер', 'категория', 'категорія', 'иконки', 'іконки', '30', 'слот',
    ],
  },
  {
    id: 'conveyors_presets_and_sharing',
    category: 'automation',
    questionKey: 'faq_q_conveyors_presets_and_sharing',
    answerKey: 'faq_a_conveyors_presets_and_sharing',
    tags: [
      'пресет', 'пресети', 'preset', 'соло', 'solo', 'пачка', 'squad', 'клан', 'clan',
      'код', 'share', 'поделиться', 'поділитися', 'импорт', 'імпорт', 'облако',
      'хмара', 'шаблон', 'обезличенный', 'телеметрия', 'телеметрія',
    ],
  },
  {
    id: 'electricity_solar_wind',
    category: 'automation',
    questionKey: 'faq_q_electricity_solar_wind',
    answerKey: 'faq_a_electricity_solar_wind',
    tags: [
      'солнце', 'сонце', 'solar', 'панель', 'азимут', 'ветряк', 'вітряк', 'wind',
      'турбина', 'турбіна', 'высота', 'висота', 'этаж', 'поверх', 'rw', 'батарея',
      'электрика', 'електрика', 'electricity', 'root combiner',
    ],
  },

  // --- Account, Discord Bot & Updates (4) ---
  {
    id: 'discord_bot_hub_link',
    category: 'account',
    questionKey: 'faq_q_discord_bot_hub_link',
    answerKey: 'faq_a_discord_bot_hub_link',
    tags: [
      'discord', 'дискорд', 'діскорд', 'бот', 'bot', 'hub_link', 'клан', 'clan',
      'привязка', 'прив\'язка', 'роли', 'ролі', 'каналы', 'канали', 'тикет', 'тікет',
      'голосование', 'голосування', 'состав', 'склад',
    ],
  },
  {
    id: 'account_oauth_sync',
    category: 'account',
    questionKey: 'faq_q_account_oauth_sync',
    answerKey: 'faq_a_account_oauth_sync',
    tags: [
      'аккаунт', 'акаунт', 'account', 'вход', 'вхід', 'login', 'oauth', 'google',
      'гугл', 'discord', 'синхронизация', 'синхронізація', 'sync', 'облако', 'хмара',
      'сайт', 'web', 'конфликт', 'конфлікт', 'слияние', 'злиття',
    ],
  },
  {
    id: 'update_channels',
    category: 'account',
    questionKey: 'faq_q_update_channels',
    answerKey: 'faq_a_update_channels',
    tags: [
      'обновление', 'оновлення', 'update', 'версия', 'версія', 'main', 'test',
      'pre-release', 'prerelease', 'канал', 'бета', 'тест', 'разработчик',
      'розробник', 'github', 'перезапуск', 'отложенное', 'відкладене',
    ],
  },
  {
    id: 'telemetry_privacy',
    category: 'account',
    questionKey: 'faq_q_telemetry_privacy',
    answerKey: 'faq_a_telemetry_privacy',
    tags: [
      'телеметрия', 'телеметрія', 'telemetry', 'приватность', 'приватність',
      'privacy', 'данные', 'дані', 'анонимно', 'анонімно', 'ip', 'email', 'cpu',
      'ram', 'отключить', 'вимкнути', 'настройки', 'налаштування', 'шаблоны',
    ],
  },
];
