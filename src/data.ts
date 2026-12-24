export type ExpenseCategory = 'Feed' | 'Drugs/Vaccines' | 'Day-Old Chicks' | 'Equipment' | 'Labour' | 'External Heat Source' | 'Farm Space Rent' | 'Others';
export type Unit = 'bags' | 'kg' | 'pcs' | 'litres' | 'crates';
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
  deadChicks?: number;
  soldChicks?: number;
  startDate: string;
  status: BatchStatus;
  notes: string;
}
export interface Sale {
  id: string;
  batchId: string;
  quantitySold: number;
  pricePerBird: number;
  total: number;
  date: string;
  buyer: string;
  note?: string;
  createdBy: string;
}
export interface LabourLog {
  id: string;
  date: string;
  workerName: string;
  task: string;
  hours: number;
  batchId: string;
  note?: string;
  createdBy: string;
}
export interface MortalityLog {
  id: string;
  date: string;
  batchId: string;
  quantity: number;
  cause: string;
  note?: string;
  createdBy: string;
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
  labour: LabourLog[];
  mortality: MortalityLog[];
  sales: Sale[];
}
export type FarmRole = 'Admin' | 'Worker';
export type WorkerStatus = 'pending' | 'approved' | 'disabled';
export type FarmUser = { email: string; name: string; role: FarmRole; uid?: string };
export interface WorkerAccount {
  uid: string;
  email: string;
  name: string;
  status: WorkerStatus;
  createdAt: string;
}
export const CATEGORIES: ExpenseCategory[] = ['Feed', 'Drugs/Vaccines', 'Day-Old Chicks', 'Equipment', 'Labour', 'External Heat Source', 'Farm Space Rent', 'Others'];
export const UNITS: Unit[] = ['bags', 'kg', 'pcs', 'litres', 'crates'];
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString().slice(0, 10); };
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const money = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(value || 0);
export const shortDate = (value: string) => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : '—';
export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
export const emptySnapshot = (): FarmSnapshot => ({ expenses: [], inventory: [], batches: [], usage: [], labour: [], mortality: [], sales: [] });
