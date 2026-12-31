import { useMemo, useCallback } from 'react';
import { getCachedClanSecret } from '../../../services/clanSecret';
import { showConfirm } from '../../../components/ConfirmModal';
import { getStandardRoles } from '../utils/clanConfigUtils';

export function useClanRolesActions({
  t,
  ws,
  wsStatus,
  config,
  setConfig,
  discordInfo,
  creatingRoleKey,
  setCreatingRoleKey,
  createRoleTimeoutRef,
  setMovingRoles,
  setSaveStatus,
  isDevAdminActive,
  activeDevGuildIdRef,
  autoSaveConfig,
  queueAutoSave,
  fetchDiscordInfo,
  addLog
}) {
  const standardRoles = useMemo(() => getStandardRoles(t), [t]);

  const handleRoleNameChange = useCallback((key, val, isCustom, customId) => {
    if (!config) return;
    if (isCustom) {
      let customRoles = [];
      try {
        if (config.customRolesJson) customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      const idx = customRoles.findIndex(r => r.id === customId);
      if (idx !== -1) {
        customRoles[idx].name = val;
        setConfig({ ...config, customRolesJson: JSON.stringify(customRoles) });
      }
    } else {
      let roleNames = {};
      try {
        if (config.roleNamesJson) roleNames = typeof config.roleNamesJson === 'string' ? JSON.parse(config.roleNamesJson) : config.roleNamesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      roleNames[key] = val;
      setConfig({ ...config, roleNamesJson: JSON.stringify(roleNames) });
    }
  }, [config, setConfig]);

  const handleRoleNameBlur = useCallback((key, dbKey, currentName, isCustom, customId) => {
    if (!config) return;
    const trimmed = (currentName || '').trim();

    const updatedConfig = { ...config };
    let roleId = null;

    if (isCustom) {
      let customRoles = [];
      try {
        if (config.customRolesJson) customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      const idx = customRoles.findIndex(r => r.id === customId);
      if (idx !== -1) {
        customRoles[idx].name = currentName;
        updatedConfig.customRolesJson = JSON.stringify(customRoles);
        roleId = customRoles[idx].roleId;
      }
    } else {
      let roleNames = {};
      try {
        if (config.roleNamesJson) roleNames = typeof config.roleNamesJson === 'string' ? JSON.parse(config.roleNamesJson) : config.roleNamesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      roleNames[key] = currentName;
      updatedConfig.roleNamesJson = JSON.stringify(roleNames);
      roleId = updatedConfig[dbKey];
    }

    autoSaveConfig(updatedConfig);

    if (roleId && trimmed.length > 0) {
      const discordRole = discordInfo?.roles?.find(r => r.id === roleId);
      if (discordRole && discordRole.name === trimmed) {
        return;
      }

      addLog(`${t('log_role_sync_name', 'Синхронизация названия роли в Discord: ')}${trimmed}...`);
      ws.send(JSON.stringify({
        type: 'clan',
        action: 'proxy',
        reqId: 'rename_discord_role',
        payload: {
          action: 'rename_discord_role',
          roleId,
          newName: trimmed
        }
      }));
    }
  }, [config, autoSaveConfig, discordInfo?.roles, addLog, t, ws]);

  const handleSelectDiscordRole = useCallback((key, dbKey, selectedRoleId, isCustom, customId) => {
    if (!config) return;
    const foundDiscordRole = discordInfo?.roles?.find(r => r.id === selectedRoleId);
    const newDiscordName = foundDiscordRole?.name;

    if (isCustom) {
      let customRoles = [];
      try {
        if (config.customRolesJson) customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      const idx = customRoles.findIndex(r => r.id === customId);
      if (idx !== -1) {
        customRoles[idx].roleId = selectedRoleId;
        if (newDiscordName) {
          customRoles[idx].name = newDiscordName;
        }
        autoSaveConfig({
          ...config,
          customRolesJson: JSON.stringify(customRoles)
        });
      }
    } else {
      let roleNames = {};
      try {
        if (config.roleNamesJson) roleNames = typeof config.roleNamesJson === 'string' ? JSON.parse(config.roleNamesJson) : config.roleNamesJson;
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      if (newDiscordName) {
        roleNames[key] = newDiscordName;
      }
      autoSaveConfig({
        ...config,
        [dbKey]: selectedRoleId,
        ...(newDiscordName ? { roleNamesJson: JSON.stringify(roleNames) } : {})
      });
    }
  }, [config, discordInfo?.roles, autoSaveConfig]);

  const handleCreateRoleInDiscord = useCallback((r, isCustom = false, nameOverride = '') => {
    if (!ws || wsStatus !== 'online' || creatingRoleKey) return;
    const roleIdentifier = isCustom ? r.id : r.key;
    setCreatingRoleKey(roleIdentifier);

    if (createRoleTimeoutRef.current) clearTimeout(createRoleTimeoutRef.current);
    createRoleTimeoutRef.current = setTimeout(() => {
      setCreatingRoleKey(null);
    }, 25000);

    let roleName = (nameOverride || '').trim();
    if (!roleName) {
      if (isCustom) {
        roleName = (r.name || '').trim() || t('role_new_default', 'Новая роль');
      } else {
        let roleNames = {};
        try {
          if (config?.roleNamesJson) {
            roleNames = typeof config.roleNamesJson === 'string' ? JSON.parse(config.roleNamesJson) : config.roleNamesJson;
          }
        } catch (e) {
          console.error('[Auto-caught Error]', e);
        }
        const fromConfig = roleNames[r.key];
        roleName = (fromConfig !== undefined && !fromConfig.toLowerCase().includes('clan manager') ? fromConfig : (r.defaultName || '')).trim() || t('role_new_default', 'Новая роль');
      }
    }

    const roleColors = {
      leaderRoleId: '#ef4444',
      deputyLeaderRoleId: '#f97316',
      callerRoleId: '#eab308',
      recruiterRoleId: '#8b5cf6',
      mainRosterRoleId: '#22c55e',
      trialRoleId: '#06b6d4',
      vipRoleId: '#a855f7',
      farmerRoleId: '#84cc16',
      plantFarmerRoleId: '#10b981',
      electricianRoleId: '#3b82f6',
      builderRoleId: '#6366f1',
      pilotRoleId: '#0ea5e9',
      sponsorRoleId: '#ec4899'
    };
    const roleColor = isCustom ? '#3b82f6' : (roleColors[r.dbKey] || '#3b82f6');

    addLog(`${t('log_role_create', 'Создание роли в Discord: ')}"${roleName}"...`);
    const clanSecret = getCachedClanSecret() || undefined;
    const reqId = `create_single_role_${roleIdentifier}_${Date.now()}`;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId,
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload: {
        action: 'create_single_role',
        name: roleName,
        color: roleColor,
        roleKey: isCustom ? null : r.dbKey,
        roleShortKey: isCustom ? null : r.key,
        isCustom,
        customRoleId: isCustom ? r.id : null
      }
    }));
  }, [ws, wsStatus, creatingRoleKey, setCreatingRoleKey, createRoleTimeoutRef, config?.roleNamesJson, t, addLog, isDevAdminActive, activeDevGuildIdRef]);

  const handleAddCustomRole = useCallback(() => {
    if (!config) return;
    let customRoles = [];
    try {
      if (config.customRolesJson) customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const newId = `custom_${Date.now()}`;
    customRoles.push({
      id: newId,
      key: newId,
      name: t('role_new_default', 'Новая роль'),
      roleId: ''
    });

    autoSaveConfig({
      ...config,
      customRolesJson: JSON.stringify(customRoles)
    });
  }, [config, t, autoSaveConfig]);

  const handleDeleteCustomRole = useCallback(async (customId) => {
    if (!config) return;
    const confirmed = await showConfirm({
      title: t('clan_roles_delete_title', 'Удаление роли'),
      message: t('clan_roles_delete_confirm', 'Удалить этот шаблон роли? Привязка к Discord роли будет снята.'),
      confirmText: t('confirm_btn', 'Удалить'),
      danger: true
    });
    if (!confirmed) return;

    let customRoles = [];
    try {
      if (config.customRolesJson) customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    autoSaveConfig({
      ...config,
      customRolesJson: JSON.stringify(customRoles.filter(r => r.id !== customId))
    });
  }, [config, t, autoSaveConfig]);

  const handleDeleteStandardRole = useCallback(async (roleKey, dbKey) => {
    if (!config) return;
    const confirmed = await showConfirm({
      title: t('clan_roles_delete_title', 'Удаление роли'),
      message: t('clan_role_delete_std_confirm', 'Удалить эту стандартную роль из конфигурации? Привязка к Discord роли будет снята.'),
      confirmText: t('confirm_btn', 'Удалить'),
      danger: true
    });
    if (!confirmed) return;

    let deletedRoles = [];
    try {
      if (config.deletedRolesJson) {
        deletedRoles = typeof config.deletedRolesJson === 'string' ? JSON.parse(config.deletedRolesJson) : config.deletedRolesJson;
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    if (!deletedRoles.includes(roleKey)) {
      deletedRoles.push(roleKey);
    }

    autoSaveConfig({
      ...config,
      deletedRolesJson: JSON.stringify(deletedRoles),
      [dbKey]: ''
    });
  }, [config, t, autoSaveConfig]);

  const handleRestoreStandardRoles = useCallback(() => {
    if (!config) return;
    autoSaveConfig({
      ...config,
      deletedRolesJson: '[]'
    });
  }, [config, autoSaveConfig]);

  const handleSyncDiscordRoles = useCallback(() => {
    if (!config || !discordInfo?.roles) {
      if (ws && wsStatus === 'online') fetchDiscordInfo();
      return;
    }

    const standardRoleKeys = [
      'leaderRoleId', 'deputyLeaderRoleId', 'callerRoleId', 'recruiterRoleId',
      'mainRosterRoleId', 'trialRoleId', 'farmerRoleId', 'plantFarmerRoleId',
      'electricianRoleId', 'builderRoleId', 'pilotRoleId', 'sponsorRoleId', 'vipRoleId'
    ];
    const boundStandardIds = new Set(standardRoleKeys.map(k => config[k]).filter(Boolean));

    let customRoles = [];
    try {
      if (config.customRolesJson) {
        customRoles = typeof config.customRolesJson === 'string' ? JSON.parse(config.customRolesJson) : config.customRolesJson;
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }
    if (!Array.isArray(customRoles)) customRoles = [];

    const customRoleByRoleId = new Map();
    customRoles.forEach((cr, index) => {
      if (cr.roleId) customRoleByRoleId.set(cr.roleId, index);
    });

    let newRolesCount = 0;
    let updatedCount = 0;

    for (const dRole of discordInfo.roles) {
      if (boundStandardIds.has(dRole.id)) continue;

      if (customRoleByRoleId.has(dRole.id)) {
        const idx = customRoleByRoleId.get(dRole.id);
        if (customRoles[idx].name !== dRole.name) {
          customRoles[idx].name = dRole.name;
          updatedCount++;
        }
        if (dRole.color && customRoles[idx].color !== dRole.color) {
          customRoles[idx].color = dRole.color;
        }
      } else {
        const matchByNameIdx = customRoles.findIndex(cr => !cr.roleId && cr.name?.toLowerCase().trim() === dRole.name.toLowerCase().trim());
        if (matchByNameIdx !== -1) {
          customRoles[matchByNameIdx].roleId = dRole.id;
          customRoles[matchByNameIdx].name = dRole.name;
          if (dRole.color) customRoles[matchByNameIdx].color = dRole.color;
          customRoleByRoleId.set(dRole.id, matchByNameIdx);
          updatedCount++;
        } else {
          const newId = `custom_${dRole.id}`;
          customRoles.push({
            id: newId,
            key: newId,
            name: dRole.name,
            roleId: dRole.id,
            color: dRole.color || '#3b82f6'
          });
          customRoleByRoleId.set(dRole.id, customRoles.length - 1);
          newRolesCount++;
        }
      }
    }

    autoSaveConfig({
      ...config,
      customRolesJson: JSON.stringify(customRoles)
    }, true);

    if (newRolesCount > 0 || updatedCount > 0) {
      addLog(`${t('log_roles_synced', 'Синхронизировано ролей с Discord: +')}${newRolesCount} ${t('log_roles_synced_new', 'новых, ')}${updatedCount} ${t('log_roles_synced_updated', 'обновлено')}`);
    } else {
      addLog(t('log_roles_all_synced', 'Все роли из Discord уже синхронизированы в кастомные роли'));
    }
  }, [config, discordInfo?.roles, ws, wsStatus, fetchDiscordInfo, autoSaveConfig, addLog, t]);

  const handleMoveRolesUp = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setMovingRoles(true);
    addLog(t('log_roles_move_up', 'Перемещение созданных и клановых ролей вверх в Discord...'));
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'move_roles_up',
      payload: { action: 'move_roles_up' }
    }));
  }, [ws, wsStatus, setMovingRoles, addLog, t]);

  const syncPermissions = useCallback(() => {
    if (!config) return;
    setSaveStatus('saving');
    let channelsConfig = {};
    try {
      if (config.channelsConfigJson) channelsConfig = JSON.parse(config.channelsConfigJson);
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const permissions = { ...(channelsConfig.permissions || {}) };

    let defaultLogChannelId = null;
    try {
      const l = typeof config.loggingConfigJson === 'string' ? JSON.parse(config.loggingConfigJson) : config.loggingConfigJson;
      defaultLogChannelId = l?.defaultChannelId || null;
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const getChannelId = (cKey) => channelsConfig[cKey] || (cKey === 'logs' ? defaultLogChannelId : null);

    const defaultRoleChannelKeys = {
      leader: ['ticketsCategory', 'applications', 'logs', 'leaderboard', 'news', 'votes', 'ads', 'roster'],
      deputy: ['ticketsCategory', 'applications', 'logs', 'leaderboard', 'news', 'votes', 'ads', 'roster'],
      caller: ['news', 'votes'],
      recruiter: ['ticketsCategory', 'applications']
    };

    const roleMap = {
      leader: config.leaderRoleId,
      deputy: config.deputyLeaderRoleId,
      caller: config.callerRoleId,
      recruiter: config.recruiterRoleId
    };

    for (const [rKey, rId] of Object.entries(roleMap)) {
      if (rId && permissions[rId] === undefined) {
        const defKeys = defaultRoleChannelKeys[rKey] || [];
        permissions[rId] = defKeys.map(getChannelId).filter(Boolean);
      }
    }

    channelsConfig.permissions = permissions;
    queueAutoSave({ ...config, channelsConfigJson: JSON.stringify(channelsConfig) }, true);

    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'sync_permissions',
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload: {
        action: 'sync_permissions',
        permissions
      }
    }));
    addLog(t('log_sync_perms', 'Синхронизация прав доступа с Discord...'));
  }, [config, setSaveStatus, queueAutoSave, ws, isDevAdminActive, activeDevGuildIdRef, addLog, t]);

  return {
    standardRoles,
    handleRoleNameChange,
    handleRoleNameBlur,
    handleSelectDiscordRole,
    handleCreateRoleInDiscord,
    handleAddCustomRole,
    handleDeleteCustomRole,
    handleDeleteStandardRole,
    handleRestoreStandardRoles,
    handleSyncDiscordRoles,
    handleMoveRolesUp,
    syncPermissions
  };
}
