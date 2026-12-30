import {
  Settings, Users, Hash, ShieldCheck, ScrollText, Inbox, UserPlus,
  UserCheck, Archive, BarChart3, ShieldAlert, Volume2, Megaphone, Vote, Radio, Pickaxe
} from 'lucide-react';

// --- Typo-tolerant Fuzzy Search Engine (Levenshtein distance) ---
export function levenshteinDistance(s1, s2) {
  if (s1 === s2) return 0;
  if (!s1.length) return s2.length;
  if (!s2.length) return s1.length;

  const prevRow = Array.from({ length: s2.length + 1 }, (_, i) => i);
  const currRow = new Array(s2.length + 1);

  for (let i = 0; i < s1.length; i++) {
    currRow[0] = i + 1;
    for (let j = 0; j < s2.length; j++) {
      const cost = s1[i] === s2[j] ? 0 : 1;
      currRow[j + 1] = Math.min(
        currRow[j] + 1,
        prevRow[j + 1] + 1,
        prevRow[j] + cost
      );
    }
    for (let j = 0; j <= s2.length; j++) {
      prevRow[j] = currRow[j];
    }
  }
  return currRow[s2.length];
}

export function fuzzyMatchScore(query, target) {
  if (!query || !target) return 0;
  const q = String(query).toLowerCase().trim();
  const t = String(target).toLowerCase().trim();
  if (!q || !t) return 0;

  if (t === q) return 100;
  if (t.includes(q)) return 80 + (q.length / t.length) * 15;

  const qWords = q.split(/\s+/).filter(Boolean);
  const tWords = t.split(/[\s,./\\()_-]+/).filter(Boolean);

  let totalScore = 0;
  for (const qw of qWords) {
    let bestWordScore = 0;
    for (const tw of tWords) {
      if (tw === qw) {
        bestWordScore = Math.max(bestWordScore, 50);
      } else if (tw.startsWith(qw) || qw.startsWith(tw)) {
        bestWordScore = Math.max(bestWordScore, 40);
      } else if (tw.includes(qw)) {
        bestWordScore = Math.max(bestWordScore, 35);
      } else {
        const maxLen = Math.max(qw.length, tw.length);
        if (maxLen >= 3) {
          const dist = levenshteinDistance(qw, tw);
          const allowedDist = maxLen >= 8 ? 3 : maxLen >= 5 ? 2 : 1;
          if (dist <= allowedDist) {
            const similarity = 1 - (dist / maxLen);
            bestWordScore = Math.max(bestWordScore, 20 + similarity * 20);
          }
        }
      }
    }
    totalScore += bestWordScore;
  }
  return totalScore;
}

export function getBotSettingSearchScore(item, query) {
  if (!query || !query.trim()) return 1;
  const q = query.trim();

  let score = 0;
  score += fuzzyMatchScore(q, item.title) * 2.0;
  score += fuzzyMatchScore(q, item.tabName) * 1.5;
  for (const kw of item.keywords || []) {
    score += fuzzyMatchScore(q, kw) * 2.2;
  }
  score += fuzzyMatchScore(q, item.desc) * 0.8;

  return score;
}

