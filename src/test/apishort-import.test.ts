import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/lib/apishort.server', () => ({ apishortRequest: mocks.request }));
vi.mock('@/lib/api-keys.server', () => ({ readApiKey: async () => 'dummy-test-value', apiKeyInfo: async () => ({ saved: true, last4: '', fallback: false }) }));
import { apishortImport, apishortBrowse, apishortKeyStatus, apishortCheckHealth } from '@/lib/apishort.functions';
import { endpointFields, endpointUrlPath, getProvider, listingEndpointKeys, normalizeEpisodes } from '@/lib/apishort';
type TestInput = { data: Record<string, unknown>; context: { userId: string; supabase: { rpc: ReturnType<typeof vi.fn>; from?: ReturnType<typeof vi.fn> } } };
const invoke = (fn: unknown, input: TestInput) => (fn as (input: TestInput) => Promise<unknown>)(input);
/** Cloud client double: `existing` is the episode count of an already imported copy of the series. */
function cloud(existing: number | null = null) {
  const rpc = vi.fn().mockImplementation((name: string) => Promise.resolve({ data: name === 'has_role' ? true : 'cloud-series-id', error: null }));
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: existing === null ? null : { episode_count: existing }, error: null }) };
  return { rpc, from: vi.fn(() => query) };
}
const importCalls = (rpc: ReturnType<typeof vi.fn>) => rpc.mock.calls.filter(c => c[0] === 'import_apishort_series');
const metadata = { externalId: 'series-test', title: 'Test import', poster: '', synopsis: '', episodeCount: 80 };
beforeEach(() => vi.clearAllMocks());
describe('Actions APIShort réservées à la console admin', () => {
  it.each([1, 80])('imports %i episodes into Cloud with one provider request', async count => {
    mocks.request.mockResolvedValue(Array.from({ length: count }, (_, i) => ({ chapterName: `Épisode ${i + 1}`, videoUrl: `https://example.test/${i}.mp4` })));
    const supabase = cloud();
    const result = await invoke(apishortImport, { data: { provider: 'dramabox', lang: 'fr', category: 'Romance', series: { ...metadata, episodeCount: count } }, context: { userId: 'test-admin', supabase } });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(importCalls(supabase.rpc)).toHaveLength(1);
    expect(result).toEqual({ id: 'cloud-series-id', episodes: count, skipped: 0 });
  });
  it('does not persist or overwrite a series when APIShort quota is exhausted', async () => {
    mocks.request.mockRejectedValue(new Error('Quota APIShort épuisé'));
    const supabase = cloud();
    await expect(invoke(apishortImport, { data: { provider: 'dramabox', series: metadata }, context: { userId: 'test-admin', supabase } })).rejects.toThrow('Quota APIShort');
    expect(importCalls(supabase.rpc)).toHaveLength(0);
  });
  it.each([0, 80])('imports the 78 episodes really returned when the listing announced %i', async announced => {
    mocks.request.mockResolvedValue(Array.from({ length: 78 }, (_, i) => ({ chapterIndex: String(i), chapterName: `EP ${i + 1}`, videoUrl720: `https://example.test/${i}.mp4` })));
    const supabase = cloud();
    const result = await invoke(apishortImport, { data: { provider: 'dramabox', series: { ...metadata, episodeCount: announced } }, context: { userId: 'test-admin', supabase } });
    expect(result).toEqual({ id: 'cloud-series-id', episodes: 78, skipped: 0 });
  });
  it('saves the episodes that have a video and skips the others', async () => {
    mocks.request.mockResolvedValue([{ chapterName: 'EP 1', videoUrl: 'https://example.test/1.mp4' }, { chapterName: 'EP 2', videoUrl: '' }, { chapterName: 'EP 3', videoUrl: 'https://example.test/3.mp4' }]);
    const supabase = cloud();
    const result = await invoke(apishortImport, { data: { provider: 'dramabox', series: metadata }, context: { userId: 'test-admin', supabase } });
    expect(result).toEqual({ id: 'cloud-series-id', episodes: 2, skipped: 1 });
    expect(importCalls(supabase.rpc)[0]?.[1]._episodes).toEqual([{ title: 'EP 1', videoUrl: 'https://example.test/1.mp4' }, { title: 'EP 3', videoUrl: 'https://example.test/3.mp4' }]);
  });
  it.each([
    ['no episode at all', [], 'aucun épisode pour cette série'],
    ['episodes without any video', [{ chapterName: 'EP 1' }, { chapterName: 'EP 2', videoUrl: 'locked' }], 'aucun des 2 épisodes'],
  ])('saves nothing when APIShort returns %s', async (_label, payload, message) => {
    mocks.request.mockResolvedValue(payload);
    const supabase = cloud();
    await expect(invoke(apishortImport, { data: { provider: 'dramabox', series: metadata }, context: { userId: 'test-admin', supabase } })).rejects.toThrow(message);
    expect(importCalls(supabase.rpc)).toHaveLength(0);
  });
  it('keeps an already imported series that has more episodes than the new response', async () => {
    mocks.request.mockResolvedValue([{ chapterName: 'EP 1', videoUrl: 'https://example.test/1.mp4' }]);
    const supabase = cloud(78);
    await expect(invoke(apishortImport, { data: { provider: 'dramabox', series: metadata }, context: { userId: 'test-admin', supabase } })).rejects.toThrow('déjà importée compte 78 épisodes');
    expect(importCalls(supabase.rpc)).toHaveLength(0);
  });
  it('numbers episodes from 1 when the provider counts from 0, in playback order', () => {
    const rows = normalizeEpisodes([{ chapterIndex: '1', chapterName: 'EP 2', videoUrl: 'https://example.test/b.mp4' }, { chapterIndex: '0', chapterName: 'EP 1', videoUrl: 'https://example.test/a.mp4' }]);
    expect(rows.map(r => [r.number, r.title])).toEqual([[1, 'EP 1'], [2, 'EP 2']]);
  });
  it.each([apishortImport, apishortBrowse, apishortCheckHealth, apishortKeyStatus])('blocks non-admins before any provider request', async fn => {
    const rpc = vi.fn().mockResolvedValue({ data: false });
    await expect(invoke(fn, { data: { provider: 'dramabox', series: metadata }, context: { userId: 'ordinary-user', supabase: { rpc } } })).rejects.toThrow('administrateurs');
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it('reads persisted health without spending provider calls', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: true });
    const row = { status: 'quota_exhausted', remaining_count: 0 };
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row, error: null }) };
    const from = vi.fn(() => query);
    expect(await invoke(apishortKeyStatus, { data: {}, context: { userId: 'test-admin', supabase: { rpc, from } } })).toEqual({ serverKey: true, health: row });
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
describe('Endpoints APIShort proposés dans la console admin', () => {
  const dramabox = getProvider('dramabox')!;
  it('offers one card per listing endpoint of the provider, never detail or episode routes', () => {
    expect(listingEndpointKeys(dramabox)).toEqual(['latest', 'trending', 'foryou', 'browse', 'dubbed', 'search']);
  });
  it('builds the request shown on APIShort for each endpoint', () => {
    expect(endpointUrlPath(dramabox, 'latest', { lang: 'fr' })).toBe('/v1/dramabox/api/dramabox/latest?lang=fr');
    expect(endpointUrlPath(dramabox, 'browse', { page: '1', lang: 'en' })).toBe('/v1/dramabox/api/dramabox/browse?page=1&lang=en');
    expect(endpointUrlPath(dramabox, 'dubbed', { classify: 'terpopuler', page: '1', lang: 'en' })).toBe('/v1/dramabox/api/dramabox/dubbed?classify=terpopuler&page=1&lang=en');
  });
  it('pre-fills classify and page, and requires the search keyword', () => {
    expect(endpointFields(dramabox.endpoints['dubbed']!).map(f => [f.name, f.defaultValue])).toEqual([['classify', 'terpopuler'], ['page', '1'], ['lang', 'fr']]);
    expect(endpointFields(dramabox.endpoints['search']!).find(f => f.name === 'query')?.required).toBe(true);
  });
  it('sends the chosen endpoint with the fields filled in', async () => {
    mocks.request.mockResolvedValue([{ bookId: '42', bookName: 'Série', chapterCount: 53 }]);
    const res = await invoke(apishortBrowse, { data: { provider: 'dramabox', endpoint: 'dubbed', params: { classify: 'terpopuler', page: '2', lang: 'en' } }, context: { userId: 'test-admin', supabase: cloud() } });
    expect(mocks.request).toHaveBeenCalledWith('dramabox', 'dubbed', { classify: 'terpopuler', page: '2', lang: 'en' }, 'dummy-test-value', 'server');
    expect(res).toMatchObject({ items: [{ externalId: '42', title: 'Série', episodeCount: 53 }], endpoint: '/v1/dramabox/api/dramabox/dubbed?classify=terpopuler&page=2&lang=en' });
  });
  it.each([
    ['an episode route', { endpoint: 'episodes', params: { bookId: '42' } }, 'Endpoint non disponible'],
    ['a search without keyword', { endpoint: 'search', params: { lang: 'fr' } }, 'Champ requis : query'],
  ])('refuses %s without calling the provider', async (_label, input, message) => {
    const res = await invoke(apishortBrowse, { data: { provider: 'dramabox', ...input }, context: { userId: 'test-admin', supabase: cloud() } });
    expect(res).toMatchObject({ items: [], error: expect.stringContaining(message) });
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
