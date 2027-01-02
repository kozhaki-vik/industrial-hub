import React, { useState, useEffect } from 'react';
import { HashRouter, Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom';
import Header from './components/Header';
import Dashboard from './views/Dashboard';
import Settings from './views/Settings';
import SplashScreen from './components/SplashScreen';
import RustPathModal from './components/RustPathModal';
import InitialSetupModal from './components/InitialSetupModal';
import ReleaseNotesModal from './components/ReleaseNotesModal';
import ConfirmModal from './components/ConfirmModal';
import { ThemeProvider } from './contexts/ThemeContext';
import { getConfigKey, setConfigKey } from './services/store';
import { autoDetectRustPath } from './services/rustPath';

// New Views
import Conveyors from './views/Conveyors';
import Gamma from './views/Gamma';
import Graphics from './views/Graphics';
import Binds from './views/Binds';
import Developer from './views/Developer';
import ClanManager from './views/ClanManager';
import Electricity from './views/Electricity';
import Cleaner from './views/Cleaner';
import PowerOutages from './views/PowerOutages';
import Devices from './views/Devices';
import SeasonalEffects from './views/SeasonalEffects';
import FaqPage from './views/FaqPage';
import { GammaProvider } from './contexts/GammaContext';
import { initAnalytics } from './services/analytics';
import ErrorBoundary from './components/ErrorBoundary';

import { NetworkProvider, useNetwork } from './contexts/NetworkContext';
import { AccountProvider } from './contexts/AccountContext';
import AccountAuthModal from './components/AccountAuthModal';
import ConveyorSyncModal from './components/ConveyorSyncModal';

function RouteTracker() {
  const location = useLocation();
  const navigate = useNavigate();
  const network = useNetwork();
  const sendTelemetry = network?.sendTelemetry;
  
  useEffect(() => {
    sendTelemetry?.({ 
      route: location.pathname,
      timestamp: Date.now()
    });

    // Track visited tabs for onboarding glow
    import('./services/store').then(({ addVisitedTab }) => {
      addVisitedTab(location.pathname);
    });
  }, [location.pathname, sendTelemetry]);

  useEffect(() => {
    if (!window.electronAPI?.battery?.onOpenTab) return;
    return window.electronAPI.battery.onOpenTab((data) => {
      navigate('/devices', { state: { highlightDeviceId: data?.deviceId || null } });
    });
  }, [navigate]);
  
  return null;
}

function AppMain() {
  const location = useLocation();
  const isClan = location.pathname === '/clan';
  const isConveyors = location.pathname === '/conveyors';
  const isViewportLocked = isClan || isConveyors;

  return (
    <div className={`min-h-screen bg-[#F8F9FA] dark:bg-slate-950 transition-colors duration-300 animate-main-fade-in ${isViewportLocked ? 'h-screen overflow-hidden flex flex-col' : ''}`}>
      <Header />
      <main className={`w-full ${isClan ? 'flex-1 px-2 sm:px-4 xl:px-6 py-2 sm:py-3 min-h-0 overflow-hidden flex flex-col' : isConveyors ? 'flex-1 max-w-7xl 2xl:max-w-[1800px] mx-auto px-6 pt-6 pb-8 min-h-0 overflow-hidden flex flex-col' : 'max-w-7xl 2xl:max-w-[1800px] mx-auto px-6 py-8'}`}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/conveyors" element={<Conveyors />} />
          <Route path="/monuments" element={<Navigate to="/" replace />} />
          <Route path="/electricity" element={<Electricity />} />
          <Route path="/graphics" element={<Graphics />} />
          <Route path="/servers" element={<Navigate to="/" replace />} />
          <Route path="/binds" element={<Binds />} />
          <Route path="/developer" element={<Developer />} />
          <Route path="/gamma" element={<Gamma />} />
          <Route path="/clan" element={<ClanManager />} />
          <Route path="/cleaner" element={<Cleaner />} />
          <Route path="/power-outages" element={<PowerOutages />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/seasonal" element={<SeasonalEffects />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

import { NotificationProvider } from './contexts/NotificationContext';
import ToastContainer from './components/ToastContainer';

function App() {
  const [isStarting, setIsStarting] = useState(true);
  const [showRustModal, setShowRustModal] = useState(false);
  const [showInitialSetupModal, setShowInitialSetupModal] = useState(false);
  useEffect(() => {
    initAnalytics();
    window.electronAPI?.assets?.sync?.().catch(() => {});
    const savedLang = localStorage.getItem('industrial-hub-lang');
    if (savedLang) {
      setConfigKey('language', savedLang);
    }
  }, []);

  // Sync Electron window visibility/drag/resize state directly to <html> classes (zero React re-renders)
  useEffect(() => {
    const root = document.documentElement;
    let hostPaused = false;

    const applyPausedClass = () => {
      root.classList.toggle('window-paused', document.hidden || hostPaused);
    };

    const handleVisibilityChange = () => {
      applyPausedClass();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    applyPausedClass();

    const unsubPerf = window.electronAPI?.app?.onPerfState?.((state) => {
      if (!state || typeof state !== 'object') return;
      root.classList.toggle('window-interacting', Boolean(state.interacting));
      hostPaused = Boolean(state.minimized || state.visible === false);
      applyPausedClass();
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (typeof unsubPerf === 'function') unsubPerf();
      root.classList.remove('window-paused', 'window-interacting');
    };
  }, []);

  const checkRustPath = async () => {
    const path = getConfigKey('rustPath');
    if (!path) {
      const detected = await autoDetectRustPath();
      if (detected) {
        setConfigKey('rustPath', detected);
      } else {
        setShowRustModal(true);
      }
    }
  };

  const handleSplashComplete = async () => {
    setIsStarting(false);
    
    const initialSetupDone = localStorage.getItem('industrial-hub-initial-setup') || getConfigKey('initialSetupCompleted');
    if (!initialSetupDone) {
      setShowInitialSetupModal(true);
      return;
    }
    
    await checkRustPath();
  };

  const handleInitialSetupComplete = async () => {
    setShowInitialSetupModal(false);
    await checkRustPath();
  };

  return (
    <ThemeProvider>
      <NotificationProvider>
        {isStarting && <SplashScreen onComplete={handleSplashComplete} />}
        
        {!isStarting && (
          <NetworkProvider>
            <AccountProvider>
              <GammaProvider>
                <ErrorBoundary>
                  <HashRouter>
                    <RouteTracker />
                    <AppMain />
                    <InitialSetupModal 
                      isOpen={showInitialSetupModal} 
                      onComplete={handleInitialSetupComplete} 
                    />
                    <ReleaseNotesModal />
                    <RustPathModal isOpen={showRustModal} onClose={() => setShowRustModal(false)} />
                    <AccountAuthModal />
                    <ConveyorSyncModal />
                    <ToastContainer />
                    <ConfirmModal />
                  </HashRouter>
                </ErrorBoundary>
              </GammaProvider>
            </AccountProvider>
          </NetworkProvider>
        )}
      </NotificationProvider>
    </ThemeProvider>
  );
}

export default App;
