import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { DEFAULT_SERIES_UNLOCK_LIMIT } from "@/lib/ad-rules";

/** Per-series limits: episodes a user may unlock with points, and separately with ads. Empty = default (5). */
export function UnlockLimitsAdmin({ seriesId, seriesTitle, points, ads, onSaved }: { seriesId: string; seriesTitle: string; points: number | null; ads: number | null; onSaved: () => Promise<void> }) {
  const [p, setP] = useState(points === null ? "" : String(points));
  const [a, setA] = useState(ads === null ? "" : String(ads));
  const [busy, setBusy] = useState(false);
  const parse = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.floor(Number(v))));
  async function save() {
    const pv = parse(p), av = parse(a);
    if ((pv !== null && !Number.isFinite(pv)) || (av !== null && !Number.isFinite(av))) { toast.error("Nombre invalide"); return; }
    setBusy(true);
    const { error } = await supabase.from("series").update({ points_unlock_limit: pv, ad_unlock_limit: av }).eq("id", seriesId);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await onSaved();
    toast.success("Limites enregistrées");
  }
  const field = "h-9 w-24 rounded-md border border-border bg-surface px-2 text-sm";
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">En plus des épisodes gratuits. Laisser vide = {DEFAULT_SERIES_UNLOCK_LIMIT} par défaut. Les VIP ne sont pas concernés ; les épisodes déjà débloqués restent accessibles.</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs font-semibold">Par points
          <input type="number" min={0} inputMode="numeric" aria-label={`Limite par points pour ${seriesTitle}`} placeholder={String(DEFAULT_SERIES_UNLOCK_LIMIT)} value={p} onChange={(e) => setP(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">Par publicité
          <input type="number" min={0} inputMode="numeric" aria-label={`Limite par publicité pour ${seriesTitle}`} placeholder={String(DEFAULT_SERIES_UNLOCK_LIMIT)} value={a} onChange={(e) => setA(e.target.value)} className={field} />
        </label>
        <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
      </div>
    </div>
  );
}
