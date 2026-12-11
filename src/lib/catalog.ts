import type { Database } from '@/integrations/supabase/types';
import type { DramaItem } from './dramabox.types';

type SeriesRow = Pick<Database['public']['Tables']['series']['Row'], 'id' | 'title' | 'category' | 'poster_url' | 'episode_count' | 'synopsis' | 'has_seasons' | 'source'> & { language?: string | null } & { download_enabled?: boolean };
export function catalogItem(s: SeriesRow): DramaItem {
  return {
    bookId: `db-${s.id}`, seriesId: s.id, bookName: s.title, coverUrl: s.poster_url,
    chapterCount: s.episode_count, introduction: s.synopsis, tags: [s.category],
    playCountLabel: s.source === 'manual' ? 'Exclusivité' : 'Importé', badge: s.language || s.category,
    downloadEnabled: s.download_enabled ?? false, hasSeasons: s.has_seasons, scope: /afro/i.test(s.category) ? 'afro' : 'general',
    isDubbedFr: /vf|doublage/i.test(s.category),
  };
}
export function filterCatalog(items: DramaItem[], query: string): DramaItem[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  const q = normalize(query.trim());
  if (!q) return [];
  return items.filter(d => normalize([d.bookName, d.introduction, ...d.tags].join(' ')).includes(q));
}
