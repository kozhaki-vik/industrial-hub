import React from 'react';
import {
  Users, Hash, ShieldCheck, Sliders, Volume2, UserCheck, Vote, BarChart3,
  ScrollText, Inbox, UserPlus, Megaphone, Settings, ShieldAlert, LayoutGrid,
  Gift, Coins, LifeBuoy, Ban, AlertTriangle, ShoppingBag, Handshake,
  DollarSign, HelpCircle, Radio, Pickaxe
} from 'lucide-react';

export const BOT_INVITE_URL = 'https://discord.com/oauth2/authorize?client_id=1545095227440631808&permissions=8&scope=bot%20applications.commands';

export const BOT_CONFIG_TAB_IDS = [
  'general', 'roles', 'member_roles', 'channels', 'permissions',
  'moderation', 'logs', 'voice', 'panels', 'giveaways', 'stream_alerts', 'economy'
];

export const DiscordIcon = ({ className = 'w-5 h-5' }) => React.createElement(
  'svg',
  {
    role: 'img',
    viewBox: '0 0 24 24',
    fill: 'currentColor',
    className,
    xmlns: 'http://www.w3.org/2000/svg'
  },
  React.createElement('path', {
    d: 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.0777.0777 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189z'
  })
);

export const DEFAULT_BAD_WORDS = [
  'хохол', 'хохлы', 'хохлов', 'хохлу', 'хохлом', 'хохлам', 'хохлами', 'хохлах', 'хохляра', 'хохлят',
  'москаль', 'москали', 'москалей', 'москалям', 'москалями', 'москалях', 'москаляка',
  'кацап', 'кацапы', 'кацапов', 'кацапам', 'кацапами', 'кацапах',
  'русня', 'русни', 'русне', 'русню', 'русней',
  'свинорез', 'свинособака', 'свинособаки', 'чурка', 'чурки', 'чуркам', 'чурками',
  'укроп', 'укропы', 'укропов', 'ватник', 'ватники', 'ватников',
  'мать шлюха', 'мать шлюхи', 'сын шлюхи', 'дочь шлюхи', 'мать ебал', 'мать ебу', 'мать жива', 'мать проверял', 'мать сдохла', 'мамкоеб', 'мамкоебы'
];

export const isBotConfigured = (cfg) => {
  if (!cfg) return false;

  const roleKeys = [
    'leaderRoleId',
    'deputyLeaderRoleId',
    'callerRoleId',
    'recruiterRoleId',
    'mainRosterRoleId',
    'trialRoleId',
    'farmerRoleId',
    'plantFarmerRoleId',
    'electricianRoleId',
    'builderRoleId',
    'pilotRoleId',
    'sponsorRoleId',
    'vipRoleId'
  ];
  const hasRoles = roleKeys.some(k => typeof cfg[k] === 'string' && cfg[k].trim().length > 0);

  let hasChannels = false;
  if (cfg.channelsConfigJson) {
    try {
      const ch = typeof cfg.channelsConfigJson === 'string' ? JSON.parse(cfg.channelsConfigJson) : cfg.channelsConfigJson;
      if (ch && typeof ch === 'object') {
        const channelKeys = ['ticketsCategory', 'logs', 'applications', 'autoRejectedApplications', 'rejectedApplications', 'leaderboard', 'news', 'votes', 'ads', 'roster', 'waitingRoom'];
        hasChannels = channelKeys.some(k => typeof ch[k] === 'string' && ch[k].trim().length > 0);
      }
    } catch (e) { console.error('[Auto-caught Error]', e); }
  }
  if (!hasChannels && cfg.loggingConfigJson) {
    try {
      const lCfg = typeof cfg.loggingConfigJson === 'string' ? JSON.parse(cfg.loggingConfigJson) : cfg.loggingConfigJson;
      if (lCfg?.defaultChannelId) hasChannels = true;
    } catch (e) { console.error('[Auto-caught Error]', e); }
  }

  return hasRoles || hasChannels;
};

