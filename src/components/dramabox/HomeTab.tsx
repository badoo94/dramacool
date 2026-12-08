import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { settingsQuery } from "@/lib/settings";
import { useAppName } from "@/lib/app-name";
import { useEffect, useMemo, useState } from "react";
import { Crown, Flame, Play, Search, Sparkles, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { searchDramas } from "@/lib/dramabox.functions";
import type { DramaCatalogResponse, DramaItem } from "@/lib/dramabox.types";
import { useAppStore } from "@/lib/app-store";
import { DramaCard, DramaTile } from "./DramaCard";

const TILE_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

type HomeCategory = "foryou" | "trending" | "new" | "popular" | "dubbing";

const CATEGORIES: { id: HomeCategory; label: string }[] = [
  { id: "foryou", label: "Pour Vous" },
  { id: "trending", label: "Tendances" },
  { id: "new", label: "Nouveautés" },
  { id: "popular", label: "Populaires" },
  { id: "dubbing", label: "Doublage VF" },
];

export function HomeTab({ catalog }: { catalog: DramaCatalogResponse }) {
  const { openDetail, openPlayer } = useAppStore();
  const settings = useQuery(settingsQuery);
  const appName = useAppName();
  const navigate = useNavigate();
  const [category, setCategory] = useState<HomeCategory>("foryou");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [heroIdx, setHeroIdx] = useState(0);
  const dbGroups = useMemo(() => {
    const map = new Map<string, DramaItem[]>();
    for (const d of catalog.recommend) {
      const key = d.tags[0] ?? "Séries";
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return [...map.entries()].sort(([a], [b]) => (/afro/i.test(a) ? -1 : /afro/i.test(b) ? 1 : a.localeCompare(b)));
  }, [catalog.recommend]);

  const heroItems = useMemo(() => catalog.trending.slice(0, 4), [catalog.trending]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 320);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (heroItems.length <= 1) return;
    const interval = setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % heroItems.length);
    }, 5500);
    return () => clearInterval(interval);
  }, [heroItems.length]);

  const searchQuery = useQuery({
    queryKey: ["cloud-search", debouncedQuery],
    queryFn: () =>
      searchDramas({
        data: {
          query: debouncedQuery,
        },
      }),
    enabled: debouncedQuery.length >= 2,
  });

  const activeList: DramaItem[] = useMemo(() => {
    switch (category) {
      case "trending":
        return catalog.trending;
      case "new":
        return catalog.newest;
      case "popular":
        return catalog.popular;
      case "dubbing":
        return catalog.dubbing;
      default:
        return catalog.recommend;
    }
  }, [category, catalog]);

  const hero = heroItems[heroIdx % Math.max(1, heroItems.length)];

  return (
    <div className="pb-24">
      {/* Header + Search */}
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-4 pt-3 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/30">
            {settings.data?.logo_url ? <img src={settings.data.logo_url} alt={`Logo ${appName}`} className="h-full w-full object-contain" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
          </div>
          <span className="max-w-[6.5rem] shrink-0 truncate text-sm font-extrabold text-foreground sm:max-w-[12rem]">{appName}</span>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Rechercher un drama, genre..."
              aria-label="Rechercher un drama"
              className="h-9 w-full rounded-full bg-surface-elevated border border-border pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {searchInput && (
              <Button variant="ghost"
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          <Button variant="ghost"
            type="button"
            onClick={() => void navigate({ to: "/tarifs" })}
            className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-vip/15 border border-vip/35 px-2.5 text-xs font-bold text-vip hover:bg-vip/25 transition-colors"
          >
            <Crown className="h-3.5 w-3.5" />
            <span>VIP</span>
          </Button>
        </div>

        {/* Category tabs */}
        <nav className="mt-2.5 flex items-center gap-4 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <Button variant="ghost"
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`relative shrink-0 pb-1.5 text-xs font-bold transition-colors ${
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-primary" />
                )}
              </Button>
            );
          })}
        </nav>
      </header>

      {/* Search results mode */}
      {debouncedQuery.length >= 2 ? (
        <section className="px-4 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">
              Résultats pour « {debouncedQuery} »
            </h2>
            <span className="text-xs text-muted-foreground">
              {searchQuery.isLoading
                ? "Recherche..."
                : `${searchQuery.data?.items.length ?? 0} série(s)`}
            </span>
          </div>
          {searchQuery.isLoading ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-surface-elevated" />
              ))}
            </div>
          ) : searchQuery.data && searchQuery.data.items.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
              {searchQuery.data.items.map((drama) => (
                <DramaCard key={drama.bookId} drama={drama} onClick={() => openDetail(drama)} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center">
              <p className="text-sm font-semibold text-foreground">Aucun drama trouvé</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Essayez un autre mot-clé (ex. Dragon, PDG, Mariage, Vengeance).
              </p>
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6 px-4 pt-4">
          {catalog.notice && (
            <div className="rounded-xl border border-vip/30 bg-vip/10 px-3 py-2 text-xs text-vip">
              {catalog.notice}
            </div>
          )}

          {/* Rotating Hero Banner */}
          {hero && (
            <section className="relative overflow-hidden rounded-2xl border border-border bg-surface">
              <div className="relative h-56 sm:h-72 w-full">
                <img
                  src={hero.coverUrl}
                  alt={hero.bookName}
                  className="h-full w-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-background via-background/55 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-r from-background/90 via-background/35 to-transparent" />

                <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                      <Flame className="h-3 w-3" /> En Tendance FR
                    </span>
                    <span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px] font-semibold text-foreground backdrop-blur-sm">
                      HD · {hero.chapterCount} épisodes
                    </span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground line-clamp-1">
                    {hero.bookName}
                  </h1>
                  <p className="text-xs text-muted-foreground line-clamp-2 max-w-xl">
                    {hero.introduction}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <Button variant="ghost"
                      type="button"
                      onClick={() => openPlayer(hero, 0)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-lg shadow-primary/30 hover:opacity-95 transition-opacity"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Regarder
                    </Button>
                    <Button variant="ghost"
                      type="button"
                      onClick={() => openDetail(hero)}
                      className="inline-flex items-center gap-1 rounded-full bg-surface-elevated/90 border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      Détails
                    </Button>
                    <div className="ml-auto flex items-center gap-1.5">
                      {heroItems.map((item, i) => (
                        <Button variant="ghost"
                          key={item.bookId}
                          type="button"
                          onClick={() => setHeroIdx(i)}
                          aria-label={`Bannière ${i + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            i === heroIdx ? "w-5 bg-primary" : "w-1.5 bg-foreground/30"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Series below the banner: two large tiles per row */}
          {category === "foryou" ? (
            dbGroups.map(([cat, list]) => (
              <section key={cat}>
                <h2 className="mb-2.5 flex items-center gap-1.5 text-sm font-extrabold text-foreground">
                  <Sparkles className="h-4 w-4 text-neon" /> {cat}
                </h2>
                <div className={TILE_GRID}>
                  {list.map((drama) => (
                    <DramaTile key={drama.bookId} drama={drama} onClick={() => openDetail(drama)} />
                  ))}
                </div>
              </section>
            ))
          ) : (
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-foreground">
                  {CATEGORIES.find((c) => c.id === category)?.label}
                </h2>
                <span className="text-xs text-muted-foreground">{activeList.length} séries</span>
              </div>
              <div className={TILE_GRID}>
                {activeList.map((drama) => (
                  <DramaTile key={drama.bookId} drama={drama} onClick={() => openDetail(drama)} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}