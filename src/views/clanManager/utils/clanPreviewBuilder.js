import { DEFAULT_ADS_BANNER } from '../../../utils/urlHelper';
import { computeNextMskTimestamp } from '../../../utils/mskTime';

export function buildLivePreviewData({
  activeTab,
  config,
  discordInfo,
  rosterData,
  recruitmentSubTab,
  adsSubTab,
  previewVoteIndex,
  aiPreviewOverride,
  t
}) {
  if (!config) return null;
  let cConfig = {};
  try {
    if (config.channelsConfigJson) {
      cConfig = JSON.parse(config.channelsConfigJson);
    }
  } catch (e) {
    console.error('[Auto-caught Error]', e);
  }

  if (activeTab === 'recruitment') {
    let rConfig = {
      link: config?.discordLink || '',
      banner: 'https://i.imgur.com/UaMfYMK.png',
      title: config?.name ? `Набор в клан ${config.name}` : t('clan_rec_base', 'Набор в клан'),
      text: t('clan_auto_v2_1022', 'Требования:\n\n**MAIN**\nВозраст: 20+\nЧасы: 5000+\nТребования: 8+ часов онлайна\nНавыки: Желательна универсальность\n\n**Билдер:**\nВозраст: 18+\nЧасы: 3000+\nТребования: 6+ часов онлайна\nНавыки: Умение быстро строить кастомные базы'),
      customLeaderId: ''
    };
    try {
      if (config.recruitmentConfigJson) {
        rConfig = { ...rConfig, ...JSON.parse(config.recruitmentConfigJson) };
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    if (config?.name) {
      if (!rConfig.title || rConfig.title === t('clan_rec_base', 'Набор в клан')) {
        rConfig.title = `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}`;
      } else if (rConfig.title.includes('GODS')) {
        rConfig.title = rConfig.title.replace(/\bGODS\b/g, config.name);
      }
    }

    const inviteLink = rConfig.link || config?.discordLink || 'https://discord.gg/clan';
    const leaders = rosterData?.roster?.filter(m => m.roles?.includes(config?.leaderRoleId)) || [];
    const firstLeader = leaders[0];
    const leaderDisplay = rConfig.customLeaderId
      ? `<@${rConfig.customLeaderId}>`
      : (firstLeader ? `@${firstLeader.displayName || firstLeader.username}` : `@${t('clan_role_leader', 'Лидер')}`);

    const defaultFormFields = [
      { id: 'f_name', role: 'name', label: 'Ваше имя', placeholder: 'Иван', emoji: 'usercircle', required: true, style: 'short' },
      { id: 'f_age', role: 'age', label: 'Ваш возраст', placeholder: '18', emoji: 'hourglassempty', required: true, style: 'short' },
      { id: 'f_hours', role: 'hours', label: 'Часы в Rust (со всех аккаунтов)', placeholder: '3500ч', emoji: 'devicedesktop', required: true, style: 'short' },
      { id: 'f_steam', role: 'steam', label: 'Ссылка на Steam (на котором играете)', placeholder: 'https://steamcommunity.com/id/...', emoji: 'link', required: true, style: 'short' },
      { id: 'f_exp', role: 'experience', label: 'Опыт игры / предыдущие кланы', placeholder: 'Играл в кланах ..., позиция фармер/пвп', emoji: 'filedescription', required: false, style: 'paragraph' }
    ];

    const defaultTicketCardFields = [
      { id: 'tcf_1', name: '<:usercircle:1571506569705824367> Имя', value: '{Имя}', inline: true },
      { id: 'tcf_2', name: '<:hourglassempty:1571506480337915914> Возраст', value: '{Возраст} лет', inline: true },
      { id: 'tcf_3', name: '<:devicedesktop:1571506456048566354> Игровые часы', value: '{Часы}', inline: true },
      { id: 'tcf_4', name: '<:link:1571506483718258850> Steam профиль', value: '{Steam}', inline: false },
      { id: 'tcf_5', name: '<:filedescription:1571506468723761233> Информация о кандидате', value: '{Опыт}', inline: false }
    ];

    const formConfig = {
      title: rConfig.formConfig?.title || 'Подача заявки в клан',
      fields: (Array.isArray(rConfig.formConfig?.fields) && rConfig.formConfig.fields.length > 0)
        ? rConfig.formConfig.fields
        : defaultFormFields
    };

    const appChannel = discordInfo?.channels?.find(c => c.id === cConfig.applications);
    const channelName = appChannel ? appChannel.name : t('clan_default_rec_ch', 'набор-в-клан');

    if (recruitmentSubTab === 'form') {
      return {
        type: 'modal',
        tabTitle: t('clan_rec_sub_form', 'Форма заявки'),
        channelName,
        modalTitle: formConfig.title,
        fields: formConfig.fields
      };
    }

    if (recruitmentSubTab === 'ticket') {
      return {
        type: 'ticket',
        tabTitle: t('clan_rec_sub_ticket', 'Отправленный тикет'),
        channelName: 'заявка-alex_rust',
        rConfig: {
          ...rConfig,
          ticketCardConfig: (rConfig.ticketCardConfig && Array.isArray(rConfig.ticketCardConfig.fields) && rConfig.ticketCardConfig.fields.length > 0)
            ? rConfig.ticketCardConfig
            : { fields: defaultTicketCardFields }
        },
        formConfig,
        config
      };
    }

    const currentText = aiPreviewOverride || rConfig.text || t('clan_auto_110', 'Опишите требования...');
    const description = rConfig.includeMetadataLines !== false
      ? `${currentText}\n\n**Лидер:** ${leaderDisplay}\n**Ссылка:** ${inviteLink}`
      : currentText;

    return {
      type: 'message',
      tabTitle: aiPreviewOverride
        ? `${t('clan_rec_base', 'Набор в клан')} (${t('clan_preview_edits_badge', 'Предпросмотр правок')})`
        : t('clan_rec_sub_message', 'Панель набора'),
      channelName,
      embed: {
        title: rConfig.title || (config?.name ? `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}` : t('clan_rec_base', 'Набор в клан')),
        color: rConfig.embedColor || '#5865f2',
        description,
        banner: rConfig.banner,
        footer: rConfig.footerText || undefined
      },
      buttons: [
        {
          label: rConfig.buttonText || t('clan_auto_v2_1001', 'Подать заявку'),
          emoji: rConfig.buttonEmoji || '📝',
          style: rConfig.buttonStyle || 'success'
        }
      ]
    };
  }

  if (activeTab === 'votes') {
    let wTemplates = [];
    try {
      if (config.wipeTemplatesJson) {
        wTemplates = JSON.parse(config.wipeTemplatesJson);
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const voteChannel = discordInfo?.channels?.find(c => c.id === cConfig.votes);
    const channelName = voteChannel ? voteChannel.name : t('clan_default_vote_ch', 'голосования');

    const safeIdx = Math.min(previewVoteIndex, Math.max(0, wTemplates.length - 1));
    const activeTpl = wTemplates[safeIdx] || {
      name: 'Вайп на Растрории',
      day: t('clan_auto_233', t('clan_thursday', 'Четверг')),
      time: '16:00',
      ip: 'connect 127.0.0.1:28015',
      description: 'Отметьтесь, пожалуйста, о вашем присутствии на вайпе!',
      banner: ''
    };

    const isAnon = activeTpl.isAnonymous === true;
    const descParts = [];
    if (activeTpl.description) descParts.push(`${activeTpl.description}\n`);
    const wipeTs = computeNextMskTimestamp(activeTpl.day, activeTpl.time);
    if (wipeTs) {
      descParts.push(`**Вайп в** <t:${wipeTs}:t>, <t:${wipeTs}:R>`);
    } else if (activeTpl.day || activeTpl.time) {
      const dt = [activeTpl.day, activeTpl.time].filter(Boolean).join(' ');
      if (dt) descParts.push(`**Время:** ${dt}`);
    }
    if (activeTpl.ip) descParts.push(`**Подключение (IP):** \`${activeTpl.ip}\``);

    return {
      tabTitle: t('clan_auto_v2_1019', 'Голосование за вайп'),
      channelName,
      templates: wTemplates,
      activeTemplateIndex: safeIdx,
      embed: {
        title: activeTpl.name || 'Голосование',
        color: '#e67e22',
        description: descParts.join('\n'),
        banner: activeTpl.banner,
        fields: isAnon ? [
          { name: t('clan_poll_opt_on_time', '🟢 Буду вовремя'), value: '6 голосов', inline: true },
          { name: t('clan_poll_opt_late', '🟡 Опоздаю'), value: '2 голоса', inline: true },
          { name: t('clan_poll_opt_tomorrow', '🟠 Завтра'), value: '1 голос', inline: true },
          { name: t('clan_poll_opt_absent', '🔴 Не буду'), value: '3 голоса', inline: true }
        ] : [
          { name: `${t('clan_poll_opt_on_time', '🟢 Буду вовремя')} (6)`, value: '@Alex\n@Steve\n@Edgar\n@Tim\n@John\n@Mark', inline: true },
          { name: `${t('clan_poll_opt_late', '🟡 Опоздаю')} (2)`, value: '@Leo\n@Paul', inline: true },
          { name: `${t('clan_poll_opt_tomorrow', '🟠 Завтра')} (1)`, value: '@Luke', inline: true },
          { name: `${t('clan_poll_opt_absent', '🔴 Не буду')} (3)`, value: '@Dave\n@Carl\n@Bob', inline: true }
        ]
      },
      buttons: [
        { label: t('clan_auto_v2_1002', 'Буду вовремя'), emoji: '🟢', style: 'success' },
        { label: t('clan_auto_v2_1003', 'Опоздаю'), emoji: '🟡', style: 'primary' },
        { label: t('clan_auto_v2_1004', 'Завтра'), emoji: '🟠', style: 'secondary' },
        { label: t('clan_auto_v2_1005', 'Не буду'), emoji: '🔴', style: 'danger' }
      ]
    };
  }

  if (activeTab === 'ads') {
    let aConfig = {
      title: t('clan_auto_168', t('clan_ads_buy', 'Покупка рекламы')),
      text: t('clan_auto_229', 'Здесь вы можете приобрести рекламу или обсудить партнерство.'),
      banner: DEFAULT_ADS_BANNER,
      priceLink: 'https://telegra.ph/price',
    };
    try {
      if (config.adConfigJson) {
        const parsed = JSON.parse(config.adConfigJson);
        aConfig = {
          ...aConfig,
          ...parsed,
          banner: parsed.banner !== undefined && parsed.banner !== null ? parsed.banner : DEFAULT_ADS_BANNER
        };
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const adsChannel = discordInfo?.channels?.find(c => c.id === cConfig.ads);
    const channelName = adsChannel ? adsChannel.name : t('clan_default_ads_ch', 'реклама');

    if (adsSubTab === 'buy') {
      return {
        type: 'message',
        tabTitle: t('clan_ads_sub_buy', 'Тикет: Заказ рекламы'),
        channelName: 'тикет-ivan_rust',
        embed: {
          title: t('clan_ads_ticket_buy_title', 'Заказ рекламы'),
          color: '#f1c40f',
          description: (aConfig.buyWelcome || 'Привет, {user}! Опишите, какую рекламу вы хотите заказать (срок, формат, ссылку на ресурс). Администрация ответит вам в ближайшее время.').replace(/{user}/g, '@Ivan_Rust')
        },
        buttons: [{ label: 'Закрыть тикет', emoji: '🔒', style: 'danger' }]
      };
    }

    if (adsSubTab === 'partner') {
      return {
        type: 'message',
        tabTitle: 'Тикет: Заключить партнерство',
        channelName: 'тикет-partner_clan',
        embed: {
          title: t('clan_ads_ticket_partner_title', 'Партнерство'),
          color: '#f1c40f',
          description: (aConfig.partnerWelcome || 'Привет, {user}! Прикрепите ссылку на ваш сервер, укажите количество участников и опишите формат желаемого сотрудничества.').replace(/{user}/g, '@Ivan_Rust')
        },
        buttons: [{ label: 'Закрыть тикет', emoji: '🔒', style: 'danger' }]
      };
    }

    if (adsSubTab === 'price') {
      return {
        type: 'message',
        tabTitle: t('clan_ads_sub_price', 'Узнать цену (Ephemeral)'),
        channelName,
        embed: {
          title: '💵 Прайс-лист на рекламу',
          color: '#2ecc71',
          description: aConfig.priceText?.trim() || '📢 Реклама в общем чате: 300₽ / неделя\n📌 Закрепленное объявление: 700₽ / неделя\n🤝 Партнерство: бесплатно по согласованию',
          footer: 'Чтобы заказать рекламу или связаться, нажмите кнопку «Заказать рекламу»'
        },
        buttons: []
      };
    }

    if (adsSubTab === 'question') {
      return {
        type: 'message',
        tabTitle: 'Тикет: Вопрос администрации',
        channelName: 'тикет-admin_question',
        embed: {
          title: t('clan_ads_ticket_question_title', 'Вопрос администрации'),
          color: '#f1c40f',
          description: (aConfig.questionWelcome || 'Привет, {user}! Задайте ваш вопрос администрации сервера. Мы ответим вам в ближайшее время.').replace(/{user}/g, '@Ivan_Rust')
        },
        buttons: [{ label: 'Закрыть тикет', emoji: '🔒', style: 'danger' }]
      };
    }

    const adButtons = [];
    if (aConfig.btnBuyEnabled !== false) {
      adButtons.push({ id: 'buy', label: t('clan_auto_v2_1006', 'Заказать рекламу'), emoji: '<:speakerphone:1571506556254552156>', style: 'primary' });
    }
    if (aConfig.btnPartnerEnabled !== false) {
      adButtons.push({ id: 'partner', label: t('clan_auto_v2_1007', 'Заключить партнерство'), emoji: '🤝', style: 'primary' });
    }
    if (aConfig.btnPriceEnabled !== false) {
      adButtons.push({ id: 'price', label: t('clan_auto_v2_1009', 'Узнать цену'), emoji: '<:cash:1571506385412423851>', style: 'success' });
    }
    if (aConfig.btnQuestionEnabled !== false) {
      adButtons.push({ id: 'question', label: t('clan_auto_v2_1011', 'Вопрос администрации'), emoji: '<:infocircle:1571506482585927770>', style: 'secondary' });
    }

    adButtons.push({
      id: 'download_hub',
      label: 'Скачать Industrial Hub',
      emoji: '<:download:1571506463476678858>',
      style: 'link',
      url: 'https://github.com/kozhaki-vik/industrial-hub-releases/releases/latest'
    });
    adButtons.push({
      id: 'contact_dev',
      label: 'Связаться с разработчиком',
      emoji: '<:message:1571506496964010086>',
      style: 'secondary'
    });

    return {
      tabTitle: t('clan_auto_v2_1020', 'Панель рекламы'),
      channelName,
      embed: {
        title: aConfig.title || t('clan_ads_buy', 'Покупка рекламы'),
        color: aConfig.color || aConfig.embedColor || '#2ecc71',
        description: aConfig.text || t('clan_ads_default_text', 'Размещение рекламы/партнерства на платных/взаимных условиях, актуальная информация по кнопкам ниже.'),
        banner: aConfig.banner,
        footer: aConfig.footerText || undefined
      },
      buttons: adButtons
    };
  }

  return null;
}
