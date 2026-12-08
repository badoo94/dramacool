import { Button } from "@/components/ui/button";
import type { DramaCatalogResponse } from "@/lib/dramabox.types";
import { useMemo, useState } from "react";
import { Bookmark, Clock, Play, Trash2 } from "lucide-react";
import { useAppStore } from "@/lib/app-store";

type SubTab = "history" | "favorites";

export function PlaylistTab({ catalog }: { catalog: DramaCatalogResponse }) {
  const {
    state,
    openPlayer,
    openDetail,
    toggleFavorite,
    removeHistory,
    setActiveTab,
  } = useAppStore();
  const [subTab, setSubTab] = useState<SubTab>("history");

  const allowedIds = useMemo(() => new Set(catalog.recommend.map(d => d.bookId)), [catalog]);
  const favorites = state.favorites.filter(d => allowedIds.has(d.bookId));
  const historyItems = useMemo(
    () => Object.values(state.watchHistory).filter(e => allowedIds.has(e.drama.bookId)).sort((a, b) => b.updatedAt - a.updatedAt),
    [state.watchHistory, allowedIds],
  );

  return (
    <div className="pb-24">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-4 pt-4 pb-2.5">
        <h1 className="text-lg font-extrabold text-foreground">Ma Liste</h1>
        <div className="mt-3 flex gap-5">
          {[
            { id: "history" as const, label: `En cours (${historyItems.length})` },
            { id: "favorites" as const, label: `Favoris (${favorites.length})` },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <Button variant="ghost"
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`relative pb-1.5 text-xs font-bold transition-colors ${
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-primary" />
                )}
              </Button>
            );
          })}
        </div>
      </header>

      <div className="px-4 pt-4">
        {subTab === "history" && (
          historyItems.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-7 w-7 text-muted-foreground" />}
              title="Aucun visionnage en cours"
              description="Lancez un épisode depuis l'Accueil ou Pour Vous pour reprendre ici."
              actionLabel="Explorer le catalogue"
              onAction={() => setActiveTab("home")}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {historyItems.map((entry) => {
                const pct = Math.min(
                  100,
                  Math.max(8, Math.round(((entry.episodeIndex + 1) / entry.drama.chapterCount) * 100)),
                );
                return (
                  <div
                    key={entry.drama.bookId}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
                  >
                    <Button variant="ghost"
                      type="button"
                      onClick={() => openPlayer(entry.drama, entry.episodeIndex)}
                      className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-surface-elevated"
                    >
                      <img
                        src={entry.drama.coverUrl}
                        alt={entry.drama.bookName}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-background/40">
                        <Play className="h-4 w-4 fill-current text-foreground" />
                      </span>
                    </Button>
                    <div className="min-w-0 flex-1">
                      <Button variant="ghost"
                        type="button"
                        onClick={() => openDetail(entry.drama)}
                        className="truncate block text-left text-sm font-bold text-foreground hover:text-primary"
                      >
                        {entry.drama.bookName}
                      </Button>
                      <p className="mt-0.5 text-xs font-semibold text-primary">
                        Épisode {entry.episodeIndex + 1} / {entry.drama.chapterCount}
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Button variant="ghost"
                        type="button"
                        onClick={() => openPlayer(entry.drama, entry.episodeIndex)}
                        className="rounded-full bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground"
                      >
                        Reprendre
                      </Button>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => removeHistory(entry.drama.bookId)}
                        aria-label="Retirer de l'historique"
                        className="flex items-center justify-center text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {subTab === "favorites" && (
          favorites.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="h-7 w-7 text-muted-foreground" />}
              title="Aucun favori enregistré"
              description="Ajoutez vos séries préférées en favoris pour les retrouver rapidement."
              actionLabel="Découvrir les séries"
              onAction={() => setActiveTab("home")}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {favorites.map((drama) => (
                <div
                  key={drama.bookId}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
                >
                  <img
                    src={drama.coverUrl}
                    alt={drama.bookName}
                    className="h-20 w-14 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-foreground">{drama.bookName}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {drama.chapterCount} épisodes · {drama.tags[0] ?? "Série"}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <Button variant="ghost"
                        type="button"
                        onClick={() => openPlayer(drama, 0)}
                        className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground"
                      >
                        Regarder
                      </Button>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => toggleFavorite(drama)}
                        className="rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                      >
                        Retirer
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}


      </div>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-elevated">
        {icon}
      </div>
      <h2 className="mt-3 text-sm font-bold text-foreground">{title}</h2>
      <p className="mt-1 max-w-xs text-xs text-muted-foreground">{description}</p>
      <Button variant="ghost"
        type="button"
        onClick={onAction}
        className="mt-4 rounded-full bg-primary px-5 py-2 text-xs font-bold text-primary-foreground"
      >
        {actionLabel}
      </Button>
    </div>
  );
}