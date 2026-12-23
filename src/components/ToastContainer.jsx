import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNotification } from '../contexts/NotificationContext';
import { X, CheckCircle2, AlertCircle, AlertTriangle, Info, Shield } from 'lucide-react';

const USER_TOAST_STYLES = {
  success: {
    Icon: CheckCircle2,
    border: 'border-emerald-200 dark:border-emerald-800/70',
    iconPill: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    progress: 'bg-emerald-500',
  },
  error: {
    Icon: AlertCircle,
    border: 'border-red-200 dark:border-red-800/70',
    iconPill: 'bg-red-500/15 text-red-600 dark:text-red-400',
    progress: 'bg-red-500',
  },
  warning: {
    Icon: AlertTriangle,
    border: 'border-amber-200 dark:border-amber-800/70',
    iconPill: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    progress: 'bg-amber-500',
  },
  info: {
    Icon: Info,
    border: 'border-sky-200 dark:border-sky-800/70',
    iconPill: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    progress: 'bg-sky-500',
  },
};

const ToastContainer = () => {
  const { t } = useTranslation();
  const {
    userToasts,
    adminNotifications,
    removeNotification,
    removeAdminNotification,
  } = useNotification();

  if (userToasts.length === 0 && adminNotifications.length === 0) return null;

  return (
    <>
      {userToasts.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[110] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-md">
          {userToasts.map((toast) => {
            const style = USER_TOAST_STYLES[toast.type] || USER_TOAST_STYLES.info;
            const { Icon } = style;

            return (
              <div
                key={toast.id}
                role={toast.type === 'error' ? 'alert' : 'status'}
                className={`pointer-events-auto bg-white dark:bg-slate-900 border ${style.border} shadow-lg rounded-2xl overflow-hidden relative flex items-center gap-2.5 pl-2.5 pr-2 py-2 max-w-full text-slate-800 dark:text-slate-100 ${
                  toast.closing ? 'animate-user-toast-out' : 'animate-user-toast-in'
                }`}
              >
                <div className={`shrink-0 w-7 h-7 rounded-xl flex items-center justify-center ${style.iconPill}`}>
                  <Icon className="w-4 h-4" />
                </div>

                <div className="min-w-0 flex-1 pr-1">
                  {toast.title && (
                    <div className="text-[11px] font-bold leading-tight mb-0.5 text-slate-900 dark:text-white truncate">
                      {toast.title}
                    </div>
                  )}
                  <p className="text-xs sm:text-[13px] font-medium leading-snug break-words">
                    {toast.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => removeNotification(toast.id)}
                  className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {toast.duration > 0 && (
                  <div
                    key={toast.refreshKey || 0}
                    className={`absolute bottom-0 left-0 right-0 h-[2px] ${style.progress} animate-user-toast-progress`}
                    style={{ animationDuration: `${toast.duration}ms` }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {adminNotifications.length > 0 && (
        <div className="fixed bottom-16 right-6 z-[105] flex flex-col gap-3 pointer-events-none max-w-sm w-full">
          {adminNotifications.map((notif) => {
            const isError = notif.type === 'error';
            const isSuccess = notif.type === 'success';
            const isWarning = notif.type === 'warning';

            return (
              <div
                key={notif.id}
                role="alert"
                className={`pointer-events-auto flex items-start gap-3 p-4 rounded-xl shadow-lg border ${
                  isError
                    ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-900/70 text-red-800 dark:text-red-200'
                    : isSuccess
                      ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                      : isWarning
                        ? 'bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-900/70 text-amber-800 dark:text-amber-200'
                        : 'bg-indigo-50 dark:bg-indigo-950 border-indigo-200 dark:border-indigo-900/70 text-indigo-800 dark:text-indigo-200'
                } ${notif.closing ? 'animate-admin-notif-out' : 'animate-admin-notif-in'}`}
              >
                <div className="shrink-0 mt-0.5">
                  <Shield
                    className={`w-5 h-5 ${
                      isError
                        ? 'text-red-500'
                        : isSuccess
                          ? 'text-emerald-500'
                          : isWarning
                            ? 'text-amber-500'
                            : 'text-indigo-500'
                    }`}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-bold mb-1">
                    {notif.title || t('toast_admin_title', 'Сообщение от администрации')}
                  </h4>
                  <p className="text-xs opacity-90 leading-relaxed whitespace-pre-wrap break-words">
                    {notif.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => removeAdminNotification(notif.id)}
                  className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

export default ToastContainer;
