import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Zap, Sun, Wind, Cpu, Camera } from 'lucide-react';
import SolarPanelTab from '../components/electricity/SolarPanelTab';
import WindTurbineTab from '../components/electricity/WindTurbineTab';
import SchemesTab from '../components/electricity/SchemesTab';
import CctvAndGuidesTab from '../components/electricity/CctvAndGuidesTab';
import RustItemIcon from '../components/RustItemIcon';

const TABS = [
  { id: 'solar', labelKey: 'elec_tab_solar', icon: Sun, rustIcon: 'electric.solarpanel.large', disabled: false },
  { id: 'wind', labelKey: 'elec_tab_wind', icon: Wind, rustIcon: 'generator.wind.scrap', disabled: false },
  { id: 'schemes', labelKey: 'elec_tab_schemes', icon: Cpu, rustIcon: 'blueprintbase', disabled: false },
  { id: 'cctv', labelKey: 'elec_tab_cctv', icon: Camera, rustIcon: 'cctv.camera', disabled: false },
];

export default function Electricity() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('solar');

  return (
    <div className="space-y-4 animate-main-fade-in">
      {/* Page Header */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="group p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-orange-400/60 dark:hover:border-orange-500/50 shadow-xs hover:shadow-sm active:scale-95 transition-[background-color,border-color,box-shadow,transform] cursor-pointer"
          title={t('back', 'Назад')}
        >
          <ArrowLeft className="w-6 h-6 text-slate-700 dark:text-slate-300 group-hover:text-orange-500 dark:group-hover:text-orange-400 group-hover:-translate-x-1 transition-[color,transform] duration-200" />
        </button>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t('electricity_title')}
        </h1>
      </div>

      {/* Main Card Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-100 dark:border-slate-800">
        {/* Card Header */}
        <div className="flex items-center gap-4 mb-5">
          <div className="w-12 h-12 bg-orange-100 dark:bg-orange-900/30 border border-orange-500/20 text-orange-500 rounded-xl flex items-center justify-center shrink-0">
            <RustItemIcon shortname="wiretool" fallbackIcon={Zap} className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t('electricity_title')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('elec_subtitle')}
            </p>
          </div>
        </div>

        {/* Subtabs Navigation */}
        <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 mb-6 gap-1">
          {TABS.map(({ id, labelKey, icon: Icon, rustIcon, disabled }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => !disabled && setActiveTab(id)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors ${
                  disabled
                    ? 'border-transparent text-slate-400 dark:text-slate-600 cursor-not-allowed select-none'
                    : isActive
                      ? 'border-orange-500 text-orange-600 dark:text-orange-400 cursor-pointer'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer'
                }`}
              >
                <RustItemIcon shortname={rustIcon} fallbackIcon={Icon} className="w-5 h-5" />
                <span>{t(labelKey, id === 'cctv' ? 'Камеры и гайды' : undefined)}</span>
                {disabled && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                    {t('elec_soon')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Subtab Content */}
        {activeTab === 'solar' && <SolarPanelTab />}
        {activeTab === 'wind' && <WindTurbineTab />}
        {activeTab === 'schemes' && <SchemesTab />}
        {activeTab === 'cctv' && <CctvAndGuidesTab />}
      </div>
    </div>
  );
}
