import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { AuthCard } from "@/components/AuthCard";
import { useAuth } from "@/hooks/use-auth";
import { useAppName } from "@/lib/app-name";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — Afro Drama Hub" },
      { name: "description", content: "Connectez-vous pour profiter de vos plans VIP et du parrainage." },
      { property: "og:title", content: "Connexion — Afro Drama Hub" },
      { property: "og:description", content: "Connectez-vous à Afro Drama Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { user } = useAuth();
  const appName = useAppName();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user) return;
    const target = window.sessionStorage.getItem("auth-destination");
    window.sessionStorage.removeItem("auth-destination");
    void navigate({ to: target && target.startsWith("/") && !target.startsWith("//") && !target.startsWith("/auth") ? target : "/", replace: true });
  }, [user, navigate]);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4">
      {user ? (
        <div className="text-center">
          <p className="text-sm text-foreground">Connecté en tant que {user.email}</p>
          <Link to="/" className="mt-3 inline-block rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground">Retour aux séries</Link>
        </div>
      ) : (
        <AuthCard title={`Bienvenue sur ${appName}`} subtitle="Connectez-vous pour vos plans VIP, vos pièces et votre lien de parrainage." />
      )}
    </div>
  );
}
