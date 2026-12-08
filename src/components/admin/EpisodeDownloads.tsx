import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

/** Every episode of one series (imported or manual) with its own "downloadable" switch. */
export function EpisodeDownloads({ seriesId, seriesTitle }: { seriesId: string; seriesTitle: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const key = ["admin-episodes", seriesId];
  const episodes = useQuery({
    queryKey: key,
    queryFn: async () => {
      const rows: { id: string; number: number; title: string; is_free: boolean; download_enabled: boolean; video_url: string; season: number }[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from("episodes").select("id, number, title, is_free, download_enabled, video_url, seasons(number)")
          .eq("series_id", seriesId).order("number").order("id").range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data.map((e) => ({ id: e.id, number: e.number, title: e.title, is_free: e.is_free, download_enabled: e.download_enabled, video_url: e.video_url, season: e.seasons?.number ?? 0 })));
        if (data.length < 500) break;
      }
      return rows.sort((a, b) => a.season - b.season || a.number - b.number);
    },
  });

  async function refresh() {
    await Promise.all([key, ["series-structure"], ["dramabox-episodes"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
  }
  async function setOne(id: string, value: boolean) {
    setBusy(true);
    const { error } = await supabase.from("episodes").update({ download_enabled: value }).eq("id", id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await refresh();
  }
  async function setAll(value: boolean) {
    setBusy(true);
    const { error } = await supabase.from("episodes").update({ download_enabled: value }).eq("series_id", seriesId);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await refresh();
    toast.success(value ? "Tous les épisodes sont téléchargeables" : "Aucun épisode n'est téléchargeable");
  }

  if (episodes.isLoading) return <p className="mt-3 text-xs text-muted-foreground">Chargement des épisodes…</p>;
  if (episodes.isError) return <p className="mt-3 text-xs text-destructive">Épisodes indisponibles</p>;
  const rows = episodes.data ?? [];
  if (!rows.length) return <p className="mt-3 text-xs text-muted-foreground">Cette série n'a aucun épisode.</p>;
  const enabled = rows.filter((e) => e.download_enabled).length;

  return (
    <div className="mt-3 rounded-xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold">{enabled} / {rows.length} épisodes téléchargeables</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void setAll(true)}>Tout autoriser</Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void setAll(false)}>Tout retirer</Button>
        </div>
      </div>
      <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto pr-1">
        {rows.map((e) => {
          const stream = /\.m3u8(?:\?|$)/i.test(e.video_url);
          return (
            <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-xs">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{e.season ? `S${e.season} · ` : ""}Ép. {e.number}{e.title ? ` — ${e.title}` : ""}</span>
                <span className="text-muted-foreground">{e.is_free ? "Gratuit" : "Verrouillé"}{stream ? " · flux vidéo, pas de fichier à télécharger" : ""}</span>
              </span>
              <Switch aria-label={`Téléchargeable : ${seriesTitle} épisode ${e.season ? `S${e.season} ` : ""}${e.number}`} disabled={busy} checked={e.download_enabled} onCheckedChange={(v) => void setOne(e.id, v)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
