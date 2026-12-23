import { Button } from "@/components/ui/button";
import { uploadMedia } from "@/lib/media";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Mode = "url" | "upload";
interface EpDraft { key: string; number: number; title: string; isFree: boolean; url: string; file: File | null }
interface SeasonDraft { key: string; number: number; episodes: EpDraft[] }

const CATEGORIES = ["Générale", "Drame", "Afro Drama", "Romance", "Vengeance", "Milliardaire", "Comédie", "Famille", "Thriller"];
let seq = 0;
const k = () => `k${++seq}`;
const newEp = (n: number): EpDraft => ({ key: k(), number: n, title: `Épisode ${n}`, isFree: n <= 3, url: "", file: null });

export function ManualAddTab() {
  const qc = useQueryClient();
  const [downloadEnabled, setDownloadEnabled] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Afro Drama");
  const [synopsis, setSynopsis] = useState("");
  const [mode, setMode] = useState<Mode>("url");
  const [posterUrl, setPosterUrl] = useState("");
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [useSeasons, setUseSeasons] = useState(false);
  const [episodes, setEpisodes] = useState<EpDraft[]>([newEp(1)]);
  const [seasons, setSeasons] = useState<SeasonDraft[]>([{ key: k(), number: 1, episodes: [newEp(1)] }]);
  const [saving, setSaving] = useState(false);

  const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";

  function reset() {
    setTitle(""); setSynopsis(""); setPosterUrl(""); setPosterFile(null);
    setEpisodes([newEp(1)]); setSeasons([{ key: k(), number: 1, episodes: [newEp(1)] }]);
  }

  async function resolveVideo(ep: EpDraft): Promise<string> {
    if (mode === "upload" && ep.file) return uploadMedia(ep.file, "videos");
    return ep.url.trim();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { toast.error("Titre requis"); return; }
    if (!category.trim()) { toast.error("Catégorie requise"); return; }
    setSaving(true);
    let createdId: string | null = null;
    try {
      const poster = mode === "upload" && posterFile ? await uploadMedia(posterFile, "posters") : posterUrl.trim();
      const all = useSeasons ? seasons.flatMap((s) => s.episodes) : episodes;
      if (!all.length) throw new Error("Ajoutez au moins un épisode");
      const videos = new Map<string,string>();
      for (const ep of all) {
        const video = await resolveVideo(ep);
        if (!/^https?:\/\//i.test(video)) throw new Error(`Vidéo valide requise : ${ep.title}`);
        videos.set(ep.key, video);
      }
      const { data: series, error } = await supabase.from("series").insert({
        source: "manual", title: title.trim(), category: category.trim(), download_enabled: downloadEnabled, is_published: false, synopsis: synopsis.trim(), poster_url: poster,
        has_seasons: useSeasons, episode_count: all.length,
      }).select("id").single();
      if (error || !series) throw new Error(error?.message ?? "Création impossible");

      createdId = series.id;
      const rows: { series_id: string; season_id: string | null; number: number; title: string; is_free: boolean; video_url: string; download_enabled: boolean }[] = [];
      if (useSeasons) {
        for (const s of seasons) {
          const { data: season, error: se } = await supabase.from("seasons").insert({ series_id: series.id, number: s.number, title: `Saison ${s.number}` }).select("id").single();
          if (se || !season) throw new Error(se?.message ?? "Saison impossible");
          for (const ep of s.episodes) rows.push({ series_id: series.id, season_id: season.id, number: ep.number, title: ep.title, is_free: ep.isFree, video_url: videos.get(ep.key) ?? "", download_enabled: downloadEnabled });
        }
      } else {
        for (const ep of episodes) rows.push({ series_id: series.id, season_id: null, number: ep.number, title: ep.title, is_free: ep.isFree, video_url: videos.get(ep.key) ?? "", download_enabled: downloadEnabled });
      }
      if (rows.length) {
        const { error: ee } = await supabase.from("episodes").insert(rows);
        if (ee) throw new Error(ee.message);
      }
      const { error: publicationError } = await supabase.from("series").update({ is_published: true }).eq("id", series.id);
      if (publicationError) throw publicationError;
      await Promise.all(["cloud-catalog", "cloud-search", "admin-catalogue", "db-series"].map(key => qc.invalidateQueries({ queryKey: [key] })));
      toast.success(`« ${title} » publiée (${rows.length} épisodes)`);
      reset();
    } catch (err) {
      if (createdId) await supabase.rpc("delete_series", { _series_id: createdId });
      toast.error(err instanceof Error ? err.message : "Erreur");
    } finally {
      setSaving(false);
    }
  }

  function renderEpisodes(list: EpDraft[], onChange: (l: EpDraft[]) => void) {
    const patch = (key: string, p: Partial<EpDraft>) => onChange(list.map((x) => (x.key === key ? { ...x, ...p } : x)));
    return (
      <div className="space-y-2">
        {list.map((ep) => (
          <div key={ep.key} className="space-y-2 rounded-xl border border-border bg-background/60 p-2.5">
            <div className="grid grid-cols-[4rem_minmax(0,1fr)_auto_auto] items-center gap-2">
              <input type="number" min={1} value={ep.number} aria-label="Numéro" onChange={(e) => patch(ep.key, { number: Number(e.target.value) })} className="h-9 rounded-lg border border-border bg-surface px-2 text-xs" />
              <input value={ep.title} aria-label="Titre de l'épisode" onChange={(e) => patch(ep.key, { title: e.target.value })} className="h-9 min-w-0 rounded-lg border border-border bg-surface px-2 text-xs" />
              <Button variant="ghost" type="button" onClick={() => patch(ep.key, { isFree: !ep.isFree })} className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${ep.isFree ? "bg-neon/15 text-neon" : "bg-vip/15 text-vip"}`}>{ep.isFree ? "Gratuit" : "VIP"}</Button>
              <Button variant="ghost" type="button" aria-label="Supprimer l'épisode" onClick={() => onChange(list.filter((x) => x.key !== ep.key))} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
            </div>
            {mode === "url" ? (
              <input value={ep.url} placeholder="https://…/video.m3u8 ou .mp4" aria-label="Flux vidéo" onChange={(e) => patch(ep.key, { url: e.target.value })} className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-xs" />
            ) : (
              <input type="file" accept="video/*" aria-label="Fichier vidéo" onChange={(e) => patch(ep.key, { file: e.target.files?.[0] ?? null })} className="w-full text-xs" />
            )}
          </div>
        ))}
        <Button variant="ghost" type="button" onClick={() => onChange([...list, newEp((list.at(-1)?.number ?? 0) + 1)])} className="flex items-center gap-1 text-xs font-bold text-neon"><Plus className="h-3.5 w-3.5" /> Ajouter un épisode</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h3 className="text-sm font-extrabold text-neon">Métadonnées série</h3>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre" aria-label="Titre" className={input} />
        <input list="manual-categories" value={category} maxLength={120} onChange={(e) => setCategory(e.target.value)} aria-label="Catégorie" className={input} />
        <datalist id="manual-categories">{CATEGORIES.map(c => <option key={c} value={c} />)}</datalist>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={downloadEnabled} onChange={e => setDownloadEnabled(e.target.checked)} />Autoriser le téléchargement de tous les épisodes (modifiable épisode par épisode dans Catalogue)</label>
        <textarea value={synopsis} onChange={(e) => setSynopsis(e.target.value)} placeholder="Synopsis" aria-label="Synopsis" rows={3} className="w-full rounded-xl border border-border bg-background p-3 text-sm" />
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-background p-1">
          {(["url", "upload"] as const).map((m) => (
            <Button variant="ghost" key={m} type="button" onClick={() => setMode(m)} className={`rounded-lg py-2 text-xs font-bold ${mode === m ? "bg-neon text-neon-foreground" : "text-muted-foreground"}`}>{m === "url" ? "Mode URL" : "Mode Téléversement"}</Button>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          {mode === "url" ? (
            <input value={posterUrl} onChange={(e) => setPosterUrl(e.target.value)} placeholder="URL CDN de l'affiche (9:16)" aria-label="Affiche" className={input} />
          ) : (
            <input type="file" accept="image/*" aria-label="Fichier affiche" onChange={(e) => setPosterFile(e.target.files?.[0] ?? null)} className="text-xs" />
          )}
          <div className="aspect-[9/16] w-14 overflow-hidden rounded-lg border border-border bg-background">
            {(posterFile || posterUrl) && <img src={posterFile ? URL.createObjectURL(posterFile) : posterUrl} alt="Aperçu affiche" className="h-full w-full object-cover" />}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <label className="flex items-center justify-between text-sm font-extrabold">
          Découpage par saisons
          <input type="checkbox" checked={useSeasons} onChange={(e) => setUseSeasons(e.target.checked)} className="h-5 w-5" />
        </label>
        {useSeasons ? (
          <div className="space-y-3">
            {seasons.map((s) => (
              <div key={s.key} className="space-y-2 rounded-xl border border-neon/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-neon">Saison {s.number}</span>
                  {seasons.length > 1 && <Button variant="ghost" type="button" onClick={() => setSeasons(seasons.filter((x) => x.key !== s.key))} className="text-[11px] text-muted-foreground">Retirer</Button>}
                </div>
                {renderEpisodes(s.episodes, (l) => setSeasons(seasons.map((x) => (x.key === s.key ? { ...x, episodes: l } : x))))}
              </div>
            ))}
            <Button variant="ghost" type="button" onClick={() => setSeasons([...seasons, { key: k(), number: (seasons.at(-1)?.number ?? 0) + 1, episodes: [newEp(1)] }])} className="flex items-center gap-1 text-xs font-bold text-neon"><Plus className="h-3.5 w-3.5" /> Ajouter une saison</Button>
          </div>
        ) : (
          renderEpisodes(episodes, setEpisodes)
        )}
      </section>

      <Button variant="ghost" type="submit" disabled={saving} className="h-12 w-full rounded-full bg-neon text-sm font-extrabold text-neon-foreground shadow-lg shadow-neon/30 disabled:opacity-50">
        {saving ? "Publication…" : "Publier la série"}
      </Button>
    </form>
  );
}
