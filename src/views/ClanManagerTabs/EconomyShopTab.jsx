import React, { useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { ClanManagerContext } from '../ClanManagerContext';
import {
  Coins, Trophy, ShoppingBag, Inbox, Save, Plus, Trash2, Check, X,
  RefreshCw, Upload, Copy, AlertCircle, Loader2, Sliders, ShieldCheck
} from 'lucide-react';
import { ToggleSwitch } from '../clanManager/components/ToggleSwitch';
import { uploadBanner } from '../../services/uploadService';
import { showConfirm } from '../../components/ConfirmModal';

function formatScrap(tenths) {
  const n = Number(tenths) || 0;
  const whole = Math.floor(Math.abs(n) / 10);
  const frac = Math.abs(n) % 10;
  const sign = n < 0 ? '-' : '';
  return frac === 0 ? `${sign}${whole.toLocaleString('ru-RU')}` : `${sign}${whole.toLocaleString('ru-RU')}.${frac}`;
}

function formatVoice(sec) {
  const h = Math.floor((sec || 0) / 3600);
  const m = Math.floor(((sec || 0) % 3600) / 60);
  return `${h} ч ${m} м`;
}

const SHOP_TEMPLATES = [
  { title: 'Скин на гаражную дверь ($1)', category: 'SKIN', priceScrap: 400, description: 'Любой скин до $1 в Steam по выбору игрока' },
  { title: 'Скин на выбор ($3)', category: 'SKIN', priceScrap: 1200, description: 'Скин до $3 от спонсора сервера' },
  { title: 'Rust DLC (стандарт)', category: 'DLC', priceScrap: 3000, description: 'Официальное DLC Rust в подарок в Steam' },
  { title: 'Rust DLC (премиум)', category: 'DLC', priceScrap: 5000, description: 'Любое DLC Rust на выбор игрока' }
];

export default function EconomyShopTab() {
  const { guildId, discordInfo, sendProxyAction, t } = useContext(ClanManagerContext);
  const [subTab, setSubTab] = useState('settings'); // settings | leaderboard | shop | redemptions
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [ecoCfg, setEcoCfg] = useState(null);
  const [lbCategory, setLbCategory] = useState('scrap');
  const [leaderboard, setLeaderboard] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [shopItems, setShopItems] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [redemptionFilter, setRedemptionFilter] = useState('PENDING');
  const [rejectReasonMap, setRejectReasonMap] = useState({});

  // Manual scrap adjust
  const [adjustUserId, setAdjustUserId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('10');
  const [adjustNote, setAdjustNote] = useState('');

  // New/Edit shop item form
  const [itemForm, setItemForm] = useState({
    id: null,
    title: '',
    category: 'SKIN',
    priceScrap: 400,
    description: '',
    stock: '',
    maxPerUser: '',
    imageUrl: '',
    steamUrl: '',
    enabled: true
  });
  const [uploadingImg, setUploadingImg] = useState(false);
  const imgInputRef = useRef(null);

  const textChannels = useMemo(() => (discordInfo?.channels || []).filter(c => c.type === 0 || c.type === 5), [discordInfo?.channels]);
  const allChannels = useMemo(() => discordInfo?.channels || [], [discordInfo?.channels]);
  const roles = useMemo(() => (discordInfo?.roles || []).filter(r => r.name !== '@everyone' && !r.managed), [discordInfo?.roles]);

  const showNotice = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(prev => (prev?.text === text ? null : prev)), 4500);
  };

  const loadOverview = useCallback(async (category = lbCategory) => {
    setLoading(true);
    try {
      const res = await sendProxyAction('get_economy_overview', { category, page: 1 });
      if (res?.success) {
        if (res.economyConfig) setEcoCfg(res.economyConfig);
        if (res.leaderboard) setLeaderboard(res.leaderboard);
        if (Array.isArray(res.shopItems)) setShopItems(res.shopItems);
        if (Array.isArray(res.redemptions)) setRedemptions(res.redemptions);
      }
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction, lbCategory]);

  useEffect(() => {
    loadOverview(lbCategory);
  }, [loadOverview, lbCategory]);

  const handleSaveEcoConfig = async () => {
    if (!ecoCfg) return;
    setSaving(true);
    try {
      const res = await sendProxyAction('update_economy_config', { economyConfig: ecoCfg });
      if (res?.success) {
        setEcoCfg(res.economyConfig);
        showNotice('success', t('clan_eco_saved', 'Настройки уровней, скрапа и магазина сохранены'));
      } else {
        showNotice('error', res?.error || 'Ошибка сохранения');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustScrap = async (e) => {
    e.preventDefault();
    const res = await sendProxyAction('adjust_user_scrap', {
      userId: adjustUserId.trim(),
      deltaScrap: Number(adjustAmount),
      note: adjustNote.trim()
    });
    if (res?.success) {
      showNotice('success', t('clan_eco_adjusted', 'Баланс скрапа обновлён'));
      setAdjustNote('');
      loadOverview(lbCategory);
    } else {
      showNotice('error', res?.error || 'Ошибка корректировки');
    }
  };

  const handleUploadItemImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const res = await uploadBanner(file, `shop_${itemForm.id || Date.now().toString(36)}`, guildId);
      if (res?.success && res.url) {
        setItemForm(prev => ({ ...prev, imageUrl: res.url }));
      } else {
        showNotice('error', res?.error || 'Ошибка загрузки изображения');
      }
    } finally {
      setUploadingImg(false);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleSaveShopItem = async (e) => {
    e.preventDefault();
    const action = itemForm.id ? 'update_shop_item' : 'create_shop_item';
    const res = await sendProxyAction(action, {
      itemId: itemForm.id,
      item: {
        ...itemForm,
        priceScrap: Number(itemForm.priceScrap),
        stock: itemForm.stock === '' ? null : Number(itemForm.stock),
        maxPerUser: itemForm.maxPerUser === '' ? null : Number(itemForm.maxPerUser)
      }
    });
    if (res?.success) {
      showNotice('success', itemForm.id ? t('clan_shop_updated', 'Позиция обновлена') : t('clan_shop_added', 'Позиция добавлена в магазин'));
      setItemForm({ id: null, title: '', category: 'SKIN', priceScrap: 400, description: '', stock: '', maxPerUser: '', imageUrl: '', steamUrl: '', enabled: true });
      loadOverview(lbCategory);
    } else {
      showNotice('error', res?.error || 'Ошибка сохранения позиции');
    }
  };

  const handleDeleteShopItem = async (item) => {
    const ok = await showConfirm({
      title: 'Удалить позицию из магазина?',
      message: `Удалить «${item.title}» (${formatScrap(item.priceTenths)} скрапа)? Существующие заявки сохранятся.`,
      confirmText: 'Удалить',
      danger: true
    });
    if (!ok) return;
    const res = await sendProxyAction('delete_shop_item', { itemId: item.id });
    if (res?.success) {
      setShopItems(prev => prev.filter(i => i.id !== item.id));
      showNotice('success', 'Позиция удалена');
    } else {
      showNotice('error', res?.error || 'Ошибка удаления');
    }
  };

  const handleResolveRedemption = async (redemption, decision) => {
    const note = rejectReasonMap[redemption.id] || '';
    const res = await sendProxyAction('resolve_shop_redemption', {
      redemptionId: redemption.id,
      decision,
      reviewNote: note
    });
    if (res?.success) {
      showNotice('success', decision === 'FULFILLED' ? `Заявка #${redemption.id} отмечена как выданная` : `Заявка #${redemption.id} отклонена, скрап возвращён`);
      loadOverview(lbCategory);
    } else {
      showNotice('error', res?.error || 'Ошибка обработки заявки');
    }
  };

  const pendingCount = useMemo(() => redemptions.filter(r => r.status === 'PENDING').length, [redemptions]);
  const filteredRedemptions = useMemo(() => {
    if (redemptionFilter === 'ALL') return redemptions;
    return redemptions.filter(r => r.status === redemptionFilter);
  }, [redemptions, redemptionFilter]);

  const addLevelReward = () => {
    setEcoCfg(prev => ({
      ...prev,
      levelRewards: [...(prev.levelRewards || []), { level: 5, roleId: '', bonusScrap: 5 }]
    }));
  };

  const updateLevelReward = (idx, field, val) => {
    setEcoCfg(prev => {
      const next = [...(prev.levelRewards || [])];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, levelRewards: next };
    });
  };

  const removeLevelReward = (idx) => {
    setEcoCfg(prev => ({
      ...prev,
      levelRewards: (prev.levelRewards || []).filter((_, i) => i !== idx)
    }));
  };

  const toggleIdInEcoList = (field, id) => {
    setEcoCfg(prev => {
      const s = new Set(prev[field] || []);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return { ...prev, [field]: Array.from(s) };
    });
  };

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
          {[
            { id: 'settings', label: t('clan_eco_sub_settings', 'Настройки и Анти-АФК'), icon: Sliders },
            { id: 'leaderboard', label: t('clan_eco_sub_leaderboard', 'Таблица лидеров'), icon: Trophy },
            { id: 'shop', label: `${t('clan_eco_sub_shop', 'Магазин скинов/DLC')} (${shopItems.length})`, icon: ShoppingBag },
            { id: 'redemptions', label: `${t('clan_eco_sub_requests', 'Заявки спонсору')}${pendingCount ? ` (${pendingCount})` : ''}`, icon: Inbox }
          ].map(tab => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-orange-600 dark:text-orange-400 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => loadOverview(lbCategory)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('refresh', 'Обновить')}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {feedback.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* SUBTAB 1: SETTINGS */}
      {subTab === 'settings' && ecoCfg && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Coins className="w-4 h-4 text-orange-500" />
                  <span>{t('clan_eco_rates_title', 'Начисление Rust Scrap и опыта (XP)')}</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('clan_eco_rates_desc', 'Начисление идёт только за реальную активность с защитой от AFK-сна в войсе и спама в чате.')}
                </p>
              </div>
              <ToggleSwitch
                checked={ecoCfg.enabled}
                onChange={v => setEcoCfg(prev => ({ ...prev, enabled: v }))}
                label={ecoCfg.enabled ? 'Включено' : 'Отключено'}
                activeColor="orange"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Скрап / 1 ч войса</label>
                <input type="number" step="0.1" min="0" max="100" value={ecoCfg.scrapPerVoiceHour} onChange={e => setEcoCfg(p => ({ ...p, scrapPerVoiceHour: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Скрап / сообщение</label>
                <input type="number" step="0.1" min="0" max="50" value={ecoCfg.scrapPerMessage} onChange={e => setEcoCfg(p => ({ ...p, scrapPerMessage: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">XP / мин войса</label>
                <input type="number" min="0" max="100" value={ecoCfg.xpPerVoiceMinute} onChange={e => setEcoCfg(p => ({ ...p, xpPerVoiceMinute: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">XP / сообщение</label>
                <input type="number" min="0" max="500" value={ecoCfg.xpPerMessage} onChange={e => setEcoCfg(p => ({ ...p, xpPerMessage: e.target.value }))} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
            </div>

            {/* Anti-AFK & Anti-Spam */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-3">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-orange-500" />
                  <span>Анти-АФК войса (защита от «ушёл спать»)</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Мин. людей</label>
                    <input type="number" min="1" max="20" value={ecoCfg.minVoiceMembers} onChange={e => setEcoCfg(p => ({ ...p, minVoiceMembers: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Мут-грейс (м)</label>
                    <input type="number" min="0" max="60" value={ecoCfg.muteGraceMinutes} onChange={e => setEcoCfg(p => ({ ...p, muteGraceMinutes: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Авто-пауза (ч)</label>
                    <input type="number" min="0" max="24" value={ecoCfg.maxIdleVoiceHours} onChange={e => setEcoCfg(p => ({ ...p, maxIdleVoiceHours: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Участники с выключенным звуком (Deaf), в одиночку или в AFK-канале никогда не получают скрап.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-3">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Анти-спам и анти-дубликаты в чате
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Макс. сообщ/мин</label>
                    <input type="number" min="2" max="60" value={ecoCfg.spamMaxMessagesPerMinute} onChange={e => setEcoCfg(p => ({ ...p, spamMaxMessagesPerMinute: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Штраф (мин)</label>
                    <input type="number" min="1" max="1440" value={ecoCfg.spamPenaltyMinutes} onChange={e => setEcoCfg(p => ({ ...p, spamPenaltyMinutes: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Мин. символов</label>
                    <input type="number" min="1" max="100" value={ecoCfg.minMessageLength} onChange={e => setEcoCfg(p => ({ ...p, minMessageLength: e.target.value }))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white" />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={ecoCfg.notifyOnSpamPenalty} onChange={e => setEcoCfg(p => ({ ...p, notifyOnSpamPenalty: e.target.checked }))} />
                  <span>Уведомлять в чате о блокировке скрапа за спам (удаляется через 12с)</span>
                </label>
              </div>
            </div>

            {/* Shop review channel & sponsor roles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Канал заявок на скины/DLC для спонсора
                </label>
                <select
                  value={ecoCfg.shopReviewChannelId || ''}
                  onChange={e => setEcoCfg(p => ({ ...p, shopReviewChannelId: e.target.value || null }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white cursor-pointer"
                >
                  <option value="">-- Не выбран --</option>
                  {textChannels.map(ch => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Роли спонсоров (могут подтверждать/отклонять заявки)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto custom-scrollbar">
                  {roles.map(r => {
                    const active = (ecoCfg.sponsorRoleIds || []).includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleIdInEcoList('sponsorRoleIds', r.id)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                          active ? 'bg-orange-500 text-white border-orange-500' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        @{r.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Level Rewards */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Награды за уровни (роль и/или бонус скрапа)</span>
                <button
                  type="button"
                  onClick={addLevelReward}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить уровень</span>
                </button>
              </div>
              {(ecoCfg.levelRewards || []).map((rw, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input type="number" min={2} max={500} value={rw.level} onChange={e => updateLevelReward(idx, 'level', Number(e.target.value))} placeholder="Ур." className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
                  <select value={rw.roleId || ''} onChange={e => updateLevelReward(idx, 'roleId', e.target.value || null)} className="col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white cursor-pointer">
                    <option value="">Без роли</option>
                    {roles.map(r => <option key={r.id} value={r.id}>@{r.name}</option>)}
                  </select>
                  <input type="number" min={0} step={1} value={rw.bonusScrap || 0} onChange={e => updateLevelReward(idx, 'bonusScrap', Number(e.target.value))} placeholder="+Скрап" className="col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
                  <button type="button" onClick={() => removeLevelReward(idx)} className="col-span-1 p-1.5 text-slate-400 hover:text-red-500 cursor-pointer flex justify-center">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Excluded channels */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Исключённые каналы (флуд / команды ботов / AFK-войсы)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar">
                {allChannels.filter(c => c.type === 0 || c.type === 2).map(ch => {
                  const active = (ecoCfg.excludedChannelIds || []).includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleIdInEcoList('excludedChannelIds', ch.id)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                        active ? 'bg-red-500 text-white border-red-500' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {ch.type === 2 ? '🔊 ' : '#'}{ch.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleSaveEcoConfig}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{t('save', 'Сохранить настройки')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: LEADERBOARD */}
      {subTab === 'leaderboard' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'scrap', label: 'По скрапу' },
                { key: 'level', label: 'По уровню' },
                { key: 'voice', label: 'По активному войсу' },
                { key: 'messages', label: 'По сообщениям' }
              ].map(c => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setLbCategory(c.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    lbCategory === c.key
                      ? 'bg-orange-500 text-white border-orange-500'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Quick admin scrap adjustment */}
            <form onSubmit={handleAdjustScrap} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={adjustUserId}
                onChange={e => setAdjustUserId(e.target.value)}
                placeholder="Discord User ID"
                className="w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white font-mono"
              />
              <input
                type="number"
                step="0.1"
                value={adjustAmount}
                onChange={e => setAdjustAmount(e.target.value)}
                placeholder="+/- скрап"
                className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={adjustNote}
                onChange={e => setAdjustNote(e.target.value)}
                placeholder="Причина"
                className="w-36 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer"
              >
                Изменить скрап
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 w-12">#</th>
                    <th className="px-4 py-3">Участник</th>
                    <th className="px-4 py-3">Скрап</th>
                    <th className="px-4 py-3">Уровень / XP</th>
                    <th className="px-4 py-3">Активный войс</th>
                    <th className="px-4 py-3">Сообщения</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(leaderboard.items || []).map((row, idx) => (
                    <tr
                      key={row.userId}
                      onClick={() => setAdjustUserId(row.userId)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      title="Нажмите, чтобы подставить ID для корректировки скрапа"
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{row.displayName}</div>
                        <div className="text-[10px] font-mono text-slate-400">{row.userId}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-orange-600 dark:text-orange-400">
                        {formatScrap(row.scrapTenths)}
                        {row.scrapLockedTenths > 0 && (
                          <span className="ml-1 text-[10px] text-slate-400 font-normal">(холд {formatScrap(row.scrapLockedTenths)})</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        Ур. <strong>{row.level}</strong> <span className="text-slate-400">({row.xp} XP)</span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{formatVoice(row.activeVoiceTime)}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{row.validMessageCount}</td>
                    </tr>
                  ))}
                  {(!leaderboard.items || leaderboard.items.length === 0) && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Данные рейтинга пока пусты.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: SPONSOR SHOP ITEMS */}
      {subTab === 'shop' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handleSaveShopItem} className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {itemForm.id ? `Редактирование #${itemForm.id}` : 'Добавить скин / DLC'}
              </h4>
              {itemForm.id && (
                <button
                  type="button"
                  onClick={() => setItemForm({ id: null, title: '', category: 'SKIN', priceScrap: 400, description: '', stock: '', maxPerUser: '', imageUrl: '', steamUrl: '', enabled: true })}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Сбросить
                </button>
              )}
            </div>

            {/* Quick templates */}
            {!itemForm.id && (
              <div className="flex flex-wrap gap-1.5">
                {SHOP_TEMPLATES.map(tpl => (
                  <button
                    key={tpl.title}
                    type="button"
                    onClick={() => setItemForm(prev => ({ ...prev, ...tpl }))}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-orange-500/15 hover:text-orange-500 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    + {tpl.title}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Название *</label>
              <input type="text" required value={itemForm.title} onChange={e => setItemForm(p => ({ ...p, title: e.target.value }))} placeholder="Скин на гаражку ($1) / DLC" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Категория</label>
                <select value={itemForm.category} onChange={e => setItemForm(p => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white cursor-pointer">
                  <option value="SKIN">Скин (Skin)</option>
                  <option value="DLC">DLC</option>
                  <option value="OTHER">Другое</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Цена (Скрап) *</label>
                <input type="number" required step="0.1" min="0.1" value={itemForm.priceScrap} onChange={e => setItemForm(p => ({ ...p, priceScrap: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Остаток (пусто = ∞)</label>
                <input type="number" min="0" value={itemForm.stock} onChange={e => setItemForm(p => ({ ...p, stock: e.target.value }))} placeholder="Безлимит" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Лимит на игрока</label>
                <input type="number" min="1" value={itemForm.maxPerUser} onChange={e => setItemForm(p => ({ ...p, maxPerUser: e.target.value }))} placeholder="Безлимит" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Описание</label>
              <textarea rows={2} value={itemForm.description} onChange={e => setItemForm(p => ({ ...p, description: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Картинка скина (URL или файл)</label>
              <div className="flex gap-2">
                <input type="url" value={itemForm.imageUrl} onChange={e => setItemForm(p => ({ ...p, imageUrl: e.target.value }))} placeholder="https://..." className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
                <input ref={imgInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleUploadItemImage} className="hidden" />
                <button type="button" disabled={uploadingImg} onClick={() => imgInputRef.current?.click()} className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs cursor-pointer">
                  {uploadingImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button type="submit" className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer">
              {itemForm.id ? 'Сохранить изменения' : 'Добавить в магазин'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {shopItems.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                Каталог магазина пуст. Добавьте скины или DLC слева — игроки смогут обменивать скрап через `/shop`.
              </div>
            ) : (
              shopItems.map(item => (
                <div key={item.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt="" className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {item.category}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.title}</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <strong className="text-orange-600 dark:text-orange-400 font-mono">{formatScrap(item.priceTenths)} скрапа</strong>
                        {' • '}Остаток: {item.stock === null ? '∞' : item.stock}
                        {!item.enabled && ' • скрыт'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setItemForm({
                        id: item.id,
                        title: item.title,
                        category: item.category,
                        priceScrap: item.priceScrap,
                        description: item.description || '',
                        stock: item.stock === null ? '' : String(item.stock),
                        maxPerUser: item.maxPerUser === null ? '' : String(item.maxPerUser),
                        imageUrl: item.imageUrl || '',
                        steamUrl: item.steamUrl || '',
                        enabled: item.enabled
                      })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-orange-500 cursor-pointer"
                    >
                      Изм.
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteShopItem(item)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: SPONSOR REDEMPTIONS QUEUE */}
      {subTab === 'redemptions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'PENDING', label: `Ожидают (${pendingCount})` },
              { id: 'FULFILLED', label: 'Выдано' },
              { id: 'REJECTED', label: 'Отклонено' },
              { id: 'ALL', label: 'Все' }
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRedemptionFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  redemptionFilter === f.id
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredRedemptions.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                Заявок с таким статусом нет.
              </div>
            ) : (
              filteredRedemptions.map(r => (
                <div key={r.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono text-slate-400 mr-2">#{r.id}</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{r.itemTitle}</span>
                      <span className="ml-2 text-xs font-mono font-bold text-orange-600 dark:text-orange-400">
                        {formatScrap(r.priceTenths)} скрапа
                      </span>
                    </div>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {r.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <div>Игрок: <strong>{r.username || r.userId}</strong> (<span className="font-mono">{r.userId}</span>)</div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>Trade URL:</span>
                      <code className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] break-all">{r.tradeUrl}</code>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(r.tradeUrl || '')}
                        className="p-1 rounded text-slate-400 hover:text-orange-500 cursor-pointer"
                        title="Копировать"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {r.userNote && <div>Комментарий: <em>{r.userNote}</em></div>}
                    {r.reviewNote && <div className="text-slate-400">Решение ({r.reviewerTag}): {r.reviewNote}</div>}
                  </div>

                  {r.status === 'PENDING' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <input
                        type="text"
                        value={rejectReasonMap[r.id] || ''}
                        onChange={e => setRejectReasonMap(prev => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Комментарий / причина отказа (опционально)"
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleResolveRedemption(r, 'FULFILLED')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Выдано</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveRedemption(r, 'REJECTED')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Отклонить (вернуть скрап)</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
