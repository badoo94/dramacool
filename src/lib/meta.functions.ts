import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashField, loadSettings, saveSettings, sendConversionEvent } from "./meta.server";

async function assertAdmin(supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }> }, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Accès réservé aux administrateurs");
}

export const getMetaSettings = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAdmin(context.supabase, context.userId);
  const s = await loadSettings();
  return { adAccountName: s?.ad_account_name ?? "", pixelId: s?.pixel_id ?? "", hasAccessToken: Boolean(s?.access_token), eventName: s?.event_name ?? "Purchase", testMode: s?.test_mode ?? false, testCode: s?.test_code ?? "" };
});

export const saveMetaSettings = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    adAccountName: z.string().max(200),
    pixelId: z.string().regex(/^\d{5,20}$/, "Le code Pixel ne contient que des chiffres"),
    accessToken: z.string().max(1000),
    eventName: z.string().min(1).max(60),
    testMode: z.boolean(),
    testCode: z.string().max(100),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const existing = await loadSettings();
    await saveSettings({ ad_account_name: data.adAccountName, pixel_id: data.pixelId, access_token: data.accessToken.trim() || existing?.access_token || "", event_name: data.eventName, test_mode: data.testMode, test_code: data.testCode });
    return { ok: true };
  });

export const getPublicPixel = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const s = await loadSettings();
  return { pixelId: s?.pixel_id ?? "", eventName: s?.event_name ?? "Purchase" };
});

export const trackSuccessConversion = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eventId: z.string().min(8).max(100),
    sourceUrl: z.string().url().max(2000),
    value: z.number().min(0).optional().default(0),
    currency: z.string().length(3).optional().default("XOF"),
    planId: z.string().max(60).optional(),
    fbp: z.string().max(200).optional(),
    fbc: z.string().max(200).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const s = await loadSettings();
    if (!s?.pixel_id || !s.access_token) return { sent: false, reason: "not_configured" };
    const claims = context.claims as { email?: string } | undefined;
    const userData: Record<string, unknown> = {
      client_ip_address: getRequestIP({ xForwardedFor: true }),
      client_user_agent: getRequestHeader("user-agent"),
      external_id: await hashField(context.userId),
    };
    if (claims?.email) userData["em"] = await hashField(claims.email);
    if (data.fbp) userData["fbp"] = data.fbp;
    if (data.fbc) userData["fbc"] = data.fbc;
    const r = await sendConversionEvent(s, {
      event_name: s.event_name, event_time: Math.floor(Date.now() / 1000), event_id: data.eventId,
      action_source: "website", event_source_url: data.sourceUrl, user_data: userData,
      custom_data: { currency: data.currency, value: data.value, content_ids: data.planId ? [data.planId] : undefined, content_type: "product" },
    });
    return { sent: r.ok, reason: r.ok ? "" : `meta_${r.status}` };
  });
