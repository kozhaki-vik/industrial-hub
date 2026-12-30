import React, { useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { ClanManagerContext } from '../ClanManagerContext';
import {
  Check, X, Slash, Shield, Lock, Search, AlertTriangle, RotateCcw, Hash, ShieldAlert,
  GripVertical, Loader2
} from 'lucide-react';
import { formatRoleColor } from './roles/RoleHierarchyView';

const ADMIN_BIT = 1n << 3n;

const ROLE_PERMISSION_CATEGORIES = [
  {
    id: 'general',
    title: 'Основные права сервера',
    permissions: [
      { id: 'ViewChannel', label: 'Просматривать каналы', desc: 'Позволяет участникам просматривать каналы по умолчанию (за исключением приватных).', bit: 1n << 10n },
      { id: 'ManageChannels', label: 'Управлять каналами', desc: 'Позволяет создавать, редактировать и удалять каналы.', bit: 1n << 4n },
      { id: 'ManageRoles', label: 'Управлять ролями', desc: 'Позволяет создавать, редактировать и выдавать роли ниже своей.', bit: 1n << 28n },
      { id: 'CreateGuildExpressions', label: 'Создавать выражения', desc: 'Позволяет добавлять эмодзи, стикеры и звуки на сервер.', bit: 1n << 43n },
      { id: 'ManageGuildExpressions', label: 'Управлять выражениями', desc: 'Позволяет редактировать и удалять эмодзи, стикеры и звуки сервера.', bit: 1n << 30n },
      { id: 'ViewAuditLog', label: 'Просматривать журнал аудита', desc: 'Позволяет просматривать историю действий на сервере.', bit: 1n << 7n },
      { id: 'ManageWebhooks', label: 'Управлять вебхуками', desc: 'Позволяет создавать, редактировать и удалять вебхуки.', bit: 1n << 29n },
      { id: 'ManageGuild', label: 'Управлять сервером', desc: 'Позволяет изменять название сервера, регион и другие общие настройки.', bit: 1n << 5n },
    ],
  },
  {
    id: 'membership',
    title: 'Права участников',
    permissions: [
      { id: 'CreateInstantInvite', label: 'Создание приглашения', desc: 'Позволяет приглашать новых пользователей на сервер.', bit: 1n << 0n },
      { id: 'ChangeNickname', label: 'Изменять никнейм', desc: 'Позволяет участникам менять собственный никнейм на сервере.', bit: 1n << 26n },
      { id: 'ManageNicknames', label: 'Управлять никнеймами', desc: 'Позволяет изменять никнеймы других участников.', bit: 1n << 27n },
      { id: 'KickMembers', label: 'Выгонять участников', desc: 'Позволяет исключать других участников с сервера.', bit: 1n << 1n },
      { id: 'BanMembers', label: 'Банить участников', desc: 'Позволяет навсегда блокировать участников на сервере.', bit: 1n << 2n },
      { id: 'ModerateMembers', label: 'Отправлять участников подумать о своём поведении', desc: 'Позволяет выдавать тайм-аут участникам (запрет общения).', bit: 1n << 40n },
    ],
  },
  {
    id: 'text',
    title: 'Права текстовых каналов',
    permissions: [
      { id: 'SendMessages', label: 'Отправлять сообщения', desc: 'Позволяет отправлять сообщения в текстовых каналах.', bit: 1n << 11n },
      { id: 'SendMessagesInThreads', label: 'Отправлять сообщения в ветках', desc: 'Позволяет отправлять сообщения в ветках и постах форума.', bit: 1n << 38n },
      { id: 'CreatePublicThreads', label: 'Создавать публичные ветки', desc: 'Позволяет создавать ветки, видимые всем участникам канала.', bit: 1n << 35n },
      { id: 'CreatePrivateThreads', label: 'Создавать приватные ветки', desc: 'Позволяет создавать ветки только для приглашённых участников.', bit: 1n << 36n },
      { id: 'EmbedLinks', label: 'Встраивать ссылки', desc: 'Позволяет отображать предпросмотр ссылок в сообщениях.', bit: 1n << 14n },
      { id: 'AttachFiles', label: 'Прикреплять файлы', desc: 'Позволяет загружать изображения и файлы в чат.', bit: 1n << 15n },
      { id: 'AddReactions', label: 'Добавлять реакции', desc: 'Позволяет добавлять новые эмодзи-реакции к сообщениям.', bit: 1n << 6n },
      { id: 'UseExternalEmojis', label: 'Использовать внешние эмодзи', desc: 'Позволяет использовать эмодзи с других серверов.', bit: 1n << 18n },
      { id: 'UseExternalStickers', label: 'Использовать внешние стикеры', desc: 'Позволяет использовать стикеры с других серверов.', bit: 1n << 37n },
      { id: 'MentionEveryone', label: 'Упоминать @everyone, @here и все роли', desc: 'Позволяет уведомлять всех участников канала или сервера.', bit: 1n << 17n },
      { id: 'ManageMessages', label: 'Управлять сообщениями', desc: 'Позволяет удалять чужие сообщения и закреплять любые сообщения.', bit: 1n << 13n },
      { id: 'ManageThreads', label: 'Управлять ветками', desc: 'Позволяет переименовывать, архивировать, удалять и просматривать приватные ветки.', bit: 1n << 34n },
      { id: 'ReadMessageHistory', label: 'Читать историю сообщений', desc: 'Позволяет читать ранее отправленные сообщения в каналах.', bit: 1n << 16n },
      { id: 'SendTTSMessages', label: 'Отправлять сообщения TTS', desc: 'Позволяет отправлять сообщения с озвучиванием текста.', bit: 1n << 12n },
      { id: 'SendVoiceMessages', label: 'Отправлять голосовые сообщения', desc: 'Позволяет записывать и отправлять голосовые сообщения.', bit: 1n << 46n },
      { id: 'SendPolls', label: 'Создавать опросы', desc: 'Позволяет создавать интерактивные опросы в текстовых каналах.', bit: 1n << 49n },
    ],
  },
  {
    id: 'voice',
    title: 'Права голосовых каналов',
    permissions: [
      { id: 'Connect', label: 'Подключаться', desc: 'Позволяет подключаться к голосовым каналам и слушать участников.', bit: 1n << 20n },
      { id: 'Speak', label: 'Говорить', desc: 'Позволяет разговаривать в голосовых каналах.', bit: 1n << 21n },
      { id: 'Stream', label: 'Видео', desc: 'Позволяет включать камеру и демонстрировать экран.', bit: 1n << 9n },
      { id: 'UseSoundboard', label: 'Использовать звуковую панель', desc: 'Позволяет воспроизводить звуки из звуковой панели сервера.', bit: 1n << 42n },
      { id: 'UseExternalSounds', label: 'Использовать внешние звуки', desc: 'Позволяет воспроизводить звуки с других серверов.', bit: 1n << 45n },
      { id: 'UseVAD', label: 'Использовать активацию по голосу', desc: 'Позволяет говорить без нажатия клавиши Push-to-Talk.', bit: 1n << 25n },
      { id: 'PrioritySpeaker', label: 'Приоритетный режим', desc: 'Позволяет говорить громче остальных при активации режима.', bit: 1n << 8n },
      { id: 'MuteMembers', label: 'Отключать участникам микрофон', desc: 'Позволяет отключать микрофон другим участникам в голосовом канале.', bit: 1n << 22n },
      { id: 'DeafenMembers', label: 'Отключать участникам звук', desc: 'Позволяет отключать звук другим участникам в голосовом канале.', bit: 1n << 23n },
      { id: 'MoveMembers', label: 'Перемещать участников', desc: 'Позволяет перемещать участников между голосовыми каналами или отключать их.', bit: 1n << 24n },
    ],
  },
  {
    id: 'apps_events',
    title: 'Приложения и события',
    permissions: [
      { id: 'UseApplicationCommands', label: 'Использовать команды приложений', desc: 'Позволяет использовать слэш-команды и контекстные меню ботов.', bit: 1n << 31n },
      { id: 'CreateEvents', label: 'Создавать события', desc: 'Позволяет создавать запланированные мероприятия на сервере.', bit: 1n << 44n },
      { id: 'ManageEvents', label: 'Управлять событиями', desc: 'Позволяет редактировать и отменять мероприятия сервера.', bit: 1n << 33n },
    ],
  },
  {
    id: 'advanced',
    title: 'Расширенные права',
    permissions: [
      {
        id: 'Administrator',
        label: 'Администратор',
        desc: 'Даёт все права и обходит ограничения каналов. Выдавайте с осторожностью.',
        bit: ADMIN_BIT,
        dangerous: true,
      },
    ],
  },
];

const PERMISSIONS_LIST = [
  { id: 'ViewChannel', label: 'Просматривать канал', bit: 1024n },
  { id: 'ManageChannels', label: 'Управлять каналом', bit: 16n },
  { id: 'ManageRoles', label: 'Управлять правами', bit: 268435456n },
  { id: 'ManageWebhooks', label: 'Управлять вебхуками', bit: 536870912n },
  { id: 'CreateInstantInvite', label: 'Создавать приглашения', bit: 1n },
  { id: 'SendMessages', label: 'Отправлять сообщения', bit: 2048n },
  { id: 'SendMessagesInThreads', label: 'Отправлять сообщения в ветки', bit: 274877906944n },
  { id: 'CreatePublicThreads', label: 'Создавать публичные ветки', bit: 34359738368n },
  { id: 'CreatePrivateThreads', label: 'Создавать приватные ветки', bit: 68719476736n },
  { id: 'EmbedLinks', label: 'Встраивать ссылки', bit: 16384n },
  { id: 'AttachFiles', label: 'Прикреплять файлы', bit: 32768n },
  { id: 'AddReactions', label: 'Добавлять реакции', bit: 64n },
  { id: 'UseExternalEmojis', label: 'Использовать внешние эмодзи', bit: 262144n },
  { id: 'UseExternalStickers', label: 'Использовать внешние стикеры', bit: 137438953472n },
  { id: 'MentionEveryone', label: 'Упоминание @everyone, @here', bit: 131072n },
  { id: 'ManageMessages', label: 'Управлять сообщениями', bit: 8192n },
  { id: 'ManageThreads', label: 'Управлять ветками', bit: 17179869184n },
  { id: 'ReadMessageHistory', label: 'Читать историю сообщений', bit: 65536n },
  { id: 'SendTTSMessages', label: 'Отправлять TTS-сообщения', bit: 4096n },
  { id: 'UseApplicationCommands', label: 'Использовать команды приложения', bit: 2147483648n },
  { id: 'Connect', label: 'Подключаться (Голосовой)', bit: 1048576n },
  { id: 'Speak', label: 'Говорить (Голосовой)', bit: 2097152n },
  { id: 'Video', label: 'Видео (Голосовой)', bit: 512n },
  { id: 'UseVAD', label: 'Активация по голосу', bit: 33554432n },
  { id: 'PrioritySpeaker', label: 'Приоритетный режим', bit: 256n },
  { id: 'MuteMembers', label: 'Отключать участникам микрофон', bit: 4194304n },
  { id: 'DeafenMembers', label: 'Отключать участникам звук', bit: 8388608n },
  { id: 'MoveMembers', label: 'Перемещать участников', bit: 16777216n },
];

const PermissionRow = React.memo(function PermissionRow({
  perm,
  state,
  onToggle,
  t
}) {
  return (
    <div className="flex items-center justify-between py-3 px-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl transition-colors group">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
        {t ? t(`clan_perm_${perm.id}`, perm.label) : perm.label}
      </span>
      
      <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-1 gap-1">
        <button
          type="button"
          onClick={() => onToggle(perm.id, 'allow')}
          className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${state === 'allow' ? 'bg-emerald-500 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-emerald-500'}`}
          title={t ? t('clan_perm_allow', 'Разрешить') : 'Разрешить'}
        >
          <Check className="w-4 h-4" strokeWidth={state === 'allow' ? 3 : 2} />
        </button>
        
        <button
          type="button"
          onClick={() => onToggle(perm.id, 'inherit')}
          className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${state === 'inherit' ? 'bg-slate-300 dark:bg-slate-600 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-600 dark:text-slate-300'}`}
          title={t ? t('clan_perm_inherit', 'Наследовать') : 'Наследовать'}
        >
          <Slash className="w-4 h-4" strokeWidth={state === 'inherit' ? 3 : 2} />
        </button>

        <button
          type="button"
          onClick={() => onToggle(perm.id, 'deny')}
          className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${state === 'deny' ? 'bg-rose-500 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-rose-500'}`}
          title={t ? t('clan_perm_deny', 'Запретить') : 'Запретить'}
        >
          <X className="w-4 h-4" strokeWidth={state === 'deny' ? 3 : 2} />
        </button>
      </div>
    </div>
  );
});

const RolePermissionRow = React.memo(function RolePermissionRow({
  perm,
  enabled,
  disabled,
  onToggle,
  t
}) {
  const permLabel = t ? t(`clan_role_perm_${perm.id}`, perm.label) : perm.label;
  const permDesc = t ? t(`clan_role_perm_${perm.id}_desc`, perm.desc) : perm.desc;
  return (
    <div
      className={`flex items-center justify-between gap-4 py-3.5 px-4 rounded-xl transition-colors ${
        perm.dangerous
          ? 'bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/50'
          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={`text-sm font-semibold ${
              perm.dangerous
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            {permLabel}
          </span>
          {perm.dangerous && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300">
              <ShieldAlert className="w-3 h-3" />
              {t('clan_perms_dangerous_badge', 'Опасно')}
            </span>
          )}
        </div>
        <p
          className={`text-xs mt-0.5 leading-relaxed ${
            perm.dangerous
              ? 'text-rose-600/90 dark:text-rose-300/80'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {permDesc}
        </p>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled}
        onClick={() => onToggle(perm.bit, !enabled)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        } ${
          enabled
            ? perm.dangerous
              ? 'bg-rose-500'
              : 'bg-emerald-500'
            : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-flex h-4.5 w-4.5 transform items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${
            enabled ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        >
          {enabled ? (
            <Check className={`w-2.5 h-2.5 ${perm.dangerous ? 'text-rose-600' : 'text-emerald-600'}`} strokeWidth={3} />
          ) : (
            <X className="w-2.5 h-2.5 text-slate-400" strokeWidth={3} />
          )}
        </span>
      </button>
    </div>
  );
});

export default function PermissionsTab({ initialMode = 'channels', hideModeSwitcher = false }) {
  const { config, discordInfo, fetchDiscordInfo, sendProxyAction, isReadOnly, t } = useContext(ClanManagerContext);
  const [mode, setMode] = useState(initialMode);
  const [selectedRole, setSelectedRole] = useState(null);
  const [selectedChannel, setSelectedChannel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reorderingRoles, setReorderingRoles] = useState(false);
  const [optimisticRoleOrder, setOptimisticRoleOrder] = useState(null);
  const [showAllRoles, setShowAllRoles] = useState(false);
  const [permSearch, setPermSearch] = useState('');
  const [roleError, setRoleError] = useState(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Fetch latest overwrites & role permissions on mount
  useEffect(() => {
    if (typeof fetchDiscordInfo === 'function') fetchDiscordInfo();
  }, [fetchDiscordInfo]);

  const roles = useMemo(() => discordInfo?.roles || [], [discordInfo?.roles]);

  // Collect all configured roles
  const availableRoles = useMemo(() => {
    const roleKeys = [
      'leaderRoleId', 'deputyLeaderRoleId', 'callerRoleId', 'recruiterRoleId', 'mainRosterRoleId',
      'trialRoleId', 'farmerRoleId', 'plantFarmerRoleId', 'electricianRoleId',
      'builderRoleId', 'pilotRoleId', 'sponsorRoleId', 'vipRoleId'
    ];
    let customRoleIds = [];
    if (config?.customRolesJson) {
      try {
        const parsed = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
        if (Array.isArray(parsed)) {
          customRoleIds = parsed.map(r => r.roleId).filter(Boolean);
        }
      } catch {}
    }
    const configuredRoleIds = [...roleKeys.map(k => config?.[k]), ...customRoleIds].filter(Boolean);
    return [...new Set(configuredRoleIds)]
      .map(id => roles.find(r => r.id === id))
      .filter(Boolean)
      .sort((a, b) => b.position - a.position);
  }, [config, roles]);

  const allServerRoles = useMemo(() => {
    return [...roles].sort((a, b) => b.position - a.position);
  }, [roles]);

  const displayedRoleEditorRoles = useMemo(() => {
    return showAllRoles ? allServerRoles : availableRoles;
  }, [showAllRoles, allServerRoles, availableRoles]);

  const lockedEditorRoles = useMemo(() => {
    return displayedRoleEditorRoles.filter(r => r.editable === false);
  }, [displayedRoleEditorRoles]);

  const baseEditableEditorRoles = useMemo(() => {
    return displayedRoleEditorRoles.filter(r => r.editable !== false);
  }, [displayedRoleEditorRoles]);

  useEffect(() => {
    if (!reorderingRoles && optimisticRoleOrder) {
      setOptimisticRoleOrder(null);
    }
  }, [roles, reorderingRoles, optimisticRoleOrder]);

  const editableEditorRoles = useMemo(() => {
    if (!optimisticRoleOrder || optimisticRoleOrder.length === 0) return baseEditableEditorRoles;
    const byId = new Map(baseEditableEditorRoles.map(r => [r.id, r]));
    const ordered = [];
    const seen = new Set();
    for (const id of optimisticRoleOrder) {
      const item = byId.get(id);
      if (item) {
        ordered.push(item);
        seen.add(id);
      }
    }
    for (const r of baseEditableEditorRoles) {
      if (!seen.has(r.id)) ordered.push(r);
    }
    return ordered;
  }, [baseEditableEditorRoles, optimisticRoleOrder]);

  const handleRoleListDragEnd = useCallback(async (result) => {
    if (!result.destination || isReadOnly || reorderingRoles) return;
    const fromIdx = result.source.index;
    const toIdx = result.destination.index;
    if (fromIdx === toIdx) return;

    const next = Array.from(editableEditorRoles);
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    const orderedRoleIds = next.map(r => r.id);

    setOptimisticRoleOrder(orderedRoleIds);
    setReorderingRoles(true);
    setRoleError(null);
    try {
      const res = await sendProxyAction('reorder_roles', { orderedRoleIds });
      if (res?.success) {
        if (typeof fetchDiscordInfo === 'function') {
          await fetchDiscordInfo();
        }
        setOptimisticRoleOrder(null);
      } else {
        setOptimisticRoleOrder(null);
        setRoleError(res?.error || t('clan_role_hier_err', 'Не удалось изменить порядок ролей в Discord.'));
      }
    } catch (err) {
      setOptimisticRoleOrder(null);
      setRoleError(err?.message || t('clan_role_hier_err', 'Ошибка при обновлении порядка ролей.'));
    } finally {
      setReorderingRoles(false);
    }
  }, [editableEditorRoles, isReadOnly, reorderingRoles, sendProxyAction, fetchDiscordInfo, t]);

  // Select first role by default
  useEffect(() => {
    const activeList = mode === 'roles' ? displayedRoleEditorRoles : availableRoles;
    if (activeList.length > 0 && (!selectedRole || !activeList.some(r => r.id === selectedRole))) {
      setSelectedRole(activeList[0].id);
    }
  }, [mode, displayedRoleEditorRoles, availableRoles, selectedRole]);

  const selectedRoleObj = useMemo(() => {
    return roles.find(r => r.id === selectedRole) || null;
  }, [roles, selectedRole]);

  const selectedRoleBitfield = useMemo(() => {
    try {
      return BigInt(selectedRoleObj?.permissions || '0');
    } catch {
      return 0n;
    }
  }, [selectedRoleObj?.permissions]);

  // Clear role error when switching roles or modes
  useEffect(() => {
    setRoleError(null);
  }, [selectedRole, mode]);

  const filteredRoleCategories = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return ROLE_PERMISSION_CATEGORIES;
    return ROLE_PERMISSION_CATEGORIES
      .map(cat => ({
        ...cat,
        permissions: cat.permissions.filter(p => {
          const localizedLabel = t(`clan_role_perm_${p.id}`, p.label).toLowerCase();
          const localizedDesc = t(`clan_role_perm_${p.id}_desc`, p.desc).toLowerCase();
          return (
            localizedLabel.includes(q) ||
            localizedDesc.includes(q) ||
            p.label.toLowerCase().includes(q) ||
            p.id.toLowerCase().includes(q)
          );
        }),
      }))
      .filter(cat => cat.permissions.length > 0);
  }, [permSearch, t]);

  const handleToggleRolePermission = useCallback(async (bit, enabled) => {
    if (!selectedRole || selectedRoleObj?.editable === false) return;
    setRoleError(null);
    setLoading(true);
    try {
      const nextBitfield = enabled ? (selectedRoleBitfield | bit) : (selectedRoleBitfield & ~bit);
      const res = await sendProxyAction('update_role_permissions', {
        roleId: selectedRole,
        permissions: nextBitfield.toString(),
      });
      if (res && res.success) {
        if (typeof fetchDiscordInfo === 'function') {
          await fetchDiscordInfo();
        }
      } else {
        setRoleError(res?.error || t('clan_perms_err_update_hierarchy', 'Не удалось обновить права роли. Проверьте иерархию ролей бота в Discord.'));
      }
    } catch (err) {
      setRoleError(err?.message || t('clan_perms_err_update', 'Ошибка при обновлении прав роли.'));
    } finally {
      setLoading(false);
    }
  }, [selectedRole, selectedRoleObj?.editable, selectedRoleBitfield, sendProxyAction, fetchDiscordInfo, t]);

  const handleResetRolePermissions = useCallback(async () => {
    if (!selectedRole || selectedRoleObj?.editable === false) return;
    setRoleError(null);
    setLoading(true);
    try {
      const res = await sendProxyAction('update_role_permissions', {
        roleId: selectedRole,
        permissions: '0',
      });
      if (res && res.success) {
        if (typeof fetchDiscordInfo === 'function') {
          await fetchDiscordInfo();
        }
      } else {
        setRoleError(res?.error || t('clan_perms_err_reset_failed', 'Не удалось сбросить права роли.'));
      }
    } catch (err) {
      setRoleError(err?.message || t('clan_perms_err_reset', 'Ошибка при сбросе прав роли.'));
    } finally {
      setLoading(false);
    }
  }, [selectedRole, selectedRoleObj?.editable, sendProxyAction, fetchDiscordInfo, t]);

  // Collect all configured channels
  const availableChannels = useMemo(() => {
    let channelsConfig = {};
    if (config?.channelsConfigJson) {
      try {
        channelsConfig = typeof config.channelsConfigJson === 'string'
          ? JSON.parse(config.channelsConfigJson)
          : config.channelsConfigJson;
      } catch {}
    }
    let logCfg = {};
    if (config?.loggingConfigJson) {
      try {
        logCfg = typeof config.loggingConfigJson === 'string'
          ? JSON.parse(config.loggingConfigJson)
          : config.loggingConfigJson;
      } catch {}
    }

    const channelKeys = ['ticketsCategory', 'applications', 'abandonedApplications', 'autoRejectedApplications', 'rejectedApplications', 'leaderboard', 'news', 'votes', 'ads', 'roster'];
    const configuredChannelIds = channelKeys.map(k => channelsConfig[k]).filter(Boolean);
    if (logCfg.defaultChannelId) configuredChannelIds.push(logCfg.defaultChannelId);
    
    return [...new Set(configuredChannelIds)]
      .map(id => discordInfo?.channels?.find(c => c.id === id))
      .filter(Boolean);
  }, [config?.channelsConfigJson, config?.loggingConfigJson, discordInfo?.channels]);

  // Select first channel by default
  useEffect(() => {
    if (!selectedChannel && availableChannels.length > 0) {
      setSelectedChannel(availableChannels[0].id);
    }
  }, [availableChannels, selectedChannel]);

  const handleTogglePermission = useCallback(async (permId, targetState) => {
    if (!selectedRole || !selectedChannel) return;

    const updatePayload = {
      [permId]: targetState === 'inherit' ? null : (targetState === 'allow')
    };

    setLoading(true);
    const res = await sendProxyAction('update_channel_permission', {
      channelId: selectedChannel,
      roleId: selectedRole,
      permissions: updatePayload
    });
    
    if (res && res.success && typeof fetchDiscordInfo === 'function') {
      await fetchDiscordInfo();
    }
    setLoading(false);
  }, [selectedRole, selectedChannel, sendProxyAction, fetchDiscordInfo]);

  const currentChannelData = useMemo(() => {
    return availableChannels.find(c => c.id === selectedChannel);
  }, [availableChannels, selectedChannel]);

  const getPermissionState = useCallback((bit) => {
    if (!currentChannelData || !currentChannelData.overwrites || !selectedRole) return 'inherit';
    const ow = currentChannelData.overwrites[selectedRole];
    if (!ow) return 'inherit';
    
    try {
      const allowMask = BigInt(ow.allow);
      const denyMask = BigInt(ow.deny);
      
      if ((allowMask & bit) === bit) return 'allow';
      if ((denyMask & bit) === bit) return 'deny';
    } catch {}
    return 'inherit';
  }, [currentChannelData, selectedRole]);

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2">
        <div>
          <h3 className="text-xl font-semibold text-slate-800 dark:text-white flex items-center">
            <Shield className="w-5 h-5 mr-2 text-blue-500" />
            {mode === 'roles'
              ? t('clan_perms_roles_title', 'Права ролей')
              : t('clan_auto_21', 'Настройка прав доступа')}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            {mode === 'roles'
              ? t('clan_perms_roles_desc', 'Глобальные права ролей на сервере Discord. Изменения применяются моментально.')
              : t('clan_perms_desc', 'Точная настройка прав ролей в каналах Discord. Изменения применяются моментально.')}
          </p>
        </div>

        {!hideModeSwitcher && (
          <div className="inline-flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setMode('channels')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'channels'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Hash className="w-3.5 h-3.5" />
              <span>{t('clan_perms_mode_channels', 'Права на каналы')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('roles')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'roles'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{t('clan_perms_mode_roles', 'Права ролей')}</span>
            </button>
          </div>
        )}
      </div>

      {mode === 'roles' ? (
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left Column: Role List */}
          <div className="w-full lg:w-1/3 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  <span>{t('clan_perms_select_role', 'Выберите роль')} ({displayedRoleEditorRoles.length})</span>
                  {reorderingRoles && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />}
                </h4>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAllRoles}
                    onChange={e => setShowAllRoles(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>{t('clan_perms_all_roles', 'Все роли')}</span>
                </label>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-3">
                {t('clan_roles_drag_hint', 'Перетаскивайте роли для смены высоты в Discord')}
              </p>

              <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-1 custom-scrollbar">
                {lockedEditorRoles.length > 0 && (
                  <div className="space-y-1 pb-2 mb-2 border-b border-slate-200/70 dark:border-slate-800">
                    <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>{t('clan_role_hier_locked_title', 'Выше роли бота')}</span>
                    </div>
                    {lockedEditorRoles.map(r => {
                      let isAdmin = false;
                      try {
                        isAdmin = (BigInt(r.permissions || '0') & ADMIN_BIT) !== 0n;
                      } catch {}
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRole(r.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                            selectedRole === r.id
                              ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: formatRoleColor(r.color) }}
                            />
                            <span className="truncate">{r.name}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {isAdmin && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60">
                                {t('clan_perms_admin_badge', 'Админ')}
                              </span>
                            )}
                            <span
                              title={t('clan_perms_role_uneditable_tooltip', 'Роль бота ниже этой роли в иерархии Discord — редактирование недоступно')}
                              className="text-amber-500 dark:text-amber-400"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {editableEditorRoles.length > 0 && (
                  <DragDropContext onDragEnd={handleRoleListDragEnd}>
                    <Droppable droppableId="role-perms-hierarchy">
                      {(provided) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className="space-y-1.5"
                        >
                          {editableEditorRoles.map((r, idx) => {
                            let isAdmin = false;
                            try {
                              isAdmin = (BigInt(r.permissions || '0') & ADMIN_BIT) !== 0n;
                            } catch {}
                            const dragDisabled = isReadOnly || reorderingRoles;

                            return (
                              <Draggable
                                key={r.id}
                                draggableId={String(r.id)}
                                index={idx}
                                isDragDisabled={dragDisabled}
                              >
                                {(dragProvided, snapshot) => (
                                  <div
                                    ref={dragProvided.innerRef}
                                    {...dragProvided.draggableProps}
                                    style={dragProvided.draggableProps.style}
                                    onClick={() => setSelectedRole(r.id)}
                                    className={`w-full px-2.5 py-2 rounded-xl text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer border ${
                                      snapshot.isDragging
                                        ? 'bg-blue-50 dark:bg-slate-800 border-blue-500 shadow-lg z-50 text-blue-700 dark:text-blue-300 font-medium'
                                        : selectedRole === r.id
                                          ? 'bg-blue-50 dark:bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-400 font-medium'
                                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span
                                        {...dragProvided.dragHandleProps}
                                        onClick={(e) => e.stopPropagation()}
                                        className={`p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 ${
                                          dragDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                                        }`}
                                        title={t('clan_roles_drag_handle_tip', 'Потяните, чтобы изменить высоту роли')}
                                      >
                                        <GripVertical className="w-3.5 h-3.5" />
                                      </span>
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                                        style={{ backgroundColor: formatRoleColor(r.color) }}
                                      />
                                      <span className="truncate">{r.name}</span>
                                    </span>

                                    <span className="flex items-center gap-1.5 shrink-0">
                                      {isAdmin && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60">
                                          {t('clan_perms_admin_badge', 'Админ')}
                                        </span>
                                      )}
                                      <span className="text-[10px] font-mono text-slate-400">
                                        #{r.position}
                                      </span>
                                    </span>
                                  </div>
                                )}
                              </Draggable>
                            );
                          })}
                          {provided.placeholder}
                        </div>
                      )}
                    </Droppable>
                  </DragDropContext>
                )}

                {displayedRoleEditorRoles.length === 0 && (
                  <div className="text-sm text-slate-500 text-center py-6">
                    {showAllRoles
                      ? t('clan_perms_no_server_roles', 'Роли сервера не найдены.')
                      : t('clan_perms_no_roles', 'Роли не настроены. Сначала выберите роли во вкладке "Роли" или включите «Все роли».')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Discord-style Role Permissions Editor */}
          <div className="w-full lg:w-2/3">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 relative">
              {loading && (
                <div className="absolute inset-0 bg-white/70 dark:bg-slate-900/70 rounded-2xl z-10 flex items-center justify-center">
                  <div className="flex items-center gap-2.5 px-4 py-2 bg-white dark:bg-slate-800 rounded-xl shadow-md border border-slate-200 dark:border-slate-700">
                    <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('clan_perms_saving', 'Сохранение...')}</span>
                  </div>
                </div>
              )}

              {!selectedRoleObj ? (
                <div className="text-center py-16 text-slate-500">
                  <Shield className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  {t('clan_perms_select_role_left', 'Выберите роль слева для настройки прав')}
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Header: Role info + Search + Reset */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: formatRoleColor(selectedRoleObj.color) }}
                      />
                      <h4 className="text-lg font-semibold text-slate-800 dark:text-white truncate">
                        {selectedRoleObj.name}
                      </h4>
                      {(selectedRoleBitfield & ADMIN_BIT) !== 0n && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60 shrink-0">
                          {t('clan_perms_admin_badge', 'Админ')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      <div className="relative flex-1 sm:w-56">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={permSearch}
                          onChange={e => setPermSearch(e.target.value)}
                          placeholder={t('clan_perms_search_ph', 'Поиск прав...')}
                          className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleResetRolePermissions}
                        disabled={loading || selectedRoleObj.editable === false || selectedRoleBitfield === 0n}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                        title={t('clan_perms_reset_tooltip', 'Снять все права с этой роли')}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('clan_perms_reset_btn', 'Сбросить права')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Uneditable role warning banner */}
                  {selectedRoleObj.editable === false && (
                    <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs leading-relaxed">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">{t('clan_perms_uneditable_title', 'Редактирование недоступно.')}</span>{' '}
                        {t('clan_perms_uneditable_desc', 'Роль бота должна находиться выше роли «{{role}}» в настройках ролей Discord, чтобы изменять её права.', { role: selectedRoleObj.name })}
                      </div>
                    </div>
                  )}

                  {/* Error banner */}
                  {roleError && (
                    <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <span>{roleError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRoleError(null)}
                        className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Categorized Permissions */}
                  {filteredRoleCategories.length === 0 ? (
                    <div className="text-center py-10 text-sm text-slate-500">
                      {t('clan_perms_search_empty', 'Права по запросу «{{query}}» не найдены.', { query: permSearch })}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {filteredRoleCategories.map(category => (
                        <div key={category.id} className="space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-4 pb-1.5 border-b border-slate-100 dark:border-slate-800/80">
                            {t(`clan_perms_cat_${category.id}`, category.title)}
                          </div>
                          <div className="divide-y divide-slate-100/80 dark:divide-slate-800/60">
                            {category.permissions.map(perm => (
                              <RolePermissionRow
                                key={perm.id}
                                perm={perm}
                                enabled={(selectedRoleBitfield & perm.bit) === perm.bit}
                                disabled={loading || selectedRoleObj.editable === false}
                                onToggle={handleToggleRolePermission}
                                t={t}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left Column: Selectors */}
          <div className="w-full lg:w-1/3 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-5">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">{t('clan_perms_step_role', '1. Выберите роль')}</h4>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                {availableRoles.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRole(r.id)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between cursor-pointer ${selectedRole === r.id ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'}`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : '#999' }}></div>
                      <span className="truncate">{r.name}</span>
                    </span>
                  </button>
                ))}
                {availableRoles.length === 0 && (
                  <div className="text-sm text-slate-500 text-center py-4">{t('clan_perms_no_roles', 'Роли не настроены. Сначала выберите роли во вкладке "Роли".')}</div>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-5">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">{t('clan_perms_step_channel', '2. Выберите канал')}</h4>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                {availableChannels.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedChannel(c.id)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between cursor-pointer ${selectedChannel === c.id ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'}`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="text-slate-400">#</span>
                      <span className="truncate">{c.name}</span>
                    </span>
                  </button>
                ))}
                {availableChannels.length === 0 && (
                  <div className="text-sm text-slate-500 text-center py-4">{t('clan_perms_no_channels', 'Каналы не настроены. Сначала привяжите их во вкладке "Каналы".')}</div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Permissions */}
          <div className="w-full lg:w-2/3">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 relative">
              {loading && (
                <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 rounded-2xl z-10 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                </div>
              )}
              
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h4 className="text-lg font-semibold text-slate-800 dark:text-white">{t('clan_perms_channel_perms', 'Права канала')}</h4>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {selectedRole && selectedChannel 
                      ? t('clan_perms_configuring_role_channel', 'Настройка прав для роли {{role}} в канале #{{channel}}', {
                          role: availableRoles.find(r => r.id === selectedRole)?.name,
                          channel: availableChannels.find(c => c.id === selectedChannel)?.name
                        })
                      : t('clan_perms_select_hint', 'Выберите роль и канал для настройки')}
                  </p>
                </div>
              </div>

              {(!selectedRole || !selectedChannel) ? (
                <div className="text-center py-12 text-slate-500">
                  <Lock className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  {t('clan_perms_select_both', 'Выберите роль и канал слева')}
                </div>
              ) : (
                <div className="space-y-1">
                  {PERMISSIONS_LIST.map((perm) => (
                    <PermissionRow
                      key={perm.id}
                      perm={perm}
                      state={getPermissionState(perm.bit)}
                      onToggle={handleTogglePermission}
                      t={t}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
