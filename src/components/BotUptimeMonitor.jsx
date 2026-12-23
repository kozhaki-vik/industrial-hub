import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RefreshCw, AlertTriangle, Radio, BarChart2, Info
} from 'lucide-react';

const PUBLIC_API_BASE = 'https://industrial-hub.duckdns.org';

export default function BotUptimeMonitor() {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [hoveredSlot, setHoveredSlot] = useState(null);
  const [hoveredIndex, setHoveredIndex] = useState(-1);
  const svgRef = useRef(null);
  const hoveredIdxRef = useRef(-1);

  const fetchUptimeData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);

    const endpoints = [
      `${PUBLIC_API_BASE}/api/bot/uptime`,
      `http://127.0.0.1:8080/api/bot/uptime`
    ];

    let fetched = false;
    for (const url of endpoints) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);

        if (res.ok) {
          const json = await res.json();
          if (json && json.success) {
            setData(json);
            setUnavailable(false);
            fetched = true;
            break;
          }
        }
      } catch {
        // try next endpoint
      }
    }

    if (!fetched) {
      // Server unavailable: render 288 neutral unknown slots without faking online status
      const now = Date.now();
      const slotMs = 5 * 60 * 1000;
      const currentSlot = Math.floor(now / slotMs) * slotMs;
      const unknownHistory = [];
      for (let i = 287; i >= 0; i--) {
        unknownHistory.push({
          slotTime: currentSlot - (i * slotMs),
          isOnline: null,
          isUnknown: true,
          isCurrent: i === 0
        });
      }
      setUnavailable(true);
      setData({
        success: false,
        unavailable: true,
        currentStatus: { isOnline: false, unavailable: true, lastChecked: now },
        summary: {
          uptimePercentage: null,
          totalSlots: 288,
          onlineSlots: 0,
          offlineSlots: 0,
          outagesCount: null,
          intervalMinutes: 5,
          timeRangeHours: 24,
          startTime: currentSlot - (287 * slotMs),
          endTime: currentSlot
        },
        history: unknownHistory
      });
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    fetchUptimeData();
    const interval = setInterval(() => {
      fetchUptimeData(false);
    }, 45000); // Auto-refresh every 45s
    return () => clearInterval(interval);
  }, [fetchUptimeData]);

  const history = data?.history || [];
  const isUnavailable = unavailable || Boolean(data?.unavailable);
  const hasValidData = Boolean(data && !isUnavailable);
  const summary = data?.summary || {
    uptimePercentage: null,
    totalSlots: 288,
    onlineSlots: 0,
    offlineSlots: 0,
    outagesCount: null,
    intervalMinutes: 5
  };
  const isOnline = hasValidData && Boolean(data?.currentStatus?.isOnline);

  const dateLocale = i18n.language === 'en' ? 'en-US' : i18n.language === 'ua' ? 'uk-UA' : 'ru-RU';

  const formatSlotTimeRange = (slotTime) => {
    if (!slotTime) return '';
    const start = new Date(slotTime);
    const end = new Date(slotTime + 5 * 60 * 1000);
    const dateStr = start.toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit' });
    const startTimeStr = start.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
    const endTimeStr = end.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
    return `${dateStr}, ${startTimeStr} – ${endTimeStr}`;
  };

  const handleMouseMove = useCallback((e) => {
    const slots = data?.history;
    if (!svgRef.current || !slots || slots.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(0.9999, relX / rect.width));
    const idx = Math.floor(ratio * slots.length);
    if (idx !== hoveredIdxRef.current) {
      hoveredIdxRef.current = idx;
      setHoveredIndex(idx);
      setHoveredSlot(slots[idx]);
    }
  }, [data?.history]);

  const handleMouseLeave = useCallback(() => {
    hoveredIdxRef.current = -1;
    setHoveredIndex(-1);
    setHoveredSlot(null);
  }, []);

  return (
    <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm col-span-1 md:col-span-2 space-y-6 min-w-0 overflow-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
            <Radio className="w-5 h-5 text-indigo-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('dev_uptime_title', 'Мониторинг аптайма Discord-бота')}
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                {t('dev_uptime_window_badge', '24 часа / 5 мин')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('dev_uptime_desc', 'Непрерывное отслеживание доступности бота с интервалом в 5 минут (288 точек контроля в сутки).')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Live Status Badge */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
            isUnavailable || (loading && !data)
              ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              : isOnline
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-rose-600 dark:text-rose-400'
          }`}>
            <span className="relative flex h-2 w-2">
              <span className={`relative inline-flex rounded-full h-2 w-2 ${
                isUnavailable || (loading && !data)
                  ? 'bg-slate-400'
                  : isOnline
                    ? 'bg-emerald-500'
                    : 'bg-rose-500'
              }`}></span>
            </span>
            <span>
              {isUnavailable
                ? t('dev_bot_unavailable', 'Нет данных / Сервер недоступен')
                : loading && !data
                  ? t('dev_loading', 'Загрузка...')
                  : isOnline
                    ? t('dev_bot_online', 'Бот онлайн и активен')
                    : t('dev_bot_offline', 'Бот оффлайн')}
            </span>
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchUptimeData(true)}
            disabled={refreshing}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-750 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
            title={t('refresh', 'Обновить')}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-indigo-500' : ''}`} />
          </button>
        </div>
      </div>

      {isUnavailable && (
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{t('dev_uptime_unavailable_banner', 'Не удалось получить данные аптайма: сервер недоступен. Показаны пустые слоты.')}</span>
        </div>
      )}

      {/* KPI Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Metric 1: Uptime % */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block truncate">
            {t('dev_uptime_pct', 'Общий аптайм за 24ч')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-2xl font-black tracking-tight font-mono ${
              !hasValidData || summary.uptimePercentage == null
                ? 'text-slate-400 dark:text-slate-500'
                : summary.uptimePercentage >= 99
                  ? 'text-emerald-500 dark:text-emerald-400'
                  : 'text-amber-500'
            }`}>
              {hasValidData && summary.uptimePercentage != null ? `${summary.uptimePercentage}%` : '—'}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 block mt-0.5">
            {hasValidData
              ? t('dev_uptime_intervals_of', '{{online}} из {{total}} интервалов', { online: summary.onlineSlots, total: summary.totalSlots })
              : t('dev_uptime_server_unreachable', 'Сервер мониторинга недоступен')}
          </span>
        </div>

        {/* Metric 2: Outages */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block truncate">
            {t('dev_uptime_outages', 'Количество сбоев')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-2xl font-black tracking-tight font-mono ${
              !hasValidData || summary.outagesCount == null
                ? 'text-slate-400 dark:text-slate-500'
                : summary.outagesCount === 0
                  ? 'text-slate-800 dark:text-slate-200'
                  : 'text-rose-500'
            }`}>
              {hasValidData && summary.outagesCount != null ? summary.outagesCount : '—'}
            </span>
            {hasValidData && (
              <span className="text-xs text-slate-400">{t('dev_uptime_incidents', 'инцидентов')}</span>
            )}
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 block mt-0.5">
            {!hasValidData
              ? t('dev_uptime_no_data', 'Нет данных')
              : summary.outagesCount === 0
                ? t('dev_uptime_no_downtime', 'Без простоев за сутки')
                : t('dev_uptime_downtime_mins', '{{mins}} минут недоступности', { mins: summary.offlineSlots * 5 })}
          </span>
        </div>

        {/* Metric 3: Check Interval */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block truncate">
            {t('dev_uptime_interval', 'Интервал проверки')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black tracking-tight font-mono text-indigo-600 dark:text-indigo-400">
              {t('dev_uptime_interval_val', '5 мин')}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 block mt-0.5">
            {t('dev_uptime_measurements', '288 замеров за 24 часа')}
          </span>
        </div>

        {/* Metric 4: WS Heartbeat */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block truncate">
            {t('dev_uptime_transport', 'Канал связи')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-base font-bold text-slate-800 dark:text-slate-200 truncate">
              WebSocket (TLS)
            </span>
          </div>
          <span className={`text-[10px] font-medium block mt-0.5 truncate ${
            isUnavailable ? 'text-slate-400 dark:text-slate-500' : 'text-emerald-500 dark:text-emerald-400'
          }`}>
            {t('dev_uptime_ping_interval', 'Ping каждые 25 сек')}
          </span>
        </div>
      </div>

      {/* 288-Segment Interactive Bar Graph */}
      <div className="space-y-2 min-w-0">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 min-h-[26px]">
          <span className="flex items-center gap-1.5 shrink-0">
            <BarChart2 className="w-3.5 h-3.5 text-indigo-500" />
            <span>{t('dev_uptime_timeline_title', 'Хронология активности за последние 24 часа')}</span>
          </span>
          {hoveredSlot ? (() => {
            const isSlotUnknown = hoveredSlot.isUnknown || hoveredSlot.isOnline === null || hoveredSlot.isOnline === undefined;
            return (
              <span className="text-xs font-mono font-medium text-slate-700 dark:text-slate-200 bg-slate-200/90 dark:bg-slate-800 px-2.5 py-0.5 rounded-md border border-slate-300/60 dark:border-slate-700 shadow-sm flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${isSlotUnknown ? 'bg-slate-400' : hoveredSlot.isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <span>{formatSlotTimeRange(hoveredSlot.slotTime)}</span>
                <span className="text-slate-400 dark:text-slate-500">·</span>
                <span className={
                  isSlotUnknown
                    ? 'text-slate-500 dark:text-slate-400 font-bold'
                    : hoveredSlot.isOnline
                      ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                      : 'text-rose-500 font-bold'
                }>
                  {isSlotUnknown
                    ? t('dev_uptime_no_data', 'Нет данных')
                    : hoveredSlot.isOnline
                      ? t('dev_uptime_slot_online', 'В сети (100%)')
                      : t('dev_uptime_slot_offline', 'Сбой (0%)')}
                </span>
              </span>
            );
          })() : (
            <span className="text-[11px] text-slate-400 truncate">
              {t('dev_uptime_hover_hint', 'Наведите курсор на деление для просмотра времени')}
            </span>
          )}
        </div>

        {/* Bars Container */}
        <div className="relative p-2.5 sm:p-3 rounded-xl bg-slate-100/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 overflow-hidden min-w-0">
          <div 
            className="w-full h-10 relative cursor-crosshair select-none"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${(history.length || 288) * 10} 36`}
              preserveAspectRatio="none"
              className="w-full h-full block overflow-hidden"
            >
              {history.map((slot, idx) => {
                const isHovered = hoveredIndex === idx;
                const isCurrent = slot.isCurrent || idx === history.length - 1;
                const isSlotUnknown = slot.isUnknown || slot.isOnline === null || slot.isOnline === undefined;
                return (
                  <rect
                    key={slot.slotTime || idx}
                    x={idx * 10}
                    y={isHovered ? 0 : 3}
                    width={7.5}
                    height={isHovered ? 36 : 30}
                    rx={1.5}
                    ry={1.5}
                    fill={
                      isSlotUnknown
                        ? (isHovered ? '#94a3b8' : '#64748b')
                        : slot.isOnline
                          ? (isHovered ? '#34d399' : '#10b981')
                          : (isHovered ? '#fb7185' : '#f43f5e')
                    }
                    fillOpacity={isSlotUnknown ? 0.5 : 1}
                    stroke={
                      isHovered
                        ? '#ffffff'
                        : (isCurrent && !isSlotUnknown ? '#38bdf8' : 'none')
                    }
                    strokeWidth={isHovered ? 2 : (isCurrent && !isSlotUnknown ? 1.5 : 0)}
                  />
                );
              })}
            </svg>
          </div>

          {/* Time Axis Labels */}
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 pt-2 px-1 select-none">
            <span>{t('dev_uptime_axis_24h', '24 часа назад')}</span>
            <span>{t('dev_uptime_axis_18h', '18 ч')}</span>
            <span>{t('dev_uptime_axis_12h', '12 ч')}</span>
            <span>{t('dev_uptime_axis_6h', '6 ч')}</span>
            <span className="text-indigo-500 dark:text-indigo-400 font-bold">{t('dev_uptime_axis_now', 'Сейчас')}</span>
          </div>
        </div>
      </div>

      {/* Legend & Details Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500"></span>
            <span>{t('dev_uptime_legend_online', 'В сети (5 минут без сбоев)')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-rose-500"></span>
            <span>{t('dev_uptime_legend_offline', 'Сбой / Оффлайн')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-slate-400/70"></span>
            <span>{t('dev_uptime_legend_no_data', 'Нет данных')}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 text-[11px] text-slate-400">
          <Info className="w-3.5 h-3.5" />
          <span>{t('dev_uptime_footer_note', 'Каждая полоска = 5 минут работы бота')}</span>
        </div>
      </div>
    </div>
  );
}
