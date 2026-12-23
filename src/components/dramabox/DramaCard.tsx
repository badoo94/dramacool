import { ChevronRight, Play } from "lucide-react";
import type { DramaItem } from "@/lib/dramabox.types";

interface DramaCardProps {
  drama: DramaItem;
  onClick: () => void;
  compact?: boolean;
}

export function DramaCard({ drama, onClick, compact = false }: DramaCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex flex-col text-left focus:outline-none"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-surface-elevated border border-border">
        <img
          src={drama.coverUrl}
          alt={drama.bookName}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-background/20" />

        <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1">
          {drama.badge ? (
            <span className="rounded bg-primary/90 px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground shadow">
              {drama.badge}
            </span>
          ) : (
            <span />
          )}
          <span className="rounded bg-background/75 px-1.5 py-0.5 text-[9px] font-bold text-foreground backdrop-blur-sm">
            HD
          </span>
        </div>

        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </span>
        </div>

        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-medium text-foreground/90">
          <span className="truncate">{drama.chapterCount} ép.</span>
          {!compact && <span className="truncate text-muted-foreground">{drama.playCountLabel}</span>}
        </div>
      </div>

      <h3 className="mt-1.5 line-clamp-2 text-xs font-bold leading-snug text-foreground group-hover:text-primary transition-colors">
        {drama.bookName}
      </h3>
      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
        {drama.tags[0] ?? "Série"}
      </p>
    </button>
  );
}
/** Large two-per-row tile of the home page: poster, corner label, views, title and genre chip. */
export function DramaTile({ drama, onClick }: { drama: DramaItem; onClick: () => void }) {
  const label = drama.badge ?? (drama.isDubbedFr ? "Doublé" : undefined);
  const tag = drama.tags[0];
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 flex-col overflow-hidden rounded-xl bg-tile text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface-elevated">
        <img
          src={drama.coverUrl}
          alt={drama.bookName}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        {label && (
          <span className="absolute right-0 top-0 max-w-[80%] truncate rounded-bl-lg bg-tile-badge px-2 py-0.5 text-[11px] font-semibold text-tile-badge-foreground">
            {label}
          </span>
        )}
        <span className="absolute bottom-1.5 left-1.5 rounded bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
          {drama.chapterCount} ép.
        </span>
        {drama.playCountLabel && (
          <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
            {/\d/.test(drama.playCountLabel) && <Play className="h-2.5 w-2.5 fill-current" />}
            {drama.playCountLabel}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <h3 className="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-foreground">{drama.bookName}</h3>
        {tag && (
          <span className="inline-flex max-w-full items-center gap-0.5 self-start rounded-md bg-vip/15 px-2 py-0.5 text-xs text-vip">
            <span className="truncate">{tag}</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
          </span>
        )}
      </div>
    </button>
  );
}
