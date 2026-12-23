/**
 * Smart FAQ search with:
 * 1) Normalization (lowercase, ё->е, ї->и, і->и, є->е, ґ->г, punctuation cleanup)
 * 2) Wrong keyboard layout conversion (EN <-> RU/UA) performed BEFORE punctuation stripping
 * 3) Typo-tolerant fuzzy matching (Levenshtein distance up to 2 edits per word)
 * 4) Weighted search across question, tags, and answer
 */

const EN_TO_RU_MAP = {
  q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з',
  '[': 'х', ']': 'ъ', '{': 'х', '}': 'ъ',
  a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д',
  ';': 'ж', ':': 'ж', "'": 'э', '"': 'э',
  z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь',
  ',': 'б', '<': 'б', '.': 'ю', '>': 'ю', '`': 'ё', '~': 'ё',
};

const RU_TO_EN_MAP = {
  й: 'q', ц: 'w', у: 'e', к: 'r', е: 't', н: 'y', г: 'u', ш: 'i', щ: 'o', з: 'p',
  х: '[', ъ: ']', ї: ']',
  ф: 'a', ы: 's', і: 's', в: 'd', а: 'f', п: 'g', р: 'h', о: 'j', л: 'k', д: 'l',
  ж: ';', э: "'", є: "'",
  я: 'z', ч: 'x', с: 'c', м: 'v', и: 'b', т: 'n', ь: 'm',
  б: ',', ю: '.', ё: '`', ґ: '`',
};

export function convertEnToRu(str) {
  if (!str) return '';
  let out = '';
  const lower = String(str).toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    out += EN_TO_RU_MAP[ch] || ch;
  }
  return out;
}

export function convertRuToEn(str) {
  if (!str) return '';
  let out = '';
  const lower = String(str).toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    out += RU_TO_EN_MAP[ch] || ch;
  }
  return out;
}

export function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/ї/g, 'и')
    .replace(/і/g, 'и')
    .replace(/є/g, 'е')
    .replace(/ґ/g, 'г')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;

  // Optimal String Alignment (Damerau-Levenshtein) so adjacent transpositions cost 1
  const dp = Array.from({ length: al + 1 }, () => new Array(bl + 1).fill(0));
  for (let i = 0; i <= al; i++) dp[i][0] = i;
  for (let j = 0; j <= bl; j++) dp[0][j] = j;

  for (let i = 1; i <= al; i++) {
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= bl; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,       // deletion
        dp[i][j - 1] + 1,       // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // transposition
      }
      dp[i][j] = val;
    }
  }
  return dp[al][bl];
}

function isAnagram(a, b) {
  if (a.length !== b.length) return false;
  return a.split('').sort().join('') === b.split('').sort().join('');
}

function scoreWordAgainstTokens(qWord, tokens) {
  if (!qWord || tokens.length === 0) return 0;
  let best = 0;
  const qLen = qWord.length;
  const maxAllowedDist = qLen <= 3 ? 0 : qLen === 4 ? 1 : 2;
  const maxDistRatio = qLen === 4 ? 0.35 : 0.4;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    if (tok === qWord) return 100;
    if (tok.startsWith(qWord)) {
      const ratio = qLen / tok.length;
      best = Math.max(best, 85 + ratio * 10);
      continue;
    }
    if (qLen >= 3 && tok.includes(qWord)) {
      best = Math.max(best, 72 + (qLen / tok.length) * 8);
      continue;
    }
    // For 3-letter words, only allow pure adjacent transposition (e.g. фсп -> фпс, ека -> еак)
    // to prevent false positives like "еак" matching "как", "так", "вам".
    if (qLen === 3 && tok.length === 3 && isAnagram(qWord, tok)) {
      const dist = levenshteinDistance(qWord, tok);
      if (dist === 1) {
        best = Math.max(best, 52);
      }
      continue;
    }
    if (maxAllowedDist > 0) {
      const maxLen = Math.max(qLen, tok.length);
      if (Math.abs(tok.length - qLen) <= maxAllowedDist) {
        const dist = levenshteinDistance(qWord, tok);
        if (dist <= maxAllowedDist && dist / maxLen <= maxDistRatio) {
          best = Math.max(best, 60 - dist * 14);
        }
      }
      // Prefix fuzzy match for longer words (e.g. "dflfhtz" -> "батарея" vs "батарей")
      if (tok.length > qLen + 1 && qLen >= 4) {
        const prefix = tok.slice(0, qLen);
        const dist = levenshteinDistance(qWord, prefix);
        if (dist <= 1) {
          best = Math.max(best, 52 - dist * 12);
        }
      }
    }
  }
  return best;
}

