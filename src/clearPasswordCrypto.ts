export const CLEAR_PASSWORD_ITERATIONS = 310_000;

export type ClearPasswordRecord = {
  salt: string;
  hash: string;
  iterations: number;
};

const requireCrypto = () => {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw new Error('Secure password storage is unavailable in this browser. Use a modern browser over HTTPS.');
  }
  return globalThis.crypto;
};

const deriveHash = async (password: string, saltHex: string) => {
  const cryptoApi = requireCrypto();
  if (!/^[0-9a-f]{32}$/i.test(saltHex)) throw new Error('Saved clear password settings are invalid. Contact an Admin.');
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
  const key = await cryptoApi.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const result = await cryptoApi.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: CLEAR_PASSWORD_ITERATIONS, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(result)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

export const createClearPasswordRecord = async (password: string): Promise<ClearPasswordRecord> => {
  if (password.length < 8) throw new Error('Choose a clear password with at least 8 characters.');
  const salt = requireCrypto().getRandomValues(new Uint8Array(16));
  const saltHex = [...salt].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return { salt: saltHex, hash: await deriveHash(password, saltHex), iterations: CLEAR_PASSWORD_ITERATIONS };
};

export const verifyClearPasswordRecord = async (password: string, record: Pick<ClearPasswordRecord, 'salt' | 'hash' | 'iterations'>) => {
  if (record.iterations !== CLEAR_PASSWORD_ITERATIONS || !/^[0-9a-f]{64}$/i.test(record.hash)) {
    throw new Error('Saved clear password settings are invalid. Contact an Admin.');
  }
  const candidate = await deriveHash(password, record.salt);
  if (candidate.length !== record.hash.length) return false;
  let difference = 0;
  for (let index = 0; index < record.hash.length; index += 1) difference |= candidate.charCodeAt(index) ^ record.hash.charCodeAt(index);
  return difference === 0;
};
