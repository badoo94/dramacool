import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Library, Megaphone, Coins, Gift, PencilLine, Settings, ShieldCheck, SlidersHorizontal, Zap, Target, BarChart3 } from "lucide-react";
import { AdminsTab } from "@/components/admin/AdminsTab";
import { GoogleSignInSetting, VipPriceSetting } from "@/components/admin/ExtraSettings";
import { AdsTab } from "@/components/admin/AdsTab";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AuthCard } from "@/components/AuthCard";
import { ApiImportTab } from "@/components/admin/ApiImportTab";
import { ManualAddTab } from "@/components/admin/ManualAddTab";
import { PlansTab } from "@/components/admin/PlansTab";
import { Button } from "@/components/ui/button";
import { CatalogueTab } from "@/components/admin/CatalogueTab";
import { AppSettingsTab } from "@/components/admin/AppSettingsTab";
import { ReferralTab } from "@/components/admin/ReferralTab";
import { FunnelPanel } from "@/components/analytics/FunnelPanel";
import { VideoRefreshTab } from "@/components/admin/VideoRefreshTab";
import { DramaApiImportTab } from "@/components/admin/DramaApiImportTab";
import { MetaPixelTab } from "@/components/admin/MetaPixelTab";

// Hidden console: no public link points here; reach it by typing /admin.
export const Route = createFileRoute("/_authenticated/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Console administrateur — Afro Drama Hub" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Console privée." },
      { property: "og:title", content: "Console administrateur — Afro Drama Hub" },
      { property: "og:description", content: "Console privée." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

type Tab = "dramaapi" | "renewal" | "api" | "manual" | "plans" | "referral" | "catalogue" | "settings" | "ads" | "admins" | "pixels" | "traffic";
const TABS: { id: Tab; label: string; icon: typeof Zap }[] = [
  { id: "catalogue", label: "Catalogue", icon: Library },
  { id: "api", label: "Import APIShort", icon: Zap },
  { id: "dramaapi", label: "Import DramaAPI", icon: Zap },
  { id: "renewal", label: "Renouvellement vidéos", icon: SlidersHorizontal },
  { id: "manual", label: "Ajout Manuel", icon: PencilLine },
  { id: "plans", label: "Tarifs & Plans", icon: Coins },
  { id: "referral", label: "Points & Parrainage", icon: Gift },
  { id: "ads", label: "Publicités", icon: Megaphone },
  { id: "pixels", label: "Pixels Set", icon: Target },
  { id: "traffic", label: "Trafic & Conversions", icon: BarChart3 },
  { id: "settings", label: "Nom, Logo, Lecteur, Connexion", icon: SlidersHorizontal },
  { id: "admins", label: "Administrateurs", icon: ShieldCheck },
];

function AdminPage() {
  const { user, ready } = useAuth();
  const roleQuery = useQuery({
    queryKey: ["admin-role", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return { isAdmin: false, adminExists: true };
      const [{ data: isAdmin }, { data: exists }] = await Promise.all([
        supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
        supabase.rpc("admin_exists"),
      ]);
      return { isAdmin: !!isAdmin, adminExists: !!exists };
    },
  });
  const [tab, setTab] = useState<Tab>("api");

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5">
        <header className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-neon/15 text-neon">
              <Settings className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-extrabold">Console /admin</h1>
              <p className="text-xs font-semibold text-neon">Gestionnaire de Séries</p>
            </div>
          </div>
          <Link to="/" className="rounded-lg bg-surface-elevated px-3 py-1.5 text-xs text-muted-foreground">‹ Quitter</Link>
        </header>

        {!ready ? null : !user ? (
          <div className="mt-8 flex justify-center"><AuthCard title="Accès administrateur" subtitle="Connectez-vous avec un compte administrateur." /></div>
        ) : roleQuery.isLoading ? (
          <p className="mt-8 text-center text-sm text-muted-foreground">Vérification…</p>
        ) : !roleQuery.data?.isAdmin ? (
          <div className="mt-8 rounded-2xl border border-border bg-surface p-5 text-center">
            <p className="text-sm">Ce compte n'a pas accès à la console.</p>
            {roleQuery.data && !roleQuery.data.adminExists && (
              <Button variant="ghost"
                type="button"
                onClick={async () => {
                  const { data } = await supabase.rpc("claim_first_admin");
                  if (data) { toast.success("Vous êtes administrateur"); void roleQuery.refetch(); }
                  else toast.error("Impossible");
                }}
                className="mt-4 rounded-full bg-neon px-5 py-2 text-sm font-extrabold text-neon-foreground"
              >
                Devenir le premier administrateur
              </Button>
            )}
          </div>
        ) : (
          <>
            <nav className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface p-1.5 sm:grid-cols-3">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <Button variant="ghost" key={t.id} type="button" onClick={() => setTab(t.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-extrabold transition-colors ${active ? "bg-neon text-neon-foreground shadow-lg shadow-neon/30" : "text-muted-foreground hover:text-foreground"}`}>
                    <Icon className="h-4 w-4" /> {t.label}
                  </Button>
                );
              })}
            </nav>
            <div className="mt-5">
              {tab === "catalogue" && <CatalogueTab />}
              {tab === "settings" && <><AppSettingsTab /><GoogleSignInSetting /></>}
              {tab === "admins" && <AdminsTab />}
              {tab === "ads" && <><VipPriceSetting /><AdsTab /></>}
              {tab === "api" && <ApiImportTab />}
              {tab === "dramaapi" && <DramaApiImportTab />}
              {tab === "renewal" && <VideoRefreshTab />}
              {tab === "manual" && <ManualAddTab />}
              {tab === "plans" && <PlansTab />}
              {tab === "referral" && <ReferralTab />}
              {tab === "pixels" && <MetaPixelTab />}
              {tab === "traffic" && <FunnelPanel scope="site" />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
