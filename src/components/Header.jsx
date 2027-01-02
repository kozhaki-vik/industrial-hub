import React from 'react';
import { LayoutDashboard, Settings, Wrench, Bell, Download, User, RefreshCw, ExternalLink, LogOut, HelpCircle } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useNetwork } from '../contexts/NetworkContext';
import { useAccount } from '../contexts/AccountContext';
import TicketChatModal from './TicketChatModal';
import FeedbackButton from './FeedbackButton';
import RustItemIcon from './RustItemIcon';

export default function Header() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { status, onlineCount, unreadAdminCount, updateProgress, deferredUpdatePayload } = useNetwork();
  const {
    user: accountUser,
    isAuthenticated: isAccountLoggedIn,
    syncStatus,
    openAuthModal,
    logout: logoutAccount,
    syncNow,
    openWebCabinet
  } = useAccount();
  const [isChatOpen, setIsChatOpen] = React.useState(false);
  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const profileRef = React.useRef(null);

  React.useEffect(() => {
    if (!isProfileOpen) return;
    const handleClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isProfileOpen]);

  const isDownloading = updateProgress?.status === 'downloading' || updateProgress?.status === 'extracting';
  const downloadPercent = updateProgress?.totalBytes 
    ? Math.min(100, Math.max(0, Math.round((updateProgress.downloadedBytes / updateProgress.totalBytes) * 100))) 
    : (updateProgress?.status === 'extracting' ? 100 : 0);

  const isConveyorsRoute = location.pathname === '/conveyors';
  const isClanRoute = location.pathname === '/clan';
  const bgClasses = isConveyorsRoute 
    ? "bg-[#F8F9FA] dark:bg-slate-950" 
    : "bg-white/95 dark:bg-slate-950/95";

  return (
    <header className={`sticky top-0 z-50 h-14 shrink-0 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center px-4 sm:px-6 transition-colors duration-300 ${bgClasses}`}>
      <div className={`flex items-center gap-2 w-full ${isClanRoute ? 'px-2' : 'max-w-7xl 2xl:max-w-[1800px] mx-auto'}`}>
        <NavLink to="/" className="flex items-center gap-2.5 hover:opacity-85 transition-opacity shrink-0">
          <div className="w-7 h-7 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
            <RustItemIcon shortname="industrial.conveyor" fallbackIcon={Wrench} className="w-5 h-5" fallbackClassName="text-white" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">{t('app_title')}</h1>
        </NavLink>
        
        <nav className="ml-4 lg:ml-8 flex items-center gap-3.5 lg:gap-5 shrink-0">
          <NavLink 
            to="/" 
            className={({ isActive }) => `text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${isActive ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
          >
            <RustItemIcon shortname="cupboard.tool" fallbackIcon={LayoutDashboard} className="w-4 h-4 shrink-0" /> {t('nav_dashboard')}
          </NavLink>
          <NavLink 
            to="/settings" 
            className={({ isActive }) => `text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${isActive ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
          >
            <RustItemIcon shortname="gears" fallbackIcon={Settings} className="w-4 h-4 shrink-0" /> {t('nav_settings')}
          </NavLink>
          <NavLink 
            to="/faq" 
            className={({ isActive }) => `text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${isActive ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
          >
            <RustItemIcon shortname="note" fallbackIcon={HelpCircle} className="w-4 h-4 shrink-0" /> {t('nav_faq', 'FAQ')}
          </NavLink>
        </nav>

        {/* Online Status */}
        <div className="ml-auto flex items-center gap-2 shrink-0">
          {updateProgress?.status === 'deferred' && deferredUpdatePayload && (
            <button 
              onClick={() => {
                if (window.electronAPI && window.electronAPI.ipcRenderer) {
                  window.electronAPI.ipcRenderer.invoke('network:apply-deferred-update', deferredUpdatePayload);
                }
              }}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-blue-600 hover:bg-blue-500 active:scale-95 transition-[background-color,transform] rounded-lg text-white text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {t('update_restart_now', 'Обновить сейчас')}
              </span>
            </button>
          )}

          {status === 'online' && (
            <div 
              className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-slate-100/80 dark:bg-slate-800/50 rounded-full text-xs text-slate-600 dark:text-slate-300 transition-colors"
              title={isDownloading ? t('header_downloading_update', 'Загрузка обновления: {{percent}}%', { percent: downloadPercent }) : undefined}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isDownloading ? 'bg-blue-500' : 'bg-emerald-500'}`} />
              <span className="font-medium">
                {t('online_count')} {onlineCount.toLocaleString()}{isDownloading ? ` (${downloadPercent}%)` : ''}
              </span>
            </div>
          )}
          {status === 'connecting' && (
            <div 
              className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-slate-100/80 dark:bg-slate-800/50 rounded-full text-xs text-amber-600 dark:text-amber-400 transition-colors"
              title={isDownloading ? t('header_downloading_update', 'Загрузка обновления: {{percent}}%', { percent: downloadPercent }) : undefined}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isDownloading ? 'bg-blue-500' : 'bg-amber-500'}`} />
              <span className="font-medium">
                {t('status_connecting', 'Подключение...')}{isDownloading ? ` (${downloadPercent}%)` : ''}
              </span>
            </div>
          )}
          {status === 'restarting' && (
            <div
              className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-slate-100/80 dark:bg-slate-800/50 rounded-full text-xs text-sky-600 dark:text-sky-400 transition-colors cursor-default"
              title={
                isDownloading
                  ? t('header_downloading_update', 'Загрузка обновления: {{percent}}%', { percent: downloadPercent })
                  : t('status_restarting_tooltip', 'Сервер обновляется и скоро восстановит соединение')
              }
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isDownloading ? 'bg-blue-500' : 'bg-sky-500'}`} />
              <span className="font-medium">
                {t('status_restarting', 'Перезапуск...')}{isDownloading ? ` (${downloadPercent}%)` : ''}
              </span>
            </div>
          )}
          {status === 'offline' && (
            <div 
              className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-slate-100/80 dark:bg-slate-800/50 rounded-full text-xs text-slate-400 dark:text-slate-500 transition-colors"
              title={isDownloading ? t('header_downloading_update', 'Загрузка обновления: {{percent}}%', { percent: downloadPercent }) : undefined}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isDownloading ? 'bg-blue-500' : 'bg-slate-400'}`} />
              <span className="font-medium">
                {t('status_offline', 'Не в сети')}{isDownloading ? ` (${downloadPercent}%)` : ''}
              </span>
            </div>
          )}
          
          <FeedbackButton />

          {status === 'online' && (
            <button 
              onClick={() => setIsChatOpen(true)}
              className="relative p-1.5 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ml-1 cursor-pointer"
              title={t('support_chats', 'Поддержка / Чаты')}
            >
              <Bell className="w-4 h-4" />
              {unreadAdminCount > 0 && (
                <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-white dark:ring-slate-900" />
              )}
            </button>
          )}

          {/* Optional Website Account Profile Button */}
          <div className="relative" ref={profileRef}>
            {!isAccountLoggedIn ? (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={t('account_header_login_tooltip', 'Войти в аккаунт сайта (необязательно)')}
              >
                <User className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen((v) => !v)}
                  className="relative flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 hover:border-orange-500 transition-colors overflow-hidden cursor-pointer"
                  title={accountUser?.displayName || accountUser?.username || t('account_settings_title', 'Аккаунт сайта')}
                >
                  {accountUser?.avatarUrl ? (
                    <img src={accountUser.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="w-full h-full bg-orange-500/15 text-orange-600 dark:text-orange-400 text-xs font-bold flex items-center justify-center">
                      {(accountUser?.displayName || accountUser?.username || 'U').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-950 ${
                      syncStatus === 'error' || syncStatus === 'conflict'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                </button>

                {isProfileOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-50 animate-main-fade-in">
                    <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {accountUser?.displayName || accountUser?.username}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {accountUser?.email || (accountUser?.username ? `@${accountUser.username}` : '')}
                      </div>
                    </div>
                    {(syncStatus === 'error' || syncStatus === 'conflict') && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileOpen(false);
                          syncNow();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{syncStatus === 'conflict' ? t('conv_sync_status_conflict', 'Требуется выбор') : t('conv_sync_retry', 'Повторить')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        openWebCabinet();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('account_open_cabinet', 'Личный кабинет на сайте')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('nav_settings', 'Настройки')}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        logoutAccount();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t('account_logout_btn', 'Выйти из аккаунта')}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <TicketChatModal isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
    </header>
  );
}
