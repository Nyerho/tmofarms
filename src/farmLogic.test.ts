import { describe, expect, it } from 'vitest';
import { applyExpenseToInventory, applyUsageToInventory, calculateExpenseTotal } from './farmLogic';
import type { Expense, InventoryItem } from './data';

const inventory: InventoryItem[] = [{ id: 'feed', productName: 'Starter Feed', category: 'Feed', currentStock: 20, unit: 'bags', lowStockLevel: 5, lastUpdated: '2026-12-10' }];
const expense: Expense = { id: 'expense', productName: 'Starter Feed', category: 'Feed', quantity: 3, unit: 'bags', price: 18500, total: 55500, supplier: 'Feed Co.', date: '2026-12-11', batchId: 'batch-1', createdBy: 'Admin' };

describe('farm stock rules', () => {
  it('calculates total as quantity multiplied by unit price', () => {
    expect(calculateExpenseTotal(3, 18500)).toBe(55500);
  });
  it('automatically increases an existing inventory item when an expense is added', () => {
    const updated = applyExpenseToInventory(inventory, expense);
    expect(updated).toHaveLength(1);
    expect(updated[0].currentStock).toBe(23);
    expect(updated[0].lastUpdated).toBe('2026-12-11');
  });
  it('creates inventory stock for a product not already in the inventory', () => {
    const updated = applyExpenseToInventory([], { ...expense, productName: 'Vitamin Mix', quantity: 4, unit: 'pcs', category: 'Drugs/Vaccines' });
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ productName: 'Vitamin Mix', currentStock: 4, unit: 'pcs', category: 'Drugs/Vaccines' });
  });
  it('deducts usage and refuses to let stock go below zero', () => {
    expect(applyUsageToInventory(inventory, 'feed', 7, '2026-12-11')[0].currentStock).toBe(13);
    expect(() => applyUsageToInventory(inventory, 'feed', 21, '2026-12-11')).toThrow('Only 20 bags available in stock.');
    expect(() => applyUsageToInventory(inventory, 'feed', 0, '2026-12-11')).toThrow('greater than zero');
  });
});
