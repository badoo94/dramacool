import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ChevronDown, Crown, Eye, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { funnelComparison, ratioPercent } from "@/lib/funnel-rules";

type Scope = "site" | "ref";
type Stats = { visits: number; signups: number; premium: number };
const dt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Dropdown({ title, hint, children, defaultOpen = false }: { title: string; hint?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface">
      <button type="button" onClick={() => setOpen(!open)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left">
        <span className="min-w-0"><span className="block truncate text-sm font-extrabold">{title}</span>{hint && <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-3 border-t border-border p-4">{children}</div>}
    </section>
  );
}

function StatCards({ s }: { s: Stats }) {
  const items = [
    { icon: Eye, label: "Visites", value: s.visits, sub: "" },
    { icon: UserPlus, label: "Inscriptions", value: s.signups, sub: `${ratioPercent(s.signups, s.visits)} % des visites` },
    { icon: Crown, label: "Premium", value: s.premium, sub: `${ratioPercent(s.premium, s.signups)} % des inscrits` },
  ];
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {items.map(({ icon: Icon, label, value, sub }) => (
          <div key={label} className="rounded-xl bg-background/60 p-2.5">
            <Icon className="h-4 w-4 text-primary" />
            <p className="mt-1 text-xl font-extrabold tabular-nums">{value}</p>
            <p className="text-[10px] font-bold uppercase text-muted-foreground">{label}</p>
            {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs font-semibold text-muted-foreground">{funnelComparison(s.visits, s.signups, s.premium)}</p>
    </div>
  );
}

function Summary({ scope, day }: { scope: Scope; day?: string }) {
  const q = useQuery({
    queryKey: ["funnel-summary", scope, day ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("funnel_summary", { _scope: scope, ...(day ? { _day: day } : {}) });
      if (error) throw error;
      return data as unknown as Stats;
    },
  });
  return q.data ? <StatCards s={q.data} /> : <p className="text-xs text-muted-foreground">Chargement…</p>;
}

type Visit = { id: string; created_at: string; path: string; source: string; ref_code: string | null; visitor_id: string; user_label: string | null; signed_up_at: string | null; premium_at: string | null; plan_name: string | null; price_label: string | null };

function Step({ done, title, children }: { done: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${done ? "bg-vip" : "bg-muted"}`} />
      <div className="min-w-0 text-xs"><p className="font-extrabold">{title}</p><div className="break-words text-muted-foreground">{children}</div></div>
    </div>
  );
}

function VisitRow({ v }: { v: Visit }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl bg-background/60">
      <button type="button" onClick={() => setOpen(!open)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-left">
        <span className="min-w-0">
          <span className="block truncate text-xs font-bold">{v.path}</span>
          <span className="block truncate text-[10px] text-muted-foreground">{dt.format(new Date(v.created_at))} · {v.source}</span>
        </span>
        <span className="flex shrink-0 gap-1">
          {v.signed_up_at && <UserPlus className="h-3.5 w-3.5 text-primary" aria-label="Inscrit" />}
          {v.premium_at && <Crown className="h-3.5 w-3.5 text-vip" aria-label="Premium" />}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-border px-3 py-3">
          <Step done title="Visite">{dt.format(new Date(v.created_at))} · {v.path}<br />Provenance : {v.source}{v.ref_code ? ` · code ${v.ref_code}` : ""}<br />Visiteur : {v.visitor_id.slice(0, 8)}</Step>
          <Step done={!!v.signed_up_at} title={v.signed_up_at ? "Inscrit" : v.user_label ? "Déjà membre (connexion)" : "Non inscrit"}>
            {v.signed_up_at ? `${dt.format(new Date(v.signed_up_at))} · ${v.user_label ?? ""}` : v.user_label ?? "Simple visiteur"}
          </Step>
          <Step done={!!v.premium_at} title={v.premium_at ? "Passé en premium" : "Plan gratuit"}>
            {v.premium_at ? `${v.plan_name ?? ""} · ${v.price_label ?? ""} · ${dt.format(new Date(v.premium_at))}` : "Aucun abonnement payé"}
          </Step>
        </div>
      )}
    </li>
  );
}

function VisitList({ scope, day }: { scope: Scope; day?: string }) {
  const q = useInfiniteQuery({
    queryKey: ["funnel-list", scope, day ?? null],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc("funnel_list", { _scope: scope, ...(day ? { _day: day } : {}), _offset: pageParam });
      if (error) throw error;
      return (data ?? []) as Visit[];
    },
    getNextPageParam: (last, all) => (last.length === 50 ? all.length * 50 : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  if (q.isLoading) return <p className="text-xs text-muted-foreground">Chargement…</p>;
  if (!rows.length) return <p className="text-xs text-muted-foreground">Aucune visite pour l'instant.</p>;
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold uppercase text-muted-foreground">Visites détaillées · touchez une visite</p>
      <ul className="space-y-1.5">{rows.map((v) => <VisitRow key={v.id} v={v} />)}</ul>
      {q.hasNextPage && <Button variant="ghost" size="sm" className="mt-2 w-full" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Voir plus</Button>}
    </div>
  );
}

type Day = { day: string; visits: number; signups: number; premium: number; archived: boolean };

function DailySection({ scope }: { scope: Scope }) {
  const qc = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const days = useQuery({
    queryKey: ["funnel-days", scope],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("funnel_days", { _scope: scope });
      if (error) throw error;
      return (data ?? []) as Day[];
    },
  });
  const archive = useMutation({
    mutationFn: async ({ day, archived }: { day: string; archived: boolean }) => {
      const { error } = await supabase.rpc("funnel_set_archived", { _scope: scope, _day: day, _archived: archived });
      if (error) throw error;
      return archived;
    },
    onSuccess: (archived) => { toast.success(archived ? "Journée archivée" : "Journée restaurée"); void qc.invalidateQueries({ queryKey: ["funnel-days", scope] }); },
    onError: () => toast.error("Action impossible"),
  });
  const list = (days.data ?? []).filter((d) => d.archived === showArchived);
  return (
    <>
      <div className="flex gap-1.5">
        <Button size="sm" variant={showArchived ? "ghost" : "secondary"} onClick={() => setShowArchived(false)}>Historique actif</Button>
        <Button size="sm" variant={showArchived ? "secondary" : "ghost"} onClick={() => setShowArchived(true)}><Archive className="mr-1 h-3.5 w-3.5" />Archives</Button>
      </div>
      {days.isLoading ? <p className="text-xs text-muted-foreground">Chargement…</p> : !list.length ? (
        <p className="text-xs text-muted-foreground">{showArchived ? "Aucune journée archivée." : "Aucune journée à afficher."}</p>
      ) : list.map((d) => (
        <Dropdown key={d.day} title={dayFmt.format(new Date(`${d.day}T00:00:00Z`))} hint={funnelComparison(d.visits, d.signups, d.premium)}>
          <Summary scope={scope} day={d.day} />
          <Button size="sm" variant="outline" disabled={archive.isPending} onClick={() => archive.mutate({ day: d.day, archived: !d.archived })}>
            {d.archived ? <><ArchiveRestore className="mr-1 h-3.5 w-3.5" />Restaurer</> : <><Archive className="mr-1 h-3.5 w-3.5" />Archiver cette journée</>}
          </Button>
          <VisitList scope={scope} day={d.day} />
        </Dropdown>
      ))}
    </>
  );
}

/** Funnel visit → signup → premium, global and per day. `ref` = visits from the signed-in admin's invitation link. */
export function FunnelPanel({ scope }: { scope: Scope }) {
  const label = scope === "site" ? "du site" : "de mon lien d'invitation";
  return (
    <div className="space-y-3">
      <Dropdown title={`Statistiques globales ${label}`} hint="Visites → inscriptions → premium">
        <Summary scope={scope} />
        <VisitList scope={scope} />
      </Dropdown>
      <Dropdown title={`Statistiques journalières ${label}`} hint="Une section par jour, archivable">
        <DailySection scope={scope} />
      </Dropdown>
    </div>
  );
}
