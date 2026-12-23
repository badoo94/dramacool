import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { REF_STORAGE_KEY } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { lovable } from "@/integrations/lovable";
import { settingsQuery } from "@/lib/settings";

export function AuthCard({ title = "Connexion", subtitle }: { title?: string; subtitle?: string }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // The admin shows or hides Google sign-in from the console.
  const googleEnabled = useQuery(settingsQuery).data?.google_auth_enabled === true;

  async function google() {
    setBusy(true);
    // /auth is public: it sends the user on to the page they wanted once the session exists.
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/auth` });
    if (result.redirected) return;
    setBusy(false);
    if (result.error) toast.error("Connexion avec Google impossible. Réessayez.");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "up") {
        const ref = window.localStorage.getItem(REF_STORAGE_KEY);
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/auth", ...(ref ? { data: { ref } } : {}) },
        });
        if (error) throw error;
        if (!data.session) toast.success("Vérifiez votre e-mail pour confirmer votre compte.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Connexion réussie");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur de connexion");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5">
      <h2 className="text-base font-extrabold text-foreground">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
      <form onSubmit={submit} className="mt-4 space-y-2.5">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" aria-label="E-mail" className="h-10 w-full rounded-xl border border-border bg-surface-elevated px-3 text-sm text-foreground" />
        <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe" aria-label="Mot de passe" className="h-10 w-full rounded-xl border border-border bg-surface-elevated px-3 text-sm text-foreground" />
        <Button variant="ghost" type="submit" disabled={busy} className="h-10 w-full rounded-full bg-primary text-sm font-extrabold text-primary-foreground disabled:opacity-50">
          {mode === "in" ? "Se connecter" : "Créer mon compte"}
        </Button>
      </form>
      {googleEnabled && (
        <>
          <div className="my-3 flex items-center gap-3 text-[11px] text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
          <Button variant="ghost" type="button" disabled={busy} onClick={() => void google()}
            style={{ backgroundColor: "#131314", borderColor: "#8E918F", color: "#E3E3E3" }}
            className="h-10 w-full gap-2.5 rounded-full border px-3 text-sm font-medium hover:opacity-90 disabled:opacity-50">
            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" className="h-[18px] w-[18px] shrink-0"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Continuer avec Google
          </Button>
        </>
      )}
      <Button variant="ghost" type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-3 w-full text-xs font-bold text-primary">
        {mode === "in" ? "Pas de compte ? Inscrivez-vous" : "Déjà inscrit ? Connectez-vous"}
      </Button>
    </div>
  );
}
