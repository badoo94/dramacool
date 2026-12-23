import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Check, Coins, Crown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useAppStore } from "@/lib/app-store";
import { profilePlanStatus } from "@/lib/profile-rules";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { FunnelPanel } from "@/components/analytics/FunnelPanel";
import { AccountStatus, ReferralPanel } from "./AccountPanels";

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Expiry({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-background/45 px-3 py-2 text-xs backdrop-blur-sm">
      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-vip" />
      <span><strong>{label}</strong> · jusqu'au {dateFormatter.format(new Date(value))}</span>
    </div>
  );
}

export function ProfileTab() {
  const { profile, user } = useAuth();
  const isAdmin = useQuery({
    queryKey: ["admin-role", "profile", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.rpc("has_role", { _user_id: user!.id, _role: "admin" })).data === true,
  }).data;
  const { totalCoins } = useAppStore();
  const plan = profilePlanStatus(profile);

  return (
    <div className="space-y-5 px-4 pb-28 pt-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Votre espace</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Mon profil</h1>
      </header>

      <AccountStatus />

      <section className={`relative overflow-hidden rounded-3xl border p-5 ${plan.isPremium ? "border-vip/40 bg-linear-to-br from-vip/20 via-surface to-surface" : "border-border bg-linear-to-br from-surface-elevated to-surface"}`}>
        <div className={`absolute -right-10 -top-12 h-36 w-36 rounded-full blur-3xl ${plan.isPremium ? "bg-vip/20" : "bg-primary/15"}`} />
        <div className="relative">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted-foreground">Mon abonnement</p>
              <h2 className={`mt-2 flex items-center gap-2 text-2xl font-extrabold ${plan.isPremium ? "text-vip" : "text-foreground"}`}>
                {plan.isPremium ? <Crown className="h-6 w-6" /> : <Sparkles className="h-5 w-5 text-primary" />}
                {plan.label}
              </h2>
            </div>
            <span className={`rounded-full border px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide ${plan.isPremium ? "border-vip/40 bg-vip/15 text-vip" : "border-border bg-background/50 text-muted-foreground"}`}>
              {plan.isPremium ? "Actif" : "Gratuit"}
            </span>
          </div>

          {plan.isPremium ? (
            <div className="mt-5 space-y-2">
              <p className="flex items-center gap-2 text-xs font-semibold text-foreground"><Check className="h-4 w-4 text-vip" /> Vos accès premium sont actifs</p>
              {plan.afroActive && profile?.vip_afro_until && <Expiry label="Afro VIP" value={profile.vip_afro_until} />}
              {plan.generalActive && profile?.vip_general_until && <Expiry label="Général VIP" value={profile.vip_general_until} />}
            </div>
          ) : (
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted-foreground">Passez au premium pour profiter de vos séries sans publicité et débloquer les épisodes VIP.</p>
          )}

          <Button asChild variant="ghost" className={`mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3 text-xs font-extrabold ${plan.isPremium ? "border border-vip/40 bg-vip/10 text-vip" : "bg-vip text-vip-foreground shadow-lg shadow-vip/20"}`}>
            <Link to="/tarifs">
              {plan.isPremium ? "Gérer mes abonnements" : "Passer au premium"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-linear-to-br from-primary/15 via-surface to-surface p-5">
        <div className="absolute -bottom-12 -right-6 h-32 w-32 rounded-full bg-primary/10 blur-2xl" />
        <div className="relative flex items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-vip/15 text-vip">
            <Coins className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">Mon solde de points</p>
            <p className="mt-0.5 text-3xl font-extrabold tabular-nums tracking-tight">{totalCoins.toLocaleString("fr-FR")}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Gagnés grâce à vos invitations</p>
          </div>
        </div>
      </section>

      <ReferralPanel />
      {isAdmin && <section className="space-y-2"><h2 className="text-sm font-extrabold">Analytique de mon lien d'invitation</h2><FunnelPanel scope="ref" /></section>}

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">Vos points et vos accès sont liés à votre compte et restent disponibles sur tous vos appareils.</p>
    </div>
  );
}
