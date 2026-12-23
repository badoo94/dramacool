import { describe, expect, it, vi } from 'vitest';
import { PROVIDERS, normalizeEpisodes, hasVideo } from '@/lib/apishort';
import { DRAMAAPI_PROVIDERS } from '@/lib/dramaapi';
import {
  APISHORT_EPISODE_ENDPOINT, APISHORT_SERIES_ENDPOINT, ProviderError, aheadNumbers, executeRefresh, extractPlayUrl, providerMode,
} from '@/lib/refresh-strategy';
import { decryptSecret, encryptSecret, keyTail } from '@/lib/secret-box';

const noWait = () => Promise.resolve();

describe('mode de renouvellement par fournisseur', () => {
  it('classe 16 fournisseurs APIShort « toute la série » et 7 « épisode par épisode »', () => {
    const modes = PROVIDERS.map((p) => providerMode('apishort', p.id));
    expect(modes.filter((m) => m === 'series')).toHaveLength(16);
    expect(modes.filter((m) => m === 'episode')).toHaveLength(7);
    for (const id of ['netshort', 'starshort', 'joyreels', 'shortwave', 'microdrama', 'melolo', 'pinedrama']) expect(providerMode('apishort', id)).toBe('episode');
    for (const id of ['shortmax', 'reelshort', 'dramabox', 'flextv', 'goodshort', 'flickreels', 'stardusttv', 'dramabite', 'cubetv', 'raptdrama', 'vigloo', 'dramawave']) expect(providerMode('apishort', id)).toBe('series');
  });

  it('fait passer chaque fournisseur par un endpoint qui existe dans le registre', () => {
    for (const [id, key] of Object.entries({ ...APISHORT_SERIES_ENDPOINT, ...APISHORT_EPISODE_ENDPOINT })) {
      expect(PROVIDERS.find((p) => p.id === id)?.endpoints[key], `${id}/${key}`).toBeDefined();
    }
    // Les 7 fournisseurs épisode par épisode n’utilisent jamais la fiche de la série.
    expect(Object.values(APISHORT_EPISODE_ENDPOINT)).not.toContain('detail');
    expect(PROVIDERS.find((p) => p.id === 'netshort')?.endpoints['watch']?.path).toBe('/watch/{id}/{ep}');
  });

  it('renouvelle les 22 fournisseurs DramaAPI épisode par épisode', () => {
    expect(DRAMAAPI_PROVIDERS).toHaveLength(22);
    for (const [id] of DRAMAAPI_PROVIDERS) expect(providerMode('dramaapi', id)).toBe('episode');
  });
});

