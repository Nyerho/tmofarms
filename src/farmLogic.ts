import type { Batch, Expense, InventoryItem } from './data';

export const calculateExpenseTotal = (quantity: number, pricePerUnit: number) => Number(quantity) * Number(pricePerUnit);
export const inventoryIdFor = (name: string) => `item-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'new'}`;

export const addStockToInventory = (item: InventoryItem, quantity: number, date: string): InventoryItem => ({
  ...item,
  currentStock: item.currentStock + quantity,
  lastUpdated: date,
});

export function applyExpenseToInventory(items: InventoryItem[], expense: Expense): InventoryItem[] {
  if (expense.category === 'Labour' || expense.category === 'Farm Space Rent') return items;
  const found = items.find((item) => item.productName.trim().toLowerCase() === expense.productName.trim().toLowerCase());
  if (found) return items.map((item) => item.id === found.id ? { ...item, category: expense.category, unit: expense.unit, currentStock: item.currentStock + expense.quantity, lastUpdated: expense.date } : item);
  return [{ id: inventoryIdFor(expense.productName), productName: expense.productName, category: expense.category, currentStock: expense.quantity, unit: expense.unit, lowStockLevel: Math.max(1, Math.ceil(expense.quantity * 0.2)), lastUpdated: expense.date }, ...items];
}

export function reconcileExpenseInventory(items: InventoryItem[], previous: Expense, updated: Expense): InventoryItem[] {
  let result = items;
  if (previous.category !== 'Labour' && previous.category !== 'Farm Space Rent') {
    const oldItem = result.find((item) => item.productName.trim().toLowerCase() === previous.productName.trim().toLowerCase());
    if (oldItem) result = result.map((item) => item.id === oldItem.id
      ? { ...item, currentStock: Math.max(0, item.currentStock - previous.quantity), lastUpdated: updated.date }
      : item);
  }
  return applyExpenseToInventory(result, updated);
}

export function applyUsageToInventory(items: InventoryItem[], inventoryId: string, quantity: number, date: string): InventoryItem[] {
  const item = items.find((row) => row.id === inventoryId);
  if (!item) throw new Error('This inventory item no longer exists.');
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Usage quantity must be greater than zero.');
  if (quantity > item.currentStock) throw new Error(`Only ${item.currentStock} ${item.unit} available in stock.`);
  return items.map((row) => row.id === inventoryId ? { ...row, currentStock: row.currentStock - quantity, lastUpdated: date } : row);
}

export function remainingBirds(batch: Pick<Batch, 'totalChicks' | 'deadChicks' | 'soldChicks'>): number {
  const placed = Math.max(0, Number(batch.totalChicks) || 0);
  const lost = Math.max(0, Number(batch.deadChicks) || 0);
  const sold = Math.max(0, Number(batch.soldChicks) || 0);
  return Math.max(0, placed - lost - sold);
}

export function applyMortalityToBatch(batch: Batch, quantity: number): Batch {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Mortality quantity must be a whole number greater than zero.');
  const available = remainingBirds(batch);
  if (quantity > available) throw new Error(`Only ${available} birds remain in this batch.`);
  return { ...batch, deadChicks: (Number(batch.deadChicks) || 0) + quantity };
}
