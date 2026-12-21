import React, { useState, useEffect } from 'react';
import { LayoutDashboard, Map, Monitor, MonitorPlay, Keyboard, Users, Zap, HardDrive, PlugZap, BatteryCharging, Snowflake } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import UaFlag from '../components/UaFlag';
import { getConfigKey, subscribeConfig } from '../services/store';

export default function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [hidePowerOutagesTab, setHidePowerOutagesTab] = useState(() => {
    const cfgVal = getConfigKey('hidePowerOutagesTab');
    if (typeof cfgVal === 'boolean') return cfgVal;
    return localStorage.getItem('industrial-hub-hide-power-outages') === 'true';
  });

  useEffect(() => {
    const unsubscribe = subscribeConfig((cfg) => {
      if (typeof cfg?.hidePowerOutagesTab === 'boolean') {
        setHidePowerOutagesTab(cfg.hidePowerOutagesTab);
      }
    });
    if (window.electronAPI?.store?.get) {
      window.electronAPI.store.get('hidePowerOutagesTab').then((val) => {
        if (typeof val === 'boolean') {
          setHidePowerOutagesTab(val);
        }
      }).catch(() => {});
    }
    return unsubscribe;
  }, []);

  const visitedTabs = getConfigKey('visitedTabs') || [];
  
  // Sequence: Gamma -> Conveyors (Templates) -> Graphics -> Binds
  const glowTarget = !visitedTabs.includes('/gamma') ? '/gamma' 
    : !visitedTabs.includes('/conveyors') ? '/conveyors'
    : !visitedTabs.includes('/graphics') ? '/graphics'
    : !visitedTabs.includes('/binds') ? '/binds'
    : null;

  return (
    <div className="mb-8">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-2">{t('overview_title')}</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-8">{t('overview_desc')}</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <Card 
          title={t('conveyors_title')}
          description={t('conveyors_desc')}
          icon={LayoutDashboard}
          onClick={() => navigate('/conveyors')}
          isGlowing={glowTarget === '/conveyors'}
        />
        <Card 
          title={t('electricity_title')}
          description={t('electricity_desc')}
          icon={Zap}
          onClick={() => navigate('/electricity')}
          isGlowing={glowTarget === '/electricity'}
        />
        <Card 
          title={t('clan_title')}
          description={t('clan_desc')}
          icon={Users}
          onClick={() => navigate('/clan')}
          isGlowing={glowTarget === '/clan'}
        />
        <Card 
          title={t('gamma_title')}
          description={t('gamma_desc')}
          icon={Monitor}
          onClick={() => navigate('/gamma')}
          isGlowing={glowTarget === '/gamma'}
        />
        <Card 
          title={t('binds_title')}
          description={t('binds_desc')}
          icon={Keyboard}
          onClick={() => navigate('/binds')}
          isGlowing={glowTarget === '/binds'}
        />
        <Card 
          title={t('graphics_title')}
          description={t('graphics_desc')}
          icon={MonitorPlay}
          onClick={() => navigate('/graphics')}
          isGlowing={glowTarget === '/graphics'}
        />
        <Card 
          title={t('cleaner_title')}
          description={t('cleaner_desc')}
          icon={HardDrive}
          onClick={() => navigate('/cleaner')}
          isGlowing={glowTarget === '/cleaner'}
        />
        {!hidePowerOutagesTab && (
          <Card
            title={t('power_outages_title')}
            titleAddon={<UaFlag className="w-5 h-3.5" />}
            description={t('power_outages_card_desc')}
            icon={PlugZap}
            onClick={() => navigate('/power-outages')}
          />
        )}
        <Card
          title={t('devices_title')}
          description={t('devices_card_desc')}
          icon={BatteryCharging}
          onClick={() => navigate('/devices')}
        />
        <Card
          title={t('seasonal_title')}
          description={t('seasonal_card_desc')}
          icon={Snowflake}
          onClick={() => navigate('/seasonal')}
        />
        <Card 
          title={t('monuments_title')}
          description={t('monuments_desc')}
          icon={Map}
          disabled={true}
          badge={t('status_inactive')}
        />
      </div>
    </div>
  );
}
