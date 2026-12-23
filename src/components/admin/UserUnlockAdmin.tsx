import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const field = "h-9 rounded-md border border-border bg-surface px-2 text-xs";

/** The admin picks a user and unlocks, for free, the next locked episodes of this series for them. */
export function UserUnlockAdmin({ seriesId, seriesTitle }: { seriesId: string; seriesTitle: string }) {
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [user, setUser] = useState<{ id: string; label: string } | null>(null);
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const users = useQuery({
    queryKey: ["admin-find-users", term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_find_users", { _q: term });
      if (error) throw error;
      return data;
    },
  });

  async function unlock() {
    const n = Number(count);
    if (!user) { toast.error("Choisissez un utilisateur"); return; }
    if (!Number.isInteger(n) || n < 1) { toast.error("Nombre d'épisodes invalide"); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_unlock_episodes", { _user_id: user.id, _series_id: seriesId, _count: n });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["series-structure"] });
    toast.success(data ? `${data} épisode(s) débloqué(s) pour ${user.label}` : `${user.label} n'a plus d'épisode verrouillé dans cette série`);
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-border bg-surface p-3">
      <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(input.trim()); }}>
        <input aria-label="Rechercher un utilisateur" value={input} onChange={(e) => setInput(e.target.value)} placeholder="E-mail, nom ou code d'invitation" className={`${field} min-w-0`} />
        <Button type="submit" size="sm" variant="outline">Rechercher</Button>
      </form>
      {term.length >= 2 && (users.isLoading ? <p className="text-xs text-muted-foreground">Recherche…</p> : users.isError ? <p className="text-xs text-destructive">Recherche impossible</p> : !users.data?.length ? <p className="text-xs text-muted-foreground">Aucun utilisateur trouvé.</p> : (
        <ul className="max-h-48 divide-y divide-border overflow-y-auto">
          {users.data.map((u) => {
            const label = u.email || u.display_name || u.referral_code;
            const active = user?.id === u.id;
            return (
              <li key={u.id}>
                <button type="button" aria-pressed={active} onClick={() => setUser({ id: u.id, label })} className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-1 py-2 text-left text-xs ${active ? "text-neon" : "text-foreground"}`}>
                  <span className="min-w-0"><span className="block truncate font-bold">{u.email}</span><span className="block truncate text-muted-foreground">{u.display_name || "Sans nom"} · code {u.referral_code}</span></span>
                  <span className="shrink-0 font-bold">{active ? "Choisi" : "Choisir"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Nombre d'épisodes à débloquer
          <input aria-label="Nombre d'épisodes à débloquer" type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} className={`${field} w-28`} />
        </label>
        <Button type="button" size="sm" disabled={busy || !user} aria-label={`Débloquer des épisodes de ${seriesTitle}`} onClick={() => void unlock()}>{busy ? "Déblocage…" : "Débloquer"}</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">{user ? `Utilisateur choisi : ${user.label}. ` : ""}Les prochains épisodes verrouillés de la série sont débloqués dans l'ordre.</p>
    </div>
  );
}
