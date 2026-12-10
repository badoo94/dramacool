import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PricingGrid } from "@/components/PricingGrid";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  Coins,
  Crown,
  Download,
  Lock,
  Play,
  Share2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { completeAdUnlock, getDramaDetail } from "@/lib/dramabox.functions";
import { AdUnlockView } from "./AdUnlockView";
import { AdIntroView } from "./AdIntroView";
import { useAppStore } from "@/lib/app-store";
import { seriesStructureQuery } from "@/lib/series";
import type { DramaItem } from "@/lib/dramabox.types";
import { DramaPlayerCore } from "./DramaPlayerCore";

export function DramaOverlays() {
  const [pricingOpen, setPricingOpen] = useState(false);
  const { profile } = useAuth();
  const vipKey = `${profile?.vip_afro_until ?? ""}|${profile?.vip_general_until ?? ""}`;
  const firstKey = useRef(vipKey);
  useEffect(() => {
    if (vipKey !== firstKey.current) {
      firstKey.current = vipKey;
      setPricingOpen(false);
    }
  }, [vipKey]);
  return (
    <>
      <DramaDetailDrawer />
      <VideoPlayerModal />
      <EpisodeDrawer />
      <PaywallModal onVip={() => setPricingOpen(true)} />
      <Dialog open={pricingOpen} onOpenChange={setPricingOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogTitle className="text-2xl font-extrabold">Abonnements VIP</DialogTitle>
          <DialogDescription>Choisissez votre formule, la vidéo reste en pause derrière.</DialogDescription>
          <PricingGrid />
        </DialogContent>
      </Dialog>
    </>
  );
}

function DramaDetailDrawer() {
  const {
    state,
    detailDrama,
    closeDetail,
    openPlayer,
    toggleFavorite,
  } = useAppStore();

  const detailQuery = useQuery({
    queryKey: ["dramabox-detail", detailDrama?.bookId, state.customApiKey],
    queryFn: () => {
      if (!detailDrama) throw new Error("Aucune série sélectionnée");
      return getDramaDetail({
        data: {
          bookId: detailDrama.bookId,
          ...(state.customApiKey ? { apiKey: state.customApiKey } : {}),
        },
      });
    },
    enabled: !!detailDrama,
    staleTime: 5 * 60 * 1000,
  });

  if (!detailDrama) return null;

  if (detailQuery.isError) return <div className="fixed inset-0 z-40 flex items-center justify-center bg-background p-5"><div className="space-y-3 text-center"><p>Série indisponible.</p><Button variant="ghost" onClick={closeDetail}>Fermer</Button></div></div>;
  const drama = detailQuery.data?.drama ?? detailDrama;
  const isFav = state.favorites.some((f) => f.bookId === drama.bookId);
  const savedProgress = state.watchHistory[drama.bookId];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-background/75 backdrop-blur-sm">
      <div
        className="absolute inset-0"
        onClick={closeDetail}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-border bg-surface p-5 shadow-2xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <Button variant="ghost"
          type="button"
          onClick={closeDetail}
          aria-label="Fermer la fiche"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-surface-elevated text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </Button>

        <div className="flex gap-4">
          <img
            src={drama.coverUrl}
            alt={drama.bookName}
            className="h-36 w-24 shrink-0 rounded-xl object-cover border border-border"
          />
          <div className="min-w-0 flex-1 pr-6">
            <span className="inline-block rounded bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary">
              {drama.badge ?? drama.tags[0] ?? "Série"} · HD
            </span>
            <h2 className="mt-1.5 text-base font-extrabold leading-snug text-foreground">
              {drama.bookName}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {drama.chapterCount} épisodes · {drama.playCountLabel}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {drama.tags.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-surface-elevated border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Synopsis
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-foreground/90">
            {drama.introduction}
          </p>
        </div>

        <EpisodeNavigator drama={drama} />

        {drama.cast && drama.cast.length > 0 && (
          <div className="mt-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Casting
            </h3>
            <p className="mt-1 text-xs text-foreground/80">{drama.cast.join(" · ")}</p>
          </div>
        )}

        <div className="mt-5 flex items-center gap-2">
          <Button variant="ghost"
            type="button"
            onClick={() => openPlayer(drama, savedProgress?.episodeIndex ?? 0)}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-primary py-3 text-xs font-extrabold text-primary-foreground shadow-lg shadow-primary/30 hover:opacity-95"
          >
            <Play className="h-4 w-4 fill-current" />
            {savedProgress
              ? `Reprendre l'épisode ${savedProgress.episodeIndex + 1}`
              : "Regarder l'épisode 1"}
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={() => toggleFavorite(drama)}
            aria-label="Ajouter aux favoris"
            className={`flex h-11 w-11 items-center justify-center rounded-full border ${
              isFav
                ? "border-vip bg-vip/15 text-vip"
                : "border-border bg-surface-elevated text-foreground"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(drama.bookName).catch(() => {});
              toast.success("Titre copié pour partage !");
            }}
            aria-label="Partager"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-elevated text-foreground"
          >
            <Share2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Series → Seasons → Episodes. Series without seasons go straight to the episode list. */
function EpisodeNavigator({ drama }: { drama: DramaItem }) {
  const { openPlayer, canWatch } = useAppStore();
  const structure = useQuery({ ...seriesStructureQuery(drama.seriesId ?? ""), enabled: !!drama.seriesId });
  const [seasonIdx, setSeasonIdx] = useState<number | null>(null);

  const blocks = drama.seriesId
    ? (structure.data ?? [])
    : [{ id: null, number: 1, title: "Épisodes", episodes: Array.from({ length: drama.chapterCount }, (_, i) => ({ chapterId: String(i), chapterIndex: i, chapterName: `Épisode ${i + 1}`, isFree: i < 5, videoUrl: "" })) }];
  const withSeasons = !!drama.hasSeasons && blocks.length > 0;

  if (drama.seriesId && structure.isLoading) {
    return <p className="mt-4 text-xs text-muted-foreground">Chargement des épisodes…</p>;
  }

  if (withSeasons && seasonIdx === null) {
    return (
      <div className="mt-4">
        <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Choisir une saison</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {blocks.map((b, i) => (
            <Button variant="ghost" key={b.id ?? i} type="button" onClick={() => setSeasonIdx(i)}
              className="rounded-xl border border-border bg-surface-elevated p-3 text-left hover:border-neon">
              <span className="block text-sm font-extrabold text-foreground">{b.title}</span>
              <span className="text-[11px] text-muted-foreground">{b.episodes.length} épisodes</span>
            </Button>
          ))}
        </div>
      </div>
    );
  }

  const block = withSeasons ? blocks[seasonIdx ?? 0] : { title: "Épisodes", episodes: blocks.flatMap((b) => b.episodes) };
  if (!block) return null;
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{block.title}</h3>
        {withSeasons && (
          <Button variant="ghost" type="button" onClick={() => setSeasonIdx(null)} className="text-[11px] font-bold text-primary">‹ Saisons</Button>
        )}
      </div>
      {block.episodes.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">Aucun épisode pour le moment.</p>
      ) : (
        <div className="mt-2 grid grid-cols-6 gap-1.5">
          {block.episodes.map((ep, i) => {
            const open = canWatch(drama, ep.chapterIndex, drama.seriesId ? ep.isFree : undefined);
            return (
              <Button variant="ghost" key={ep.chapterId} type="button" onClick={() => openPlayer(drama, ep.chapterIndex)} title={ep.chapterName}
                className="relative flex h-10 items-center justify-center rounded-lg border border-border bg-surface-elevated text-xs font-bold text-foreground hover:border-primary">
                {i + 1}
                {!open && <Lock className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-vip" />}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function VideoPlayerModal() {
  const { playerTarget, closePlayer } = useAppStore();
  if (!playerTarget) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background">
      <div className="h-full w-full max-w-[450px] overflow-hidden md:h-[92dvh] md:rounded-2xl md:border md:border-border md:shadow-2xl">
        <DramaPlayerCore
          drama={playerTarget.drama}
          initialEpisodeIndex={playerTarget.episodeIndex}
          onBack={closePlayer}
        />
      </div>
    </div>
  );
}

function EpisodeDrawer() {
  const { episodeDrawerDrama, closeEpisodeDrawer, canWatch, episodeCost } = useAppStore();
  const seriesId = episodeDrawerDrama?.drama.seriesId;
  const structure = useQuery({ ...seriesStructureQuery(seriesId ?? ""), enabled: !!seriesId });
  const flat = (structure.data ?? []).flatMap((b) => b.episodes);
  const [chunkIdx, setChunkIdx] = useState(0);

  const total = seriesId ? flat.length : (episodeDrawerDrama?.drama.chapterCount ?? 50);
  const chunks = useMemo(() => {
    const list: { start: number; end: number }[] = [];
    for (let start = 0; start < total; start += 30) {
      list.push({ start, end: Math.min(total - 1, start + 29) });
    }
    return list;
  }, [total]);

  if (!episodeDrawerDrama) return null;

  const { drama, currentIndex, onSelect } = episodeDrawerDrama;
  const activeChunk = chunks[chunkIdx] ?? chunks[0];
  if (!activeChunk) return null;
  const indices = Array.from(
    { length: activeChunk.end - activeChunk.start + 1 },
    (_, i) => activeChunk.start + i,
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-background/75 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={closeEpisodeDrawer} aria-hidden="true" />
      <div className="relative z-10 max-h-[82dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-border bg-surface p-5 shadow-2xl">
        <div className="flex items-center gap-3 rounded-2xl bg-surface-elevated p-3 border border-border">
          <img
            src={drama.coverUrl}
            alt={drama.bookName}
            className="h-14 w-11 shrink-0 rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-extrabold text-foreground">{drama.bookName}</h3>
            <p className="text-xs text-muted-foreground">Total {total} Épisodes</p>
          </div>
          <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">
            En cours
          </span>
          <Button variant="ghost"
            type="button"
            onClick={closeEpisodeDrawer}
            aria-label="Fermer"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-extrabold text-primary">Épisodes</span>
          <span className="text-[11px] text-muted-foreground">
            {`Épisodes verrouillés : ${episodeCost} points ou VIP`}
          </span>
        </div>

        {/* Range tabs */}
        <div className="mt-2.5 flex gap-4 border-b border-border pb-2">
          {chunks.map((c, idx) => (
            <Button variant="ghost"
              key={c.start}
              type="button"
              onClick={() => setChunkIdx(idx)}
              className={`text-xs font-bold transition-colors ${
                idx === chunkIdx ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {c.start + 1}-{c.end + 1}
            </Button>
          ))}
        </div>

        {/* 5-column episode grid */}
        <div className="mt-3 grid grid-cols-5 gap-2">
          {indices.map((epIdx) => {
            const unlocked = canWatch(drama, epIdx, seriesId ? (flat[epIdx]?.isFree ?? false) : undefined);
            const active = epIdx === currentIndex;
            return (
              <Button variant="ghost"
                key={epIdx}
                type="button"
                onClick={() => {
                  closeEpisodeDrawer();
                  onSelect(epIdx);
                }}
                className={`relative flex h-12 items-center justify-center rounded-xl border text-sm font-bold transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/30"
                    : unlocked
                      ? "border-border bg-surface-elevated text-foreground hover:border-primary/60"
                      : "border-border bg-surface-elevated/60 text-muted-foreground hover:border-vip/60"
                }`}
              >
                {epIdx + 1}
                {!unlocked && (
                  <Lock className="absolute top-1 right-1 h-3 w-3 text-vip" />
                )}
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PaywallModal({ onVip }: { onVip: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [adClean, setAdClean] = useState(false);
  const {
    paywallTarget,
    closePaywall,
    revealAd,
    unlockEpisodeWithCoins,
    totalCoins,
    episodeCost,
    setActiveTab,
    closePlayer,
  } = useAppStore();

  useEffect(() => {
    setAdClean(false);
  }, [paywallTarget?.ad?.viewId]);

  if (!paywallTarget) return null;

  const { drama, episodeIndex, onUnlocked, ad, intro, pointsBlocked, vipOnly } = paywallTarget;
  const canAfford = totalCoins >= episodeCost;
  const showPoints = !pointsBlocked && !vipOnly;

  async function handleAdDone() {
    if (!ad) return;
    setBusy(true);
    try {
      await completeAdUnlock({ data: { viewId: ad.viewId } });
      await qc.invalidateQueries({ queryKey: ["series-structure"] });
      closePaywall();
      onUnlocked?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Déblocage impossible");
    } finally {
      setBusy(false);
    }
  }

  async function handleCoinUnlock() {
    setBusy(true);
    const ok = await unlockEpisodeWithCoins(drama.bookId, episodeIndex);
    setBusy(false);
    if (ok) {
      closePaywall();
      onUnlocked?.();
    }
  }

  function handleVipUnlock() {
    closePaywall();
    onVip();
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={ad ? "Publicité" : "Débloquer l'épisode"} className={ad ? "relative h-[min(92dvh,46rem)] w-full max-w-sm overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl" : "relative max-h-[94dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-2xl"}>
        {!adClean && (
          <Button variant="ghost"
            type="button"
            onClick={closePaywall}
            aria-label="Fermer"
            className={ad ? "absolute right-3 top-3 z-20 h-8 w-8 rounded-full bg-background/60 text-foreground backdrop-blur-sm" : "absolute right-4 top-4 text-muted-foreground hover:text-foreground"}
          >
            <X className="h-4 w-4" />
          </Button>
        )}

        {intro ? (
          <AdIntroView drama={drama} busy={busy} onWatchAds={() => { setBusy(true); void revealAd().finally(() => setBusy(false)); }} />
        ) : ad ? (
          <AdUnlockView key={ad.viewId} ad={ad} episodeNumber={episodeIndex + 1} busy={busy} onContinue={() => void handleAdDone()} onVip={handleVipUnlock} onCleanChange={setAdClean} />
        ) : (
        <>
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-vip/20 text-vip">
            <Lock className="h-6 w-6" />
          </span>
          <h3 className="mt-3 text-base font-extrabold text-foreground">
            Débloquer l'épisode {episodeIndex + 1}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground line-clamp-1">
            {drama.bookName}
          </p>
          {vipOnly ? (
            <p className="mt-2 text-xs leading-snug text-foreground">Vous avez utilisé tous les déblocages par points et par publicité de cette série. Passez au VIP pour continuer.</p>
          ) : (
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-surface-elevated px-3 py-1 text-xs font-bold text-foreground">
              <Coins className="h-3.5 w-3.5 text-vip" />
              Votre solde : {totalCoins.toLocaleString("fr-FR")} points
            </p>
          )}
          {pointsBlocked && !vipOnly && (
            <p className="mt-2 text-[11px] text-muted-foreground">Limite de déblocage par points atteinte pour cette série.</p>
          )}
        </div>

        <div className="mt-5 space-y-2.5">
          {showPoints && (
          <Button variant="ghost"
            type="button"
            onClick={() => void handleCoinUnlock()}
            disabled={!canAfford || busy}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3 text-xs font-extrabold text-primary-foreground shadow-lg shadow-primary/30 hover:opacity-95 disabled:opacity-45"
          >
            <Coins className="h-4 w-4" />
            Débloquer pour {episodeCost} points
          </Button>
          )}

          <Button variant="ghost"
            type="button"
            onClick={handleVipUnlock}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-vip py-3 text-xs font-extrabold text-vip-foreground shadow-lg shadow-vip/25 hover:opacity-95"
          >
            <Crown className="h-4 w-4" />
            Voir les abonnements VIP
          </Button>

          {showPoints && !canAfford && (
            <Button variant="ghost"
              type="button"
              onClick={() => {
                closePaywall();
                closePlayer();
                setActiveTab("profile");
              }}
              className="w-full py-1.5 text-xs font-bold text-primary hover:underline"
            >
              Inviter des amis pour gagner des points
            </Button>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}