describe('exécution d’un renouvellement', () => {
  it('fournisseur « toute la série » : une seule requête et tous les liens reçus sont enregistrés', async () => {
    const wholeSeries = vi.fn(async () => [1, 2, 3, 4].map((number) => ({ number, url: `https://cdn.test/${number}.m3u8` })));
    const episode = vi.fn(async () => 'https://never');
    const outcome = await executeRefresh({ mode: 'series', targets: [2], allNumbers: [1, 2, 3, 4], requested: 2 }, { wholeSeries, episode }, { wait: noWait });
    expect(wholeSeries).toHaveBeenCalledTimes(1);
    expect(episode).not.toHaveBeenCalled();
    expect(outcome.requests).toBe(1);
    expect(outcome.links.map((link) => link.number)).toEqual([1, 2, 3, 4]);
    expect(outcome.failures).toEqual([]);
  });

  it('série en échec dès qu’un épisode visé n’a pas de lien, avec la raison par épisode', async () => {
    const outcome = await executeRefresh({ mode: 'series', targets: [1], allNumbers: [1, 2, 3] },
      { wholeSeries: async () => [{ number: 1, url: 'https://cdn.test/1' }, { number: 3, url: 'https://cdn.test/3' }], episode: async () => '' }, { wait: noWait });
    expect(outcome.links).toHaveLength(2);
    expect(outcome.failures).toEqual([{ number: 2, reason: 'Lien absent de la réponse du fournisseur' }]);
  });

  it('fournisseur épisode par épisode : une requête par épisode visé, jamais plus de 4 à la fois', async () => {
    let active = 0; let peak = 0;
    const episode = vi.fn(async (number: number) => { active += 1; peak = Math.max(peak, active); await Promise.resolve(); active -= 1; return `https://cdn.test/${number}`; });
    const outcome = await executeRefresh({ mode: 'episode', targets: [3, 4, 5, 6, 7, 8], allNumbers: [1, 2, 3, 4, 5, 6, 7, 8], requested: 3 },
      { wholeSeries: async () => [], episode }, { wait: noWait });
    expect(episode).toHaveBeenCalledTimes(6);
    expect(peak).toBeLessThanOrEqual(4);
    expect(outcome.links.map((link) => link.number)).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it('saute un épisode verrouillé (503) sans le compter en échec, sauf s’il est celui demandé', async () => {
    const episode = async (number: number) => { if (number === 2) throw new ProviderError('verrouillé', 'locked'); return `https://cdn.test/${number}`; };
    const ahead = await executeRefresh({ mode: 'episode', targets: [2, 3], allNumbers: [1, 2, 3], requested: 1 }, { wholeSeries: async () => [], episode }, { wait: noWait });
    expect(ahead.skipped).toEqual([2]);
    expect(ahead.failures).toEqual([]);
    const asked = await executeRefresh({ mode: 'episode', targets: [2], allNumbers: [1, 2, 3], requested: 2 }, { wholeSeries: async () => [], episode }, { wait: noWait });
    expect(asked.failures).toEqual([{ number: 2, reason: 'verrouillé' }]);
  });

  it('s’arrête au quota (429) sans envoyer les requêtes suivantes', async () => {
    const episode = vi.fn(async () => { throw new ProviderError('Quota épuisé', 'quota'); });
    const outcome = await executeRefresh({ mode: 'episode', targets: [1, 2, 3, 4, 5, 6, 7, 8, 9], allNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, { wholeSeries: async () => [], episode }, { concurrency: 4, wait: noWait });
    expect(episode).toHaveBeenCalledTimes(4);
    expect(outcome.halted).toBe(true);
    expect(outcome.failures).toHaveLength(9);
  });

  it('réessaie une seule fois après une erreur passagère (502)', async () => {
    const wholeSeries = vi.fn().mockRejectedValueOnce(new ProviderError('HTTP 502', 'transient')).mockResolvedValueOnce([{ number: 1, url: 'https://cdn.test/1' }]);
    const outcome = await executeRefresh({ mode: 'series', targets: [1], allNumbers: [1] }, { wholeSeries, episode: async () => '' }, { wait: noWait });
    expect(wholeSeries).toHaveBeenCalledTimes(2);
    expect(outcome.failures).toEqual([]);
    const always = vi.fn().mockRejectedValue(new ProviderError('HTTP 502', 'transient'));
    const failed = await executeRefresh({ mode: 'series', targets: [1], allNumbers: [1] }, { wholeSeries: always, episode: async () => '' }, { wait: noWait });
    expect(always).toHaveBeenCalledTimes(2);
    expect(failed.failures).toEqual([{ number: 1, reason: 'HTTP 502' }]);
  });
});

describe('épisodes renouvelés à l’avance', () => {
  it('prend les N épisodes qui suivent celui en cours', () => {
    expect(aheadNumbers([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, 5)).toEqual([4, 5, 6, 7, 8]);
    expect(aheadNumbers([1, 2, 3], 2, 5)).toEqual([3]);
    expect(aheadNumbers([1, 2, 3], 1, 0)).toEqual([]);
  });
});

describe('lecture des réponses fournisseurs', () => {
  it('lit les liens GoodShort dans videos[].filePath, sans extension .m3u8', () => {
    const payload = { data: { list: [
      { id: 11, chapterName: 'Ep 1', index: 0, videos: [{ quality: '540p', filePath: 'https://v.test/a540' }, { quality: '720p', filePath: 'https://v.test/a720' }] },
      { id: 12, chapterName: 'Ep 2', index: 1, videos: [{ quality: '720p', filePath: 'https://v.test/b720' }] },
    ] } };
    const episodes = normalizeEpisodes(payload).filter(hasVideo);
    expect(episodes.map((e) => [e.number, e.videoUrl])).toEqual([[1, 'https://v.test/a720'], [2, 'https://v.test/b720']]);
  });

  it('trouve le lien d’une réponse de lecture par épisode et ignore les images', () => {
    expect(extractPlayUrl({ data: { cover: 'https://img.test/c.jpg', video: { play_url: 'https://v.test/ep.m3u8' } } })).toBe('https://v.test/ep.m3u8');
    expect(extractPlayUrl({ data: { url: 'https://img.test/poster.png', stream: { url: 'https://v.test/stream' } } })).toBe('https://v.test/stream');
    expect(extractPlayUrl({ status: true })).toBe('');
  });
});

describe('chiffrement des clés API', () => {
  const master = 'm'.repeat(64);
  it('chiffre la clé, la relit côté serveur et ne montre que ses 4 derniers caractères', async () => {
    const stored = await encryptSecret('sk_live_abcdef1234', master);
    expect(stored).not.toContain('abcdef1234');
    expect(await decryptSecret(stored, master)).toBe('sk_live_abcdef1234');
    expect(await encryptSecret('sk_live_abcdef1234', master)).not.toBe(stored);
    expect(keyTail('sk_live_abcdef1234')).toBe('1234');
    await expect(decryptSecret(stored, 'x'.repeat(64))).rejects.toThrow();
  });
});
