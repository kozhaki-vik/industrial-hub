import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Save, Trash2, Search, Download } from 'lucide-react';
import { itemsDB, itemsByShortname } from '../data/itemsDB';
import { RUST_ITEM_CATEGORIES, getRustCategoryById, getRustCategoryLabel } from '../data/rustCategories';
import { getItemLimitPresets } from '../data/conveyorLimitPresets';
import { scrollToAndHighlight } from '../utils/formValidation';
import InfoTooltip from './InfoTooltip';
import RustCategoryIcon from './RustCategoryIcon';

function extractLimitValue(...candidates) {
  for (const val of candidates) {
    if (val !== undefined && val !== null && val !== '') {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        return String(Math.floor(num));
      }
    }
  }
  return '';
}

function toNonNegInt(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

const REORDER_MIME = 'application/x-conveyor-reorder';

// --- Lightweight Virtual Scroll ---
function VirtualList({ items, itemHeight, renderItem }) {
  const [listHeight, setListHeight] = useState(500);
  const containerRef = useRef(null);
  
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(entries => {
      for (let entry of entries) {
        setListHeight(entry.contentRect.height);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);
  
  const [scrollTop, setScrollTop] = useState(0);
  useEffect(() => {
    setScrollTop(0);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [items]);
  const totalHeight = items.length * itemHeight;
  
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - 2);
  const endIndex = Math.min(items.length - 1, Math.floor((scrollTop + listHeight) / itemHeight) + 2);
  
  const visibleItems = [];
  for (let i = startIndex; i <= endIndex; i++) {
    if (items[i]) {
      visibleItems.push(
        <div key={items[i].shortname} style={{ position: 'absolute', top: i * itemHeight, width: '100%', height: itemHeight }}>
          {renderItem(items[i], i)}
        </div>
      );
    }
  }

  return (
    <div 
      ref={containerRef}
      className="overflow-y-auto relative h-full w-full scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700" 
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleItems}
      </div>
    </div>
  );
}

function levenshteinDistance(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = Array(a.length + 1).fill(null).map(() => Array(b.length + 1).fill(null));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const indicator = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i][j - 1] + 1,
        matrix[i - 1][j] + 1,
        matrix[i - 1][j - 1] + indicator
      );
    }
  }
  return matrix[a.length][b.length];
}

function getMatchScore(query, item, lang) {
  const q = query.toLowerCase();
  let bestScore = 0;

  const checkText = (text, weight) => {
    if (!text) return;
    const t = text.toLowerCase();
    if (t === q) { bestScore = Math.max(bestScore, 100 * weight); return; }
    if (t.includes(q)) { bestScore = Math.max(bestScore, (80 + (q.length / t.length) * 10) * weight); return; }
    
    const words = t.split(/[\s.\-_]+/);
    for (const word of words) {
      if (word === q) { bestScore = Math.max(bestScore, 90 * weight); continue; }
      if (word.includes(q)) { bestScore = Math.max(bestScore, (70 + (q.length / word.length) * 10) * weight); continue; }
      
      if (q.length > 3 && Math.abs(word.length - q.length) <= 2) {
        const dist = levenshteinDistance(q, word);
        if (dist <= 2) {
          bestScore = Math.max(bestScore, (50 - dist * 10) * weight);
        }
      }
    }
  };

  const isEn = String(lang || 'ru').toLowerCase().startsWith('en');
  const name = isEn ? item.nameEn : item.nameRu;
  checkText(name, 1.0);
  checkText(item.shortname, 0.8);
  if (item.aliases) {
    item.aliases.forEach((alias) => checkText(alias, 0.9));
  }
  return bestScore;
}

