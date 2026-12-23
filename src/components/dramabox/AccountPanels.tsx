import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Copy, Crown, Gift, LogOut, MessageCircle, MessageSquare, Send, Share2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useAppName } from "@/lib/app-name";
import { AuthCard } from "@/components/AuthCard";
import { profilePlanStatus } from "@/lib/profile-rules";

export function VipPlansPanel() {
  return <Button variant="ghost" asChild className="w-full"><Link to="/tarifs">Voir les abonnements VIP</Link></Button>;
}

export function ReferralPanel() {
  const { user, profile } = useAuth();
  const appName = useAppName();
  const settings = useQuery({
    queryKey: ["referral-settings-public"],
    queryFn: async () => (await supabase.from("referral_settings").select("*").eq("id", 1).single()).data,
  });
  const count = useQuery({
    queryKey: ["referral-count", user?.id],
    enabled: !!user,
    queryFn: async () => { if (!user) return 0; return (await supabase.from("referrals").select("id", { count: "exact", head: true }).eq("referrer_id", user.id)).count ?? 0; },
  });

  if (!user) {
    return <AuthCard title="Parrainez vos amis" subtitle="Connectez-vous pour obtenir votre lien de parrainage et gagner des récompenses." />;
  }
  if (!profile) return null;

  const link = `${window.location.origin}/?ref=${profile.referral_code}`;
  const msg = `Regarde des séries avec moi sur ${appName} ! Inscris-toi ici : ${link}`;
  const s = settings.data;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Lien copié !");
    } catch {
      toast.error("Copie impossible");
    }
  }

  const shareClass = "flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-background/55 px-1 py-2 text-[10px] font-bold text-foreground transition-colors hover:border-neon/40";

  return (
    <section className="relative overflow-hidden rounded-3xl border border-neon/25 bg-linear-to-br from-neon/10 via-surface to-surface p-5">
      <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full bg-neon/10 blur-2xl" />
      <div className="relative space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neon/15 text-neon"><Gift className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-extrabold">Invitez, gagnez, regardez</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Vos amis rejoignent l'aventure</p>
          </div>
          <span className="rounded-full border border-neon/25 bg-background/45 px-2.5 py-1 text-[10px] font-extrabold text-neon">{count.data ?? 0} ami{count.data === 1 ? "" : "s"}</span>
        </div>

        {s && (
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            {s.coins_enabled && <span className="rounded-full bg-vip/10 px-3 py-1.5 text-vip">+{s.coins_per_invite} points / ami</span>}
            {s.vip_enabled && <span className="rounded-full bg-neon/10 px-3 py-1.5 text-neon">{s.vip_threshold} amis = VIP offert</span>}
          </div>
        )}

        <div className="flex gap-2 rounded-2xl border border-border bg-background/55 p-1.5">
          <input readOnly value={link} aria-label="Mon lien de parrainage" className="h-9 min-w-0 flex-1 bg-transparent px-2 text-[11px] text-muted-foreground outline-none" />
          <Button variant="ghost" type="button" onClick={() => void copy()} className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-neon px-3 text-[11px] font-extrabold text-neon-foreground">
            <Copy className="h-3.5 w-3.5" /> Copier
          </Button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className={shareClass}><MessageCircle className="h-4 w-4 text-neon" />WhatsApp</a>
          <a href={`sms:?&body=${encodeURIComponent(msg)}`} className={shareClass}><MessageSquare className="h-4 w-4 text-neon" />SMS</a>
          <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Regarde des séries avec moi sur ${appName} !`)}`} target="_blank" rel="noreferrer" className={shareClass}><Send className="h-4 w-4 text-neon" />Telegram</a>
          <Button variant="ghost" type="button" onClick={() => { if (navigator.share) void navigator.share({ title: appName, text: msg, url: link }).catch(() => {}); else void copy(); }} className={shareClass}>
            <Share2 className="h-4 w-4 text-neon" />Plus
          </Button>
        </div>
      </div>
    </section>
  );
}

export function AccountStatus() {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  async function signOut() { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); await navigate({ to: "/auth", replace: true }); }
  if (!user) return null;

  const plan = profilePlanStatus(profile);
  const name = profile?.display_name?.trim() || user.email?.split("@")[0] || "Membre";
  const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  return (
    <section className="relative overflow-hidden rounded-3xl border border-border bg-surface p-5">
      <div className="absolute -left-10 -top-14 h-32 w-32 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative flex items-center gap-3">
        <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border text-lg font-extrabold ${plan.isPremium ? "border-vip/40 bg-vip/15 text-vip" : "border-primary/30 bg-primary/15 text-primary"}`}>
          {initials || <UserRound className="h-7 w-7" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-base font-extrabold">{name}</h2>
            {plan.isPremium && <Crown className="h-4 w-4 shrink-0 text-vip" />}
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p>
          <p className={`mt-2 text-[10px] font-extrabold uppercase tracking-wider ${plan.isPremium ? "text-vip" : "text-muted-foreground"}`}>{plan.label}</p>
        </div>
        <Button variant="ghost" size="icon" type="button" onClick={() => void signOut()} aria-label="Se déconnecter" className="h-10 w-10 shrink-0 rounded-full border border-border bg-background/45 text-muted-foreground hover:text-foreground">
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </section>
  );
}
