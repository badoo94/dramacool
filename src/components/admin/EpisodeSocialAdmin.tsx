import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { COMMENT_MAX_LENGTH } from "@/lib/episode-social";

const field = "h-9 rounded-md border border-border bg-surface px-2 text-xs";

/** Starting likes and default messages of each episode, shown in the player before users add theirs. */
export function EpisodeSocialAdmin({ seriesId }: { seriesId: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [likes, setLikes] = useState("0");
  const [author, setAuthor] = useState("");
  const [body, setBody] = useState("");
  const episodesKey = ["admin-episode-likes", seriesId];
  const episodes = useQuery({
    queryKey: episodesKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("episodes").select("id, number, base_likes, comments_enabled, seasons(number)").eq("series_id", seriesId).order("number").order("id").range(0, 999);
      if (error) throw error;
      return data.map((e) => ({ id: e.id, number: e.number, base_likes: e.base_likes, comments_enabled: e.comments_enabled, season: e.seasons?.number ?? 0 })).sort((a, b) => a.season - b.season || a.number - b.number);
    },
  });
  const rows = episodes.data ?? [];
  const current = rows.find((e) => e.id === selected) ?? rows[0];
  const currentId = current?.id ?? "";
  useEffect(() => {
    if (current) setLikes(String(current.base_likes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, current?.base_likes]);

  const commentsKey = ["admin-episode-comments", currentId];
  const comments = useQuery({
    queryKey: commentsKey,
    enabled: !!currentId,
    queryFn: async () => {
      const { data, error } = await supabase.from("episode_comments").select("id, author, body").eq("episode_id", currentId).eq("is_default", true).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  async function done(error: { message: string } | null, message: string) {
    setBusy(false);
    if (error) { toast.error(error.message); return false; }
    await Promise.all([episodesKey, commentsKey, ["episode-social"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
    toast.success(message);
    return true;
  }
  async function setComments(on: boolean) {
    if (!currentId) return;
    setBusy(true);
    const { error } = await supabase.from("episodes").update({ comments_enabled: on }).eq("id", currentId);
    await done(error, on ? "Commentaires visibles dans le lecteur" : "Commentaires masqués dans le lecteur");
  }
  async function saveLikes(all: boolean) {
    const value = Number(likes);
    if (!Number.isInteger(value) || value < 0 || value > 100_000_000) { toast.error("Nombre de j'aime invalide"); return; }
    if (!currentId) return;
    setBusy(true);
    const query = supabase.from("episodes").update({ base_likes: value });
    const { error } = all ? await query.eq("series_id", seriesId) : await query.eq("id", currentId);
    await done(error, all ? "J'aime appliqués à tous les épisodes" : "J'aime enregistrés");
  }
  async function addComment() {
    const text = body.trim();
    if (!currentId || !text) { toast.error("Écrivez un message"); return; }
    setBusy(true);
    const { error } = await supabase.from("episode_comments").insert({ episode_id: currentId, author: author.trim().slice(0, 60) || "Utilisateur", body: text.slice(0, COMMENT_MAX_LENGTH), is_default: true });
    if (await done(error, "Message ajouté")) setBody("");
  }
  async function removeComment(id: string) {
    setBusy(true);
    const { error } = await supabase.from("episode_comments").delete().eq("id", id);
    await done(error, "Message supprimé");
  }

  if (episodes.isLoading) return <p className="mt-3 text-xs text-muted-foreground">Chargement des épisodes…</p>;
  if (episodes.isError) return <p className="mt-3 text-xs text-destructive">Épisodes indisponibles</p>;
  if (!current) return <p className="mt-3 text-xs text-muted-foreground">Cette série n'a aucun épisode.</p>;

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-border bg-surface p-3">
      <label className="flex flex-wrap items-center gap-2 text-xs font-bold">
        Épisode
        <select aria-label="Épisode à régler" value={currentId} onChange={(e) => setSelected(e.target.value)} className={field}>
          {rows.map((e) => <option key={e.id} value={e.id}>{e.season ? `S${e.season} · ` : ""}Épisode {e.number}</option>)}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3 text-xs font-bold">
        Commentaires visibles dans le lecteur
        <Switch aria-label="Commentaires visibles dans le lecteur" disabled={busy} checked={current.comments_enabled} onCheckedChange={(v) => void setComments(v)} />
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          J'aime de départ
          <input aria-label="J'aime de départ" type="number" min={0} value={likes} onChange={(e) => setLikes(e.target.value)} className={`${field} w-28`} />
        </label>
        <Button type="button" size="sm" disabled={busy} onClick={() => void saveLikes(false)}>Enregistrer</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void saveLikes(true)}>Appliquer à tous les épisodes</Button>
      </div>
      <div>
        <p className="text-xs font-bold">Messages par défaut de cet épisode</p>
        {comments.isLoading ? <p className="mt-1 text-xs text-muted-foreground">Chargement…</p> : !comments.data?.length ? <p className="mt-1 text-xs text-muted-foreground">Aucun message par défaut.</p> : (
          <ul className="mt-1 divide-y divide-border">
            {comments.data.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2 text-xs">
                <span className="min-w-0"><span className="block font-bold text-primary">{c.author}</span><span className="break-words">{c.body}</span></span>
                <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={`Supprimer le message de ${c.author}`} onClick={() => void removeComment(c.id)} className="h-8 w-8 shrink-0 text-destructive"><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 grid gap-2">
          <input aria-label="Nom affiché" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Nom affiché (ex. Camille)" maxLength={60} className={field} />
          <textarea aria-label="Message par défaut" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message" maxLength={COMMENT_MAX_LENGTH} rows={2} className="rounded-md border border-border bg-surface px-2 py-1.5 text-xs" />
          <Button type="button" size="sm" disabled={busy} onClick={() => void addComment()}>Ajouter le message</Button>
        </div>
      </div>
    </div>
  );
}
