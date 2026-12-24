import { describe, expect, it } from 'vitest';
import { hasApprovedWorkerAccess } from './workerAccess';

describe('worker approval access gate', () => {
  it('grants farm read access only when the Admin-approved status is present', () => {
    expect(hasApprovedWorkerAccess('approved')).toBe(true);
    expect(hasApprovedWorkerAccess('pending')).toBe(false);
    expect(hasApprovedWorkerAccess('disabled')).toBe(false);
    expect(hasApprovedWorkerAccess(undefined)).toBe(false);
    expect(hasApprovedWorkerAccess('Admin')).toBe(false);
  });
});
