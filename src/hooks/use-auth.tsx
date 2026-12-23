import { linkVisitor, recordVisit } from "@/lib/visit-tracking";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const REF_STORAGE_KEY = "afrodrama_pending_ref";

export interface Profile {
  id: string;
  display_name: string | null;
  coins: number;
  referral_code: string;
  vip_afro_until: string | null;
  vip_general_until: string | null;
}

interface AuthValue {
  user: User | null;
  ready: boolean;
  profile: Profile | null;
  refreshProfile: () => void;
}

const AuthContext = createContext<AuthValue>({ user: null, ready: false, profile: null, refreshProfile: () => {} });

async function applyPendingReferral() {
  const code = window.localStorage.getItem(REF_STORAGE_KEY);
  if (!code) return;
  const { error } = await supabase.rpc("apply_referral", { _code: code });
  if (!error) window.localStorage.removeItem(REF_STORAGE_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    // Capture ?ref=CODE from a shared link.
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && /^[A-Za-z0-9]{4,16}$/.test(ref)) window.localStorage.setItem(REF_STORAGE_KEY, ref);

    const visit = recordVisit();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      if (data.user) void visit.then(linkVisitor);
      setReady(true);
      if (data.user) applyPendingReferral().then(() => qc.invalidateQueries({ queryKey: ["profile"] }));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setUser(session?.user ?? null);
      void router.invalidate();
      if (event !== "SIGNED_OUT") void qc.invalidateQueries();
      if (event === "SIGNED_IN") {
        void visit.then(linkVisitor);
        window.setTimeout(() => { void applyPendingReferral().finally(() => qc.invalidateQueries({ queryKey: ["profile"] })); }, 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [qc, router]);

  const profileQuery = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, coins, referral_code, vip_afro_until, vip_general_until")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });

  return (
    <AuthContext.Provider
      value={{
        user,
        ready,
        profile: user ? (profileQuery.data ?? null) : null,
        refreshProfile: () => void qc.invalidateQueries({ queryKey: ["profile"] }),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function isActiveUntil(until: string | null | undefined, now = Date.now()): boolean {
  return !!until && new Date(until).getTime() > now;
}
