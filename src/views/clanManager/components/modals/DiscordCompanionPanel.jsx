import React from 'react';
import DiscordMessagePreview from '../../../../components/DiscordMessagePreview';
import DiscordModalPreview from '../../../../components/DiscordModalPreview';
import DiscordTicketPreview from '../../../../components/DiscordTicketPreview';

export default function DiscordCompanionPanel({
  previewData,
  config,
  activeTab,
  adsSubTab,
  setAdsSubTab,
  setRecruitmentSubTab,
  setPreviewVoteIndex
}) {
  if (!previewData) return null;

  return (
    <aside className="w-[360px] lg:w-[390px] xl:w-[420px] 2xl:w-[450px] shrink-0 h-full flex flex-col min-h-0 transition-[width] duration-200">
      {previewData.type === 'modal' ? (
        <DiscordModalPreview
          channelName={previewData.channelName}
          modalTitle={previewData.modalTitle}
          fields={previewData.fields}
          onSubmit={() => {
            setRecruitmentSubTab('ticket');
          }}
        />
      ) : previewData.type === 'ticket' ? (
        <DiscordTicketPreview
          channelName={previewData.channelName}
          rConfig={previewData.rConfig}
          formConfig={previewData.formConfig}
          config={previewData.config}
        />
      ) : (
        <DiscordMessagePreview
          channelName={previewData.channelName}
          botName={config?.name ? `Clan Manager (${config.name})` : 'Clan Manager'}
          embed={previewData.embed}
          buttons={previewData.buttons}
          templates={previewData.templates}
          activeTemplateIndex={previewData.activeTemplateIndex}
          onSelectTemplate={(idx) => setPreviewVoteIndex(idx)}
          onButtonClick={(btn, bIdx) => {
            if (activeTab === 'recruitment') {
              setRecruitmentSubTab('form');
            } else if (activeTab === 'ads') {
              if (adsSubTab === 'panel') {
                const target = btn?.id || (bIdx === 0 ? 'buy' : bIdx === 1 ? 'partner' : bIdx === 2 ? 'price' : bIdx === 3 ? 'question' : null);
                if (target && target !== 'bot') {
                  setAdsSubTab(target);
                }
              } else {
                setAdsSubTab('panel');
              }
            }
          }}
          tabTitle={previewData.tabTitle}
        />
      )}
    </aside>
  );
}
