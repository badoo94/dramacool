import { Button } from "@/components/ui/button";
import type { DramaItem } from "@/lib/dramabox.types";

/** First step before an ad: the viewer chooses to watch ads to open the episode for free. */
export function AdIntroView({ drama, busy, onWatchAds }: { drama: DramaItem; busy: boolean; onWatchAds: () => void }) {
  return (
    <div className="flex flex-col items-center px-2 pb-2 pt-6 text-center">
      <h3 className="max-w-[16rem] text-xl font-extrabold leading-snug text-foreground">Regarder cet épisode gratuitement ?</h3>
      <div className="relative my-7 h-56 w-40">
        <span className="absolute -right-8 top-8 h-44 w-full rounded-xl bg-foreground/10" aria-hidden="true" />
        <span className="absolute -right-4 top-4 h-52 w-full rounded-xl bg-foreground/20" aria-hidden="true" />
        <img src={drama.coverUrl} alt={drama.bookName} className="relative h-full w-full rounded-xl object-cover shadow-xl" />
      </div>
      <Button variant="ghost" type="button" disabled={busy} onClick={onWatchAds} className="flex h-auto w-full flex-col gap-0.5 rounded-lg bg-primary px-3 py-3 text-primary-foreground shadow-lg shadow-primary/30 hover:bg-primary/90 hover:text-primary-foreground disabled:opacity-60">
        <span className="w-full truncate text-sm font-extrabold">{busy ? "Chargement de la publicité…" : "Regardez des pubs pour débloquer gratuitement"}</span>
        <span className="text-xs font-medium opacity-90">Nombre de déblocages limité pour chaque série</span>
      </Button>
    </div>
  );
}
