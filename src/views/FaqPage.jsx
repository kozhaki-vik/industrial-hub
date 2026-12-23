import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  HelpCircle,
  Search,
  X,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
  UserCircle,
  Layers,
} from 'lucide-react';
import { FAQ_CATEGORIES, FAQ_ITEMS } from '../data/faqData';
import { searchFaqItems } from '../utils/faqSearch';

const CATEGORY_ICONS = {
  all: Layers,
  security: ShieldCheck,
  interface: Sparkles,
  tools: Wrench,
  automation: Zap,
  account: UserCircle,
};

const CATEGORY_BADGE_STYLES = {
  security: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  interface: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
  tools: 'bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/25',
  automation: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
  account: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/25',
};

export default function FaqPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [openIds, setOpenIds] = useState(() => new Set([FAQ_ITEMS[0]?.id].filter(Boolean)));

  const categoryCounts = useMemo(() => {
    const counts = { all: FAQ_ITEMS.length };
    for (const item of FAQ_ITEMS) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  const categoryLabelMap = useMemo(() => {
    const map = {};
    for (const cat of FAQ_CATEGORIES) {
      map[cat.id] = t(cat.labelKey);
    }
    return map;
  }, [t]);

  const { results: searchMatched, usedLayoutConversion } = useMemo(
    () => searchFaqItems(FAQ_ITEMS, query, t),
    [query, t]
  );

  const visibleItems = useMemo(() => {
    if (selectedCategory === 'all') return searchMatched;
    return searchMatched.filter((item) => item.category === selectedCategory);
  }, [searchMatched, selectedCategory]);

  // Auto-open top result when search narrows down to <= 3 items
  useEffect(() => {
    if (!query.trim()) return;
    if (visibleItems.length > 0 && visibleItems.length <= 3) {
      setOpenIds(new Set([visibleItems[0].id]));
    }
  }, [query, visibleItems]);

  const toggleItem = (id) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleReset = () => {
    setQuery('');
    setSelectedCategory('all');
  };

  return (
    <div className="mb-10 max-w-5xl mx-auto w-full animate-main-fade-in space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="group p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-orange-400/60 dark:hover:border-orange-500/50 shadow-xs active:scale-95 transition-[background-color,border-color,transform] cursor-pointer"
            title={t('back', 'Назад')}
          >
            <ArrowLeft className="w-5 h-5 text-slate-700 dark:text-slate-300 group-hover:text-orange-500 group-hover:-translate-x-0.5 transition-[color,transform]" />
          </button>
          <div className="w-11 h-11 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0">
            <HelpCircle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t('faq_page_title', 'Вопрос-Ответ (FAQ)')}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('faq_page_subtitle', 'Подробные ответы, технические детали и подсказки по всем функциям')}
            </p>
          </div>
        </div>
      </div>

      {/* Search & Category Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('faq_search_placeholder', 'Поиск по вопросам, ответам или тегам (понимает опечатки и раскладку)...')}
            className="w-full pl-10 pr-24 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition-colors"
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {query.trim() && (
              <>
                <span className="text-xs font-mono font-semibold text-slate-400">
                  {visibleItems.length}
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label={t('faq_clear_search', 'Очистить поиск')}
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {usedLayoutConversion && visibleItems.length > 0 && (
          <div className="text-xs text-slate-500 dark:text-slate-400 px-1">
            {t('faq_layout_hint', 'Показаны результаты для запроса:')}{' '}
            <span className="font-semibold text-orange-600 dark:text-orange-400">«{usedLayoutConversion}»</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {FAQ_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id] || Layers;
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-400/60 hover:text-orange-600 dark:hover:text-orange-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t(cat.labelKey)}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {categoryCounts[cat.id] || 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Accordion */}
      {visibleItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t('faq_no_results_title', 'По вашему запросу ничего не найдено')}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t('faq_no_results_desc', 'Попробуйте переформулировать запрос, выбрать другую категорию или сбросить фильтры.')}
          </p>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{t('faq_reset_filters', 'Сбросить поиск')}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleItems.map((item) => {
            const isOpen = openIds.has(item.id);
            const badgeCls =
              CATEGORY_BADGE_STYLES[item.category] ||
              'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';

            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border transition-colors overflow-hidden ${
                  isOpen
                    ? 'border-orange-400/70 dark:border-orange-500/50 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-start justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${badgeCls}`}
                    >
                      {categoryLabelMap[item.category] || item.category}
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {t(item.questionKey)}
                    </h3>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 shrink-0 mt-1 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-orange-500' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {t(item.answerKey)}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
