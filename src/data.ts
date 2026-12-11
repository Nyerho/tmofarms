export type ExpenseCategory = 'Feed' | 'Drugs/Vaccines' | 'Day-Old Chicks' | 'Equipment' | 'Labour' | 'Others';
export type Unit = 'bags' | 'pcs' | 'litres' | 'crates';
export type BatchType = 'Broiler' | 'Layer';
export type BatchStatus = 'Active' | 'Sold' | 'Closed';

export interface Expense {
  id: string;
  productName: string;
  category: ExpenseCategory;
  quantity: number;
  unit: Unit;
  price: number;
  total: number;
  supplier: string;
  date: string;
  batchId: string;
  receiptImageUrl?: string;
  ocrText?: string;
  createdBy: string;
  note?: string;
}
export interface InventoryItem {
  id: string;
  productName: string;
  category: ExpenseCategory;
  currentStock: number;
  unit: Unit;
  lowStockLevel: number;
  lastUpdated: string;
}
export interface Batch {
  id: string;
  batchName: string;
  type: BatchType;
  totalChicks: number;
  startDate: string;
  status: BatchStatus;
  notes: string;
}
export interface Usage {
  id: string;
  productName: string;
  inventoryId: string;
  quantityUsed: number;
  date: string;
  batchId: string;
  note: string;
}
export interface FarmSnapshot {
  expenses: Expense[];
  inventory: InventoryItem[];
  batches: Batch[];
  usage: Usage[];
}
export type FarmUser = { email: string; name: string; role: 'Admin' | 'Worker'; uid?: string };
export const CATEGORIES: ExpenseCategory[] = ['Feed', 'Drugs/Vaccines', 'Day-Old Chicks', 'Equipment', 'Labour', 'Others'];
export const UNITS: Unit[] = ['bags', 'pcs', 'litres', 'crates'];
export const STORE_KEY = 'tmo-farms-v1';
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0, 10); };
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const money = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value || 0);
export const shortDate = (value: string) => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : '—';
export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));

export const demoSnapshot = (): FarmSnapshot => {
  const batches: Batch[] = [
    { id: 'batch-1', batchName: 'Batch 1', type: 'Broiler', totalChicks: 500, startDate: daysAgo(24), status: 'Active', notes: 'Starter flock · North house' },
    { id: 'batch-2', batchName: 'Batch 2', type: 'Layer', totalChicks: 300, startDate: daysAgo(55), status: 'Active', notes: 'Layer flock · East house' },
    { id: 'batch-3', batchName: 'Batch 3', type: 'Broiler', totalChicks: 400, startDate: daysAgo(89), status: 'Sold', notes: 'Completed cycle' },
  ];
  const expenses: Expense[] = [
    { id: 'exp-1', productName: 'Starter Feed', category: 'Feed', quantity: 20, unit: 'bags', price: 18500, total: 370000, supplier: 'Greenfield Feeds', date: daysAgo(0), batchId: 'batch-1', createdBy: 'Adam', note: 'Weekly feed delivery' },
    { id: 'exp-2', productName: 'Vitamin Mix', category: 'Drugs/Vaccines', quantity: 4, unit: 'pcs', price: 6500, total: 26000, supplier: 'FarmCare Vet', date: daysAgo(1), batchId: 'batch-2', createdBy: 'Adam' },
    { id: 'exp-3', productName: 'Day-old Chicks', category: 'Day-Old Chicks', quantity: 500, unit: 'pcs', price: 1100, total: 550000, supplier: 'Sunrise Hatchery', date: daysAgo(2), batchId: 'batch-1', createdBy: 'Adam', note: 'Initial placement' },
    { id: 'exp-4', productName: 'Grower Feed', category: 'Feed', quantity: 12, unit: 'bags', price: 20500, total: 246000, supplier: 'Greenfield Feeds', date: daysAgo(3), batchId: 'batch-2', createdBy: 'Grace' },
    { id: 'exp-5', productName: 'Drinkers', category: 'Equipment', quantity: 6, unit: 'pcs', price: 9500, total: 57000, supplier: 'Agro Supply Co.', date: daysAgo(4), batchId: 'batch-1', createdBy: 'Adam' },
    { id: 'exp-6', productName: 'Farm Labour', category: 'Labour', quantity: 3, unit: 'pcs', price: 12000, total: 36000, supplier: 'Farm team', date: daysAgo(6), batchId: 'batch-1', createdBy: 'Grace' },
    { id: 'exp-7', productName: 'Vaccines', category: 'Drugs/Vaccines', quantity: 2, unit: 'pcs', price: 18000, total: 36000, supplier: 'FarmCare Vet', date: daysAgo(8), batchId: 'batch-3', createdBy: 'Adam' },
  ];
  const inventory: InventoryItem[] = [
    { id: 'item-1', productName: 'Starter Feed', category: 'Feed', currentStock: 20, unit: 'bags', lowStockLevel: 5, lastUpdated: todayISO() },
    { id: 'item-2', productName: 'Grower Feed', category: 'Feed', currentStock: 12, unit: 'bags', lowStockLevel: 5, lastUpdated: daysAgo(3) },
    { id: 'item-3', productName: 'Vitamin Mix', category: 'Drugs/Vaccines', currentStock: 4, unit: 'pcs', lowStockLevel: 6, lastUpdated: daysAgo(1) },
    { id: 'item-4', productName: 'Drinkers', category: 'Equipment', currentStock: 18, unit: 'pcs', lowStockLevel: 4, lastUpdated: daysAgo(4) },
    { id: 'item-5', productName: 'Disinfectant', category: 'Drugs/Vaccines', currentStock: 2, unit: 'litres', lowStockLevel: 3, lastUpdated: daysAgo(7) },
  ];
  return { expenses, inventory, batches, usage: [] };
};
