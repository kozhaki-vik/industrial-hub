import React from 'react';
import { Sliders, X } from 'lucide-react';

export default function VoiceRoomLimitModal({
  t,
  editingRoomLimit,
  setEditingRoomLimit,
  handleManageDynamicRoom
}) {
  if (!editingRoomLimit) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/75 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-orange-500" />
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">
              {t('clan_voice_limit_modal_title') || 'Лимит мест в комнате'}
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setEditingRoomLimit(null)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 mb-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t('clan_voice_limit_modal_desc') || 'Укажите количество мест для комнаты'} <span className="font-semibold text-slate-700 dark:text-slate-300">"{editingRoomLimit.name}"</span> {t('clan_auto_95', '(0 — без ограничений, максимум 99):')}
          </p>
          <div>
            <input
              type="number"
              min="0"
              max="99"
              value={editingRoomLimit.limit}
              onChange={e => {
                const parsed = parseInt(e.target.value, 10);
                const val = isNaN(parsed) ? 0 : Math.max(0, Math.min(99, parsed));
                setEditingRoomLimit(prev => ({ ...prev, limit: val }));
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleManageDynamicRoom('set_limit', editingRoomLimit.channelId, { limit: editingRoomLimit.limit });
                  setEditingRoomLimit(null);
                }
              }}
              autoFocus
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium text-sm outline-none focus:ring-2 focus:ring-blue-500/50"
              placeholder="0"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditingRoomLimit(null)}
            className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            {t('clan_reset_cancel') || 'Отмена'}
          </button>
          <button
            type="button"
            onClick={() => {
              handleManageDynamicRoom('set_limit', editingRoomLimit.channelId, { limit: editingRoomLimit.limit });
              setEditingRoomLimit(null);
            }}
            className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            {t('clan_voice_limit_apply') || 'Применить'}
          </button>
        </div>
      </div>
    </div>
  );
}