export function createBotSearchIndex(t) {
  return [
    // General
    {
      id: 'clan_name',
      tabId: 'general',
      tabName: t('clan_tab_general') || 'Основное',
      tabIcon: Settings,
      title: t('clan_name_label') || 'Название клана',
      desc: t('sidx_clan_name_desc', 'Отображение названия клана в эмбедах, логах, карточках и приветствиях бота'),
      keywords: ['название', 'имя', 'клан', 'тег', 'name', 'clan', 'title', 'tag']
    },
    {
      id: 'recruitment_open',
      tabId: 'general',
      tabName: t('clan_tab_general') || 'Основное',
      tabIcon: Settings,
      title: t('clan_recruitment_open_title') || 'Набор в клан открыт',
      desc: t('sidx_recruitment_open_desc', 'Быстрый переключатель статуса приема новых заявок в клан'),
      keywords: ['набор', 'статус', 'прием', 'открыт', 'закрыт', 'recruitment', 'open', 'status']
    },
    {
      id: 'discord_link',
      tabId: 'general',
      tabName: t('clan_tab_general') || 'Основное',
      tabIcon: Settings,
      title: t('clan_discord_link_title') || 'Ссылка-приглашение Discord',
      desc: t('sidx_invite_url_desc', 'Постоянная ссылка для приглашения участников на Discord сервер клана'),
      keywords: ['инвайт', 'ссылка', 'дискорд', 'приглашение', 'invite', 'discord', 'url', 'link']
    },
    {
      id: 'setup_wizard',
      tabId: 'general',
      tabName: t('clan_tab_general') || 'Основное',
      tabIcon: Settings,
      title: t('sidx_setup_wizard_title', 'Мастер быстрой настройки (Setup Wizard)'),
      desc: t('sidx_setup_wizard_desc', 'Пошаговый мастер первичной привязки обязательных ролей и каналов'),
      keywords: ['мастер', 'визард', 'настройка', 'быстрая', 'wizard', 'setup', 'помощник', 'автонастройка']
    },
    {
      id: 'reset_config',
      tabId: 'general',
      tabName: t('clan_tab_general') || 'Основное',
      tabIcon: Settings,
      title: t('sidx_reset_bot_title', 'Сброс настроек бота'),
      desc: t('sidx_reset_bot_desc', 'Выборочный или полный сброс сохраненной конфигурации бота'),
      keywords: ['сброс', 'очистить', 'удалить', 'reset', 'clear', 'default']
    },

    // Roles
    {
      id: 'role_leader',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_leader_title', 'Роль: Лидер клана (Leader)'),
      desc: t('sidx_role_leader_desc', 'Главная административная роль главы клана с максимальными правами и иммунитетом'),
      keywords: ['лидер', 'глава', 'leader', 'основатель', 'роль', 'главный', 'руководитель']
    },
    {
      id: 'role_deputy',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_deputy_title', 'Роль: Заместитель лидера (Deputy Leader)'),
      desc: t('sidx_role_deputy_desc', 'Роль соруководителя и правой руки лидера клана'),
      keywords: ['заместитель', 'зам', 'deputy', 'соруководитель', 'помощник']
    },
    {
      id: 'role_caller',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_caller_title', 'Роль: Коллер (Coller / Caller)'),
      desc: t('sidx_role_caller_desc', 'Командующий рейдами, тактическими операциями и боевыми вылазками'),
      keywords: ['коллер', 'рейд', 'caller', 'coller', 'координатор', 'тактик']
    },
    {
      id: 'role_main_roster',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_main_title', 'Роль: Основной состав (Main Roster)'),
      desc: t('sidx_role_main_desc', 'Полноправные и постоянные участники клана'),
      keywords: ['состав', 'основа', 'основной', 'main', 'roster', 'мембер']
    },
    {
      id: 'role_trial',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_trial_title', 'Роль: Испытательный срок / Новобранец (Trial)'),
      desc: t('sidx_role_trial_desc', 'Временный статус для новичков, недавно принятых в клан'),
      keywords: ['новобранец', 'испытательный', 'триал', 'новичок', 'trial', 'recruit']
    },
    {
      id: 'role_farmer',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_farmer_title', 'Роль: Фармер ресурсов (Miner / Farmer)'),
      desc: t('sidx_role_farmer_desc', 'Добытчик серы, камня, металла и древесины'),
      keywords: ['фармер', 'руда', 'сера', 'камень', 'дерево', 'miner', 'farmer', 'ресурсы']
    },
    {
      id: 'role_plant_farmer',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_plant_title', 'Роль: Фермер урожая (Farmer Crops/Plants)'),
      desc: t('sidx_role_plant_desc', 'Специалист по фермам конопли, ягод, клонированию и чаю'),
      keywords: ['фермер', 'трава', 'конопля', 'ягоды', 'чай', 'урожай', 'растения', 'клоны', 'plant']
    },
    {
      id: 'role_electrician',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_117', 'Роль: Электрик / Промышленник (Electrician)'),
      desc: t('clan_auto_171', 'Инженер по автоматизации, конвейерам и электросхемам'),
      keywords: ['электрик', 'электрика', 'схемы', 'конвейер', 'инженер', 'electrician']
    },
    {
      id: 'role_builder',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_118', 'Роль: Строитель / Билдер (Builder)'),
      desc: t('clan_auto_172', 'Проектировщик клановых баз, бункеров и турельных вышек'),
      keywords: ['строитель', 'билдер', 'база', 'бункер', 'постройка', 'builder']
    },
    {
      id: 'role_pilot',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_119', 'Роль: Пилот (Pilot)'),
      desc: t('clan_auto_173', 'Управление коптерами, транспортировка команды и лута'),
      keywords: ['пилот', 'коптер', 'вертолет', 'полеты', 'pilot']
    },
    {
      id: 'role_sponsor',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_120', 'Роль: Спонсор (Sponsor)'),
      desc: t('clan_auto_174', 'Участники, поддерживающие развитие клана и клановые ресурсы'),
      keywords: ['спонсор', 'донат', 'поддержка', 'sponsor', 'vip']
    },
    {
      id: 'role_vip',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_121', 'Роль: VIP участник'),
      desc: t('clan_auto_175', 'Особый статус привилегированного участника сервера'),
      keywords: ['вип', 'vip', 'привилегия', 'особый']
    },
    {
      id: 'role_templates',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('clan_auto_122', 'Шаблоны ролей и создание в Discord'),
      desc: t('clan_auto_176', 'Автоматическое создание недостающих ролей с готовыми цветами и правами'),
      keywords: ['создать роль', 'шаблон', 'автосоздание', 'цвет', 'create role', 'template']
    },

    // Channels & Fast Join
    {
      id: 'fast_join_panel',
      tabId: 'channels',
      tabName: t('clan_auto_236', 'Каналы'),
      tabIcon: UserPlus,
      title: t('sidx_fast_join_title', 'Панель быстрого вступления в состав (fast_join)'),
      desc: t('sidx_fast_join_desc', 'Публикация панели для своих участников: анкета без тикетов, привязка Telegram и телефона, назначение админом'),
      keywords: ['быстрое вступление', 'fast join', 'fast_join', 'telegram', 'телефон', 'панель', 'анкета']
    },
    {
      id: 'channel_tickets_category',
      tabId: 'channels',
      tabName: t('clan_auto_236', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_123', 'Категория для тикетов заявок'),
      desc: t('clan_auto_177', 'Discord категория, в которой бот автоматически создает приватные каналы тикетов'),
      keywords: ['тикеты', 'категория', 'заявки', 'tickets', 'category', 'приватные']
    },
    {
      id: 'channel_logs',
      tabId: 'channels',
      tabName: t('clan_auto_237', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_124', 'Канал системных логов и аудита'),
      desc: t('clan_auto_178', 'Канал для отправки всех событий сервера, модерации и клана'),
      keywords: ['логи', 'аудит', 'журнал', 'logs', 'audit', 'события', 'канал логов']
    },
    {
      id: 'channel_applications',
      tabId: 'channels',
      tabName: t('clan_auto_238', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_125', 'Канал входящих анкет кандидатов'),
      desc: t('clan_auto_179', 'Канал, куда бот присылает новые анкеты кандидатов'),
      keywords: ['анкеты', 'заявки', 'кандидаты', 'applications', 'форма']
    },
    {
      id: 'channel_auto_rejected',
      tabId: 'channels',
      tabName: t('clan_auto_239', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_126', 'Канал скрытых авто-отказов (Silent Reject)'),
      desc: t('clan_auto_180', 'Лог отклоненных заявок при включенном режиме тихого отказа'),
      keywords: ['автоотказ', 'скрытый', 'отклонено', 'auto rejected', 'тихий отказ']
    },
    {
      id: 'channel_rejected',
      tabId: 'channels',
      tabName: t('clan_auto_240', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_127', 'Канал отклоненных заявок'),
      desc: t('clan_auto_181', 'Архив всех отклоненных анкет с указанием причины отказа'),
      keywords: ['отклоненные', 'отказ', 'rejected', 'архив заявок']
    },
    {
      id: 'channel_transcripts',
      tabId: 'channels',
      tabName: t('clan_auto_241', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_128', 'Канал HTML-транскриптов тикетов'),
      desc: t('clan_auto_182', 'Куда бот отправляет интерактивные HTML-истории закрытых тикетов'),
      keywords: ['транскрипт', 'история тикета', 'html', 'transcripts', 'архив тикетов']
    },
    {
      id: 'channel_leaderboard',
      tabId: 'channels',
      tabName: t('clan_auto_242', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_129', 'Канал таблицы лидеров клана'),
      desc: t('clan_auto_183', 'Канал для автоматической публикации топа активности бойцов'),
      keywords: ['таблица лидеров', 'топ', 'рейтинг', 'лидерборд', 'leaderboard', 'активность']
    },
    {
      id: 'channel_news',
      tabId: 'channels',
      tabName: t('clan_auto_243', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_130', 'Канал новостей клана'),
      desc: t('clan_auto_184', 'Канал для публикации важных клановых объявлений и новостей'),
      keywords: ['новости', 'объявления', 'анонсы', 'news', 'инфо']
    },
    {
      id: 'channel_votes',
      tabId: 'channels',
      tabName: t('clan_auto_244', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_131', 'Канал клановых голосований'),
      desc: t('clan_auto_185', 'Канал для проведения голосований и принятия коллективных решений'),
      keywords: ['голосование', 'опрос', 'выборы', 'votes', 'poll']
    },
    {
      id: 'channel_ads',
      tabId: 'channels',
      tabName: t('clan_auto_245', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_132', 'Канал рекламы и серверов'),
      desc: t('clan_auto_186', 'Канал для публикации анонсов вайпов серверов и рекламы'),
      keywords: [t('clan_default_ads_ch', 'реклама'), 'анонсы', 'вайп', 'ads', 'промо']
    },
    {
      id: 'channel_roster',
      tabId: 'channels',
      tabName: t('clan_auto_246', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_133', 'Канал состава клана (Roster)'),
      desc: t('clan_auto_187', 'Канал с авто-обновляемым эмбедом всех бойцов и их ролей'),
      keywords: ['состав', 'ростер', 'список бойцов', 'roster', 'мемберы']
    },
    {
      id: 'channel_waiting_room',
      tabId: 'channels',
      tabName: t('clan_auto_247', 'Каналы'),
      tabIcon: Hash,
      title: t('clan_auto_134', 'Комната ожидания собеседования (Waiting Room)'),
      desc: t('clan_auto_188', 'Голосовой канал, в котором кандидаты ожидают офицеров'),
      keywords: ['комната ожидания', 'ожидание', 'собеседование', 'waiting room', 'интервью']
    },

    // Recruitment
    {
      id: 'recruitment_min_age',
      tabId: 'recruitment',
      tabName: t('clan_auto_248', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_135', 'Минимальный возраст кандидата'),
      desc: t('clan_auto_189', 'Автоматическая проверка возраста кандидата по анкете с авто-отклонением'),
      keywords: ['возраст', 'лет', 'минимальный возраст', 'age', 'min age', 'критерии']
    },
    {
      id: 'recruitment_min_hours',
      tabId: 'recruitment',
      tabName: t('clan_auto_249', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_136', 'Минимальные часы в игре'),
      desc: t('clan_auto_190', 'Порог часов в игре, авто-суммирование со всех указанных профилей Steam'),
      keywords: ['часы', 'опыт', 'наиграно', 'hours', 'min hours']
    },
    {
      id: 'recruitment_silent_reject',
      tabId: 'recruitment',
      tabName: t('clan_auto_250', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_137', 'Тихий авто-отказ (Silent Auto-Reject)'),
      desc: t('clan_auto_191', 'Не создавать тикет при отказе по критериям, отправляя карточку офицерам в лог'),
      keywords: ['тихий отказ', 'скрытый отказ', 'silent reject', 'автоотказ', 'тикет']
    },
    {
      id: 'recruitment_steam_check',
      tabId: 'recruitment',
      tabName: t('clan_auto_251', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_138', 'Проверка Steam API и VAC-банов'),
      desc: t('clan_auto_192', 'Автоматическая валидация профилей кандидатов через Steam Web API'),
      keywords: ['стим', 'steam', 'vac', 'бан', 'вак', 'блокировка', 'steamid']
    },
    {
      id: 'recruitment_battlemetrics',
      tabId: 'recruitment',
      tabName: t('clan_auto_252', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_139', 'Интеграция с Battlemetrics'),
      desc: t('clan_auto_193', 'Проверка активности игрока на игровых серверах через Battlemetrics API'),
      keywords: ['баттлметрикс', 'батлметрикс', 'battlemetrics', 'сервера', 'bm']
    },
    {
      id: 'recruitment_vac_days',
      tabId: 'recruitment',
      tabName: t('clan_auto_253', 'Наборы'),
      tabIcon: UserPlus,
      title: t('clan_auto_140', 'Максимум дней с последнего VAC-бана'),
      desc: t('clan_auto_194', 'Порог давности игровых блокировок Steam для допуска кандидатов'),
      keywords: ['vac дни', 'дней с бана', 'давность бана', 'нарушитель', 'vac days']
    },

    // Applications & Ad Tickets
    {
      id: 'applications_journal',
      tabId: 'applications',
      tabName: t('clan_tab_applications', 'Заявки в клан'),
      tabIcon: ScrollText,
      title: t('sidx_applications_title', 'Журнал заявок в клан'),
      desc: t('sidx_applications_desc', 'Список всех поданных анкет кандидатов, статус тикетов и стенограммы собеседований'),
      keywords: ['заявки', 'анкеты', 'кандидаты', 'журнал', 'тикеты', 'applications', 'tickets', 'transcripts']
    },
    {
      id: 'ad_tickets_journal',
      tabId: 'ad_tickets',
      tabName: t('clan_tab_ad_tickets', 'Заявки на рекламу'),
      tabIcon: Inbox,
      title: t('sidx_ad_tickets_title', 'Заявки на рекламу и партнерство'),
      desc: t('sidx_ad_tickets_desc', 'Список обращений по рекламе, спонсорству и партнерству от участников Discord'),
      keywords: ['реклама', 'заявки на рекламу', 'тикеты рекламы', 'партнерство', 'спонсорство', 'ad tickets', 'partnership']
    },

    // Permissions
    {
      id: 'perm_roster',
      tabId: 'permissions',
      tabName: t('clan_auto_254', 'Права Доступа'),
      tabIcon: ShieldCheck,
      title: t('clan_auto_141', 'Права: Просмотр состава клана'),
      desc: t('clan_auto_195', 'Настройка ролей, которым разрешен просмотр закрытого списка бойцов'),
      keywords: ['права состав', 'доступ', 'permissions', 'roster perm']
    },
    {
      id: 'perm_votes',
      tabId: 'permissions',
      tabName: t('clan_auto_255', 'Права Доступа'),
      tabIcon: ShieldCheck,
      title: t('clan_auto_142', 'Права: Запуск голосований'),
      desc: t('clan_auto_196', 'Роли, имеющие право инициировать новые опросы и голосования'),
      keywords: ['права голосование', 'создание опросов', 'poll perm', 'vote perm']
    },
    {
      id: 'perm_ads',
      tabId: 'permissions',
      tabName: t('clan_auto_256', 'Права Доступа'),
      tabIcon: ShieldCheck,
      title: t('clan_auto_143', 'Права: Рассылка рекламы'),
      desc: t('clan_auto_197', 'Роли, которым разрешено отправлять и настраивать рекламные анонсы'),
      keywords: ['права реклама', 'анонсы', 'ads perm']
    },
    {
      id: 'perm_voice',
      tabId: 'permissions',
      tabName: t('clan_auto_257', 'Права Доступа'),
      tabIcon: ShieldCheck,
      title: t('clan_auto_144', 'Права: Управление войсами'),
      desc: t('clan_auto_198', 'Права на блокировку, переименование и кик из комнат динамических войсов'),
      keywords: ['права войс', 'управление комнатой', 'voice perm']
    },
    {
      id: 'perm_moderation',
      tabId: 'permissions',
      tabName: t('clan_auto_258', 'Права Доступа'),
      tabIcon: ShieldCheck,
      title: t('clan_auto_145', 'Права: Выдача варнов и модерация'),
      desc: t('clan_auto_199', 'Роли, уполномоченные выдавать предупреждения и модерировать участников'),
      keywords: ['права модерация', 'варны', 'наказания', 'warn perm']
    },

    // Roster & Dossier
    {
      id: 'roster_view',
      tabId: 'roster',
      tabName: t('clan_auto_259', 'Состав'),
      tabIcon: UserCheck,
      title: t('clan_auto_146', 'Состав клана и управление бойцами'),
      desc: t('clan_auto_200', 'Таблица участников клана с указанием Discord-ролей и никнеймов'),
      keywords: ['состав', 'список', 'участники', 'бойцы', 'ростер', 'roster']
    },
    {
      id: 'roster_sync_btn',
      tabId: 'roster',
      tabName: t('clan_auto_260', 'Состав'),
      tabIcon: UserCheck,
      title: t('clan_auto_147', 'Синхронизация состава с сервером Discord'),
      desc: t('clan_auto_201', 'Принудительное обновление актуального списка участников клана'),
      keywords: ['синхронизация', 'обновить', 'sync', 'roster sync']
    },
    {
      id: 'dossier_members',
      tabId: 'roster',
      tabName: t('clan_tab_roster', 'Состав') + ' (' + (t('clan_tab_archive') || 'Архив') + ')',
      tabIcon: Archive,
      title: t('clan_auto_148', 'Архив и личные карточки бойцов'),
      desc: t('clan_auto_202', 'Персональные карточки бойцов с историей, заметками офицеров и статусом'),
      keywords: ['досье', 'карточка', 'заметки', 'характеристика', 'dossier', 'боец', 'архив']
    },
    {
      id: 'dossier_blacklist',
      tabId: 'roster',
      tabName: t('clan_tab_roster', 'Состав') + ' (' + (t('clan_tab_archive') || 'Архив') + ')',
      tabIcon: Archive,
      title: t('clan_auto_149', 'Черный список игроков (Blacklist)'),
      desc: t('clan_auto_203', 'Внесение недобросовестных игроков или нарушителей правил в клановый бан-лист'),
      keywords: ['черный список', 'чс', 'банлист', 'предатели', 'blacklist']
    },

    {
      id: 'roster_invite_unregistered',
      tabId: 'roster',
      tabName: t('clan_auto_259', 'Состав'),
      tabIcon: UserPlus,
      title: t('sidx_roster_invite_title', 'Пригласить и назначить участников без ролей'),
      desc: t('sidx_roster_invite_desc', 'Список участников Discord без клан-ролей и анкеты: быстрое назначение профиля и роли или отправка приглашения'),
      keywords: ['пригласить', 'без ролей', 'назначить', 'анкета', 'быстрое вступление', 'fast join', 'invite', 'unregistered']
    },
    // Stats
    {
      id: 'stats_rust_wipe_farm',
      tabId: 'stats',
      tabName: t('clan_auto_261', 'Статистика'),
      tabIcon: BarChart3,
      title: t('sidx_rust_stats_title', 'Статистика фарма, PvP и рейдов Rust'),
      desc: t('sidx_rust_stats_desc', 'Сера, металл, камень, дерево, скрап, киллы, K/D, ракеты и C4 с официальных серверов (Reddit, Rusticated, Rustoria)'),
      keywords: ['статистика фарма rust', 'фарм', 'сера', 'pvp', 'пвп', 'рейды', 'ракеты', 'c4', 'скрап', 'лидерборд', 'reddit', 'rusticated', 'rustoria', 'farm', 'sulfur', 'leaderboard']
    },
    {
      id: 'stats_voice_time',
      tabId: 'stats',
      tabName: t('clan_auto_261', 'Статистика'),
      tabIcon: BarChart3,
      title: t('clan_auto_150', 'Голосовая активность участников (Voice Time)'),
      desc: t('clan_auto_204', 'Счетчик времени участников в голосовых каналах Discord'),
      keywords: ['войс статистика', 'время в войсе', 'онлайн', 'voice time', 'стата']
    },
    {
      id: 'stats_messages_count',
      tabId: 'stats',
      tabName: t('clan_auto_262', 'Статистика'),
      tabIcon: BarChart3,
      title: t('clan_auto_151', 'Текстовая активность (Сообщения)'),
      desc: t('clan_auto_205', 'Количество сообщений, отправленных каждым участником на сервере'),
      keywords: ['сообщения', 'активность чата', 'текст', 'messages', 'chat']
    },
    {
      id: 'stats_warns_status',
      tabId: 'stats',
      tabName: t('clan_auto_263', 'Статистика'),
      tabIcon: BarChart3,
      title: t('clan_auto_152', 'Статус предупреждений (Варны в статистике)'),
      desc: t('clan_auto_206', 'Быстрый просмотр и управление варнами конкретного участника из таблицы'),
      keywords: ['варны в статистике', 'просмотр варнов', 'warn modal']
    },

    // Moderation
    {
      id: 'mod_warn_system',
      tabId: 'moderation',
      modSubTab: 'warnings',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_153', 'Клановая система предупреждений (Clan Warnings)'),
      desc: t('clan_auto_207', 'Выдача, снятие и прозрачный журнал варнов с фиксацией модератора'),
      keywords: ['варн', 'предупреждение', 'warn', 'система варнов', 'наказание', 'штраф']
    },
    {
      id: 'mod_warn_limit_val',
      tabId: 'moderation',
      modSubTab: 'warnings',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_154', 'Порог предупреждений до наказания (3, 4 или 5)'),
      desc: t('clan_auto_208', 'Количество варнов, при достижении которого бот автоматически наказывает нарушителя'),
      keywords: ['порог варнов', 'лимит', '3 варна', 'threshold', 'warn limit']
    },
    {
      id: 'mod_auto_action',
      tabId: 'moderation',
      modSubTab: 'warnings',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_155', 'Автоматическое наказание (Таймаут, Кик, Бан)'),
      desc: t('clan_auto_209', 'Выбор санкции при превышении лимита варнов: Таймаут (1ч, 1д, 1нед), Кик или Бан'),
      keywords: ['таймаут', 'кик', 'бан', 'действие', 'action', 'timeout', 'kick', 'ban']
    },
    {
      id: 'mod_bad_words_list',
      tabId: 'moderation',
      modSubTab: 'badWords',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_156', 'Черный список слов (Bad Words Blacklist)'),
      desc: t('clan_auto_210', 'Автоматическое удаление нецензурной лексики, оскорблений и запрещенных фраз'),
      keywords: ['мат', 'слова', 'запрещенные слова', 'фильтр мата', 'черный список', 'bad words', 'цензура']
    },
    {
      id: 'mod_anti_mention_prot',
      tabId: 'moderation',
      modSubTab: 'antiMention',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_157', 'Защита от спама упоминаниями (Anti-Mention)'),
      desc: t('clan_auto_211', 'Предотвращение массового спама @everyone, @here и пинга ролей'),
      keywords: ['упоминания', 'спам', 'анти-спам', 'everyone', 'here', 'anti mention', 'пинг']
    },
    {
      id: 'mod_exempt_roles_list',
      tabId: 'moderation',
      modSubTab: 'whitelist',
      tabName: t('clan_tab_moderation') || 'Модерация',
      tabIcon: ShieldAlert,
      title: t('clan_auto_158', 'Белый список исключений из модерации (Exempt)'),
      desc: t('clan_auto_212', 'Роли, на которые не распространяются автоматические фильтры и санкции'),
      keywords: ['белый список', 'исключения', 'иммунитет', 'exempt', 'whitelist']
    },

    // Logs
    {
      id: 'logs_mod_events',
      tabId: 'logs',
      tabName: t('clan_tab_logs') || 'Логирование',
      tabIcon: ScrollText,
      title: t('clan_auto_159', 'Логи модерации и наказаний'),
      desc: t('clan_auto_213', 'Аудит выдачи варнов, таймаутов, мутов, киков и банов'),
      keywords: ['логи модерации', 'журнал наказаний', 'warn logs']
    },
    {
      id: 'logs_voice_events',
      tabId: 'logs',
      tabName: t('clan_tab_logs') || 'Логирование',
      tabIcon: ScrollText,
      title: t('clan_auto_160', 'Логи голосовых каналов'),
      desc: t('clan_auto_214', 'Отслеживание подключений, выходов, перемещений и серверных мутов'),
      keywords: ['логи войса', 'кто заходил', 'voice logs']
    },
    {
      id: 'logs_message_events',
      tabId: 'logs',
      tabName: t('clan_tab_logs') || 'Логирование',
      tabIcon: ScrollText,
      title: t('clan_auto_161', 'Логи сообщений'),
      desc: t('clan_auto_215', 'Запись удаленных и отредактированных сообщений на сервере'),
      keywords: ['логи сообщений', 'удаленные сообщения', 'message logs']
    },
    {
      id: 'logs_antiraid_events',
      tabId: 'logs',
      tabName: t('clan_tab_logs') || 'Логирование',
      tabIcon: ScrollText,
      title: t('clan_auto_162', 'Anti-Raid мониторинг'),
      desc: t('clan_auto_216', 'Оповещения при подозрительных массовых входах и рейдах на Discord сервер'),
      keywords: ['антирейд', 'рейд', 'anti-raid', 'атака', 'защита']
    },

    // Dynamic Voice
    {
      id: 'voice_master_channel',
      tabId: 'voice',
      tabName: t('clan_tab_voice') || 'Динамические войсы',
      tabIcon: Volume2,
      title: t('clan_auto_163', 'Мастер-канал создания войсов («Нажми для создания»)'),
      desc: t('clan_auto_217', 'Голосовой канал, при заходе в который бот мгновенно создает новую комнату'),
      keywords: ['динамические войсы', 'создание войса', 'нажми для создания', 'voice create', 'комната']
    },
    {
      id: 'voice_room_limits',
      tabId: 'voice',
      tabName: t('clan_tab_voice') || 'Динамические войсы',
      tabIcon: Volume2,
      title: t('clan_auto_164', 'Настройка лимита участников комнат'),
      desc: t('clan_auto_218', 'Установка ограничения слотов пользователей для динамических каналов'),
      keywords: ['лимит войса', 'ограничение людей', 'слоты', 'room limit']
    },
    {
      id: 'voice_active_rooms',
      tabId: 'voice',
      tabName: t('clan_tab_voice') || 'Динамические войсы',
      tabIcon: Volume2,
      title: t('clan_auto_165', 'Активные голосовые комнаты'),
      desc: t('clan_auto_219', 'Управление текущими комнатами: мут, кик, переименование, закрытие'),
      keywords: ['активные комнаты', 'управление войсом', 'кикнуть из войса', 'lock room']
    },

    // Ads & Votes
    {
      id: 'ads_publication',
      tabId: 'ads',
      tabName: t('clan_auto_264', 'Реклама'),
      tabIcon: Megaphone,
      title: t('clan_auto_166', 'Автоматическая публикация рекламы'),
      desc: t('clan_auto_220', 'Периодическая рассылка анонсов вайпов серверов и наборов в клан'),
      keywords: [t('clan_default_ads_ch', 'реклама'), 'авторассылка', 'анонсы', 'ads', 'промо']
    },
    {
      id: 'votes_manager',
      tabId: 'votes',
      tabName: t('clan_auto_265', 'Голосования'),
      tabIcon: Vote,
      title: t('clan_auto_167', 'Клановые голосования и опросы'),
      desc: t('clan_auto_221', 'Создание голосований с таймерами и автоматическим подведением итогов'),
      keywords: ['голосование', 'опрос', 'выборы', 'votes', 'poll']
    },
    {
      id: 'stream_alerts_module',
      tabId: 'stream_alerts',
      tabName: t('clan_tab_stream_alerts', 'Стримы и видео'),
      tabIcon: Radio,
      title: t('sidx_stream_alerts_title', 'Уведомления о стримах и видео'),
      desc: t('sidx_stream_alerts_desc', 'Автоматические анонсы YouTube, Twitch, Kick, TikTok и RSS с @here и кнопками перехода'),
      keywords: ['стрим', 'стримы', 'видео', 'youtube', 'ютуб', 'shorts', 'twitch', 'твич', 'kick', 'кик', 'tiktok', 'тикток', 'rss', 'оповещения', 'уведомления', 'here', 'stream', 'alerts']
    },
    {
      id: 'rust_stats_module',
      tabId: 'rust_stats',
      tabName: t('clan_tab_rust_stats', 'Статистика Rust'),
      tabIcon: Pickaxe,
      title: t('sidx_rust_stats_title', 'Статистика Rust (Фарм, PvP, Рейды)'),
      desc: t('sidx_rust_stats_desc', 'Официальные серверы Rust, сессии Rustoria/Rusticated через Steam QR и панель «Моя статистика» в Discord'),
      keywords: ['статистика', 'rust', 'раст', 'фарм', 'сера', 'пвп', 'pvp', 'рейды', 'вайп', 'rustoria', 'rusticated', 'reddit', 'qr', 'моя статистика']
    },
    {
      id: 'fast_join_panel_module',
      tabId: 'channels',
      tabName: t('clan_tab_channels', 'Каналы'),
      tabIcon: UserPlus,
      title: t('sidx_fast_join_title', 'Панель быстрого вступления (таймер, лимит, отзыв)'),
      desc: t('sidx_fast_join_desc', 'Срок действия, лимит срабатываний и кнопка отзыва для панели быстрого вступления в закрытом канале'),
      keywords: ['быстрое вступление', 'панель', 'таймер', 'срок', 'лимит', 'отозвать', 'отзыв', 'fast join', 'revoke', 'limit', 'timer']
    },
    {
      id: 'role_hierarchy_module',
      tabId: 'roles',
      tabName: t('clan_tab_roles', 'Роли'),
      tabIcon: Users,
      title: t('sidx_role_hier_title', 'Иерархия и высота ролей Discord'),
      desc: t('sidx_role_hier_desc', 'Перетаскивание ролей (drag-and-drop) для настройки их очередности и приоритета в Discord'),
      keywords: ['иерархия', 'высота', 'порядок', 'перетащить', 'очередность', 'позиция', 'роли', 'hierarchy', 'order', 'position', 'drag']
    }
  ];
}