export const sanitizeClanConfig = (cfg) => {
  if (!cfg) return cfg;
  const sanitized = {
    ...cfg,
    name: cfg.name ?? '',
    discordLink: cfg.discordLink ?? ''
  };

  if (sanitized.roleNamesJson) {
    try {
      const roleNames = typeof sanitized.roleNamesJson === 'string' ? JSON.parse(sanitized.roleNamesJson) : { ...sanitized.roleNamesJson };
      let changed = false;
      for (const [k, v] of Object.entries(roleNames)) {
        if (typeof v === 'string' && (v.toLowerCase() === 'clan manager' || v.toLowerCase().includes('clan manager'))) {
          delete roleNames[k];
          changed = true;
        }
      }
      if (changed) {
        sanitized.roleNamesJson = JSON.stringify(roleNames);
      }
    } catch (e) { console.error('[Auto-caught Error]', e); }
  }

  return sanitized;
};

export const getLoggingEventGroups = (t) => [
  {
    id: 'members',
    title: t('clan_logs_group_members', 'Участники сервера'),
    icon: Users,
    events: [
      { key: 'member_join', title: t('clan_logs_event_member_join', 'Вход участника'), desc: t('clan_logs_event_member_join_desc', 'Оповещение о входе нового участника на сервер') },
      { key: 'member_leave', title: t('log_ev_member_leave_title', 'Выход участника'), desc: t('log_ev_member_leave_desc', 'Участник покинул сервер по собственному желанию') },
      { key: 'member_kick', title: t('log_ev_member_kick_title', 'Кик участника'), desc: t('log_ev_member_kick_desc', 'Участник был кикнут модератором (с указанием автора и причины)') },
      { key: 'member_ban', title: t('log_ev_member_ban_title', 'Бан участника'), desc: t('log_ev_member_ban_desc', 'Блокировка участника на сервере') },
      { key: 'member_unban', title: t('log_ev_member_unban_title', 'Разбан участника'), desc: t('log_ev_member_unban_desc', 'Снятие бана с участника') },
      { key: 'nickname_change', title: t('log_ev_nickname_change_title', 'Смена никнейма'), desc: t('log_ev_nickname_change_desc', 'Изменение локального никнейма участника на сервере') },
    ]
  },
  {
    id: 'messages',
    title: t('log_ev_messages_cat', 'Сообщения'),
    icon: Hash,
    events: [
      { key: 'message_delete', title: t('log_ev_message_delete_title', 'Удаление сообщения'), desc: t('log_ev_message_delete_desc', 'Логирование удаленного текста, автора и канала') },
      { key: 'message_edit', title: t('log_ev_message_edit_title', 'Редактирование сообщения'), desc: t('log_ev_message_edit_desc', 'Логирование старого и нового текста сообщения') },
    ]
  },
  {
    id: 'roles',
    title: t('clan_auto_115', 'Роли'),
    icon: ShieldCheck,
    events: [
      { key: 'member_role_update', title: t('log_ev_member_role_update_title', 'Выдача и снятие ролей'), desc: t('log_ev_member_role_update_desc', 'Логирование изменений ролей у участников') },
      { key: 'role_create', title: t('log_ev_role_create_title', 'Создание роли'), desc: t('log_ev_role_create_desc', 'Создание новой роли на сервере') },
      { key: 'role_update', title: t('log_ev_role_update_title', 'Изменение роли'), desc: t('log_ev_role_update_desc', 'Изменение названия, цвета или разрешений роли') },
      { key: 'role_delete', title: t('log_ev_role_delete_title', 'Удаление роли'), desc: t('log_ev_role_delete_desc', 'Удаление роли с сервера') },
    ]
  },
  {
    id: 'channels',
    title: t('clan_auto_116', 'Каналы'),
    icon: Sliders,
    events: [
      { key: 'channel_create', title: t('log_ev_channel_create_title', 'Создание канала'), desc: t('log_ev_channel_create_desc', 'Создание текстового/голосового канала или категории') },
      { key: 'channel_update', title: t('log_ev_channel_update_title', 'Изменение канала'), desc: t('log_ev_channel_update_desc', 'Изменение названия, темы или прав доступа канала') },
      { key: 'channel_delete', title: t('log_ev_channel_delete_title', 'Удаление канала'), desc: t('log_ev_channel_delete_desc', 'Удаление канала или категории') },
    ]
  },
  {
    id: 'voice',
    title: t('log_ev_voice_cat', 'Голосовые каналы'),
    icon: Volume2,
    events: [
      { key: 'voice_join', title: t('log_ev_voice_join_title', 'Вход в голосовой канал'), desc: t('log_ev_voice_join_desc', 'Участник подключился к голосовому каналу') },
      { key: 'voice_leave', title: t('log_ev_voice_leave_title', 'Выход из голосового канала'), desc: t('log_ev_voice_leave_desc', 'Участник отключился от голосового канала') },
      { key: 'voice_move', title: t('log_ev_voice_move_title', 'Перемещение между войсами'), desc: t('log_ev_voice_move_desc', 'Переход участника из одного голосового канала в другой') },
      { key: 'voice_mute_deaf', title: t('log_ev_voice_mute_deaf_title', 'Серверный мут / глушение'), desc: t('log_ev_voice_mute_deaf_desc', 'Включение/отключение серверного мута микрофона или наушников') },
    ]
  }
];

