import { describe, expect, it } from 'vitest';
import { emptySnapshot } from './data';

describe('new farm data', () => {
  it('starts with no sample expenses, inventory, batches, or usage', () => {
    expect(emptySnapshot()).toEqual({
      expenses: [],
      inventory: [],
      batches: [],
      usage: [],
    });
  });
});
