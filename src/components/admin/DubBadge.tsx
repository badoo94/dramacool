import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Languages, Mic } from 'lucide-react';
import { detectDubbing } from '@/lib/dub-detect.functions';
import type { DubInput, DubResult } from '@/lib/dub-detect';

/**
 * Dubbing verdicts for the series an import tab is showing. One AI request per page of results, kept for
 * the session. `allDubbed`: the provider's own "dubbed" listing, where every series is dubbed without asking.
 */
export function useDubVerdicts(scope: string, items: DubInput[], allDubbed = false) {
  const detect = useServerFn(detectDubbing);
  const ids = items.map((item) => item.id).join('|');
  const query = useQuery({
    queryKey: ['dub-detect', scope, ids],
    enabled: items.length > 0 && !allDubbed,
    queryFn: () => detect({ data: { items } }),
    staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false,
  });
  const of = (id: string): DubResult | undefined => (allDubbed ? { verdict: 'dubbed' } : query.data?.results[id]);
  return { of, loading: query.isFetching, failed: query.isError, ai: allDubbed || (query.data?.ai ?? true), note: query.data?.note ?? '' };
}

/** « Doublé » when the provider itself says so, « Français » when the series only looks French. */
export function DubBadge({ result, loading }: { result: DubResult | undefined; loading: boolean }) {
  if (!result) return loading ? <span role="status" className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">Analyse du doublage…</span> : null;
  if (result.verdict === 'dubbed') {
    return <span data-testid="dub-badge" className="mt-1 inline-flex items-center gap-1 rounded-full bg-vip px-2 py-0.5 text-[10px] font-extrabold text-background"><Mic className="h-3 w-3" />Doublé{result.language && result.language !== 'Français' ? ` · ${result.language}` : ''}</span>;
  }
  if (result.verdict === 'french') {
    return <span data-testid="dub-badge" className="mt-1 inline-flex items-center gap-1 rounded-full bg-neon/15 px-2 py-0.5 text-[10px] font-extrabold text-neon"><Languages className="h-3 w-3" />Français</span>;
  }
  return null;
}

export function DubNote({ verdicts }: { verdicts: ReturnType<typeof useDubVerdicts> }) {
  if (verdicts.failed) return <p className="mb-2 text-[11px] text-destructive">Analyse du doublage impossible pour cette liste.</p>;
  if (!verdicts.ai) return <p className="mb-2 text-[11px] text-vip">{verdicts.note || 'IA indisponible'} : badges établis par mots-clés uniquement.</p>;
  return null;
}
