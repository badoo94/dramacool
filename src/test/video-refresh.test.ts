import { describe, expect, it } from 'vitest';
import { defaultRefreshSeconds, nextVideoExpiry, videoIsExpired } from '@/lib/video-refresh';

describe('règles de renouvellement des vidéos', () => {
  it('conserve les liens permanents lorsque le délai vaut zéro', () => {
    expect(defaultRefreshSeconds('apishort', 'stardusttv')).toBe(0);
    expect(videoIsExpired({ video_expires_at: null, video_refreshed_at: null, created_at: '2020-01-01T00:00:00Z' }, 0)).toBe(false);
    expect(nextVideoExpiry(0)).toBeNull();
  });

  it('marque expirée une vidéo dont le délai fournisseur est dépassé', () => {
    const video = { video_expires_at: '2026-12-18T13:00:00Z', video_refreshed_at: '2026-12-18T12:00:00Z', created_at: '2026-12-18T12:00:00Z' };
    expect(videoIsExpired(video, 3600, new Date('2026-12-18T13:00:01Z'))).toBe(true);
    expect(videoIsExpired(video, 3600, new Date('2026-12-18T12:59:59Z'))).toBe(false);
  });

  it('utilise la date de création pour les anciennes vidéos sans échéance enregistrée', () => {
    const video = { video_expires_at: null, video_refreshed_at: null, created_at: '2026-12-18T12:00:00Z' };
    expect(videoIsExpired(video, 3600, new Date('2026-12-18T13:00:01Z'))).toBe(true);
  });

  it('calcule la prochaine échéance à partir du délai choisi par l’administrateur', () => {
    expect(nextVideoExpiry(7200, new Date('2026-12-18T12:00:00Z'))).toBe('2026-12-18T14:00:00.000Z');
  });
});
