// AES-256-GCM envelope for provider keys kept in the database. The master secret never leaves the server.
const encoder = new TextEncoder();
const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

async function aesKey(master: string): Promise<CryptoKey> {
  if (master.length < 32) throw new Error('Secret de chiffrement absent');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(master));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Returns "v1.<iv>.<ciphertext>"; a new random IV is used for every call. */
export async function encryptSecret(plain: string, master: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(master), encoder.encode(plain));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(envelope: string, master: string): Promise<string> {
  const [version, iv, cipher] = envelope.split('.');
  if (version !== 'v1' || !iv || !cipher) throw new Error('Clé enregistrée illisible');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await aesKey(master), fromBase64(cipher));
  return new TextDecoder().decode(plain);
}

/** What the console may show of a saved key: its last four characters only. */
export function keyTail(key: string): string {
  return key.length >= 12 ? key.slice(-4) : '';
}
