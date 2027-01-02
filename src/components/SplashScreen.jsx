import React, { useEffect, useState, useRef } from 'react';
import { Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { checkUpdates } from '../utils/SmartPatcher';

export default function SplashScreen({ onComplete }) {
  const { t } = useTranslation();
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [updateStatus, setUpdateStatus] = useState(null);
  const [progressData, setProgressData] = useState(null);
  const [downloadSpeed, setDownloadSpeed] = useState(0); // bytes per second
  const lastTickRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    let fadeTimer = null;
    let completeTimer = null;
    let relaunchTimer = null;
    let maxWaitTimer = null;
    let hasDownloadStarted = false;
    let didFinish = false;

    const finishSplash = (minWaitMs = 0) => {
      if (!isMounted || didFinish) return;
      didFinish = true;
      if (maxWaitTimer) {
        clearTimeout(maxWaitTimer);
        maxWaitTimer = null;
      }
      setUpdateStatus(null);
      setProgressData(null);

      fadeTimer = setTimeout(() => {
        if (isMounted) setIsFadingOut(true);
      }, minWaitMs);

      completeTimer = setTimeout(() => {
        if (isMounted) onComplete();
      }, minWaitMs + 300);
    };

    let cleanupIpc = null;
    if (window.electronAPI?.ipcRenderer?.onUpdateProgress) {
      cleanupIpc = window.electronAPI.ipcRenderer.onUpdateProgress((data) => {
        if (!isMounted) return;
        if (data && data.status !== 'error') {
          hasDownloadStarted = true;
          if (maxWaitTimer) {
            clearTimeout(maxWaitTimer);
            maxWaitTimer = null;
          }
        }
        setProgressData(data);

        const now = Date.now();
        const bytes = Number(data?.downloadedBytes) || 0;
        if (!lastTickRef.current) {
          lastTickRef.current = { bytes, time: now };
        } else if (now - lastTickRef.current.time > 1000) {
          const bytesDiff = Math.max(0, bytes - lastTickRef.current.bytes);
          const timeDiffSec = (now - lastTickRef.current.time) / 1000;
          setDownloadSpeed(bytesDiff / timeDiffSec);
          lastTickRef.current = { bytes, time: now };
        }
      });
    }

    maxWaitTimer = setTimeout(() => {
      if (!hasDownloadStarted && isMounted && !didFinish) {
        finishSplash(0);
      }
    }, 4500);

    const runUpdates = async () => {
      setUpdateStatus('checking');
      const startTime = Date.now();

      const result = await checkUpdates();

      if (!isMounted || didFinish) return;

      if (result && result.updated > 0 && !result.deferredRestart) {
        if (maxWaitTimer) {
          clearTimeout(maxWaitTimer);
          maxWaitTimer = null;
        }
        didFinish = true;
        setProgressData((prev) => ({ ...prev, status: 'success' }));
        setUpdateStatus('done');

        relaunchTimer = setTimeout(() => {
          if (result.requiresRestart && window.electronAPI?.app?.relaunch) {
            window.electronAPI.app.relaunch();
          } else {
            window.location.reload();
          }
        }, 1500);
      } else {
        const elapsed = Date.now() - startTime;
        const remainingToFade = Math.max(0, 750 - elapsed);
        finishSplash(remainingToFade);
      }
    };

    runUpdates();

    return () => {
      isMounted = false;
      if (cleanupIpc) cleanupIpc();
      if (maxWaitTimer) clearTimeout(maxWaitTimer);
      if (fadeTimer) clearTimeout(fadeTimer);
      if (completeTimer) clearTimeout(completeTimer);
      if (relaunchTimer) clearTimeout(relaunchTimer);
    };
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#F8F9FA] dark:bg-slate-950 transition-opacity duration-300 ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center justify-center gap-5">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-orange-500 flex items-center justify-center shrink-0">
            <Wrench className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            {t('app_title')}
          </h1>
        </div>

        <div className="mt-4 flex flex-col gap-3 w-64 md:w-80 min-h-[56px] items-center justify-center">
          {progressData && progressData.status !== 'success' && progressData.status !== 'error' && (
            <div className="w-full flex flex-col gap-2">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-500 dark:text-slate-400">
                  {t('splash_downloading', 'Загрузка обновления...')}
                </span>
                <span className="text-slate-700 dark:text-slate-300 font-mono">
                  {progressData.totalBytes
                    ? Math.round((progressData.downloadedBytes / progressData.totalBytes) * 100)
                    : 0}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ease-out ${
                    downloadSpeed > 0 && downloadSpeed < 1024 * 50 ? 'bg-amber-500' : 'bg-orange-500'
                  }`}
                  style={{
                    width: `${
                      progressData.totalBytes
                        ? Math.max(5, (progressData.downloadedBytes / progressData.totalBytes) * 100)
                        : 0
                    }%`
                  }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>
                  {progressData.currentFile === 'Применение обновления...'
                    ? t('splash_applying_update')
                    : progressData.currentFile || ''}
                </span>
                <span>{(downloadSpeed / 1024 / 1024).toFixed(2)} MB/s</span>
              </div>
            </div>
          )}

          {progressData && progressData.status === 'error' && (
            <p className="mt-2 text-sm text-red-500 font-medium">
              {t('splash_error', 'Ошибка загрузки обновления.')}
            </p>
          )}

          {updateStatus === 'done' && (
            <p className="mt-2 text-sm text-emerald-500 font-medium">
              {t('splash_restarting', 'Обновление установлено. Перезапуск...')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
