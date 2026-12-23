import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

const field = "h-10 rounded-md border border-border bg-surface px-3 text-sm";

/** An admin names another user admin, or removes the role from someone else. */
export function AdminsTab() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const admins = useQuery({
    queryKey: ["admin-list-admins"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_admins");
      if (error) throw error;
      return data;
    },
  });
  const found = useQuery({
    queryKey: ["admin-find-users", term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_find_users", { _q: term });
      if (error) throw error;
      return data;
    },
  });
  const adminIds = new Set((admins.data ?? []).map((a) => a.id));

  async function setAdmin(id: string, label: string, isAdmin: boolean) {
    setBusy(true);
    const { error } = await supabase.rpc("admin_set_admin", { _user_id: id, _is_admin: isAdmin });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["admin-list-admins"] });
    toast.success(isAdmin ? `${label} est maintenant administrateur` : `${label} n'est plus administrateur`);
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-base font-extrabold">Administrateurs actuels</h2>
        {admins.isLoading ? <p className="text-xs text-muted-foreground">Chargement…</p> : admins.isError ? <p className="text-xs text-destructive">Liste indisponible</p> : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {(admins.data ?? []).map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-bold">{a.email}</span><span className="block truncate text-xs text-muted-foreground">{a.display_name || "Sans nom"}</span></span>
                {a.id === user?.id ? <span className="shrink-0 text-xs font-bold text-neon">Vous</span> : (
                  <Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Retirer le rôle administrateur de ${a.email}`} onClick={() => void setAdmin(a.id, a.email, false)} className="shrink-0">Retirer</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-extrabold">Nommer un administrateur</h2>
        <p className="text-xs text-muted-foreground">Recherchez un utilisateur déjà inscrit. Un administrateur a accès à toute cette console.</p>
        <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(input.trim()); }}>
          <input aria-label="Rechercher un utilisateur à nommer administrateur" value={input} onChange={(e) => setInput(e.target.value)} placeholder="E-mail, nom ou code d'invitation" className={`${field} min-w-0`} />
          <Button type="submit" variant="outline">Rechercher</Button>
        </form>
        {term.length >= 2 && (found.isLoading ? <p className="text-xs text-muted-foreground">Recherche…</p> : found.isError ? <p className="text-xs text-destructive">Recherche impossible</p> : !found.data?.length ? <p className="text-xs text-muted-foreground">Aucun utilisateur trouvé.</p> : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {found.data.map((u) => (
              <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-bold">{u.email}</span><span className="block truncate text-xs text-muted-foreground">{u.display_name || "Sans nom"} · code {u.referral_code}</span></span>
                {adminIds.has(u.id) ? <span className="shrink-0 text-xs font-bold text-neon">Administrateur</span> : (
                  <Button type="button" size="sm" disabled={busy} aria-label={`Nommer ${u.email} administrateur`} onClick={() => void setAdmin(u.id, u.email, true)} className="shrink-0">Nommer admin</Button>
                )}
              </li>
            ))}
          </ul>
        ))}
      </section>
    </div>
  );
}
