import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save } from "lucide-react";
import { getMetaSettings, saveMetaSettings } from "@/lib/meta.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const EVENTS = ["Purchase", "Lead", "InitiateCheckout", "AddToCart", "CompleteRegistration", "Subscribe"];

export function MetaPixelTab() {
  const load = useServerFn(getMetaSettings);
  const save = useServerFn(saveMetaSettings);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["meta-settings"], queryFn: () => load() });
  const [form, setForm] = useState({ adAccountName: "", pixelId: "", accessToken: "", eventName: "Purchase", testMode: false, testCode: "" });
  useEffect(() => { if (q.data) setForm({ ...q.data, accessToken: "" }); }, [q.data]);
  const m = useMutation({
    mutationFn: () => save({ data: form }),
    onSuccess: () => { setForm((f) => ({ ...f, accessToken: "" })); void qc.invalidateQueries({ queryKey: ["meta-settings"] }); },
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (q.isError) return <p className="text-sm text-destructive">Réglages indisponibles.</p>;
  return (
    <form className="space-y-5 rounded-2xl border border-border bg-surface p-5" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div>
        <h2 className="text-base font-extrabold">Meta Pixel & Conversion API</h2>
        <p className="mt-1 text-xs text-muted-foreground">L'événement choisi est envoyé à Facebook (navigateur + serveur, dédupliqué) dès l'arrivée sur l'une des 4 pages de succès, avec le montant du forfait en XOF.</p>
      </div>
      <div className="space-y-2"><Label htmlFor="meta-acc">Nom du compte publicitaire</Label>
        <Input id="meta-acc" value={form.adAccountName} onChange={(e) => setForm({ ...form, adAccountName: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="meta-pixel">Code Pixel Facebook</Label>
        <Input id="meta-pixel" required inputMode="numeric" value={form.pixelId} onChange={(e) => setForm({ ...form, pixelId: e.target.value.trim() })} /></div>
      <div className="space-y-2"><Label htmlFor="meta-token">Conversion API Access token</Label>
        <Input id="meta-token" type="password" autoComplete="off" placeholder={q.data?.hasAccessToken ? "•••••• enregistré (laisser vide pour conserver)" : "EAAL..."} value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} /></div>
      <div className="space-y-2"><Label>Événement déclenché</Label>
        <Select value={form.eventName} onValueChange={(v) => setForm({ ...form, eventName: v })}>
          <SelectTrigger aria-label="Événement déclenché"><SelectValue /></SelectTrigger>
          <SelectContent>{EVENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
        </Select></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm sm:pt-7">
          <Checkbox checked={form.testMode} onCheckedChange={(v) => setForm({ ...form, testMode: v === true })} /> Mode test
        </label>
        <div className="space-y-2"><Label htmlFor="meta-tc">Code de test Meta</Label>
          <Input id="meta-tc" placeholder="TEST12345" value={form.testCode} onChange={(e) => setForm({ ...form, testCode: e.target.value })} /></div>
      </div>
      <Button type="submit" disabled={m.isPending}><Save className="mr-2 h-4 w-4" />{m.isPending ? "Enregistrement..." : "Enregistrer"}</Button>
      {m.isSuccess && <p className="text-sm font-medium text-green-600">Réglages enregistrés avec succès.</p>}
      {m.isError && <p className="text-sm text-destructive">{m.error.message}</p>}
    </form>
  );
}