function scoreVariantAgainstField(qNorm, qWords, fieldNorm, fieldTokens) {
  if (!qNorm || !fieldNorm) return 0;
  let score = 0;

  // Full phrase bonus
  if (fieldNorm.includes(qNorm)) {
    score += 45;
  }

  let matchedWords = 0;
  let wordSum = 0;
  for (let i = 0; i < qWords.length; i++) {
    const s = scoreWordAgainstTokens(qWords[i], fieldTokens);
    if (s > 0) {
      matchedWords += 1;
      wordSum += s;
    }
  }

  if (matchedWords === 0) return 0;
  const coverage = matchedWords / qWords.length;
  score += (wordSum / qWords.length) * (0.45 + 0.55 * coverage);
  return score;
}

/**
 * Generates normalized query variants including EN<->RU/UA keyboard layout conversions.
 */
export function buildQueryVariants(rawQuery) {
  const raw = String(rawQuery || '').trim();
  if (!raw) return [];

  const candidates = [
    { kind: 'direct', text: normalizeText(raw) },
    { kind: 'layout', text: normalizeText(convertEnToRu(raw)) },
    { kind: 'layout', text: normalizeText(convertRuToEn(raw)) },
  ];

  const seen = new Set();
  const variants = [];
  for (const c of candidates) {
    if (!c.text || seen.has(c.text)) continue;
    seen.add(c.text);
    variants.push({
      kind: c.kind,
      text: c.text,
      words: c.text.split(' ').filter(Boolean),
    });
  }
  return variants;
}

/**
 * Filters and ranks FAQ items for a given query string.
 * @param {Array} items - FAQ_ITEMS array
 * @param {string} rawQuery - user search input
 * @param {Function} t - i18next translation function
 * @returns {{ results: Array, usedLayoutConversion: string | null }}
 */
export function searchFaqItems(items, rawQuery, t) {
  const safeItems = Array.isArray(items) ? items : [];
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    return { results: safeItems, usedLayoutConversion: null };
  }

  const variants = buildQueryVariants(trimmed);
  if (variants.length === 0) {
    return { results: safeItems, usedLayoutConversion: null };
  }

  const MIN_SCORE = 28;
  const scored = [];

  for (let idx = 0; idx < safeItems.length; idx++) {
    const item = safeItems[idx];
    const qNorm = normalizeText(t(item.questionKey, ''));
    const aNorm = normalizeText(t(item.answerKey, ''));
    const tagsNorm = normalizeText(Array.isArray(item.tags) ? item.tags.join(' ') : '');

    const qTokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];
    const aTokens = aNorm ? aNorm.split(' ').filter(Boolean) : [];
    const tTokens = tagsNorm ? tagsNorm.split(' ').filter(Boolean) : [];

    let bestScore = 0;
    let bestVariant = null;

    for (let v = 0; v < variants.length; v++) {
      const variant = variants[v];
      const qScore = scoreVariantAgainstField(variant.text, variant.words, qNorm, qTokens) * 3.0;
      const tagScore = scoreVariantAgainstField(variant.text, variant.words, tagsNorm, tTokens) * 2.5;
      const aScore = scoreVariantAgainstField(variant.text, variant.words, aNorm, aTokens) * 1.2;

      // Slight preference for direct matches over layout-converted matches on ties
      const combined = Math.max(qScore, tagScore, aScore) + (qScore + tagScore + aScore) * 0.2;
      const weighted = variant.kind === 'direct' ? combined * 1.04 : combined;

      if (weighted > bestScore) {
        bestScore = weighted;
        bestVariant = variant;
      }
    }

    if (bestScore >= MIN_SCORE) {
      scored.push({ item, score: bestScore, variant: bestVariant });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const top = scored[0];
  const usedLayoutConversion =
    top && top.variant && top.variant.kind === 'layout' ? top.variant.text : null;

  return {
    results: scored.map((entry) => entry.item),
    usedLayoutConversion,
  };
}
