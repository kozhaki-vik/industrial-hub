import React from 'react';
import {
  UserPlus, Volume2, ScrollText, UserCheck, Vote, BarChart3,
  ExternalLink, Check, Copy, Link2
} from 'lucide-react';
import { DiscordIcon, BOT_INVITE_URL } from '../utils/clanConfigUtils';

export default function ClanOnboardingView({
  t,
  linkCode,
  setLinkCode,
  handleLink,
  error,
  copiedCommand,
  handleCopyCommand,
  openExternalUrl
}) {
  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-8 animate-in fade-in duration-300">
      <div className="text-center max-w-3xl mx-auto space-y-3">
        <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {t('clan_setup_title', 'Настройка Clan Manager')}
        </h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed max-w-2xl mx-auto">
          {t('clan_setup_desc_modern', 'Свяжите приложение с вашим Discord-сервером для детального набора кандидатов, аналитики состава, динамических войсов и полной защиты клана.')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
                <UserPlus className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_recruit_title', 'Легкий и детальный набор')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_recruit_desc', 'Удобные анкеты кандидатов с авто-проверкой часов в игре, подробными досье, фильтром по возрасту/блокировкам и приватными тикетами для собеседований.')}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/50">
                <Volume2 className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_voice_title', 'Динамические войсы')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_voice_desc', 'Автоматическое создание комнат для пати при входе и их мгновенное удаление, когда они освобождаются.')}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
                <ScrollText className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_logging_title', 'Логирование и модерация')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_logging_desc', 'Детальный журнал всех событий клана, авто-модерация чата, система предупреждений (варнов) и прозрачный контроль прав.')}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/50">
                <UserCheck className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_player_history_title', 'История игрока в кланах')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_player_history_desc', 'Единая база досье: привязанные Steam-аккаунты, история прошлых кланов, причины кика или ухода, черные списки.')}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-cyan-50 dark:bg-cyan-950/50 flex items-center justify-center text-cyan-600 dark:text-cyan-400 border border-cyan-100 dark:border-cyan-900/50">
                <Vote className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_votes_title', 'Удобные голосования')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_votes_desc', 'Голосования с открытыми результатами в реальном времени: сразу видно, кто именно из бойцов и за какой вариант проголосовал.')}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5">
              <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/50">
                <BarChart3 className="w-4 h-4" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                {t('clan_feature_stats_title', 'Статистика клана')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('clan_feature_stats_desc', 'Глубокая аналитика состава: активность в голосовых каналах, посещаемость вайпов, сообщения и вклад каждого участника.')}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-800 p-6 space-y-6">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('clan_quick_link_title', 'Привязка в 3 шага')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('clan_quick_link_desc', 'Займет не более 1 минуты')}
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">1</div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('clan_step1_label', 'Пригласите бота на ваш сервер')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => openExternalUrl(BOT_INVITE_URL)}
              className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-[#5865F2] hover:bg-[#4752C4] text-white rounded-xl text-sm font-semibold shadow-md shadow-indigo-500/15 transition-colors cursor-pointer group"
            >
              <DiscordIcon className="w-5 h-5 text-white group-hover:scale-105 transition-transform" />
              <span>{t('clan_invite_btn', 'Пригласить бота в Discord')}</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">2</div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('clan_step2_label', 'Напишите в любом канале сервера:')}
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
              <code className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400 px-2 select-all">
                /hub_link
              </code>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-600 shadow-2xs transition-colors cursor-pointer"
              >
                {copiedCommand ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-green-500" />
                    <span className="text-green-600 dark:text-green-400">{t('copied', 'Скопировано!')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('copy', 'Копировать')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">3</div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('clan_step3_label', 'Введите полученный 8-значный код:')}
              </span>
            </div>
            <form onSubmit={handleLink} className="space-y-3">
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="ABCD2345"
                  className="w-full px-4 py-3 border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-center text-2xl tracking-[0.35em] font-mono uppercase shadow-inner transition-colors placeholder:text-slate-300 dark:placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-sans placeholder:text-lg"
                  value={linkCode}
                  onChange={(e) => setLinkCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                  minLength={6}
                  maxLength={10}
                  autoFocus
                />
              </div>
              {error && !error.includes('clan_secret') && !error.includes('Unauthorized') && (
                <div className="text-red-500 text-xs font-medium text-center">{error}</div>
              )}
              <button
                type="submit"
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-xl focus:ring-4 focus:ring-orange-500/20 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Link2 className="w-4 h-4" />
                <span>{t('clan_setup_btn', 'Привязать сервер')}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
