import { decryptSecret, encryptSecret, keyTail } from './secret-box';
import type { ApiSource } from './refresh-strategy';

const ENV_NAMES: Record<ApiSource, string[]> = { apishort: ['APISHORT_KEY', 'APISHORT_API_KEY'], dramaapi: ['DRAMAAPI_KEY', 'DRAMA_API_KEY'] };
function master(): string {
  const value = process.env['API_KEYS_ENCRYPTION_KEY'];
  if (!value) throw new Error('Chiffrement des clés non configuré');
  return value;
}
function envKey(source: ApiSource): string | undefined {
  for (const name of ENV_NAMES[source]) { const value = process.env[name]?.trim(); if (value) return value; }
  return undefined;
}

/** Provider key for server calls only: the one the admin saved, else a project secret. Never return it to a browser or log it. */
export async function readApiKey(source: ApiSource): Promise<string | undefined> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data } = await supabaseAdmin.from('api_keys').select('ciphertext').eq('api_source', source).maybeSingle();
  if (!data) return envKey(source);
  return decryptSecret(data.ciphertext, master());
}

export interface ApiKeyInfo { saved: boolean; last4: string; fallback: boolean }
export async function apiKeyInfo(source: ApiSource): Promise<ApiKeyInfo> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data } = await supabaseAdmin.from('api_keys').select('last4').eq('api_source', source).maybeSingle();
  return { saved: !!data, last4: data?.last4 ?? '', fallback: !data && !!envKey(source) };
}

export async function writeApiKey(source: ApiSource, key: string, userId: string): Promise<void> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { error } = await supabaseAdmin.from('api_keys').upsert({
    api_source: source, ciphertext: await encryptSecret(key, master()), last4: keyTail(key), updated_by: userId, updated_at: new Date().toISOString(),
  });
  if (error) throw new Error('La clé n’a pas pu être enregistrée');
}

export async function removeApiKey(source: ApiSource): Promise<void> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { error } = await supabaseAdmin.from('api_keys').delete().eq('api_source', source);
  if (error) throw new Error('La clé n’a pas pu être supprimée');
}
