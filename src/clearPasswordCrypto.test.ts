import { describe, expect, it } from 'vitest';
import { createClearPasswordRecord, verifyClearPasswordRecord } from './clearPasswordCrypto';

describe('persistent clear-password hashing', () => {
  it('stores a salted hash rather than the original password and verifies the same password', async () => {
    const password = 'farm-reset-keep-safe';
    const record = await createClearPasswordRecord(password);
    expect(record.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(record.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(record.hash).not.toBe(password);
    await expect(verifyClearPasswordRecord(password, record)).resolves.toBe(true);
  });

  it('rejects an incorrect password and creates distinct salts for password changes', async () => {
    const first = await createClearPasswordRecord('farm-reset-keep-safe');
    const changed = await createClearPasswordRecord('new-farm-clear-password');
    await expect(verifyClearPasswordRecord('incorrect-password', first)).resolves.toBe(false);
    expect(changed.salt).not.toBe(first.salt);
    await expect(verifyClearPasswordRecord('new-farm-clear-password', changed)).resolves.toBe(true);
  });

  it('rejects passwords shorter than eight characters and malformed stored values', async () => {
    await expect(createClearPasswordRecord('short')).rejects.toThrow('at least 8 characters');
    await expect(verifyClearPasswordRecord('anything', { salt: 'invalid', hash: 'invalid', iterations: 310_000 })).rejects.toThrow('invalid');
  });
});