export const getStandardRoles = (t) => [
  { key: 'leader', dbKey: 'leaderRoleId', defaultName: t('role_leader') || 'Лидер', label: t('clan_role_leader') || 'Лидер клана', color: '#E74C3C' },
  { key: 'deputyLeader', dbKey: 'deputyLeaderRoleId', defaultName: t('role_deputyLeader') || 'Зам. Лидера', label: t('clan_role_deputy') || 'Заместитель лидера', color: '#E67E22' },
  { key: 'caller', dbKey: 'callerRoleId', defaultName: t('role_caller') || 'Коллер', label: t('clan_role_caller') || 'Коллер', color: '#F1C40F' },
  { key: 'recruiter', dbKey: 'recruiterRoleId', defaultName: t('role_recruiter') || 'Рекрутер', label: t('clan_role_recruiter') || 'Рекрутер', color: '#F39C12' },
  { key: 'mainRoster', dbKey: 'mainRosterRoleId', defaultName: t('role_mainRoster') || 'Основной состав', label: t('clan_role_main') || 'Основной состав', color: '#3498DB' },
  { key: 'trial', dbKey: 'trialRoleId', defaultName: t('role_trial') || 'Испытательный срок', label: t('clan_role_trial') || 'Испытательный срок', color: '#1ABC9C' },
  { key: 'farmer', dbKey: 'farmerRoleId', defaultName: t('role_farmer') || 'Фармер', label: t('clan_role_farmer') || 'Фармер', color: '#2ECC71' },
  { key: 'plantFarmer', dbKey: 'plantFarmerRoleId', defaultName: t('role_plantFarmer') || 'Фермер', label: t('clan_role_plantFarmer') || 'Фермер', color: '#27AE60' },
  { key: 'electrician', dbKey: 'electricianRoleId', defaultName: t('role_electrician') || 'Электрик', label: t('clan_role_electrician') || 'Электрик', color: '#9B59B6' },
  { key: 'builder', dbKey: 'builderRoleId', defaultName: t('role_builder') || 'Билдер', label: t('clan_role_builder') || 'Билдер', color: '#8E44AD' },
  { key: 'pilot', dbKey: 'pilotRoleId', defaultName: t('role_pilot') || 'Пилот', label: t('clan_role_pilot') || 'Пилот', color: '#00CEC9' },
  { key: 'sponsor', dbKey: 'sponsorRoleId', defaultName: t('role_sponsor') || 'Спонсор', label: t('clan_role_sponsor') || 'Спонсор', color: '#D35400' },
  { key: 'vip', dbKey: 'vipRoleId', defaultName: t('role_vip') || 'VIP', label: t('clan_role_vip') || 'VIP', color: '#FFD700' },
];

export const getClanTabs = (t, { pendingAppsCount, openAdTicketsCount, activeTab }) => [
  { id: 'roster', label: t('clan_tab_roster', 'Состав'), icon: UserCheck },
  { id: 'votes', label: t('clan_tab_votes', 'Голосования'), icon: Vote },
  { id: 'stats', label: t('clan_tab_stats', 'Статистика'), icon: BarChart3 },
  { id: 'rust_stats', label: t('clan_tab_rust_stats', 'Статистика Rust'), icon: Pickaxe },
  ...(pendingAppsCount > 0 || activeTab === 'applications' ? [
    { id: 'applications', label: t('clan_tab_applications', 'Заявки в клан'), icon: ScrollText }
  ] : []),
  ...(openAdTicketsCount > 0 || activeTab === 'ad_tickets' ? [
    { id: 'ad_tickets', label: t('clan_tab_ad_tickets', 'Заявки на рекламу'), icon: Inbox }
  ] : []),
  { id: 'recruitment', label: t('clan_tab_recruitment', 'Наборы'), icon: UserPlus },
  { id: 'ads', label: t('clan_tab_ads', 'Реклама'), icon: Megaphone },
];

