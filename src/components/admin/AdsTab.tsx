import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MessageCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { AD_IMAGE_SECONDS_MAX, AD_IMAGE_SECONDS_MIN, AD_MIN_SECONDS, adCtaHref, clampAdSeconds, normalizeWhatsapp, type AdCtaType } from "@/lib/ad-rules";
import { uploadMedia } from "@/lib/media";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type Ad = Database["public"]["Tables"]["ads"]["Row"];
const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

/** Ads shown before a locked episode to users without VIP and without enough points. */
export function AdsTab() {
  const qc = useQueryClient();
  const ads = useQuery({
    queryKey: ["admin-ads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ads").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [mediaUrl, setMediaUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaType, setCtaType] = useState<AdCtaType>("url");
  const [ctaTarget, setCtaTarget] = useState("");
  const [seconds, setSeconds] = useState(String(AD_MIN_SECONDS));

  function reset() {
    setTitle(""); setMediaUrl(""); setFile(null); setCtaLabel(""); setCtaTarget(""); setMediaType("image"); setCtaType("url"); setSeconds(String(AD_MIN_SECONDS)); setOpen(false);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const target = ctaType === "whatsapp" ? normalizeWhatsapp(ctaTarget) : ctaTarget.trim();
    if (!adCtaHref({ ctaType, ctaTarget: target })) {
      toast.error(ctaType === "whatsapp" ? "Saisissez le numéro WhatsApp avec l'indicatif du pays (6 à 15 chiffres)" : "Saisissez un lien commençant par https://");
      return;
    }
    const wait = Number(seconds);
    if (mediaType === "image" && (!Number.isInteger(wait) || wait < AD_IMAGE_SECONDS_MIN || wait > AD_IMAGE_SECONDS_MAX)) {
      toast.error(`Indiquez une durée entre ${AD_IMAGE_SECONDS_MIN} et ${AD_IMAGE_SECONDS_MAX} secondes`);
      return;
    }
    if (file) {
      const allowed = mediaType === "image" ? IMAGE_TYPES : VIDEO_TYPES;
      if (!allowed.includes(file.type)) { toast.error(mediaType === "image" ? "Choisissez une image PNG, JPG, WebP ou GIF" : "Choisissez une vidéo MP4, WebM ou MOV"); return; }
    } else if (!/^https:\/\/\S+$/.test(mediaUrl.trim())) {
      toast.error("Ajoutez un fichier ou un lien https:// vers l'image ou la vidéo");
      return;
    }
    setBusy(true);
    try {
      const media = file ? await uploadMedia(file, "ads") : mediaUrl.trim();
      const { error } = await supabase.from("ads").insert({
        title: title.trim(), media_type: mediaType, media_url: media,
        cta_label: ctaLabel.trim() || (ctaType === "whatsapp" ? "Contacter sur WhatsApp" : "En savoir plus"),
        cta_type: ctaType, cta_target: target,
        display_seconds: mediaType === "image" ? clampAdSeconds(wait) : AD_MIN_SECONDS,
      });
      if (error) throw new Error(error.message);
      await qc.invalidateQueries({ queryKey: ["admin-ads"] });
      toast.success("Publicité ajoutée");
      reset();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ajout impossible");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(ad: Ad, active: boolean) {
    setBusy(true);
    const { error } = await supabase.from("ads").update({ is_active: active }).eq("id", ad.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["admin-ads"] });
  }

  async function remove(ad: Ad) {
    if (!window.confirm(`Supprimer la publicité « ${ad.title || "sans titre"} » ?`)) return;
    setBusy(true);
    const { error } = await supabase.from("ads").delete().eq("id", ad.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["admin-ads"] });
    toast.success("Publicité supprimée");
  }

  const activeCount = ads.data?.filter((a) => a.is_active).length ?? 0;

  return (
    <div className="space-y-5">
      <section className="space-y-2 border-b border-border pb-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-extrabold">Publicités</h2>
          <Button type="button" variant="ghost" onClick={() => setOpen((v) => !v)} aria-label="Ajouter une publicité" className="rounded-full bg-neon px-4 py-2 text-xs font-extrabold text-neon-foreground">
            <Plus className="h-4 w-4" /> Ajouter
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Un utilisateur sans VIP et sans assez de points voit une de ces publicités, tirée au hasard, avant chaque épisode verrouillé. La même publicité ne passe jamais deux fois de suite quand plusieurs sont actives. {activeCount} active{activeCount > 1 ? "s" : ""}.
        </p>
      </section>

      {open && (
        <form onSubmit={create} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <h3 className="text-sm font-extrabold text-neon">Nouvelle publicité</h3>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Titre (facultatif)" aria-label="Titre de la publicité" className={input} />
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-background p-1">
            {(["image", "video"] as const).map((m) => (
              <Button key={m} type="button" variant="ghost" onClick={() => { setMediaType(m); setFile(null); }} aria-pressed={mediaType === m}
                className={`rounded-lg py-2 text-xs font-extrabold ${mediaType === m ? "bg-neon text-neon-foreground" : "text-muted-foreground"}`}>
                {m === "image" ? "Image + bouton" : "Vidéo + bouton"}
              </Button>
            ))}
          </div>
          <input type="file" key={mediaType} accept={(mediaType === "image" ? IMAGE_TYPES : VIDEO_TYPES).join(",")} aria-label={mediaType === "image" ? "Fichier image" : "Fichier vidéo"} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="w-full text-sm" />
          <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} disabled={!!file} placeholder={`ou lien https:// vers ${mediaType === "image" ? "l'image" : "la vidéo"}`} aria-label="Lien du média" className={input} />
          {mediaType === "image" ? (
            <label className="block space-y-1 text-xs text-muted-foreground">
              Secondes avant l'apparition du bouton « Regarder l'épisode »
              <input type="number" inputMode="numeric" min={AD_IMAGE_SECONDS_MIN} max={AD_IMAGE_SECONDS_MAX} step={1} required value={seconds} onChange={(e) => setSeconds(e.target.value)} aria-label="Durée d'affichage de l'image en secondes" className={input} />
            </label>
          ) : (
            <p className="text-xs text-muted-foreground">Le bouton « Regarder l'épisode » apparaît à la fin de la vidéo.</p>
          )}
          <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={40} placeholder="Texte du bouton (ex. Commander)" aria-label="Texte du bouton" className={input} />
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-background p-1">
            {(["url", "whatsapp"] as const).map((m) => (
              <Button key={m} type="button" variant="ghost" onClick={() => { setCtaType(m); setCtaTarget(""); }} aria-pressed={ctaType === m}
                className={`rounded-lg py-2 text-xs font-extrabold ${ctaType === m ? "bg-neon text-neon-foreground" : "text-muted-foreground"}`}>
                {m === "url" ? "Lien externe" : "WhatsApp"}
              </Button>
            ))}
          </div>
          <input value={ctaTarget} onChange={(e) => setCtaTarget(e.target.value)} required inputMode={ctaType === "whatsapp" ? "tel" : "url"}
            placeholder={ctaType === "whatsapp" ? "Numéro WhatsApp avec indicatif (ex. 2250700000000)" : "https://…"} aria-label={ctaType === "whatsapp" ? "Numéro WhatsApp" : "Lien du bouton"} className={input} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={reset}>Annuler</Button>
            <Button type="submit" variant="ghost" disabled={busy} className="rounded-full bg-neon px-5 text-xs font-extrabold text-neon-foreground">{busy ? "Enregistrement…" : "Enregistrer la publicité"}</Button>
          </div>
        </form>
      )}

      {ads.isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p>
        : ads.isError ? <p className="text-destructive">Publicités indisponibles</p>
        : !ads.data?.length ? <p className="py-8 text-center text-sm text-muted-foreground">Aucune publicité. Sans publicité, un épisode verrouillé propose seulement le VIP et le parrainage.</p>
        : (
          <div className="divide-y divide-border">
            {ads.data.map((ad) => (
              <article key={ad.id} className="flex gap-3 py-4">
                {ad.media_type === "image"
                  ? <img src={ad.media_url} alt={ad.title || "Publicité"} loading="lazy" className="h-20 w-28 shrink-0 rounded-md border border-border object-cover" />
                  : <video src={ad.media_url} preload="none" muted className="h-20 w-28 shrink-0 rounded-md border border-border bg-background object-cover" />}
                <div className="min-w-0 flex-1">
                  <h3 className="break-words text-sm font-bold">{ad.title || "Sans titre"}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{ad.media_type === "image" ? `Image · ${ad.display_seconds} s` : "Vidéo · jusqu'à la fin"} · bouton « {ad.cta_label} »</p>
                  <p className="mt-1 flex items-center gap-1 break-all text-xs text-muted-foreground">
                    {ad.cta_type === "whatsapp" ? <MessageCircle className="h-3.5 w-3.5 shrink-0" /> : <ExternalLink className="h-3.5 w-3.5 shrink-0" />}
                    {ad.cta_type === "whatsapp" ? `WhatsApp +${ad.cta_target}` : ad.cta_target}
                  </p>
                  <label className="mt-2 flex items-center gap-2 text-xs">
                    <Switch aria-label={`Activer la publicité ${ad.title || ad.id}`} disabled={busy} checked={ad.is_active} onCheckedChange={(v) => void toggle(ad, v)} />
                    {ad.is_active ? "Active" : "En pause"}
                  </label>
                </div>
                <Button variant="ghost" size="icon" disabled={busy} aria-label={`Supprimer la publicité ${ad.title || ad.id}`} onClick={() => void remove(ad)} className="shrink-0 text-destructive"><Trash2 /></Button>
              </article>
            ))}
          </div>
        )}
    </div>
  );
}
