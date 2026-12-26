// Client-safe rules for the dubbing badges of the import tabs: what is sent to the AI, how its answer is
// read, and the keyword check used when the AI is not available.
import { detectLanguage, languageName } from './language-detect';

/** dubbed: the provider itself says the series is dubbed. french: no dub mention, but the series looks French. */
export type DubVerdict = 'dubbed' | 'french' | 'none';
export interface DubInput { id: string; title: string; synopsis: string; tags: string[]; languageCode?: string }
export interface DubResult { verdict: DubVerdict; /** Full name of the dubbing language, when the provider names it. */ language?: string }

export const DUB_SYNOPSIS_LIMIT = 400;

// Words by which a provider states a dub. A subtitle mention (VOSTFR, sous-titré, subtitled) is not one.
const DUB_WORDS = /(?:^|[^\p{L}])(vf|vff|doubl[ée]e?s?|doublage|version fran[cç]aise|voix fran[cç]aises?|french dub(?:bed)?|english dub(?:bed)?|dubbed (?:in|version)|dub(?:bed)? version|doblad[oa]s?|doblaje|dublad[oa]s?|dublagem|配音)(?=$|[^\p{L}])/iu;

const textOf = (item: DubInput) => [item.title, item.synopsis, ...item.tags].join(' \n ');

/** Verdict from explicit keywords only: used while the AI answer is missing. */
export function keywordVerdict(item: DubInput): DubResult {
  const text = textOf(item);
  if (DUB_WORDS.test(text)) {
    const language = detectLanguage([text]);
    return { verdict: 'dubbed', ...(language ? { language } : {}) };
  }
  const french = languageName(item.languageCode ?? '') === 'Français' || detectLanguage([text]) === 'Français';
  return { verdict: french ? 'french' : 'none' };
}

export const DUB_INSTRUCTIONS = [
  'You label short-drama series for a catalogue administrator. For each series you receive the title, synopsis, tags and language code exactly as the content provider published them. You cannot hear the audio: judge the text only.',
  'dubbed = true ONLY when the provider text itself explicitly states that the series is dubbed, in any language or spelling: "doublé", "doublée", "doublage", "VF", "version française", "voix française", "dubbed", "dub", "French dub", "doblado", "dublado", "配音", a "[Dubbed]" or "(VF)" tag, and similar. A subtitle mention ("VOSTFR", "sous-titré", "subtitled", "sub") is NOT a dub. A French title or synopsis alone is NOT a dub.',
  'dub_language = two-letter ISO 639-1 code of the dubbing language when the text states or clearly implies it (VF, version française → "fr"); otherwise an empty string. Always an empty string when dubbed is false.',
  'french = true when dubbed is false and the series is probably available in French: its title and synopsis are written in French, or its language code is French. Always false when dubbed is true.',
  'Answer for every series, using its index i. Never invent a dub mention.',
].join('\n');

/** The series list as the AI reads it: one compact JSON line per series, numbered by position. */
export function dubPrompt(items: readonly DubInput[]): string {
  return items.map((item, i) => JSON.stringify({
    i, title: item.title.slice(0, 200), synopsis: item.synopsis.slice(0, DUB_SYNOPSIS_LIMIT), tags: item.tags.slice(0, 8).map((tag) => tag.slice(0, 40)), language: item.languageCode ?? '',
  })).join('\n');
}

export const DUB_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['i', 'dubbed', 'dub_language', 'french'],
        properties: { i: { type: 'integer' }, dubbed: { type: 'boolean' }, dub_language: { type: 'string' }, french: { type: 'boolean' } },
      },
    },
  },
} as const;

/** Reads the AI answer. A series the AI skipped or answered wrongly keeps its keyword verdict. */
export function parseDubAnswer(text: string, items: readonly DubInput[]): Record<string, DubResult> {
  const out: Record<string, DubResult> = {};
  for (const item of items) out[item.id] = keywordVerdict(item);
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return out; }
  const rows = parsed && typeof parsed === 'object' && 'items' in parsed && Array.isArray(parsed.items) ? parsed.items as unknown[] : [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const item = typeof record['i'] === 'number' ? items[record['i']] : undefined;
    if (!item) continue;
    if (record['dubbed'] === true) {
      const language = typeof record['dub_language'] === 'string' ? languageName(record['dub_language']) : undefined;
      out[item.id] = { verdict: 'dubbed', ...(language ? { language } : {}) };
    } else out[item.id] = { verdict: record['french'] === true ? 'french' : 'none' };
  }
  return out;
}

/** Language saved with the series for a verdict: the dub language (the listing language when the provider does not name it), or French. */
export function verdictLanguage(result: DubResult | undefined, listingLanguage: string | undefined): string | undefined {
  if (!result || result.verdict === 'none') return undefined;
  if (result.verdict === 'french') return 'Français';
  return result.language ?? listingLanguage ?? 'Français';
}
