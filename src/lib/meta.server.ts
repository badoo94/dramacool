import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type MetaSettingsRow = { ad_account_name: string; pixel_id: string; access_token: string; event_name: string; test_mode: boolean; test_code: string };

export async function loadSettings(): Promise<MetaSettingsRow | null> {
  const { data, error } = await supabaseAdmin.from("meta_settings").select("ad_account_name,pixel_id,access_token,event_name,test_mode,test_code").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}
export async function saveSettings(row: MetaSettingsRow) {
  const { error } = await supabaseAdmin.from("meta_settings").upsert({ id: 1, ...row, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
async function sha256(value: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function hashField(value: string | undefined, kind: "text" | "phone" = "text") {
  if (!value) return undefined;
  let v = value.trim().toLowerCase();
  if (kind === "phone") v = v.replace(/\D/g, "");
  return v ? [await sha256(v)] : undefined;
}
export async function sendConversionEvent(s: MetaSettingsRow, event: Record<string, unknown>) {
  const payload: Record<string, unknown> = { data: [event] };
  if (s.test_mode && s.test_code) payload["test_event_code"] = s.test_code;
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(s.pixel_id)}/events?access_token=${encodeURIComponent(s.access_token)}`;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const body = await res.text();
  if (!res.ok) console.error(`Meta CAPI failed [${res.status}]: ${body}`);
  return { ok: res.ok, status: res.status };
}
