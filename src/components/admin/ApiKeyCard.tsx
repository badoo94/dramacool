import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { deleteApiKey, getRefreshConsole, saveApiKey } from '@/lib/video-refresh.functions';
import type { ApiSource } from '@/lib/refresh-strategy';

export const refreshConsoleKey = (apiSource: ApiSource) => ['refresh-console', apiSource] as const;

/** Key entry of one import tab. The key goes to the server once; only its last four characters ever come back. */
export function ApiKeyCard({ apiSource, label, statusKeys }: { apiSource: ApiSource; label: string; statusKeys: string[] }) {
  const queryClient = useQueryClient();
  const read = useServerFn(getRefreshConsole);
  const save = useServerFn(saveApiKey);
  const remove = useServerFn(deleteApiKey);
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const consoleQuery = useQuery({ queryKey: refreshConsoleKey(apiSource), queryFn: () => read({ data: { apiSource } }), retry: false });
  const refresh = () => Promise.all([refreshConsoleKey(apiSource)[0], ...statusKeys].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  const saveMutation = useMutation({
    mutationFn: save,
    onSuccess: async () => { setValue(''); setEditing(false); await refresh(); toast.success(`Clé ${label} enregistrée et chiffrée`); },
    onError: (error) => toast.error(error.message),
  });
  const removeMutation = useMutation({
    mutationFn: remove,
    onSuccess: async () => { await refresh(); toast.success(`Clé ${label} supprimée`); },
    onError: (error) => toast.error(error.message),
  });
  const key = consoleQuery.data?.key;
  const busy = saveMutation.isPending || removeMutation.isPending;
  const showForm = !!key && (!key.saved || editing);

  return (
    <section className="space-y-3 border-y border-border py-4" aria-label={`Clé ${label}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-neon"><KeyRound className="h-4 w-4" /> Clé {label}</h3>
        <span className="text-xs text-muted-foreground" data-testid={`key-status-${apiSource}`}>
          {consoleQuery.isPending ? 'Vérification…' : consoleQuery.isError ? 'Statut indisponible' : key?.saved ? 'Clé enregistrée' : key?.fallback ? 'Clé du projet utilisée' : 'Clé manquante'}
        </span>
      </div>
      {key?.saved && !editing && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-surface p-3 sm:flex">
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4 shrink-0 text-neon" />
            <span className="truncate">Clé enregistrée <span className="font-mono text-muted-foreground">••••{key.last4}</span></span>
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}>Remplacer</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => removeMutation.mutate({ data: { apiSource } })} className="text-destructive">Supprimer</Button>
          </div>
        </div>
      )}
      {showForm && (
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (value.trim().length >= 8) saveMutation.mutate({ data: { apiSource, key: value.trim() } }); }}>
          <input type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" aria-label={`Clé ${label}`} minLength={8} required
            placeholder={key?.saved ? 'Nouvelle clé' : `Clé ${label}`} className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-xs" />
          <Button type="submit" size="sm" disabled={busy || value.trim().length < 8}>{saveMutation.isPending ? 'Envoi…' : 'Enregistrer'}</Button>
          {editing && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setValue(''); }}>Annuler</Button>}
        </form>
      )}
      <p className="text-[11px] leading-relaxed text-muted-foreground">La clé est envoyée au serveur, chiffrée en base et jamais renvoyée au navigateur. Elle sert aussi aux mises à jour automatiques, même application fermée.</p>
    </section>
  );
}
