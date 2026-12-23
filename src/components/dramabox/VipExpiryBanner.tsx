import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Crown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { remainingLabel, vipReminders } from "@/lib/vip-reminder";

/** Reminder shown during the two days before a VIP subscription ends. */
export function VipExpiryBanner() {
  const { profile } = useAuth();
  const [hidden, setHidden] = useState(false);
  const reminders = vipReminders({ afroUntil: profile?.vip_afro_until, generalUntil: profile?.vip_general_until });
  if (hidden || !reminders.length) return null;
  return (
    <div role="status" className="mx-3 mt-3 space-y-2 rounded-2xl border border-vip/50 bg-vip/10 p-3">
      {reminders.map((r) => (
        <div key={r.scope} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
          <Crown className="mt-0.5 h-4 w-4 shrink-0 text-vip" />
          <p className="min-w-0 text-xs leading-snug text-foreground">
            Votre abonnement VIP {r.scope === "afro" ? "Afro Drama" : "Général"} expire dans {remainingLabel(r.hoursLeft)} (le{" "}
            {new Date(r.until).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}).
          </p>
        </div>
      ))}
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" type="button" onClick={() => setHidden(true)} className="h-8 text-xs text-muted-foreground">
          <X className="h-3.5 w-3.5" /> Plus tard
        </Button>
        <Button asChild size="sm" className="h-8 rounded-full bg-vip px-4 text-xs font-extrabold text-vip-foreground hover:bg-vip/90">
          <Link to="/tarifs">Renouveler</Link>
        </Button>
      </div>
    </div>
  );
}
