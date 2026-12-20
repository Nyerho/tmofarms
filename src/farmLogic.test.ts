import { describe, expect, it } from 'vitest';
import { addStockToInventory, applyExpenseToInventory, applyMortalityToBatch, applyUsageToInventory, calculateExpenseTotal, reconcileExpenseInventory, remainingBirds } from './farmLogic';
import type { Batch, Expense, InventoryItem } from './data';

const inventory: InventoryItem[] = [{ id: 'feed', productName: 'Starter Feed', category: 'Feed', currentStock: 20, unit: 'bags', lowStockLevel: 5, lastUpdated: '2026-12-10' }];
const expense: Expense = { id: 'expense', productName: 'Starter Feed', category: 'Feed', quantity: 3, unit: 'bags', price: 18500, total: 55500, supplier: 'Feed Co.', date: '2026-12-11', batchId: 'batch-1', createdBy: 'Admin' };
const batch: Batch = { id: 'batch-1', batchName: 'Batch 1', type: 'Broiler', totalChicks: 100, startDate: '2026-12-01', status: 'Active', notes: '' };

describe('farm stock rules', () => {
  it('adds stock while retaining a user-entered historical addition date', () => {
    expect(addStockToInventory(inventory[0], 5, '2026-10-02')).toMatchObject({ currentStock: 25, lastUpdated: '2026-10-02' });
  });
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
  it('does not create inventory stock for a Labour expense', () => {
    expect(applyExpenseToInventory([], { ...expense, productName: 'Worker wages', category: 'Labour', unit: 'pcs' })).toEqual([]);
  });
  it('does not create inventory stock for farm space rent', () => {
    expect(applyExpenseToInventory([], { ...expense, productName: 'Farm rent', category: 'Farm Space Rent', unit: 'pcs' })).toEqual([]);
  });
  it('reconciles stock when an expense quantity or product is edited', () => {
    const updated = reconcileExpenseInventory(inventory, expense, { ...expense, productName: 'Vitamin Mix', quantity: 5, unit: 'kg' });
    expect(updated.find((item) => item.id === 'feed')?.currentStock).toBe(17);
    expect(updated.find((item) => item.productName === 'Vitamin Mix')).toMatchObject({ currentStock: 5, unit: 'kg' });
  });
  it('removes stock contribution when a stocked expense is changed to rent', () => {
    const updated = reconcileExpenseInventory(inventory, expense, { ...expense, productName: 'Farm rent', category: 'Farm Space Rent', quantity: 1, unit: 'pcs' });
    expect(updated).toEqual([{ ...inventory[0], currentStock: 17, lastUpdated: expense.date }]);
  });
  it('deducts usage and refuses to let stock go below zero', () => {
    expect(applyUsageToInventory(inventory, 'feed', 7, '2026-12-11')[0].currentStock).toBe(13);
    expect(() => applyUsageToInventory(inventory, 'feed', 21, '2026-12-11')).toThrow('Only 20 bags available in stock.');
    expect(() => applyUsageToInventory(inventory, 'feed', 0, '2026-12-11')).toThrow('greater than zero');
  });
  it('treats all birds as alive for older batches without a mortality counter', () => {
    expect(remainingBirds(batch)).toBe(100);
  });
  it('updates the mortality counter and remaining bird count', () => {
    const updated = applyMortalityToBatch(batch, 4);
    expect(updated.deadChicks).toBe(4);
    expect(remainingBirds(updated)).toBe(96);
  });
  it('subtracts both deaths and sold birds when counting remaining birds', () => {
    expect(remainingBirds({ ...batch, deadChicks: 4, soldChicks: 12 })).toBe(84);
  });
  it('treats older batches without a sales counter as having no sold birds', () => {
    expect(remainingBirds({ ...batch, deadChicks: 4 })).toBe(96);
  });
  it('rejects fractional, zero, negative, or excessive mortality entries', () => {
    expect(() => applyMortalityToBatch(batch, 1.5)).toThrow('whole number');
    expect(() => applyMortalityToBatch(batch, 0)).toThrow('whole number');
    expect(() => applyMortalityToBatch(batch, 101)).toThrow('Only 100 birds remain');
  });
});
