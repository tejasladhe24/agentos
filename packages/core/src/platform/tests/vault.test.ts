import { describe, expect, test } from 'bun:test';

import {
  createMemoryCollection,
  createMemoryConnectionVault,
  parsePlatformSecretsKey,
  VaultUnavailableError,
  createConnectionVault,
} from '../index';

const KEY = crypto.getRandomValues(new Uint8Array(32));
const PLAIN = 'postgres://app:hunter2@db.example.com:5432/app';

describe('platform secrets key', () => {
  test('parses base64 32 bytes', () => {
    const b64 = btoa(String.fromCharCode(...KEY));
    expect(parsePlatformSecretsKey(b64)).toEqual(KEY);
  });

  test('parses 64 hex characters', () => {
    const hex = Array.from(KEY, (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    expect(parsePlatformSecretsKey(hex)).toEqual(KEY);
  });

  test('returns null for missing or malformed keys', () => {
    expect(parsePlatformSecretsKey(undefined)).toBeNull();
    expect(parsePlatformSecretsKey('short')).toBeNull();
  });
});

describe('connection vault (encrypted BYO database strings)', () => {
  test('round-trips a connection string', async () => {
    const vault = createMemoryConnectionVault(KEY);
    const ref = await vault.store({ projectId: 'p1', connectionString: PLAIN });
    expect(ref.startsWith('conn_')).toBe(true);
    expect(await vault.resolve(ref)).toBe(PLAIN);
  });

  test('stores ciphertext only (plaintext never persisted)', async () => {
    const collection = createMemoryCollection<{
      id: string;
      projectId: string;
      ciphertext: string;
      iv: string;
      alg: 'AES-256-GCM';
      createdAt: string;
    }>();
    const vault = createConnectionVault({ key: KEY, collection });
    const ref = await vault.store({ projectId: 'p1', connectionString: PLAIN });
    const row = await collection.get(ref);
    expect(row).toBeDefined();
    expect(JSON.stringify(row)).not.toContain('hunter2');
    expect(JSON.stringify(row)).not.toContain('db.example.com');
  });

  test('fails closed when no key is configured', async () => {
    const vault = createConnectionVault({
      key: null,
      collection: createMemoryCollection(),
    });
    await expect(
      vault.store({ projectId: 'p1', connectionString: PLAIN }),
    ).rejects.toBeInstanceOf(VaultUnavailableError);
  });

  test('remove deletes the record', async () => {
    const vault = createMemoryConnectionVault(KEY);
    const ref = await vault.store({ projectId: 'p1', connectionString: PLAIN });
    await vault.remove(ref);
    expect(await vault.resolve(ref)).toBeUndefined();
  });
});