export const getBotConfigGroups = (t) => [
  {
    title: t('clan_cfg_group_structure', 'Сервер и роли'),
    tabs: [
      { id: 'general', label: t('clan_tab_general', 'Основное'), icon: Settings },
      { id: 'roles', label: t('clan_tab_roles', 'Роли'), icon: Users },
      { id: 'member_roles', label: t('clan_tab_member_roles', 'Роли игроков'), icon: UserCheck },
      { id: 'channels', label: t('clan_tab_channels', 'Каналы'), icon: Hash },
      { id: 'permissions', label: t('clan_tab_permissions', 'Права Доступа'), icon: ShieldCheck },
    ]
  },
  {
    title: t('clan_cfg_group_security', 'Модерация и логи'),
    tabs: [
      { id: 'moderation', label: t('clan_tab_moderation') || 'Модерация', icon: ShieldAlert },
      { id: 'logs', label: t('clan_tab_logs', 'Логирование и аудит'), icon: ScrollText },
    ]
  },
  {
    title: t('clan_cfg_group_automation', 'Автоматизация'),
    tabs: [
      { id: 'voice', label: t('clan_tab_voice') || 'Динамические войсы', icon: Volume2 },
      { id: 'panels', label: t('clan_tab_panels', 'Конструктор панелей'), icon: LayoutGrid },
      { id: 'giveaways', label: t('clan_tab_giveaways', 'Розыгрыши'), icon: Gift },
      { id: 'stream_alerts', label: t('clan_tab_stream_alerts', 'Стримы и видео'), icon: Radio },
      { id: 'economy', label: t('clan_tab_economy', 'Уровни и Скрап'), icon: Coins },
    ]
  }
];

export const getAllTabs = (t, ctx) => [
  ...getClanTabs(t, ctx),
  ...getBotConfigGroups(t).flatMap(g => g.tabs),
  { id: 'support', label: t('clan_tab_support', 'Поддержка и идеи'), icon: LifeBuoy }
];

export const getModSubTabs = (t) => [
  { id: 'antiMention', label: t('clan_mod_sub_anti_mention', 'Массовые упоминания'), icon: Users },
  { id: 'badWords', label: t('clan_mod_sub_bad_words', 'Фильтр слов'), icon: Ban },
  { id: 'warnings', label: t('clan_mod_sub_warnings', 'Система варнов'), icon: AlertTriangle },
  { id: 'whitelist', label: t('clan_mod_sub_whitelist', 'Исключения и логи'), icon: ShieldCheck }
];

export const getAdsSubTabs = (t) => [
  { id: 'panel', label: t('clan_ads_sub_panel', 'Панель рекламы'), icon: Megaphone },
  { id: 'buy', label: t('clan_ads_sub_buy', 'Заказать рекламу'), icon: ShoppingBag },
  { id: 'partner', label: t('clan_ads_sub_partner', 'Партнерство'), icon: Handshake },
  { id: 'price', label: t('clan_ads_sub_price', 'Узнать цену'), icon: DollarSign },
  { id: 'question', label: t('clan_ads_sub_question', 'Вопросы'), icon: HelpCircle }
];

export const getSteamProfileUrl = (steamId) => {
  if (!steamId) return null;
  const raw = String(steamId).trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (/^\d{17}$/.test(raw)) return `https://steamcommunity.com/profiles/${raw}`;
  if (/^[a-zA-Z0-9_-]+$/.test(raw)) return `https://steamcommunity.com/id/${raw}`;
  return `https://steamcommunity.com/profiles/${raw}`;
};

export const openExternalUrl = (url) => {
  if (!url) return;
  if (window.electronAPI?.shell?.openExternal) {
    window.electronAPI.shell.openExternal(url);
  } else {
    window.open(url, '_blank');
  }
};
