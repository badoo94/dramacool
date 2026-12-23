import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { settingsQuery } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export const VIP_PRICE_MAX_LENGTH = 60;

/** Price text shown beside the VIP button of the ad popup. */
export function VipPriceSetting() {
  const q = useQuery(settingsQuery);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = draft ?? q.data?.vip_price_label ?? "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from("app_settings").update({ vip_price_label: value.trim().slice(0, VIP_PRICE_MAX_LENGTH) }).eq("id", 1);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setDraft(null);
    await qc.invalidateQueries({ queryKey: ["app-settings"] });
    toast.success(value.trim() ? "Prix VIP enregistré" : "Prix VIP masqué");
  }

  return (
    <form onSubmit={(e) => void save(e)} className="mb-6 space-y-3 border-b border-border pb-6">
      <h2 className="text-base font-extrabold">Prix VIP affiché dans la publicité</h2>
      <p className="text-xs text-muted-foreground">Ce texte apparaît à côté du bouton « S'abonner au VIP » de la fenêtre publicitaire. Laissez vide pour ne rien afficher.</p>
      <div className="flex flex-wrap gap-2">
        <input value={value} onChange={(e) => setDraft(e.target.value)} maxLength={VIP_PRICE_MAX_LENGTH} aria-label="Prix VIP affiché dans la publicité" placeholder="À partir de 1 000 CFA par mois" disabled={!q.data} className="h-10 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-sm" />
        <Button type="submit" disabled={busy || !q.data || value.trim() === q.data.vip_price_label}>Enregistrer le prix</Button>
      </div>
    </form>
  );
}

/** Shows or hides the Google button on the sign-in screen. */
export function GoogleSignInSetting() {
  const q = useQuery(settingsQuery);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const enabled = q.data?.google_auth_enabled ?? false;

  async function toggle(next: boolean) {
    setBusy(true);
    const { error } = await supabase.from("app_settings").update({ google_auth_enabled: next }).eq("id", 1);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["app-settings"] });
    toast.success(next ? "Connexion Google affichée" : "Connexion Google masquée");
  }

  return (
    <section className="mt-8 space-y-3 border-t border-border pt-6">
      <h2 className="text-base font-extrabold">Connexion avec Google</h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <p className="min-w-0 text-xs text-muted-foreground">Affiche le bouton « Continuer avec Google » sur l'écran de connexion. Désactivé, seuls l'e-mail et le mot de passe sont proposés.</p>
        <Switch checked={enabled} disabled={busy || !q.data} onCheckedChange={(next) => void toggle(next)} aria-label="Afficher la connexion Google" />
      </div>
    </section>
  );
}
