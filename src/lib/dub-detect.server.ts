import { GatewayError, streamResponse } from '@lovable.dev/ai-gateway';
import { DUB_INSTRUCTIONS, DUB_SCHEMA, dubPrompt, keywordVerdict, parseDubAnswer, type DubInput, type DubResult } from './dub-detect';

export interface DubDetection { results: Record<string, DubResult>; /** False when the AI could not answer and keywords were used instead. */ ai: boolean; note?: string }

/** One AI request for a whole page of series. On failure the keyword verdicts are returned, never an error. */
export async function classifyDubbing(items: DubInput[]): Promise<DubDetection> {
  const fallback = (note: string): DubDetection => ({ results: Object.fromEntries(items.map((item) => [item.id, keywordVerdict(item)])), ai: false, note });
  if (!items.length) return { results: {}, ai: true };
  try {
    const stream = await streamResponse({
      model: 'openai/gpt-6-astra',
      instructions: DUB_INSTRUCTIONS,
      input: [{ role: 'user', content: dubPrompt(items) }],
      reasoning: { effort: 'low' },
      text: { format: { type: 'json_schema', name: 'dubbing_labels', strict: true, schema: DUB_SCHEMA } },
    });
    let text = '';
    let completed = false;
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') text += event.delta;
      else if (event.type === 'response.completed') completed = true;
    }
    if (!completed) return fallback('Réponse de l’IA incomplète');
    return { results: parseDubAnswer(text, items), ai: true };
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    console.error('dub-detect', error.code, error.httpStatus ?? '');
    const note = error.httpStatus === 402 ? 'Crédits IA épuisés' : error.httpStatus === 429 ? 'IA momentanément saturée' : 'IA indisponible';
    return fallback(note);
  }
}