export default function ConveyorEditorModal({ t, lang, initialData, onClose, onSave, categories }) {
  const normLang = String(lang || 'ru').toLowerCase();
  const isEn = normLang.startsWith('en');
  const isUa = normLang.startsWith('ua') || normLang.startsWith('uk');

  const getInitialTitle = () => {
    if (!initialData) return '';
    if (isEn && initialData.titleEn) return initialData.titleEn;
    if (isUa && initialData.titleUa) return initialData.titleUa;
    return initialData.title || '';
  };
  const [title, setTitle] = useState(getInitialTitle());
  const [categoryId, setCategoryId] = useState(initialData?.categoryId || 'uncategorized');
  
  const getInitialItems = () => {
    if (!initialData?.items) return [];
    if (Array.isArray(initialData.items)) {
      return initialData.items.map((i) => ({
        ...i,
        min: extractLimitValue(i.min, i.MinAmountInInput, i.minAmountInInput, i.Min),
        max: extractLimitValue(i.max, i.MaxAmountInOutput, i.maxAmountInOutput, i.Max),
        buffer: extractLimitValue(i.buffer, i.BufferAmount, i.bufferAmount, i.Buffer)
      }));
    }
    if (typeof initialData.items === 'string') {
      return initialData.items.split(',').map((s) => ({ itemShortname: s.trim(), min: '', max: '', buffer: '' })).filter((i) => i.itemShortname !== '');
    }
    return [];
  };

  const [selectedItems, setSelectedItems] = useState(getInitialItems());
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  useEffect(() => {
    if (!searchQuery) {
      setDebouncedSearchQuery('');
      return;
    }
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [leftTab, setLeftTab] = useState('items'); // 'items' | 'categories'
  const [draggedKey, setDraggedKey] = useState(null);
  const [isTrashOver, setIsTrashOver] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [activeLimitPopover, setActiveLimitPopover] = useState(null);
  const isReordering = draggedKey !== null;
  const [errorMsg, setErrorMsg] = useState('');
  const [highlightTitleError, setHighlightTitleError] = useState(false);
  const titleInputRef = useRef(null);
  const editorDropRef = useRef(null);
  const draggedKeyRef = useRef(null);
  const cardRefs = useRef(new Map());
  const prevRectsRef = useRef(null);
  const flipCleanupTimerRef = useRef(null);
  const lastSwapAtRef = useRef(0);
  const lastSwapTargetRef = useRef(null);
  const popoverRef = useRef(null);
  const activeInputRef = useRef(null);
  
  const maxLimit = 30;
  
  const filteredItems = useMemo(() => {
    if (!debouncedSearchQuery) return itemsDB;
    const lowerQ = debouncedSearchQuery.toLowerCase();
    
    const scored = itemsDB.map(item => ({
      item,
      score: getMatchScore(lowerQ, item, lang)
    })).filter(x => x.score > 0);
    
    return scored.sort((a, b) => b.score - a.score).map(x => x.item);
  }, [debouncedSearchQuery, lang]);

  const getEntryKey = (entry) => (entry?.targetCategory ? `cat:${entry.targetCategory}` : `item:${entry?.itemShortname || ''}`);

  const captureCardRects = useCallback(() => {
    const rects = new Map();
    cardRefs.current.forEach((el, key) => {
      if (el) rects.set(key, el.getBoundingClientRect());
    });
    prevRectsRef.current = rects;
  }, []);

  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    prevRectsRef.current = null;
    if (!prevRects || prevRects.size === 0) return;

    const animated = [];
    cardRefs.current.forEach((el, key) => {
      if (!el || key === draggedKeyRef.current) return;
      const prev = prevRects.get(key);
      if (!prev) return;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      animated.push(el);
    });

    if (animated.length === 0) return;

    // Single reflow to commit inverted positions
    void animated[0].offsetWidth;

    animated.forEach((el) => {
      el.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
    });

    if (flipCleanupTimerRef.current) clearTimeout(flipCleanupTimerRef.current);
    flipCleanupTimerRef.current = setTimeout(() => {
      animated.forEach((el) => {
        el.style.transition = '';
        el.style.transform = '';
      });
      flipCleanupTimerRef.current = null;
    }, 220);
  }, [selectedItems]);

  useEffect(() => {
    return () => {
      if (flipCleanupTimerRef.current) clearTimeout(flipCleanupTimerRef.current);
    };
  }, []);

  // Dismiss limit preset popover on outside click or Escape
  useEffect(() => {
    if (!activeLimitPopover) return;
    const handleMouseDown = (e) => {
      if (popoverRef.current && popoverRef.current.contains(e.target)) return;
      if (activeInputRef.current && activeInputRef.current.contains(e.target)) return;
      setActiveLimitPopover(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveLimitPopover(null);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeLimitPopover]);

  const resetDragState = useCallback(() => {
    draggedKeyRef.current = null;
    lastSwapTargetRef.current = null;
    lastSwapAtRef.current = 0;
    setDraggedKey(null);
    setIsTrashOver(false);
    setIsDragOver(false);
  }, []);

  const parseDirectoryEntry = useCallback((rawJson) => {
    if (!rawJson) return null;
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed?.__type === 'rust_category' && parsed.key) {
        return {
          itemShortname: null,
          targetCategory: parsed.key,
          targetCategoryId: parsed.rustCategoryId,
          min: '',
          max: '',
          buffer: ''
        };
      }
      if (parsed?.shortname) {
        return {
          itemShortname: parsed.shortname,
          min: '',
          max: '',
          buffer: ''
        };
      }
    } catch (err) {
      console.error('Drop parsing error', err);
    }
    return null;
  }, []);

  const getReorderSourceKey = useCallback((dataTransfer) => {
    const raw = dataTransfer?.getData(REORDER_MIME);
    if (raw) return raw;
    return draggedKeyRef.current;
  }, []);

  const handleCardDragOver = useCallback((e, targetKey) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceKey = draggedKeyRef.current;
    e.dataTransfer.dropEffect = sourceKey ? 'move' : 'copy';
    if (!sourceKey || sourceKey === targetKey) return;

    const now = Date.now();
    if (lastSwapTargetRef.current === targetKey && now - lastSwapAtRef.current < 160) {
      return;
    }

    lastSwapTargetRef.current = targetKey;
    lastSwapAtRef.current = now;
    captureCardRects();
    setSelectedItems((prev) => {
      const fromIdx = prev.findIndex((i) => getEntryKey(i) === sourceKey);
      const toIdx = prev.findIndex((i) => getEntryKey(i) === targetKey);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, [captureCardRects]);

  const handleDropOnContainer = useCallback((e) => {
    e.preventDefault();
    const sourceKey = getReorderSourceKey(e.dataTransfer);
    if (sourceKey) {
      resetDragState();
      return;
    }

    const entry = parseDirectoryEntry(e.dataTransfer.getData('application/json'));
    if (entry) {
      const entryKey = getEntryKey(entry);
      captureCardRects();
      setSelectedItems((prev) => {
        if (prev.length >= maxLimit || prev.some((i) => getEntryKey(i) === entryKey)) return prev;
        return [...prev, entry];
      });
    }
    resetDragState();
  }, [getReorderSourceKey, parseDirectoryEntry, captureCardRects, maxLimit, resetDragState]);

  const handleDropOnCard = useCallback((e, targetIdx) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceKey = getReorderSourceKey(e.dataTransfer);
    if (sourceKey) {
      // Live reorder already placed the item on dragOver
      resetDragState();
      return;
    }

    const entry = parseDirectoryEntry(e.dataTransfer.getData('application/json'));
    if (entry) {
      const entryKey = getEntryKey(entry);
      captureCardRects();
      setSelectedItems((prev) => {
        if (prev.length >= maxLimit || prev.some((i) => getEntryKey(i) === entryKey)) return prev;
        const next = [...prev];
        next.splice(targetIdx, 0, entry);
        return next;
      });
    }
    resetDragState();
  }, [getReorderSourceKey, parseDirectoryEntry, captureCardRects, maxLimit, resetDragState]);

  const handleDropOnTrash = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceKey = getReorderSourceKey(e.dataTransfer);
    if (sourceKey) {
      captureCardRects();
      setSelectedItems((prev) => prev.filter((i) => getEntryKey(i) !== sourceKey));
    }
    resetDragState();
  }, [getReorderSourceKey, captureCardRects, resetDragState]);

  const openLimitPopover = useCallback((e, selItem, entryKey, field) => {
    if (selItem?.targetCategory) {
      setActiveLimitPopover(null);
      return;
    }
    const presets = getItemLimitPresets(selItem?.itemShortname);
    if (!presets || presets.length === 0) {
      setActiveLimitPopover(null);
      return;
    }
    activeInputRef.current = e.currentTarget;
    const rect = e.currentTarget.getBoundingClientRect();
    setActiveLimitPopover({
      entryKey,
      field,
      presets,
      rect: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width
      }
    });
  }, []);

  useEffect(() => {
    const handlePaste = (e) => {
      const pasteData = e.clipboardData?.getData('text');
      if (!pasteData || !pasteData.trim().startsWith('[')) return;

      try {
        const parsed = JSON.parse(pasteData);
        if (Array.isArray(parsed)) {
          const mappedItems = parsed.map((i) => {
            if (!i || typeof i !== 'object') return null;
            const minVal = extractLimitValue(i.MinAmountInInput, i.minAmountInInput, i.min, i.Min);
            const maxVal = extractLimitValue(i.MaxAmountInOutput, i.maxAmountInOutput, i.max, i.Max);
            const bufferVal = extractLimitValue(i.BufferAmount, i.bufferAmount, i.buffer, i.Buffer);
            const isBlueprint = Boolean(i.isBlueprint || i.IsBlueprint);
            const rawCat = i.TargetCategory !== undefined ? i.TargetCategory : i.targetCategoryId;
            if (rawCat !== null && rawCat !== undefined && rawCat !== '') {
              const rustCat = getRustCategoryById(rawCat);
              if (rustCat) {
                return {
                  itemShortname: null,
                  targetCategory: rustCat.key,
                  targetCategoryId: rustCat.rustCategoryId,
                  min: minVal,
                  max: maxVal,
                  buffer: bufferVal,
                  ...(isBlueprint ? { isBlueprint: true } : {})
                };
              }
            }
            const rawName = String(i.itemShortname || i.TargetItemName || '').trim();
            if (!rawName) return null;
            const lowerName = rawName.toLowerCase();
            const dbItem = itemsByShortname.get(rawName) || itemsDB.find((db) => db.shortname.toLowerCase() === lowerName);
            if (!dbItem) return null;
            return {
              itemShortname: dbItem.shortname,
              min: minVal,
              max: maxVal,
              buffer: bufferVal,
              ...(isBlueprint ? { isBlueprint: true } : {})
            };
          }).filter(Boolean);

          if (mappedItems.length > 0) {
            e.preventDefault();
            setSelectedItems((prev) => {
              const newItems = [...prev];
              mappedItems.forEach((vi) => {
                const viKey = getEntryKey(vi);
                const existingIdx = newItems.findIndex((existing) => getEntryKey(existing) === viKey);
                if (existingIdx >= 0) {
                  newItems[existingIdx] = {
                    ...newItems[existingIdx],
                    min: vi.min,
                    max: vi.max,
                    buffer: vi.buffer,
                    ...(vi.isBlueprint ? { isBlueprint: true } : {})
                  };
                } else if (newItems.length < maxLimit) {
                  newItems.push({
                    itemShortname: vi.targetCategory ? null : vi.itemShortname,
                    targetCategory: vi.targetCategory || undefined,
                    targetCategoryId: vi.targetCategory ? vi.targetCategoryId : undefined,
                    min: vi.min ?? '',
                    max: vi.max ?? '',
                    buffer: vi.buffer ?? '',
                    ...(vi.isBlueprint ? { isBlueprint: true } : {})
                  });
                }
              });
              return newItems;
            });
          }
        }
      } catch {
        // Ignore invalid JSON pasted by user
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [maxLimit]);

  const MAX_TITLE_LENGTH = 80;

  const handleSave = () => {
    const trimmedTitle = title.trim().slice(0, MAX_TITLE_LENGTH);
    if (!trimmedTitle) {
      setErrorMsg(t('convNameEmpty') || "Name cannot be empty");
      setHighlightTitleError(true);
      if (titleInputRef.current) {
        scrollToAndHighlight(titleInputRef.current);
      }
      setTimeout(() => setHighlightTitleError(false), 3000);
      return;
    }
    if (selectedItems.length === 0) {
      setErrorMsg(t('convNoItems') || "Add at least one item to the template");
      if (editorDropRef.current) {
        scrollToAndHighlight(editorDropRef.current);
      }
      return;
    }
    setErrorMsg('');
    
    const cleanedItems = selectedItems.map(i => {
      if (i.targetCategory) {
        return {
          itemShortname: null,
          targetCategory: i.targetCategory,
          targetCategoryId: Number(i.targetCategoryId),
          min: toNonNegInt(i.min),
          max: toNonNegInt(i.max),
          buffer: toNonNegInt(i.buffer),
          ...(i.isBlueprint ? { isBlueprint: true } : {})
        };
      }
      return {
        itemShortname: i.itemShortname,
        min: toNonNegInt(i.min),
        max: toNonNegInt(i.max),
        buffer: toNonNegInt(i.buffer),
        ...(i.isBlueprint ? { isBlueprint: true } : {})
      };
    });

    let newCopyCount = initialData?.copyCount || 0;
    if (initialData && Array.isArray(initialData.items) && initialData.items.length > 0) {
      const oldNames = initialData.items.map((i) => getEntryKey(i));
      const newNames = cleanedItems.map((i) => getEntryKey(i));
      const commonCount = newNames.filter(name => oldNames.includes(name)).length;
      const similarity = commonCount / Math.max(oldNames.length, newNames.length);
      if (similarity < 0.5) newCopyCount = 0;
    }

    const initialDisplayTitle = getInitialTitle().trim();
    const titleWasEdited = !initialData || trimmedTitle !== initialDisplayTitle;
    const savedTemplate = {
      id: initialData?.id || `tpl_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title: titleWasEdited ? trimmedTitle : (initialData?.title || trimmedTitle),
      titleEn: titleWasEdited ? (isEn ? trimmedTitle : undefined) : initialData?.titleEn,
      titleUa: titleWasEdited ? (isUa ? trimmedTitle : undefined) : initialData?.titleUa,
      categoryId: categoryId,
      items: cleanedItems,
      isFavorite: initialData?.isFavorite || false,
      sortOrder: initialData?.sortOrder ?? 0,
      copyCount: newCopyCount
    };
    if (initialData?.sourceCatalogId) {
      savedTemplate.sourceCatalogId = initialData.sourceCatalogId;
    }
    onSave(savedTemplate);
  };

  const removeItem = (entryKey) => {
    setSelectedItems(prev => prev.filter(i => getEntryKey(i) !== entryKey));
  };

  const updateItemLimit = (entryKey, field, value) => {
    if (value !== '' && !/^\d+$/.test(value)) return;
    value = value.replace(/^0+/, '');
    if (value !== '' && Number(value) > 1000000) value = '1000000';
    setSelectedItems(prev => prev.map(i => {
      if (getEntryKey(i) === entryKey) return { ...i, [field]: value };
      return i;
    }));
  };

  const renderDirItem = useCallback((item) => {
    const onDragStart = (e) => {
      e.dataTransfer.setData('application/json', JSON.stringify(item));
      e.dataTransfer.effectAllowed = 'copy';
    };

    const onDoubleClick = () => {
      if (selectedItems.length >= maxLimit) return;
      if (!selectedItems.some(i => i.itemShortname === item.shortname)) {
        setSelectedItems(prev => [...prev, { itemShortname: item.shortname, min: '', max: '', buffer: '' }]);
      }
    };

    const itemName = isEn ? item.nameEn : item.nameRu;
    return (
      <div 
        className="flex items-center gap-3 p-2 mx-2 cursor-grab hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border-b border-slate-100 dark:border-slate-800/50 last:border-0"
        draggable
        onDragStart={onDragStart}
        onDoubleClick={onDoubleClick}
      >
        <div className="w-10 h-10 flex-shrink-0 bg-slate-100 dark:bg-slate-900 rounded-md p-1 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
          <img
            src={(typeof window !== 'undefined' && window.electronAPI?.assets) ? (item.imageUrl || item.fallbackImageUrl || '') : (item.fallbackImageUrl || item.imageUrl || '')}
            alt=""
            className="max-w-full max-h-full object-contain"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackTried && item.fallbackImageUrl && img.src !== item.fallbackImageUrl) {
                img.dataset.fallbackTried = '1';
                img.src = item.fallbackImageUrl;
                return;
              }
              img.style.display = 'none';
            }}
          />
        </div>
        <div className="flex flex-col overflow-hidden">
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate" title={itemName}>{itemName}</span>
          <span className="text-xs text-slate-500 truncate">{item.shortname}</span>
        </div>
      </div>
    );
  }, [selectedItems, maxLimit, isEn]);

  const limitReached = selectedItems.length >= maxLimit;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center pt-16 bg-slate-900/75 animate-in fade-in duration-200" onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}>
      <div className="flex flex-col bg-white dark:bg-slate-900 border-x border-b border-slate-200 dark:border-slate-800 rounded-b-2xl max-w-[95vw] xl:max-w-[1480px] w-full h-full max-h-[88vh] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 mr-1">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t('convEditorTitle')}</h2>
              <InfoTooltip text={t('convEditorHintText')} position="bottom" />
            </div>
            <div className="relative flex items-center">
              <input 
                ref={titleInputRef}
                type="text" 
                maxLength={MAX_TITLE_LENGTH}
                title={t('conv_title_max_hint', 'Максимум 80 символов')}
                className={`pl-3 pr-12 py-2 bg-white dark:bg-slate-900 border rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none w-56 transition-[border-color,background-color,box-shadow] duration-300 ${highlightTitleError ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)] bg-red-50 dark:bg-red-900/20' : 'border-slate-300 dark:border-slate-700 focus:border-orange-500 focus:ring-1 focus:ring-orange-500'}`}
                placeholder={t('convTitlePlaceholder')} 
                value={title} 
                onChange={e => setTitle(e.target.value.slice(0, MAX_TITLE_LENGTH))} 
              />
              {title.length > 0 && (
                <span className={`absolute right-2.5 text-[10px] font-medium pointer-events-none select-none ${title.length >= 70 ? 'text-orange-500' : 'text-slate-400'}`}>
                  {title.length}/{MAX_TITLE_LENGTH}
                </span>
              )}
            </div>
            <select 
              className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 w-44 cursor-pointer"
              value={categoryId} 
              onChange={e => setCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <div className={`px-3 py-1.5 rounded-lg text-sm font-semibold border ${limitReached ? 'bg-red-100 border-red-300 text-red-700 dark:bg-red-900/30 dark:border-red-800 dark:text-red-400' : 'bg-slate-100 border-slate-300 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'}`}>
              {selectedItems.length} / {maxLimit}
            </div>
          </div>
          <button type="button" className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">
          {/* Left: Directory */}
          <div className="w-[280px] lg:w-[310px] flex-shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 relative">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (!isTrashOver) setIsTrashOver(true);
              }}
              onDragLeave={() => setIsTrashOver(false)}
              onDrop={handleDropOnTrash}
              className={`absolute inset-0 flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/60 transition-opacity duration-200 ${
                isReordering
                  ? 'opacity-100 z-10 pointer-events-auto ' + (isTrashOver ? 'bg-red-900/40 dark:bg-red-900/40' : '')
                  : 'opacity-0 -z-10 pointer-events-none'
              }`}
            >
              <Trash2 className={`text-red-500 transition-[width,height,opacity] pointer-events-none ${isTrashOver ? 'w-24 h-24 drop-shadow-xl opacity-100' : 'w-16 h-16 opacity-60'}`} />
            </div>
              
              <div className="flex gap-1.5 px-4 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setLeftTab('items')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    leftTab === 'items'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-orange-500'
                  }`}
                >
                  {t('conv_editor_tab_items', 'Предметы')}
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('categories')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    leftTab === 'categories'
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-orange-500'
                  }`}
                >
                  {t('conv_editor_tab_categories', 'Категории Rust')}
                </button>
              </div>

              {leftTab === 'items' ? (
                <>
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 relative">
                    <Search className="w-4 h-4 absolute left-7 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input 
                      type="text" 
                      className="w-full pl-9 pr-4 py-2 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-colors"
                      placeholder={t('convSearchItem') || "Search items..."} 
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                    />
                  </div>
                  
                  <div className="flex-1 overflow-hidden py-2">
                    <VirtualList 
                      items={filteredItems} 
                      itemHeight={58} 
                      renderItem={renderDirItem} 
                    />
                  </div>
                </>
              ) : (
                <div className="flex-1 overflow-y-auto py-2 px-2 space-y-1 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
                  {RUST_ITEM_CATEGORIES.map((cat) => {
                    const label = getRustCategoryLabel(cat, lang);
                    const alreadyAdded = selectedItems.some(i => i.targetCategory === cat.key);
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/json', JSON.stringify({ __type: 'rust_category', ...cat }));
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => {
                          if (selectedItems.length >= maxLimit || alreadyAdded) return;
                          setSelectedItems(prev => [...prev, { itemShortname: null, targetCategory: cat.key, targetCategoryId: cat.rustCategoryId, min: '', max: '', buffer: '' }]);
                        }}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          alreadyAdded
                            ? 'bg-emerald-500/10 border-emerald-500/30 opacity-75'
                            : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-orange-400'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                          <RustCategoryIcon categoryKey={cat.key} size="w-5 h-5" alt={label} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{label}</div>
                          <div className="text-[11px] text-slate-500 font-mono">TargetCategory: {cat.rustCategoryId}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Dropzone */}
            <div className="flex-1 min-w-0 p-5 flex flex-col bg-slate-50 dark:bg-slate-950">
              <div
                ref={editorDropRef}
                className={`flex-1 min-w-0 border-2 border-dashed rounded-2xl overflow-y-auto overflow-x-hidden p-4 transition-colors ${
                  isDragOver
                    ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                }`}
                onScroll={() => {
                  if (activeLimitPopover) setActiveLimitPopover(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = isReordering ? 'move' : 'copy';
                  if (!isReordering && !isDragOver) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDropOnContainer}
                tabIndex={0}
              >
                {selectedItems.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-slate-400 dark:text-slate-500">
                    <Download className="w-16 h-16 mb-4 opacity-50" />
                    <p className="text-lg font-medium text-slate-600 dark:text-slate-400">{t('convEditorDropHint') || "Drag items from the list on the left"}</p>
                    <span className="text-sm mt-2">{t('convEditorDropSub') || "or press Ctrl+V to paste a template from in-game conveyor"}</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 auto-rows-max w-full">
                    {selectedItems.map((selItem, idx) => {
                      const entryKey = getEntryKey(selItem);
                      const isCategory = Boolean(selItem.targetCategory);
                      const dbItem = isCategory ? null : itemsByShortname.get(selItem.itemShortname);
                      const displayLabel = isCategory
                        ? getRustCategoryLabel(selItem.targetCategory, lang)
                        : ((isEn ? dbItem?.nameEn : dbItem?.nameRu) || selItem.itemShortname);
                      const isDragged = draggedKey === entryKey;
                      return (
                        <div
                          key={entryKey}
                          ref={(el) => {
                            if (el) cardRefs.current.set(entryKey, el);
                            else cardRefs.current.delete(entryKey);
                          }}
                          draggable
                          onDragStart={(e) => {
                            if (e.target.closest('input, button')) {
                              e.preventDefault();
                              return;
                            }
                            setActiveLimitPopover(null);
                            draggedKeyRef.current = entryKey;
                            lastSwapTargetRef.current = null;
                            lastSwapAtRef.current = 0;
                            e.dataTransfer.setData(REORDER_MIME, entryKey);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedKey(entryKey);
                          }}
                          onDragOver={(e) => handleCardDragOver(e, entryKey)}
                          onDrop={(e) => handleDropOnCard(e, idx)}
                          onDragEnd={resetDragState}
                          className={`relative group min-w-0 rounded-xl p-2.5 flex flex-col items-center gap-2 cursor-grab active:cursor-grabbing select-none transition-[border-color,opacity,background-color] ${
                            isDragged
                              ? 'opacity-35 border-2 border-dashed border-orange-500 bg-orange-500/5'
                              : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          <button
                            type="button"
                            className="absolute -top-2 -right-2 w-6 h-6 bg-red-100 hover:bg-red-500 text-red-600 hover:text-white dark:bg-slate-800 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-[opacity,background-color,color] shadow-sm border border-red-200 dark:border-slate-700 cursor-pointer"
                            onClick={() => {
                              captureCardRects();
                              setActiveLimitPopover(null);
                              removeItem(entryKey);
                            }}
                          >
                            <X size={12} strokeWidth={3} />
                          </button>
                          <div className="w-12 h-12 bg-white dark:bg-slate-900 rounded-lg p-1 shadow-sm border border-slate-100 dark:border-slate-800 flex items-center justify-center pointer-events-none">
                            {isCategory ? (
                              <RustCategoryIcon categoryKey={selItem.targetCategory} size="w-8 h-8" alt={displayLabel} />
                            ) : (
                              <img
                                src={(typeof window !== 'undefined' && window.electronAPI?.assets) ? (dbItem?.imageUrl || dbItem?.fallbackImageUrl || '') : (dbItem?.fallbackImageUrl || dbItem?.imageUrl || '')}
                                alt=""
                                className="max-w-full max-h-full object-contain drop-shadow-sm"
                                onError={(e) => {
                                  const img = e.currentTarget;
                                  if (!img.dataset.fallbackTried && dbItem?.fallbackImageUrl && img.src !== dbItem.fallbackImageUrl) {
                                    img.dataset.fallbackTried = '1';
                                    img.src = dbItem.fallbackImageUrl;
                                    return;
                                  }
                                  img.style.display = 'none';
                                }}
                              />
                            )}
                          </div>
                          <div className="text-xs font-semibold text-center text-slate-700 dark:text-slate-300 line-clamp-2 min-h-[32px] w-full px-0.5 leading-tight" title={displayLabel}>
                            {displayLabel}
                          </div>
                          <div className="flex w-full gap-1 mt-auto min-w-0">
                            {['min', 'buffer', 'max'].map((field) => {
                              const label = field === 'buffer' ? 'Buf' : field === 'min' ? 'Min' : 'Max';
                              const value = selItem[field] ?? '';
                              const hasValue = String(value).length > 0;
                              return (
                                <div key={field} className="relative flex-1 min-w-0 flex">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    draggable={false}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onDragStart={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                    }}
                                    onFocus={(e) => openLimitPopover(e, selItem, entryKey, field)}
                                    onClick={(e) => openLimitPopover(e, selItem, entryKey, field)}
                                    className="w-full min-w-0 text-center text-[11px] py-1 px-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 placeholder-slate-400 dark:placeholder-slate-600 select-text"
                                    placeholder={label}
                                    title={label}
                                    value={value}
                                    onChange={(e) => updateItemLimit(entryKey, field, e.target.value)}
                                  />
                                  {hasValue && (
                                    <span className="absolute left-1/2 -translate-x-1/2 top-0 text-[8px] text-slate-400 font-medium pointer-events-none bg-white dark:bg-slate-900 leading-tight px-0.5 rounded-sm" style={{ marginTop: '-5px' }}>
                                      {label}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
          <div className={`text-xs leading-relaxed ${errorMsg ? 'text-red-500 font-medium text-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            {errorMsg}
          </div>
          <div className="flex gap-3">
            <button type="button" className="px-4 py-2 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer" onClick={onClose}>
              {t('cancel') || 'Cancel'}
            </button>
            <button type="button" className="flex items-center gap-2 px-5 py-2 bg-orange-500 text-white rounded-lg font-medium hover:bg-orange-600 transition-colors shadow-md shadow-orange-500/20 cursor-pointer" onClick={handleSave}>
              <Save className="w-4 h-4" /> {t('convSave') || 'Save'}
            </button>
          </div>
        </div>

      </div>

      {activeLimitPopover && typeof document !== 'undefined' && (() => {
        const { entryKey, field, presets, rect } = activeLimitPopover;
        const currentItem = selectedItems.find((i) => getEntryKey(i) === entryKey);
        const currentVal = currentItem ? String(currentItem[field] ?? '') : '';
        const popWidth = presets.length === 1 ? 64 : 186;
        const rows = Math.ceil(presets.length / 3);
        const estimatedHeight = rows <= 1 ? 48 : rows === 2 ? 86 : 124;
        const rawLeft = rect.left + rect.width / 2 - popWidth / 2;
        const clampedLeft = Math.max(12, Math.min(window.innerWidth - popWidth - 12, rawLeft));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const top = spaceBelow >= estimatedHeight + 6
          ? rect.bottom + 6
          : Math.max(12, rect.top - estimatedHeight - 6);

        return createPortal(
          <div
            ref={popoverRef}
            style={{ position: 'fixed', top: `${top}px`, left: `${clampedLeft}px`, width: `${popWidth}px`, zIndex: 90 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5"
          >
            <div className={presets.length === 1 ? 'flex justify-center' : 'grid grid-cols-3 gap-1.5'}>
              {presets.map((val) => {
                const isSelected = currentVal === String(val);
                return (
                  <button
                    key={val}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      updateItemLimit(entryKey, field, String(val));
                      setActiveLimitPopover(null);
                    }}
                    className={`rounded-lg py-1.5 px-2 text-xs font-bold border transition-colors cursor-pointer ${
                      presets.length === 1 ? 'w-full' : ''
                    } ${
                      isSelected
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-orange-400 hover:text-orange-600 dark:hover:text-orange-400'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
