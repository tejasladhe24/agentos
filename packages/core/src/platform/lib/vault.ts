import { CONNECTION_ALG } from './constants';
import type { Collection, ConnectionRecord } from './types';

/** Raised when AGENT_OS_PLATFORM_SECRETS_KEY is missing or malformed. */
export class VaultUnavailableError extends Error {
  constructor() {
    super(
      'platform secrets key is not configured (AGENT_OS_PLATFORM_SECRETS_KEY)',
    );
    this.name = 'VaultUnavailableError';
  }
}

const IV_BYTES = 12;
const KEY_BYTES = 32;

/**
 * Parse the platform master key: 32 raw bytes as base64 or 64 hex characters.
 * Returns null when the value is absent or malformed.
 */
export function parsePlatformSecretsKey(
  raw: string | undefined,
): Uint8Array | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const out = new Uint8Array(KEY_BYTES);
    for (let i = 0; i < KEY_BYTES; i++) {
      out[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  try {
    const decoded = Uint8Array.from(atob(trimmed), (c) => c.charCodeAt(0));
    if (decoded.byteLength === KEY_BYTES) return decoded;
  } catch {
    // fall through
  }
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function importKey(
  key: Uint8Array,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, [
    usage,
  ]);
}

export async function encryptConnectionString(
  plaintext: string,
  key: Uint8Array,
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cryptoKey = await importKey(key, 'encrypt');
  const buf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    new TextEncoder().encode(plaintext),
  );
  return { ciphertext: toBase64(new Uint8Array(buf)), iv: toBase64(iv) };
}

export async function decryptConnectionString(
  payload: { ciphertext: string; iv: string },
  key: Uint8Array,
): Promise<string> {
  const cryptoKey = await importKey(key, 'decrypt');
  const buf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(payload.iv) },
    cryptoKey,
    fromBase64(payload.ciphertext),
  );
  return new TextDecoder().decode(buf);
}

/**
 * Encrypted store for BYO database connection strings. The API only ever
 * handles opaque `connectionRef` ids. `resolve` is for the runtime
 * (ticket 187/188) and is never exposed over HTTP.
 */
export type ConnectionVault = {
  store(input: {
    projectId: string;
    connectionString: string;
  }): Promise<string>;
  resolve(connectionRef: string): Promise<string | undefined>;
  remove(connectionRef: string): Promise<void>;
};

export function createConnectionVault(opts: {
  key: Uint8Array | null;
  collection: Collection<ConnectionRecord>;
}): ConnectionVault {
  const requireKey = (): Uint8Array => {
    if (!opts.key) throw new VaultUnavailableError();
    return opts.key;
  };

  return {
    async store({ projectId, connectionString }) {
      const key = requireKey();
      const enc = await encryptConnectionString(connectionString, key);
      const id = `conn_${crypto.randomUUID()}`;
      await opts.collection.insert({
        id,
        projectId,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        alg: CONNECTION_ALG,
        createdAt: new Date().toISOString(),
      });
      return id;
    },

    async resolve(connectionRef) {
      const key = requireKey();
      const record = await opts.collection.get(connectionRef);
      if (!record) return undefined;
      return decryptConnectionString(record, key);
    },

    async remove(connectionRef) {
      await opts.collection.remove(connectionRef);
    },
  };
}
