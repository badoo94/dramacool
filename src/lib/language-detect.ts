/** Full language names shown on home cards (never abbreviations). */
export const LANGUAGES = ['Français', 'English', 'Español', 'Português', 'Deutsch', 'Italiano', 'Bahasa Indonesia', 'Türkçe', 'Tiếng Việt', 'ไทย', '中文', '日本語', '한국어', 'العربية', 'Русский'] as const;

const DUB_MARKERS: Array<[RegExp, string]> = [
  [/\b(vf|vff|version fran[cç]aise|doubl[ée]e?s? (en )?fran[cç]ais|french dub(bed)?|en fran[cç]ais)\b/i, 'Français'],
  [/\b(english dub(bed)?|dubbed in english|english version)\b/i, 'English'],
  [/\b(doblad[oa] al espa[ñn]ol|en espa[ñn]ol|versi[oó]n en espa[ñn]ol)\b/i, 'Español'],
  [/\b(dublad[oa]|em portugu[eê]s)\b/i, 'Português'],
];
const STOPWORDS: Record<string, string[]> = {
  'Français': ['le', 'la', 'les', 'de', 'des', 'et', 'est', 'une', 'un', 'pour', 'qui', 'dans', 'elle', 'il', 'son', 'sa', 'ses', 'mais', 'avec', 'du', 'au', 'sur', 'pas'],
  'English': ['the', 'and', 'is', 'of', 'to', 'her', 'his', 'she', 'he', 'with', 'for', 'but', 'that', 'in', 'a', 'an', 'on', 'who', 'from'],
  'Español': ['el', 'los', 'las', 'y', 'es', 'una', 'del', 'con', 'para', 'que', 'su', 'pero', 'por', 'se'],
  'Português': ['o', 'os', 'as', 'e', 'é', 'uma', 'um', 'do', 'da', 'com', 'para', 'que', 'seu', 'sua', 'mas', 'não'],
  'Deutsch': ['der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'mit', 'für', 'sie', 'er', 'nicht', 'aber'],
  'Italiano': ['il', 'lo', 'gli', 'e', 'è', 'una', 'della', 'con', 'per', 'che', 'suo', 'ma', 'non'],
  'Bahasa Indonesia': ['yang', 'dan', 'dengan', 'untuk', 'dia', 'tidak', 'ini', 'itu', 'adalah', 'dari'],
  'Türkçe': ['ve', 'bir', 'bu', 'ile', 'için', 'onun', 'ama', 'çok'],
  'Tiếng Việt': ['và', 'của', 'cô', 'anh', 'là', 'một', 'những', 'không', 'với'],
};
const SCRIPTS: Array<[RegExp, string]> = [
  [/[\u3040-\u30ff]/, '日本語'], [/[\uac00-\ud7af]/, '한국어'], [/[\u4e00-\u9fff]/, '中文'],
  [/[\u0600-\u06ff]/, 'العربية'], [/[\u0400-\u04ff]/, 'Русский'], [/[\u0e00-\u0e7f]/, 'ไทย'],
];
const CODES: Record<string, string> = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português', de: 'Deutsch', it: 'Italiano', id: 'Bahasa Indonesia', in: 'Bahasa Indonesia', tr: 'Türkçe', vi: 'Tiếng Việt', th: 'ไทย', zh: '中文', ja: '日本語', ko: '한국어', ar: 'العربية', ru: 'Русский' };

/** Full name for a language code such as "fr" or "pt-BR"; undefined when unknown. */
export function languageName(code: string): string | undefined {
  return CODES[code.toLowerCase().split(/[-_]/)[0] ?? ''];
}

/**
 * Language detected from a series' texts: dubbing keywords first (VF, doublé, English dub…),
 * then the writing system, then the most frequent common words. Undefined when nothing is clear.
 */
export function detectLanguage(texts: string[]): string | undefined {
  const text = texts.join(' \n ');
  for (const [re, name] of DUB_MARKERS) if (re.test(text)) return name;
  for (const [re, name] of SCRIPTS) if (re.test(text)) return name;
  const words = text.toLocaleLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  let best: string | undefined; let bestScore = 0;
  for (const [name, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list);
    const score = words.filter(w => set.has(w)).length;
    if (score > bestScore) { best = name; bestScore = score; }
  }
  return bestScore >= 2 ? best : undefined;
}

/** Provider language code for a full language name saved on a series; undefined when unknown. */
export function languageCode(name: string | null | undefined): string | undefined {
  return name ? Object.keys(CODES).find((code) => CODES[code] === name) : undefined;
}
