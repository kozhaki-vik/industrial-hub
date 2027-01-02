import React, { useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { ClanManagerContext } from '../ClanManagerContext';
import {
  LayoutGrid, Plus, Trash2, Send, Save, Upload, ExternalLink,
  RefreshCw, Link2, Check, AlertCircle, Hash, Image as ImageIcon, Loader2
} from 'lucide-react';
import DiscordMessagePreview from '../../components/DiscordMessagePreview';
import { uploadBanner } from '../../services/uploadService';
import { showConfirm } from '../../components/ConfirmModal';

const COLOR_PRESETS = ['#f97316', '#ef4444', '#10b981', '#3b82f6', '#eab308', '#64748b'];

const SOCIAL_PRESETS = [
  { label: 'Twitch', url: 'https://twitch.tv/' },
  { label: 'YouTube', url: 'https://youtube.com/@' },
  { label: 'Kick', url: 'https://kick.com/' },
  { label: 'Telegram', url: 'https://t.me/' },
  { label: 'TikTok', url: 'https://tiktok.com/@' },
  { label: 'Донат', url: 'https://donationalerts.com/r/' },
  { label: 'Steam', url: 'https://steamcommunity.com/id/' }
];

function createEmptyDraft() {
  return {
    id: null,
    name: 'Ссылки и соцсети',
    channelId: '',
    messageId: null,
    content: '',
    embedTitle: 'Ссылки и соцсети',
    embedDescription: 'Все официальные каналы, стримы и контакты собраны здесь.',
    embedColor: '#f97316',
    embedImageUrl: '',
    embedThumbnailUrl: '',
    embedFooterText: '',
    embedFields: [],
    buttons: []
  };
}

export default function PanelsTab() {
  const { guildId, discordInfo, sendProxyAction, t } = useContext(ClanManagerContext);
  const [panels, setPanels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [draft, setDraft] = useState(createEmptyDraft);
  const draftIdRef = useRef(null);
  draftIdRef.current = draft?.id || null;
  const fileInputRef = useRef(null);

  const textChannels = useMemo(() => {
    return (discordInfo?.channels || []).filter(c => c.type === 0 || c.type === 5);
  }, [discordInfo?.channels]);

  const loadPanels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sendProxyAction('get_custom_panels');
      if (res?.success && Array.isArray(res.panels)) {
        setPanels(res.panels);
        if (res.panels.length > 0 && !draftIdRef.current) {
          setDraft({ ...createEmptyDraft(), ...res.panels[0] });
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction]);

  useEffect(() => {
    loadPanels();
  }, [loadPanels]);

  const showNotice = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(prev => (prev?.text === text ? null : prev)), 4500);
  };

  const handleSelectPanel = (panel) => {
    setDraft({ ...createEmptyDraft(), ...panel });
    setFeedback(null);
  };

  const handleNewPanel = () => {
    setDraft(createEmptyDraft());
    setFeedback(null);
  };

  const handleAddButton = (preset = null) => {
    if ((draft.buttons || []).length >= 25) return;
    const nextIdx = (draft.buttons || []).length;
    setDraft(prev => ({
      ...prev,
      buttons: [
        ...(prev.buttons || []),
        {
          label: preset?.label || '',
          url: preset?.url || 'https://',
          emoji: '',
          row: Math.min(4, Math.floor(nextIdx / 5))
        }
      ]
    }));
  };

  const handleUpdateButton = (idx, field, value) => {
    setDraft(prev => {
      const next = [...(prev.buttons || [])];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, buttons: next };
    });
  };

  const handleRemoveButton = (idx) => {
    setDraft(prev => ({
      ...prev,
      buttons: (prev.buttons || []).filter((_, i) => i !== idx)
    }));
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const slot = `panel_${draft.id || Date.now().toString(36)}`;
      const res = await uploadBanner(file, slot, guildId);
      if (res?.success && res.url) {
        setDraft(prev => ({ ...prev, embedImageUrl: res.url }));
        showNotice('success', t('clan_panels_img_uploaded', 'Изображение загружено на сервер'));
      } else {
        showNotice('error', res?.error || 'Не удалось загрузить изображение');
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await sendProxyAction('save_custom_panel', { panel: draft });
      if (res?.success && res.panel) {
        setDraft({ ...createEmptyDraft(), ...res.panel });
        setPanels(prev => {
          const exists = prev.some(p => p.id === res.panel.id);
          return exists ? prev.map(p => (p.id === res.panel.id ? res.panel : p)) : [res.panel, ...prev];
        });
        showNotice('success', t('clan_panels_saved', 'Панель сохранена'));
        return res.panel;
      }
      showNotice('error', res?.error || 'Ошибка сохранения');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!draft.channelId) {
      showNotice('error', t('clan_panels_select_channel_err', 'Сначала выберите канал Discord для публикации'));
      return;
    }
    setPublishing(true);
    try {
      const saved = await handleSave();
      if (!saved?.id) return;
      const res = await sendProxyAction('publish_custom_panel', {
        panelId: saved.id,
        channelId: draft.channelId
      });
      if (res?.success && res.panel) {
        setDraft({ ...createEmptyDraft(), ...res.panel });
        setPanels(prev => prev.map(p => (p.id === res.panel.id ? res.panel : p)));
        showNotice('success', t('clan_panels_published', 'Панель опубликована / обновлена в Discord'));
      } else {
        showNotice('error', res?.error || 'Ошибка публикации в Discord');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async (panel) => {
    const ok = await showConfirm({
      title: t('clan_panels_delete_title', 'Удалить панель?'),
      message: t('clan_panels_delete_desc', 'Панель и связанное с ней сообщение в Discord будут удалены.'),
      confirmText: t('delete', 'Удалить'),
      danger: true
    });
    if (!ok) return;
    const res = await sendProxyAction('delete_custom_panel', { panelId: panel.id, deleteDiscordMessage: true });
    if (res?.success) {
      setPanels(prev => prev.filter(p => p.id !== panel.id));
      if (draft.id === panel.id) setDraft(createEmptyDraft());
      showNotice('success', t('clan_panels_deleted', 'Панель удалена'));
    } else {
      showNotice('error', res?.error || 'Не удалось удалить панель');
    }
  };

  const selectedChannelName = useMemo(() => {
    const ch = textChannels.find(c => c.id === draft.channelId);
    return ch?.name || 'инфо';
  }, [textChannels, draft.channelId]);

  const previewButtons = useMemo(() => {
    return (draft.buttons || [])
      .filter(b => b.label?.trim() && b.url?.trim())
      .map(b => ({ label: b.label, style: 'link', url: b.url }));
  }, [draft.buttons]);

  return (
    <div className="space-y-5 max-w-6xl">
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Saved panels sidebar */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('clan_panels_saved_list', 'Панели сервера')} ({panels.length})
            </h4>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={loadPanels}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title={t('refresh', 'Обновить')}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleNewPanel}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('clan_panels_new_btn', 'Новая')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
            {panels.length === 0 && !loading ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
                {t('clan_panels_empty', 'Пока нет панелей. Создайте первую для соцсетей, правил или инфо-канала.')}
              </div>
            ) : (
              panels.map(p => {
                const isSelected = draft.id === p.id;
                const ch = textChannels.find(c => c.id === p.channelId);
                return (
                  <div
                    key={p.id}
                    onClick={() => handleSelectPanel(p)}
                    className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-orange-500 bg-orange-500/5 dark:bg-orange-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <Hash className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ch ? ch.name : (p.channelId || t('clan_panels_draft', 'Черновик'))}</span>
                        <span>•</span>
                        <span>{(p.buttons || []).length} {t('clan_panels_btns_short', 'кн.')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(p);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                      title={t('delete', 'Удалить')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Live Discord preview */}
          <div className="pt-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {t('clan_panels_preview', 'Предпросмотр в Discord')}
            </div>
            <DiscordMessagePreview
              channelName={selectedChannelName}
              content={draft.content}
              embed={{
                title: draft.embedTitle,
                description: draft.embedDescription,
                color: draft.embedColor,
                image: draft.embedImageUrl,
                footer: draft.embedFooterText
              }}
              buttons={previewButtons}
            />
          </div>
        </div>

        {/* Panel editor form */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_name_label', 'Название шаблона')}
              </label>
              <input
                type="text"
                maxLength={80}
                value={draft.name}
                onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-white outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_channel_label', 'Канал публикации')}
              </label>
              <select
                value={draft.channelId || ''}
                onChange={e => setDraft(prev => ({ ...prev, channelId: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-white outline-none focus:border-orange-500 cursor-pointer"
              >
                <option value="">{t('clan_select_channel_ph', '-- Выберите текстовый канал --')}</option>
                {textChannels.map(ch => (
                  <option key={ch.id} value={ch.id}>#{ch.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_embed_title', 'Заголовок Embed')}
              </label>
              <input
                type="text"
                maxLength={256}
                value={draft.embedTitle}
                onChange={e => setDraft(prev => ({ ...prev, embedTitle: e.target.value }))}
                placeholder={t('clan_panels_embed_title_ph', 'Например: Соцсети и расписание стримов')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-white outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_color', 'Цвет полоски')}
              </label>
              <div className="flex items-center gap-1.5 pt-1">
                {COLOR_PRESETS.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDraft(prev => ({ ...prev, embedColor: c }))}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-md cursor-pointer border-2 ${
                      draft.embedColor === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  value={draft.embedColor || '#f97316'}
                  onChange={e => setDraft(prev => ({ ...prev, embedColor: e.target.value }))}
                  className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('clan_panels_embed_desc', 'Текст сообщения (поддерживает Markdown Discord)')}
            </label>
            <textarea
              rows={5}
              maxLength={4000}
              value={draft.embedDescription}
              onChange={e => setDraft(prev => ({ ...prev, embedDescription: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-900 dark:text-white outline-none focus:border-orange-500 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_image_url', 'Баннер / Картинка (URL или загрузка до 2 МБ)')}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={draft.embedImageUrl}
                  onChange={e => setDraft(prev => ({ ...prev, embedImageUrl: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white outline-none focus:border-orange-500"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{t('upload', 'Загрузить')}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_panels_footer', 'Подпись внизу (необязательно)')}
              </label>
              <input
                type="text"
                maxLength={200}
                value={draft.embedFooterText}
                onChange={e => setDraft(prev => ({ ...prev, embedFooterText: e.target.value }))}
                placeholder={t('clan_panels_footer_ph', 'Например: Расписание стримов — Пн/Ср/Пт 19:00')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Link Buttons Builder */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-orange-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {t('clan_panels_buttons_title', 'Кнопки-ссылки (соцсети, донат, сайт)')} ({(draft.buttons || []).length}/25)
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleAddButton()}
                disabled={(draft.buttons || []).length >= 25}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-orange-500 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('clan_panels_add_btn', 'Добавить кнопку')}</span>
              </button>
            </div>

            {/* Quick social presets */}
            <div className="flex flex-wrap gap-1.5">
              {SOCIAL_PRESETS.map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handleAddButton(p)}
                  disabled={(draft.buttons || []).length >= 25}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-orange-500/15 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-40"
                >
                  + {p.label}
                </button>
              ))}
            </div>

            {(draft.buttons || []).length > 0 && (
              <div className="space-y-2">
                {(draft.buttons || []).map((btn, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
                    <input
                      type="text"
                      maxLength={80}
                      value={btn.label}
                      onChange={e => handleUpdateButton(idx, 'label', e.target.value)}
                      placeholder={t('clan_panels_btn_label_ph', 'Название кнопки')}
                      className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-orange-500"
                    />
                    <input
                      type="url"
                      value={btn.url}
                      onChange={e => handleUpdateButton(idx, 'url', e.target.value)}
                      placeholder="https://..."
                      className="sm:col-span-6 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:border-orange-500"
                    />
                    <select
                      value={btn.row ?? 0}
                      onChange={e => handleUpdateButton(idx, 'row', Number(e.target.value))}
                      className="sm:col-span-1 px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                      title={t('clan_panels_btn_row', 'Ряд')}
                    >
                      {[0, 1, 2, 3, 4].map(r => (
                        <option key={r} value={r}>R{r + 1}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveButton(idx)}
                      className="sm:col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || publishing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t('save', 'Сохранить')}</span>
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={saving || publishing || !draft.channelId}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>
                {draft.messageId
                  ? t('clan_panels_update_discord', 'Обновить в Discord')
                  : t('clan_panels_publish_discord', 'Опубликовать в Discord')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
