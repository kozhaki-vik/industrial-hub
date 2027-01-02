import React, { useState, useEffect } from 'react';
import { LayoutDashboard, Monitor, MonitorPlay, Keyboard, Users, Zap, HardDrive, PlugZap, BatteryCharging, Snowflake } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import FramePacingBanner from '../components/FramePacingBanner';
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

  return (
    <div className="mb-8">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-2">{t('overview_title')}</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-8">{t('overview_desc')}</p>

      <FramePacingBanner />

      <div className={`grid gap-5 ${hidePowerOutagesTab ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5'}`}>
        <Card 
          title={t('conveyors_title')}
          description={t('conveyors_desc')}
          icon={LayoutDashboard}
          rustIcon="industrial.conveyor"
          onClick={() => navigate('/conveyors')}
        />
        <Card 
          title={t('electricity_title')}
          description={t('electricity_desc')}
          icon={Zap}
          rustIcon="wiretool"
          onClick={() => navigate('/electricity')}
        />
        <Card 
          title={t('clan_title')}
          description={t('clan_desc')}
          icon={Users}
          rustIcon="clantable"
          onClick={() => navigate('/clan')}
        />
        <Card 
          title={t('gamma_title')}
          description={t('gamma_desc')}
          icon={Monitor}
          rustIcon="nightvisiongoggles"
          onClick={() => navigate('/gamma')}
        />
        <Card 
          title={t('binds_title')}
          description={t('binds_desc')}
          icon={Keyboard}
          rustIcon="computerstation"
          onClick={() => navigate('/binds')}
        />
        <Card 
          title={t('graphics_title')}
          description={t('graphics_desc')}
          icon={MonitorPlay}
          rustIcon="tool.camera"
          onClick={() => navigate('/graphics')}
        />
        <Card 
          title={t('cleaner_title')}
          description={t('cleaner_desc')}
          icon={HardDrive}
          rustIcon="hammer"
          onClick={() => navigate('/cleaner')}
        />
        {!hidePowerOutagesTab && (
          <Card
            title={t('power_outages_title')}
            titleAddon={<UaFlag className="w-5 h-3.5" />}
            description={t('power_outages_card_desc')}
            icon={PlugZap}
            rustIcon="electric.battery.rechargable.large"
            onClick={() => navigate('/power-outages')}
          />
        )}
        <Card
          title={t('devices_title')}
          description={t('devices_card_desc')}
          icon={BatteryCharging}
          rustIcon="rf_pager"
          onClick={() => navigate('/devices')}
        />
        <Card
          title={t('seasonal_title')}
          description={t('seasonal_card_desc')}
          icon={Snowflake}
          rustIcon="snowmachine"
          onClick={() => navigate('/seasonal')}
        />
      </div>
    </div>
  );
}
