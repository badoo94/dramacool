import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { DramaCatalogResponse } from "@/lib/dramabox.types";
import { DramaPlayerCore } from "./DramaPlayerCore";

export function ForYouTab({ catalog }: { catalog: DramaCatalogResponse }) {
  const feed = useMemo(() => {
    const seen = new Set<string>();
    return [...catalog.recommend, ...catalog.trending].filter((d) => {
      if (seen.has(d.bookId)) return false;
      seen.add(d.bookId);
      return true;
    });
  }, [catalog.recommend, catalog.trending]);

  const [index, setIndex] = useState(0);
  const activeDrama = feed[index];

  if (!activeDrama) {
    return (
      <div className="flex h-[calc(100dvh-4rem)] items-center justify-center p-6 text-center">
        <p className="text-sm text-muted-foreground">Aucune série disponible dans le flux Pour Vous.</p>
      </div>
    );
  }

  return (
    <div className="relative flex h-[calc(100dvh-4rem)] w-full items-center justify-center bg-background">
      <div className="relative h-full w-full max-w-[430px] overflow-hidden md:my-3 md:h-[calc(100%-1.5rem)] md:rounded-2xl md:border md:border-border md:shadow-2xl">
        <DramaPlayerCore
          key={activeDrama.bookId}
          drama={activeDrama}
        />

        {/* Vertical swipe / switch controls */}
        <div className="absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            aria-label="Drama précédent"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-background/55 border border-border text-foreground backdrop-blur-sm hover:bg-background/80 disabled:opacity-30"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={index >= feed.length - 1}
            onClick={() => setIndex((i) => Math.min(feed.length - 1, i + 1))}
            aria-label="Drama suivant"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-background/55 border border-border text-foreground backdrop-blur-sm hover:bg-background/80 disabled:opacity-30"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}