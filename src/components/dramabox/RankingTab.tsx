import { useMemo, useState } from "react";
import { Crown, Flame, Medal, Play } from "lucide-react";
import type { DramaCatalogResponse, DramaItem } from "@/lib/dramabox.types";
import { useAppStore } from "@/lib/app-store";

type RankingPeriod = "daily" | "weekly" | "monthly";

const PERIODS: { id: RankingPeriod; label: string }[] = [
  { id: "daily", label: "Quotidien" },
  { id: "weekly", label: "Hebdomadaire" },
  { id: "monthly", label: "Mensuel" },
];

function rankBadgeStyle(rank: number): string {
  if (rank === 1) return "bg-vip text-vip-foreground shadow-md shadow-vip/30";
  if (rank === 2) return "bg-slate-300 text-slate-950";
  if (rank === 3) return "bg-amber-700 text-foreground";
  return "bg-surface-elevated text-muted-foreground border border-border";
}

export function RankingTab({ catalog }: { catalog: DramaCatalogResponse }) {
  const { openDetail, openPlayer, setActiveTab } = useAppStore();
  const [period, setPeriod] = useState<RankingPeriod>("daily");

  const rankedList: DramaItem[] = useMemo(() => {
    if (period === "weekly") return catalog.popular.slice(0, 10);
    if (period === "monthly") {
      const merged = [...catalog.recommend, ...catalog.newest];
      const seen = new Set<string>();
      return merged
        .filter((d) => {
          if (seen.has(d.bookId)) return false;
          seen.add(d.bookId);
          return true;
        })
        .slice(0, 10);
    }
    return catalog.trending.slice(0, 10);
  }, [period, catalog]);

  return (
    <div className="pb-24">
      <header className="relative overflow-hidden border-b border-border bg-gradient-to-b from-primary/20 via-surface to-background px-4 pt-5 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
              <Medal className="h-5 w-5 text-vip" /> Top Sélections
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Classement officiel des séries courtes en français
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className="flex items-center gap-1 rounded-full bg-vip/15 border border-vip/35 px-2.5 py-1 text-xs font-bold text-vip"
          >
            <Crown className="h-3.5 w-3.5" /> VIP
          </button>
        </div>

        {/* Period pill switcher */}
        <div className="mt-4 grid grid-cols-3 rounded-full bg-surface-elevated p-1 border border-border">
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-full py-1.5 text-xs font-bold transition-all ${
                  active
                    ? "bg-foreground text-background shadow"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </header>

      <div className="space-y-3 px-4 pt-4">
        {rankedList.map((drama, idx) => {
          const rank = idx + 1;
          return (
            <div
              key={`${period}-${drama.bookId}`}
              onClick={() => openDetail(drama)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") openDetail(drama);
              }}
              className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface p-3 transition-colors hover:border-primary/50"
            >
              <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-xl bg-surface-elevated">
                <img
                  src={drama.coverUrl}
                  alt={drama.bookName}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span
                  className={`absolute top-1 left-1 flex h-6 w-6 items-center justify-center rounded-lg text-xs font-black ${rankBadgeStyle(rank)}`}
                >
                  {rank}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-extrabold text-foreground group-hover:text-primary transition-colors">
                  {drama.bookName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-primary">
                    <Flame className="h-3 w-3" /> {drama.playCountLabel}
                  </span>
                  {drama.tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                  {drama.introduction}
                </p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openPlayer(drama, 0);
                }}
                aria-label={`Regarder ${drama.bookName}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                <Play className="h-4 w-4 fill-current ml-0.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}