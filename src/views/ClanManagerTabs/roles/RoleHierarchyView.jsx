import React, { useContext, useMemo, useState, useEffect, useCallback } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import {
  GripVertical, Lock, ArrowUp, ArrowDown, RefreshCw, Shield,
  Check, AlertTriangle, Loader2, ArrowUpDown, Bot
} from 'lucide-react';
import { ClanManagerContext } from '../../ClanManagerContext';

const ADMIN_BIT = 1n << 3n;

export function formatRoleColor(color) {
  if (!color) return '#64748b';
  if (typeof color === 'number') {
    if (color === 0) return '#64748b';
    return `#${color.toString(16).padStart(6, '0')}`;
  }
  const s = String(color).trim();
  if (!s || s === '#000000' || s === '000000' || s === '0') return '#64748b';
  return s.startsWith('#') ? s : `#${s}`;
}

export default function RoleHierarchyView() {
  const {
    t,
    config,
    standardRoles,
    discordInfo,
    fetchDiscordInfo,
    sendProxyAction,
    handleMoveRolesUp,
    movingRoles,
    isReadOnly
  } = useContext(ClanManagerContext);

  const [optimisticOrder, setOptimisticOrder] = useState(null);
  const [reordering, setReordering] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }

  const roles = useMemo(() => discordInfo?.roles || [], [discordInfo?.roles]);

  // Map discordRoleId -> array of bound Industrial Hub clan role labels
  const boundLabelsByRoleId = useMemo(() => {
    const map = new Map();
    if (!config) return map;

    let roleNames = {};
    try {
      if (config.roleNamesJson) {
        roleNames = typeof config.roleNamesJson === 'string'
          ? JSON.parse(config.roleNamesJson)
          : config.roleNamesJson;
      }
    } catch {}

    const pushLabel = (rId, label) => {
      if (!rId || !label) return;
      if (!map.has(rId)) map.set(rId, []);
      const list = map.get(rId);
      if (!list.includes(label)) list.push(label);
    };

    for (const sr of (standardRoles || [])) {
      const rId = config[sr.dbKey];
      if (!rId) continue;
      const customName = roleNames[sr.key];
      const label = (customName && !customName.toLowerCase().includes('clan manager'))
        ? customName
        : (sr.defaultName || sr.label || sr.key);
      pushLabel(rId, label);
    }

    if (config.customRolesJson) {
      try {
        const custom = typeof config.customRolesJson === 'string'
          ? JSON.parse(config.customRolesJson)
          : config.customRolesJson;
        if (Array.isArray(custom)) {
          for (const cr of custom) {
            if (cr?.roleId && cr?.name) pushLabel(cr.roleId, cr.name);
          }
        }
      } catch {}
    }

    return map;
  }, [config, standardRoles]);

  const sortedAllRoles = useMemo(() => {
    return [...roles].sort((a, b) => (b.position - a.position) || String(a.id).localeCompare(String(b.id)));
  }, [roles]);

  const lockedRoles = useMemo(() => {
    return sortedAllRoles.filter(r => r.editable === false);
  }, [sortedAllRoles]);

  const baseEditableRoles = useMemo(() => {
    return sortedAllRoles.filter(r => r.editable !== false);
  }, [sortedAllRoles]);

  // Clear optimistic order when fresh roles arrive from Discord
  useEffect(() => {
    if (!reordering && optimisticOrder) {
      setOptimisticOrder(null);
    }
  }, [roles, reordering, optimisticOrder]);

  const editableRoles = useMemo(() => {
    if (!optimisticOrder || optimisticOrder.length === 0) return baseEditableRoles;
    const byId = new Map(baseEditableRoles.map(r => [r.id, r]));
    const ordered = [];
    const seen = new Set();
    for (const id of optimisticOrder) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        seen.add(id);
      }
    }
    for (const r of baseEditableRoles) {
      if (!seen.has(r.id)) ordered.push(r);
    }
    return ordered;
  }, [baseEditableRoles, optimisticOrder]);

  const commitOrder = useCallback(async (nextIds) => {
    if (isReadOnly || reordering || !Array.isArray(nextIds) || nextIds.length < 2) return;
    setOptimisticOrder(nextIds);
    setReordering(true);
    setFeedback(null);
    try {
      const res = await sendProxyAction('reorder_roles', { orderedRoleIds: nextIds });
      if (res?.success) {
        setFeedback({
          type: 'success',
          text: t('clan_role_hier_saved', 'Очередность ролей в Discord обновлена.')
        });
        if (typeof fetchDiscordInfo === 'function') {
          await fetchDiscordInfo();
        }
        setOptimisticOrder(null);
      } else {
        setOptimisticOrder(null);
        setFeedback({
          type: 'error',
          text: res?.error || t('clan_role_hier_err', 'Не удалось изменить порядок ролей в Discord.')
        });
      }
    } catch (err) {
      setOptimisticOrder(null);
      setFeedback({
        type: 'error',
        text: err?.message || t('clan_role_hier_err', 'Ошибка при обновлении порядка ролей.')
      });
    } finally {
      setReordering(false);
    }
  }, [isReadOnly, reordering, sendProxyAction, fetchDiscordInfo, t]);

  const handleDragEnd = useCallback((result) => {
    if (!result.destination) return;
    const fromIdx = result.source.index;
    const toIdx = result.destination.index;
    if (fromIdx === toIdx) return;

    const next = Array.from(editableRoles);
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitOrder(next.map(r => r.id));
  }, [editableRoles, commitOrder]);

  const handleNudge = useCallback((index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= editableRoles.length) return;
    const next = Array.from(editableRoles);
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    commitOrder(next.map(r => r.id));
  }, [editableRoles, commitOrder]);

  const handleRefresh = useCallback(async () => {
    if (refreshing || typeof fetchDiscordInfo !== 'function') return;
    setRefreshing(true);
    setFeedback(null);
    try {
      await fetchDiscordInfo();
    } finally {
      setTimeout(() => setRefreshing(false), 450);
    }
  }, [refreshing, fetchDiscordInfo]);

  const botRoleLabel = discordInfo?.botHighestRoleName
    ? `${discordInfo.botHighestRoleName}${discordInfo.botHighestRolePosition !== null && discordInfo.botHighestRolePosition !== undefined ? ` (pos ${discordInfo.botHighestRolePosition})` : ''}`
    : null;

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ArrowUpDown className="w-5 h-5 text-blue-500" />
            <span>{t('clan_role_hier_title', 'Иерархия и высота ролей Discord')}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            {t('clan_role_hier_desc', 'Перетаскивайте роли мышкой или двигайте стрелками ▲ / ▼. Чем выше роль в списке, тем выше её приоритет в Discord (цвет ника, отображение и права управления).')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || reordering}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{t('common_refresh', 'Обновить')}</span>
          </button>

          <button
            type="button"
            onClick={handleMoveRolesUp}
            disabled={movingRoles || reordering || isReadOnly}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white transition-colors cursor-pointer disabled:opacity-50"
            title={t('clan_auto_97', 'Переместить созданные и клановые роли вверх в иерархии Discord (под роль бота)')}
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>{movingRoles ? t('clan_auto_v2_1024', 'Перемещение...') : t('clan_auto_v2_1025', 'Переместить роли вверх')}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
          feedback.type === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
            : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
        }`}>
          {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Status Indicator */}
      {reordering && (
        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>{t('clan_role_hier_saving', 'Сохраняем новую высоту ролей в Discord...')}</span>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 space-y-4">
        {/* Locked roles above bot */}
        {lockedRoles.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>{t('clan_role_hier_locked_title', 'Выше роли бота')} ({lockedRoles.length})</span>
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {t('clan_role_hier_locked_hint', 'Поднимите роль бота в настройках Discord, чтобы двигать эти роли')}
              </span>
            </div>

            <div className="space-y-1.5">
              {lockedRoles.map((r) => {
                let isAdmin = false;
                try { isAdmin = (BigInt(r.permissions || '0') & ADMIN_BIT) !== 0n; } catch {}
                const dotColor = formatRoleColor(r.color);
                const boundLabels = boundLabelsByRoleId.get(r.id) || [];

                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 opacity-80"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
                        {r.name}
                      </span>
                      {boundLabels.map((lbl) => (
                        <span
                          key={lbl}
                          className="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0"
                        >
                          {lbl}
                        </span>
                      ))}
                      {isAdmin && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60 shrink-0">
                          {t('clan_perms_admin_badge', 'Админ')}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      pos {r.position}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Bot Boundary Line */}
        <div className="flex items-center gap-2 py-1">
          <div className="h-px flex-1 bg-blue-500/30" />
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25 shrink-0">
            <Bot className="w-3.5 h-3.5" />
            <span>
              {botRoleLabel
                ? t('clan_role_hier_bot_line_named', 'Граница бота: {{name}}', { name: botRoleLabel })
                : t('clan_role_hier_bot_line', 'Роли ниже управляемы ботом')}
            </span>
          </span>
          <div className="h-px flex-1 bg-blue-500/30" />
        </div>

        {/* Editable Draggable Roles */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-500" />
              <span>{t('clan_role_hier_editable_title', 'Управляемые роли')} ({editableRoles.length})</span>
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {t('clan_roles_drag_hint', 'Перетаскивайте роли для смены высоты в Discord')}
            </span>
          </div>

          {editableRoles.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
              {t('clan_role_hier_empty', 'Нет управляемых ролей ниже позиции бота.')}
            </div>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="role-hierarchy-main">
                {(provided) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className="space-y-2"
                  >
                    {editableRoles.map((r, idx) => {
                      let isAdmin = false;
                      try { isAdmin = (BigInt(r.permissions || '0') & ADMIN_BIT) !== 0n; } catch {}
                      const dotColor = formatRoleColor(r.color);
                      const boundLabels = boundLabelsByRoleId.get(r.id) || [];
                      const dragDisabled = isReadOnly || reordering;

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
                              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-[border-color,background-color,box-shadow] ${
                                snapshot.isDragging
                                  ? 'bg-blue-50 dark:bg-slate-800 border-blue-500 shadow-lg z-50'
                                  : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 hover:border-blue-400/50 dark:hover:border-blue-500/40'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  {...dragProvided.dragHandleProps}
                                  className={`p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 ${
                                    dragDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                                  }`}
                                  title={t('clan_roles_drag_handle_tip', 'Потяните, чтобы изменить высоту роли')}
                                >
                                  <GripVertical className="w-4 h-4" />
                                </div>

                                <span className="w-7 text-[11px] font-mono font-bold text-slate-400 text-center shrink-0">
                                  #{idx + 1}
                                </span>

                                <span
                                  className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                                  style={{ backgroundColor: dotColor }}
                                />

                                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  {r.name}
                                </span>

                                {boundLabels.map((lbl) => (
                                  <span
                                    key={lbl}
                                    className="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0"
                                  >
                                    {lbl}
                                  </span>
                                ))}

                                {isAdmin && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/60 shrink-0">
                                    {t('clan_perms_admin_badge', 'Админ')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="hidden md:inline text-[11px] font-mono text-slate-400 mr-1.5">
                                  pos {r.position}
                                </span>
                                <button
                                  type="button"
                                  disabled={dragDisabled || idx === 0}
                                  onClick={() => handleNudge(idx, -1)}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-400 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  title={t('clan_role_hier_move_up', 'Поднять на 1 позицию')}
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={dragDisabled || idx === editableRoles.length - 1}
                                  onClick={() => handleNudge(idx, 1)}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-400 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  title={t('clan_role_hier_move_down', 'Опустить на 1 позицию')}
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
        </div>
      </div>
    </div>
  );
}
