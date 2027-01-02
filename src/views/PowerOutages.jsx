import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  PlugZap,
  ZapOff,
  RefreshCw,
  EyeOff,
  MapPin,
  Clock,
  Bell,
  BellRing,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Calendar,
  Volume2,
  VolumeX,
  Send,
  ChevronDown,
  Search,
  Radio,
  Info
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import RustItemIcon from '../components/RustItemIcon';
import UaFlag from '../components/UaFlag';
import InfoTooltip from '../components/InfoTooltip';
import { PowerOutagesSkeleton, LoadingStatusBadge } from '../components/SkeletonLoader';
import { useNotification } from '../contexts/NotificationContext';
import { getConfigKey, setConfigKey } from '../services/store';
import {
  DEFAULT_POWER_OUTAGES_CONFIG,
  FALLBACK_REGIONS,
  fetchRegions,
  fetchSchedule,
  getRegionDisplayName,
  getSourceDisplayName,
  getKyivTimeInfo,
  computeLiveStatus,
  calculateTotalOutageMinutes,
  formatCountdown,
  formatDurationMinutes
} from '../services/powerOutages';

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

function buildHalfHourSegments(daySchedule) {
  const isWaiting = !daySchedule || daySchedule.status === 'waiting_for_schedule' || daySchedule.status === 'unknown';
  const isEmergencyDay = daySchedule?.status === 'emergency_shutdowns';
  const slots = Array.isArray(daySchedule?.slots) ? daySchedule.slots : [];

  const segments = [];
  for (let i = 0; i < 48; i++) {
    const segStart = i * 30;
    const segEnd = segStart + 30;
    let type = isWaiting ? 'waiting' : isEmergencyDay ? 'emergency' : 'on';

    if (!isWaiting && !isEmergencyDay) {
      for (const s of slots) {
        if (s.startMinute < segEnd && s.endMinute > segStart) {
          if (s.type === 'emergency') {
            type = 'emergency';
            break;
          }
          if (s.type === 'definite') {
            type = 'definite';
            break;
          }
          if (s.type === 'possible' && type === 'on') {
            type = 'possible';
          }
        }
      }
    }

    const fmt = (min) => {
      if (min === 1440) return '24:00';
      const hh = String(Math.floor(min / 60)).padStart(2, '0');
      const mm = String(min % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    };

    segments.push({
      index: i,
      startMin: segStart,
      endMin: segEnd,
      label: `${fmt(segStart)}–${fmt(segEnd)}`,
      type
    });
  }
  return segments;
}

function DayTimelineCard({
  title,
  daySchedule,
  isToday,
  kyivTotalMinutes,
  nowMs,
  upcomingSlotStartsAt,
  t,
  locale,
  unitLabels
}) {
  const segments = useMemo(() => buildHalfHourSegments(daySchedule), [daySchedule]);
  const totalOutageMins = useMemo(
    () => calculateTotalOutageMinutes(daySchedule?.slots || []),
    [daySchedule]
  );

  const formattedDate = useMemo(() => {
    if (!daySchedule?.date) return '';
    const [y, m, d] = daySchedule.date.split('-').map(Number);
    if (!y || !m || !d) return daySchedule.date;
    try {
      return new Date(y, m - 1, d).toLocaleDateString(locale, {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit'
      });
    } catch {
      return daySchedule.date;
    }
  }, [daySchedule?.date, locale]);

  const dayStatusBadge = useMemo(() => {
    const st = daySchedule?.status;
    if (st === 'emergency_shutdowns') {
      return {
        text: t('power_outages_day_status_emergency', 'Экстренные отключения'),
        cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400 border-red-200 dark:border-red-500/30'
      };
    }
    if (st === 'no_outages') {
      return {
        text: t('power_outages_day_status_no_outages', 'Отключений нет'),
        cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
      };
    }
    if (st === 'schedule_applies') {
      return {
        text: t('power_outages_day_status_applies', 'График действует'),
        cls: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400 border-orange-200 dark:border-orange-500/30'
      };
    }
    return {
      text: t('power_outages_day_status_waiting', 'Ожидается график'),
      cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700'
    };
  }, [daySchedule?.status, t]);

  const getSegColor = (type) => {
    switch (type) {
      case 'definite':
        return 'bg-rose-500/85 dark:bg-rose-500/85 hover:bg-rose-600';
      case 'possible':
        return 'bg-amber-400/85 dark:bg-amber-500/80 hover:bg-amber-500';
      case 'emergency':
        return 'bg-red-600/90 dark:bg-red-600/90';
      case 'waiting':
        return 'bg-slate-200 dark:bg-slate-800';
      case 'on':
      default:
        return 'bg-emerald-500/25 dark:bg-emerald-500/30 hover:bg-emerald-500/40';
    }
  };

  const getSegTooltipStatus = (type) => {
    switch (type) {
      case 'definite':
        return t('power_outages_legend_definite', 'Плановое отключение');
      case 'possible':
        return t('power_outages_legend_possible', 'Возможное отключение');
      case 'emergency':
        return t('power_outages_legend_emergency', 'Экстренное отключение');
      case 'waiting':
        return t('power_outages_day_status_waiting', 'Ожидается график');
      case 'on':
      default:
        return t('power_outages_legend_on', 'Свет есть');
    }
  };

  const nowPercent = Math.max(0, Math.min(100, (kyivTotalMinutes / 1440) * 100));
  const slots = Array.isArray(daySchedule?.slots) ? daySchedule.slots : [];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <Calendar className="w-4 h-4 text-orange-500 shrink-0" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          {formattedDate && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
              {formattedDate}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {totalOutageMins > 0 && (
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-200/70 dark:border-rose-500/20">
              {t('power_outages_total_off', 'Без света')}: {formatDurationMinutes(totalOutageMins, unitLabels)}
            </span>
          )}
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${dayStatusBadge.cls}`}>
            {dayStatusBadge.text}
          </span>
        </div>
      </div>

      {/* 24-hour visual timeline */}
      <div className="relative pt-2 pb-1">
        <div className="relative h-9 rounded-xl overflow-hidden flex gap-[1px] bg-slate-100 dark:bg-slate-950 p-[2px] border border-slate-200/80 dark:border-slate-800">
          {segments.map((seg) => (
            <div
              key={seg.index}
              title={`${seg.label} • ${getSegTooltipStatus(seg.type)}`}
              className={`flex-1 h-full first:rounded-l-lg last:rounded-r-lg transition-colors ${getSegColor(seg.type)}`}
            />
          ))}

          {/* Current time (Kyiv) marker */}
          {isToday && (
            <div
              style={{ left: `${nowPercent}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white pointer-events-none z-10"
              title={t('power_outages_now_marker', 'Сейчас (Киев)')}
            >
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 border-2 border-white dark:border-slate-900 -translate-x-[4px] -translate-y-[4px]" />
            </div>
          )}
        </div>

        {/* Hour scale ticks */}
        <div className="relative flex justify-between mt-1.5 px-0.5 select-none">
          {HOUR_TICKS.map((hour) => (
            <span key={hour} className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
              {String(hour).padStart(2, '0')}:00
            </span>
          ))}
        </div>
      </div>

      {/* Slot chips */}
      <div className="mt-4">
        {daySchedule?.status === 'emergency_shutdowns' ? (
          <div className="flex items-center gap-2 text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl px-3.5 py-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{t('power_outages_emergency_notice', 'В регионе действуют экстренные отключения — почасовые графики временно не применяются.')}</span>
          </div>
        ) : daySchedule?.status === 'waiting_for_schedule' || !daySchedule ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 rounded-xl px-3.5 py-2.5">
            <Clock className="w-4 h-4 shrink-0 opacity-70" />
            <span>{t('power_outages_waiting_notice', 'Оператор ещё не опубликовал график на этот день.')}</span>
          </div>
        ) : slots.length === 0 ? (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 rounded-xl px-3.5 py-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t('power_outages_no_outages_notice', 'Плановых отключений на этот день не предусмотрено.')}</span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {slots.map((slot) => {
              const startMs = Date.parse(slot.startsAt);
              const endMs = Date.parse(slot.endsAt);
              const isActive = Number.isFinite(startMs) && Number.isFinite(endMs) && nowMs >= startMs && nowMs < endMs;
              const isNext = !isActive && upcomingSlotStartsAt && slot.startsAt === upcomingSlotStartsAt;
              const durationMins = Math.max(0, (slot.endMinute || 0) - (slot.startMinute || 0));
              const isPossible = slot.type === 'possible';

              return (
                <div
                  key={`${slot.startsAt}-${slot.endsAt}`}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-rose-500 text-white border-rose-600 shadow-sm'
                      : isNext
                        ? 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-500/40'
                        : isPossible
                          ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/25'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isActive
                        ? 'bg-white'
                        : isPossible
                          ? 'bg-amber-400'
                          : 'bg-rose-500'
                    }`}
                  />
                  <span className="font-mono font-bold">
                    {slot.start} – {slot.end}
                  </span>
                  <span className={`text-[11px] ${isActive ? 'text-rose-100' : 'opacity-70'}`}>
                    ({formatDurationMinutes(durationMins, unitLabels)})
                  </span>
                  {isActive && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-white/20 px-1.5 py-0.5 rounded">
                      {t('power_outages_badge_now', 'Сейчас')}
                    </span>
                  )}
                  {isNext && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-orange-500/15 px-1.5 py-0.5 rounded">
                      {t('power_outages_badge_next', 'Далее')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PowerOutages() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();

  const [config, setConfig] = useState(() => {
    const saved = getConfigKey('powerOutagesConfig');
    return { ...DEFAULT_POWER_OUTAGES_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
  });
  const [regions, setRegions] = useState(FALLBACK_REGIONS);
  const [schedule, setSchedule] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queueSearch, setQueueSearch] = useState('');
  const [testingOverlay, setTestingOverlay] = useState(false);
  const [monitorRunning, setMonitorRunning] = useState(false);

  const configLoadedRef = useRef(false);
  const lang = (i18n.language || 'ru').toLowerCase();
  const locale = lang.startsWith('en') ? 'en-US' : lang.startsWith('ua') || lang.startsWith('uk') ? 'uk-UA' : 'ru-RU';

  const unitLabels = useMemo(
    () => ({
      h: t('power_outages_unit_h', 'ч'),
      m: t('power_outages_unit_m', 'м')
    }),
    [t]
  );

  // Live 1-second clock tick for countdown & Kyiv NOW marker
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Load persisted config from Electron main process + regions list
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (window.electronAPI?.powerOutages?.getConfig) {
          const mainCfg = await window.electronAPI.powerOutages.getConfig();
          if (active && mainCfg && typeof mainCfg === 'object') {
            setConfig((prev) => ({ ...prev, ...mainCfg }));
          }
        }
        if (window.electronAPI?.powerOutages?.getStatus) {
          const st = await window.electronAPI.powerOutages.getStatus();
          if (active && st) {
            setMonitorRunning(Boolean(st.running));
            if (st.lastSchedule) {
              setSchedule((prev) => prev || st.lastSchedule);
            }
          }
        }
      } catch {
        // Fallback to store config
      } finally {
        if (active) {
          configLoadedRef.current = true;
        }
      }
    })();

    fetchRegions()
      .then((list) => {
        if (active && Array.isArray(list) && list.length > 0) {
          setRegions(list);
        }
      })
      .catch(() => {
        // Keep FALLBACK_REGIONS
      });

    return () => {
      active = false;
    };
  }, []);

  // Subscribe to background monitor updates from main process
  useEffect(() => {
    if (!window.electronAPI?.powerOutages?.onUpdated) return undefined;
    return window.electronAPI.powerOutages.onUpdated((payload) => {
      if (payload?.schedule) {
        setSchedule(payload.schedule);
        setError(null);
      }
    });
  }, []);

  const loadSchedule = useCallback(async (regionId, queueId, { silent = false } = {}) => {
    if (!regionId) return;
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);

    try {
      const data = await fetchSchedule(regionId, queueId);
      setSchedule(data);
      if (Array.isArray(data.regions) && data.regions.length > 0) {
        setRegions(data.regions);
      }
      // If server resolved a different queue (e.g. Chernivtsi integer queues), sync silently
      if (data.queue && data.queue !== queueId) {
        setConfig((prev) => {
          const next = { ...prev, queue: data.queue };
          if (!window.electronAPI?.powerOutages?.updateConfig) {
            setConfigKey('powerOutagesConfig', next);
          }
          return next;
        });
        if (window.electronAPI?.powerOutages?.updateConfig) {
          window.electronAPI.powerOutages.updateConfig({ queue: data.queue }).catch(() => {});
        }
      }
    } catch (err) {
      const msg = String(err?.message || '');
      if (err?.name === 'AbortError' || /abort|timeout/i.test(msg)) {
        setError(t('power_outages_err_timeout', 'Превышено время ожидания ответа сервера. Попробуйте позже.'));
      } else if (/failed to fetch|networkerror|load failed|fetch failed|err_network/i.test(msg)) {
        setError(t('power_outages_err_network', 'Нет соединения с сервером графиков. Проверьте подключение к интернету.'));
      } else if (/^HTTP\s*5\d\d/i.test(msg)) {
        setError(t('power_outages_err_server', 'Сервер графиков временно недоступен. Попробуйте через пару минут.'));
      } else {
        setError(t('power_outages_load_error', 'Не удалось загрузить график отключений'));
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [t]);

  // Fetch schedule whenever region or queue changes
  useEffect(() => {
    loadSchedule(config.region, config.queue, { silent: Boolean(schedule) });
  }, [config.region, config.queue]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateConfigPatch = useCallback(async (patch) => {
    let mergedNext = null;
    setConfig((prev) => {
      mergedNext = { ...prev, ...patch };
      return mergedNext;
    });

    try {
      if (window.electronAPI?.powerOutages?.updateConfig) {
        const res = await window.electronAPI.powerOutages.updateConfig(patch);
        if (res?.success && res.config) {
          setConfig(res.config);
          setMonitorRunning(Boolean(res.config.remindersEnabled));
        }
      } else if (mergedNext) {
        setConfigKey('powerOutagesConfig', mergedNext);
        setMonitorRunning(Boolean(mergedNext.remindersEnabled));
      }
    } catch {
      if (mergedNext) {
        setConfigKey('powerOutagesConfig', mergedNext);
      }
    }
  }, []);

  const handleRegionChange = (newRegionId) => {
    const regionObj = regions.find((r) => r.id === newRegionId);
    const nextQueues = regionObj?.defaultQueues || [];
    const nextQueue = nextQueues.includes(config.queue) ? config.queue : (nextQueues[0] || '1.1');
    setQueueSearch('');
    updateConfigPatch({ region: newRegionId, queue: nextQueue });
  };

  const handleQueueChange = (newQueue) => {
    updateConfigPatch({ queue: newQueue });
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (config.remindersEnabled && window.electronAPI?.powerOutages?.checkNow) {
        const res = await window.electronAPI.powerOutages.checkNow();
        if (res?.success && res.schedule) {
          setSchedule(res.schedule);
          setError(null);
          return;
        }
      }
      await loadSchedule(config.region, config.queue, { silent: true });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleHideTab = () => {
    setConfigKey('hidePowerOutagesTab', true);
    addNotification(
      t('power_outages_hidden_toast', 'Вкладка скрыта. Вы можете вернуть её в Настройках.'),
      'info'
    );
    navigate('/');
  };

  const handleTestOverlay = async () => {
    if (testingOverlay) return;
    setTestingOverlay(true);
    try {
      if (window.electronAPI?.powerOutages?.testOverlay) {
        const res = await window.electronAPI.powerOutages.testOverlay();
        if (res && res.success === false) {
          addNotification(res.error || t('power_outages_test_error', 'Не удалось показать оверлей'), 'error');
        } else {
          addNotification(t('power_outages_test_sent', 'Тестовое оверлей-уведомление отправлено'), 'success');
        }
      } else if (window.electronAPI?.overlay?.test) {
        await window.electronAPI.overlay.test({ type: 'power_outage', sound: config.soundEnabled, position: config.overlayPosition });
        addNotification(t('power_outages_test_sent', 'Тестовое оверлей-уведомление отправлено'), 'success');
      } else {
        addNotification(t('power_outages_test_electron_only', 'Оверлей доступен в десктоп-приложении Industrial Hub'), 'info');
      }
    } catch {
      addNotification(t('power_outages_test_error', 'Не удалось показать оверлей'), 'error');
    } finally {
      setTimeout(() => setTestingOverlay(false), 1200);
    }
  };

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === config.region) || schedule?.region || regions[0],
    [regions, config.region, schedule?.region]
  );

  const availableQueues = useMemo(() => {
    if (schedule?.region?.id === config.region && Array.isArray(schedule?.queues) && schedule.queues.length > 0) {
      return schedule.queues;
    }
    return selectedRegion?.defaultQueues || ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];
  }, [schedule, config.region, selectedRegion]);

  const filteredQueues = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return availableQueues;
    return availableQueues.filter((item) => item.toLowerCase().includes(q));
  }, [availableQueues, queueSearch]);

  const kyivTime = useMemo(() => getKyivTimeInfo(nowMs), [nowMs]);

  const live = useMemo(() => {
    if (!schedule) {
      return { currentStatus: 'unknown', nextEvent: null, activeSlot: null, upcomingSlot: null };
    }
    return computeLiveStatus(schedule.todaySchedule, schedule.tomorrowSchedule, nowMs);
  }, [schedule, nowMs]);

  const statusMeta = useMemo(() => {
    switch (live.currentStatus) {
      case 'on':
        return {
          label: t('power_outages_status_on', 'Свет есть'),
          icon: CheckCircle2,
          badgeBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
          cardGlow: 'border-emerald-200/80 dark:border-emerald-500/25',
          iconBox: 'bg-emerald-500 text-white shadow-emerald-500/30'
        };
      case 'off':
        return {
          label: t('power_outages_status_off', 'Плановое отключение'),
          icon: ZapOff,
          badgeBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
          cardGlow: 'border-rose-200/80 dark:border-rose-500/30',
          iconBox: 'bg-rose-500 text-white shadow-rose-500/30'
        };
      case 'possible_off':
        return {
          label: t('power_outages_status_possible', 'Возможное отключение'),
          icon: AlertTriangle,
          badgeBg: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
          cardGlow: 'border-amber-200/80 dark:border-amber-500/30',
          iconBox: 'bg-amber-500 text-white shadow-amber-500/30'
        };
      case 'emergency':
        return {
          label: t('power_outages_status_emergency', 'Экстренные отключения'),
          icon: ShieldAlert,
          badgeBg: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/40',
          cardGlow: 'border-red-300 dark:border-red-500/40',
          iconBox: 'bg-red-600 text-white shadow-red-600/30'
        };
      default:
        return {
          label: t('power_outages_status_unknown', 'Ожидание графика'),
          icon: Clock,
          badgeBg: 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700',
          cardGlow: 'border-slate-200 dark:border-slate-800',
          iconBox: 'bg-slate-500 text-white shadow-slate-500/20'
        };
    }
  }, [live.currentStatus, t]);

  const StatusIcon = statusMeta.icon;

  const formattedUpdatedAt = useMemo(() => {
    if (!schedule?.updatedAt) return '—';
    try {
      return new Date(schedule.updatedAt).toLocaleString(locale, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return schedule.updatedAt;
    }
  }, [schedule?.updatedAt, locale]);

  return (
    <div className="mb-10 max-w-6xl mx-auto w-full animate-main-fade-in space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            onClick={() => navigate('/')}
            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-400 hover:text-orange-500 transition-colors cursor-pointer"
            title={t('back', 'Назад')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-11 h-11 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0">
            <RustItemIcon shortname="electric.battery.rechargable.large" fallbackIcon={PlugZap} className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('power_outages_title', 'Відключення світла')}
              </h2>
              <UaFlag className="w-7 h-5" />
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('power_outages_subtitle', 'Актуальные графики отключений по Украине и оверлей-напоминания')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleManualRefresh}
            disabled={isLoading || isRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:text-orange-500 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading || isRefreshing ? 'animate-spin' : ''}`} />
            <span>{t('power_outages_refresh', 'Обновить')}</span>
          </button>
          <button
            onClick={handleHideTab}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-500/30 transition-colors cursor-pointer"
            title={t('power_outages_hide_tab_hint', 'Скрыть эту вкладку с главной (можно вернуть в Настройках)')}
          >
            <EyeOff className="w-4 h-4" />
            <span>{t('power_outages_hide_tab', 'Скрыть вкладку')}</span>
          </button>
        </div>
      </div>

      {/* Operator Notice Banner */}
      {schedule?.notice && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-900 dark:text-amber-200 text-sm">
          <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="leading-relaxed whitespace-pre-line">{schedule.notice}</div>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={handleManualRefresh}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {t('power_outages_retry', 'Повторить')}
          </button>
        </div>
      )}

      {/* Top Row: Current Status (7 cols) + Location Selector (5 cols) */}
      {isLoading && !schedule ? (
        <PowerOutagesSkeleton statusText={t('loading_connecting_server', 'Подключение к серверу...')} />
      ) : (
      <>
      {isRefreshing && (
        <div>
          <LoadingStatusBadge text={t('loading_data', 'Загрузка данных...')} />
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Status & Live Countdown Card */}
        <div className={`lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border p-6 flex flex-col justify-between gap-5 ${statusMeta.cardGlow}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg shrink-0 ${statusMeta.iconBox}`}>
                <StatusIcon className="w-7 h-7" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                  {t('power_outages_current_status', 'Текущий статус')}
                </div>
                <div className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                  {isLoading && !schedule ? t('power_outages_loading', 'Загрузка графика...') : statusMeta.label}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {getRegionDisplayName(selectedRegion, lang)}
                  </span>
                  <span>•</span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-700 dark:text-slate-200">
                    {t('power_outages_queue_short', 'Очередь')} {schedule?.queue || config.queue}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-orange-500" />
                <span>{t('power_outages_kyiv_time', 'Киев')}: {kyivTime.hhmm}</span>
              </div>
              {schedule?.stale && (
                <div className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {t('power_outages_stale_badge', 'Данные из кэша')}
                </div>
              )}
            </div>
          </div>

          {/* Live Countdown Block */}
          <div className="bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/70 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
            {live.nextEvent ? (
              <>
                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    {live.nextEvent.type === 'off'
                      ? live.nextEvent.slotType === 'possible'
                        ? t('power_outages_next_possible_off', 'До возможного отключения')
                        : t('power_outages_next_off', 'До ближайшего отключения')
                      : t('power_outages_next_on', 'До включения света')}
                  </div>
                  <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {t('power_outages_at_time', 'По графику в')}{' '}
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{live.nextEvent.time}</span>
                  </div>
                </div>
                <div className={`text-3xl font-mono font-black tracking-tight tabular-nums ${
                  live.nextEvent.type === 'off'
                    ? live.nextEvent.inMinutes <= 15
                      ? 'text-rose-500'
                      : 'text-orange-500'
                    : 'text-emerald-500'
                }`}>
                  {formatCountdown(live.nextEvent.remainingMs)}
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-500 dark:text-slate-400">
                {live.currentStatus === 'emergency'
                  ? t('power_outages_countdown_emergency', 'Время восстановления неизвестно — действуют экстренные отключения.')
                  : t('power_outages_countdown_none', 'Ближайших плановых отключений по доступному графику нет.')}
              </div>
            )}
          </div>

          {/* Source & Updated Metadata */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('power_outages_source', 'Источник')}:</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {getSourceDisplayName(schedule?.source)}
              </span>
            </div>
            <div>
              {t('power_outages_updated_at', 'Обновлено')}:{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{formattedUpdatedAt}</span>
            </div>
          </div>
        </div>

        {/* Location Selector Card */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('power_outages_location_title', 'Локация и очередь')}
            </h3>
          </div>

          {/* Region / City Dropdown */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              {t('power_outages_region_label', 'Область / Город / Оператор')}
            </label>
            <div className="relative">
              <select
                value={config.region}
                onChange={(e) => handleRegionChange(e.target.value)}
                className="w-full appearance-none bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 pr-9 text-sm font-medium text-slate-800 dark:text-slate-200 outline-none focus:border-orange-500 cursor-pointer transition-colors"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {getRegionDisplayName(r, lang)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            {selectedRegion?.operator && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate" title={selectedRegion.operator}>
                {t('power_outages_operator_label', 'Оператор')}:{' '}
                <span className="font-medium text-slate-700 dark:text-slate-300">{selectedRegion.operator}</span>
              </p>
            )}
          </div>

          {/* Queue / Group Selector */}
          <div className="flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('power_outages_queue_label', 'Очередь / Группа')}
              </label>
              <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                {availableQueues.length} {t('power_outages_queues_count', 'групп')}
              </span>
            </div>

            {availableQueues.length <= 16 ? (
              <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-4 gap-1.5">
                {availableQueues.map((q) => {
                  const selected = q === (schedule?.queue || config.queue);
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleQueueChange(q)}
                      className={`py-2 px-2 rounded-xl text-xs font-mono font-bold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-orange-400'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder={t('power_outages_queue_search', 'Поиск группы (напр. 12.1)...')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-orange-500"
                  />
                </div>
                <div className="relative">
                  <select
                    value={availableQueues.includes(config.queue) ? config.queue : (availableQueues[0] || '')}
                    onChange={(e) => handleQueueChange(e.target.value)}
                    className="w-full appearance-none bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 pr-9 text-sm font-mono font-bold text-slate-800 dark:text-slate-200 outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {(filteredQueues.length > 0 ? filteredQueues : availableQueues).map((q) => (
                      <option key={q} value={q}>
                        {t('power_outages_queue_short', 'Очередь')} {q}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-500/35 border border-emerald-500/40" />
          {t('power_outages_legend_on', 'Свет есть')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-rose-500/85" />
          {t('power_outages_legend_definite', 'Плановое отключение')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-amber-400/85" />
          {t('power_outages_legend_possible', 'Возможное отключение')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-red-600" />
          {t('power_outages_legend_emergency', 'Экстренное отключение')}
        </span>
      </div>

      {/* Today & Tomorrow Timelines */}
      <div className="space-y-4">
        <DayTimelineCard
          title={t('power_outages_today', 'Сегодня')}
          daySchedule={schedule?.todaySchedule}
          isToday={true}
          kyivTotalMinutes={kyivTime.totalMinutes}
          nowMs={nowMs}
          upcomingSlotStartsAt={live.upcomingSlot?.startsAt}
          t={t}
          locale={locale}
          unitLabels={unitLabels}
        />
        <DayTimelineCard
          title={t('power_outages_tomorrow', 'Завтра')}
          daySchedule={schedule?.tomorrowSchedule}
          isToday={false}
          kyivTotalMinutes={0}
          nowMs={nowMs}
          upcomingSlotStartsAt={live.upcomingSlot?.startsAt}
          t={t}
          locale={locale}
          unitLabels={unitLabels}
        />
      </div>

      {/* Overlay Reminders Settings Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              config.remindersEnabled
                ? 'bg-orange-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}>
              {config.remindersEnabled ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {t('power_outages_reminders_title', 'Оверлей-напоминания об отключениях')}
                </h3>
                <InfoTooltip text={t('power_outages_reminders_tooltip', 'Фоновая проверка каждые 5 минут; работает даже когда приложение свёрнуто в трей.')} size="xs" />
                <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  config.remindersEnabled || monitorRunning
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}>
                  {config.remindersEnabled
                    ? t('power_outages_monitor_active', 'Фоновый мониторинг активен')
                    : t('power_outages_monitor_off', 'Выключено')}
                </span>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {t('power_outages_reminders_desc', 'Уведомления поверх окон и игр перед отключением света.')}
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={Boolean(config.remindersEnabled)}
              onChange={(e) => updateConfigPatch({ remindersEnabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-12 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-6 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-orange-500 transition-colors" />
          </label>
        </div>

        {/* Individual Reminder Toggles */}
        <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 transition-opacity ${config.remindersEnabled ? 'opacity-100' : 'opacity-60'}`}>
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('power_outages_remind_15_title', 'За 15 минут до отключения')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('power_outages_remind_15_desc', 'Заранее предупредит о скором отключении света')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.remind15Min)}
              onChange={(e) => updateConfigPatch({ remind15Min: e.target.checked })}
              className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('power_outages_remind_5_title', 'За 5 минут до отключения')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('power_outages_remind_5_desc', 'Срочное напоминание вернуться на базу / сохранить прогресс')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.remind5Min)}
              onChange={(e) => updateConfigPatch({ remind5Min: e.target.checked })}
              className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('power_outages_remind_emergency_title', 'Экстренные отключения и изменения')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('power_outages_remind_emergency_desc', 'Уведомлять при аварийных отключениях или обновлении слотов')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.remindEmergency)}
              onChange={(e) => updateConfigPatch({ remindEmergency: e.target.checked })}
              className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer hover:border-orange-300 dark:hover:border-orange-500/40 transition-colors">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t('power_outages_remind_on_title', 'Скорое включение света (за 5 мин)')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('power_outages_remind_on_desc', 'Напомнит перед возвращением электричества по графику')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.remindPowerOn)}
              onChange={(e) => updateConfigPatch({ remindPowerOn: e.target.checked })}
              className="w-4 h-4 accent-orange-500 rounded cursor-pointer shrink-0"
            />
          </label>
        </div>

        {/* Sound, Position & Test Button */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => updateConfigPatch({ soundEnabled: !config.soundEnabled })}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                config.soundEnabled
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-800'
              }`}
            >
              {config.soundEnabled ? <Volume2 className="w-4 h-4 text-orange-500" /> : <VolumeX className="w-4 h-4" />}
              <span>
                {config.soundEnabled
                  ? t('power_outages_sound_on', 'Звук включён')
                  : t('power_outages_sound_off', 'Без звука')}
              </span>
            </button>

            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => updateConfigPatch({ overlayPosition: 'top-center' })}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  config.overlayPosition === 'top-center'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {t('power_outages_pos_center', 'Сверху по центру')}
              </button>
              <button
                type="button"
                onClick={() => updateConfigPatch({ overlayPosition: 'top-right' })}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  config.overlayPosition === 'top-right'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {t('power_outages_pos_right', 'Сверху справа')}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestOverlay}
            disabled={testingOverlay}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.98] text-white text-sm font-semibold shadow-sm transition-[background-color,transform] disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{t('power_outages_test_btn', 'Проверить уведомление')}</span>
          </button>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
