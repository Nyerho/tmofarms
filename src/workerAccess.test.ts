import { describe, expect, it } from 'vitest';
import { hasWorkerAccess } from './workerAccess';

describe('worker dashboard access', () => {
  it('allows newly registered and legacy pending workers without approval', () => {
    expect(hasWorkerAccess('approved')).toBe(true);
    expect(hasWorkerAccess('pending')).toBe(true);
  });

  it('blocks disabled, missing, and non-worker statuses', () => {
    expect(hasWorkerAccess('disabled')).toBe(false);
    expect(hasWorkerAccess(undefined)).toBe(false);
    expect(hasWorkerAccess('Admin')).toBe(false);
  });
});
