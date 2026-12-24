import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, Camera, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Cloud, Download, Egg, FileSpreadsheet, FileText,
  Filter, FolderOpen, KeyRound, LayoutDashboard, Leaf, LogOut, Menu, MoreHorizontal, Package, Pencil, Plus, RefreshCw, Search, Settings,
  ShieldCheck, ShoppingCart, Sprout, TrendingUp, Upload, UserRound, Wallet, Wheat, X, ChartNoAxesColumn,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  CATEGORIES, UNITS, dateLabel, daysAgo, emptySnapshot, money, newId, shortDate, todayISO,
  type Batch, type BatchStatus, type BatchType, type Expense, type ExpenseCategory, type FarmSnapshot, type FarmUser, type LabourLog, type MortalityLog,
  type InventoryItem, type Sale, type Unit, type Usage, type WorkerAccount, type WorkerStatus,
} from './data';
import {
  addCloudStock, clearCloudFarmData, clearCloudFarmSection, createCloudBatch, updateCloudBatch, createCloudExpense, createCloudLabour, createCloudMortality, createCloudSale, createCloudUsage, deleteCloudExpense,
  firebaseProjectId, firebaseReady, getClearPasswordConfigured, loadCloudSnapshot, loadCloudWorkers, loginWithFirebase, logoutFirebase, registerWorkerWithFirebase, resetClearPassword, saveClearPassword, setCloudWorkerStatus, subscribeAuth, updateCloudExpense,
  type FarmDataSection,
} from './firebase';
import { applyExpenseToInventory, applyUsageToInventory, calculateExpenseTotal, inventoryIdFor, remainingBirds, addStockToInventory, reconcileExpenseInventory } from './farmLogic';
import FarmLogsPage from './FarmLogsPage';
import './styles.css';

type Page = 'Dashboard' | 'Expenses' | 'Inventory' | 'Batches' | 'Sales' | 'Farm Logs' | 'Reports' | 'Users' | 'Settings';
type ModalName = 'expense' | 'usage' | 'batch' | 'editBatch' | 'stock' | 'sale' | 'edit' | 'delete' | null;
const NAV: { name: Page; icon: typeof LayoutDashboard }[] = [
  { name: 'Dashboard', icon: LayoutDashboard }, { name: 'Expenses', icon: ClipboardList },
  { name: 'Inventory', icon: Package }, { name: 'Batches', icon: Egg },
  { name: 'Farm Logs', icon: Activity }, { name: 'Sales', icon: Wallet },
  { name: 'Reports', icon: ChartNoAxesColumn }, { name: 'Users', icon: UserRound }, { name: 'Settings', icon: Settings },
];
const COLORS = ['#22c55e', '#facc15', '#77aa8a', '#f59e0b', '#6d8b7f', '#b5c9bd'];
const CATEGORY_SWATCH: Record<string, string> = { Feed: '#22c55e', 'Drugs/Vaccines': '#facc15', 'Day-Old Chicks': '#70a88a', Equipment: '#89a2ae', Labour: '#d19a67', 'External Heat Source': '#d98753', 'Farm Space Rent': '#8b79a8', Others: '#9d9bb1' };
const norm = (s: string) => s.trim().toLowerCase();
const safeSum = (list: Expense[]) => list.reduce((sum, row) => sum + Number(row.total || 0), 0);
const isSameMonth = (date: string) => date?.slice(0, 7) === todayISO().slice(0, 7);
const todayExpenses = (expenses: Expense[]) => expenses.filter((x) => x.date === todayISO());
const sevenDayChart = (expenses: Expense[]) => Array.from({ length: 7 }, (_, i) => {
  const date = daysAgo(6 - i);
  return { day: dateLabel(date), amount: expenses.filter((row) => row.date === date).reduce((total, row) => total + row.total, 0) };
});
const categorySummary = (expenses: Expense[]) => CATEGORIES.map((category) => ({ category, amount: expenses.filter((item) => item.category === category).reduce((sum, item) => sum + item.total, 0) })).filter((row) => row.amount > 0);

function App() {
  const [data, setData] = useState<FarmSnapshot>(() => emptySnapshot());
  const [page, setPage] = useState<Page>('Dashboard');
  const [user, setUser] = useState<FarmUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [workerRegistration, setWorkerRegistration] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [workerAccounts, setWorkerAccounts] = useState<WorkerAccount[]>([]);
  const [workersError, setWorkersError] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [modal, setModal] = useState<ModalName>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [batchFilter, setBatchFilter] = useState('All batches');
  const [startFilter, setStartFilter] = useState('');
  const [endFilter, setEndFilter] = useState('');
  const [reportPeriod, setReportPeriod] = useState('Monthly');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState('');
  const [clearTarget, setClearTarget] = useState<FarmDataSection | 'all' | null>(null);
  const [clearPasswordInput, setClearPasswordInput] = useState('');
  const [newClearPassword, setNewClearPassword] = useState('');
  const [confirmClearPassword, setConfirmClearPassword] = useState('');
  const [currentClearPassword, setCurrentClearPassword] = useState('');
  const [clearPasswordConfigured, setClearPasswordConfigured] = useState<boolean | null>(null);
  const [clearPasswordLoadError, setClearPasswordLoadError] = useState('');
  const [clearPasswordMode, setClearPasswordMode] = useState<'verify' | 'setup' | 'change' | 'reset' | null>(null);
  const [recordsError, setRecordsError] = useState('');
  const [recordsBusy, setRecordsBusy] = useState(false);
  const [recordsRetry, setRecordsRetry] = useState(0);
  const isAdmin = user?.role === 'Admin';
  const visibleNav = isAdmin ? NAV : NAV.filter(({ name }) => name !== 'Settings' && name !== 'Users');

  useEffect(() => {
    if (!firebaseReady) {
      setUser(null);
      setData(emptySnapshot());
      return;
    }
    return subscribeAuth((nextUser) => {
      setUser(nextUser);
      setData(emptySnapshot());
    });
  }, []);
  useEffect(() => {
    if (!firebaseReady || !user?.uid) {
      setData(emptySnapshot());
      setRecordsError('');
      setRecordsBusy(false);
      return;
    }
    let active = true;
    setRecordsBusy(true);
    setRecordsError('');
    loadCloudSnapshot().then((cloud) => {
      if (active) setData(cloud);
    }).catch((error) => {
      if (active) setRecordsError(error instanceof Error ? error.message : 'Farm records could not be loaded.');
    }).finally(() => { if (active) setRecordsBusy(false); });
    return () => { active = false; };
  }, [user?.uid, recordsRetry]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => () => { if (receiptPreview.startsWith('blob:')) URL.revokeObjectURL(receiptPreview); }, [receiptPreview]);
  useEffect(() => {
    if (!isAdmin || page !== 'Settings' || !user?.uid) return;
    let active = true;
    setClearPasswordConfigured(null);
    setClearPasswordLoadError('');
    getClearPasswordConfigured(user.uid).then((configured) => {
      if (active) setClearPasswordConfigured(configured);
    }).catch((error) => {
      if (active) setClearPasswordLoadError(error instanceof Error ? error.message : 'Could not check clear-password settings.');
    });
    return () => { active = false; };
  }, [isAdmin, page, user?.uid]);
  useEffect(() => {
    if (!isAdmin || page !== 'Users') return;
    let active = true;
    setWorkersError('');
    loadCloudWorkers().then((workers) => { if (active) setWorkerAccounts(workers); }).catch((error) => {
      if (active) setWorkersError(error instanceof Error ? error.message : 'Could not load worker accounts.');
    });
    return () => { active = false; };
  }, [isAdmin, page]);
  const totalMonth = useMemo(() => safeSum(data.expenses.filter((row) => isSameMonth(row.date))), [data.expenses]);
  const totalToday = useMemo(() => safeSum(todayExpenses(data.expenses)), [data.expenses]);
  const feedStock = useMemo(() => data.inventory.filter((item) => item.category === 'Feed').reduce((sum, item) => sum + item.currentStock, 0), [data.inventory]);
  const activeBatches = useMemo(() => data.batches.filter((batch) => batch.status === 'Active').length, [data.batches]);
  const lowStock = useMemo(() => data.inventory.filter((item) => item.currentStock <= item.lowStockLevel), [data.inventory]);
  const batchesForSelect = data.batches;
  const filteredExpenses = useMemo(() => data.expenses.filter((row) => {
    const batchId = selectedBatch || (batchFilter === 'All batches' ? '' : batchFilter);
    return (!search || `${row.productName} ${row.supplier}`.toLowerCase().includes(search.toLowerCase()))
      && (categoryFilter === 'All categories' || row.category === categoryFilter)
      && (!batchId || row.batchId === batchId)
      && (!startFilter || row.date >= startFilter)
      && (!endFilter || row.date <= endFilter);
  }).sort((a, b) => b.date.localeCompare(a.date)), [data.expenses, search, categoryFilter, batchFilter, startFilter, endFilter, selectedBatch]);
  const openModal = (next: ModalName, record?: Expense | InventoryItem) => {
    setPickedFile(null); setReceiptPreview('');
    if (next === 'expense') setForm({ productName: '', category: '', quantity: '1', unit: 'bags', price: '', total: '', supplier: '', date: todayISO(), batchId: data.batches[0]?.id ?? '', note: '', ocrText: '' });
    if (next === 'usage') setForm({ inventoryId: data.inventory[0]?.id ?? '', quantityUsed: '1', batchId: data.batches[0]?.id ?? '', date: todayISO(), note: '' });
    if (next === 'batch') setForm({ batchName: '', type: 'Broiler', totalChicks: '', startDate: todayISO(), status: 'Active', notes: '' });
    if (next === 'stock') setForm({ inventoryId: (record as InventoryItem)?.id ?? data.inventory[0]?.id ?? '', quantity: '', productName: '', category: 'Feed', unit: 'bags', lowStockLevel: '5', date: todayISO(), createNew: record ? 'false' : data.inventory.length ? 'false' : 'true' });
    if (next === 'edit' && record) {
      const expense = record as Expense;
      setForm({ id: expense.id, productName: expense.productName, category: expense.category, quantity: String(expense.quantity), unit: expense.unit, price: String(expense.price), total: String(expense.total), supplier: expense.supplier, date: expense.date, batchId: expense.batchId ?? '', note: expense.note ?? '', ocrText: expense.ocrText ?? '' });
    }
    if (next === 'delete' && record) setForm({ id: record.id });
    setModal(next);
  };
  const openBatchEdit = (batch: Batch) => {
    setForm({ id: batch.id, batchName: batch.batchName, type: batch.type, totalChicks: String(batch.totalChicks), startDate: batch.startDate, status: batch.status, notes: batch.notes ?? '' });
    setModal('editBatch');
  };
  const openSaleForm = (batchId = '') => {
    const selected = batchId || data.batches.find((batch) => batch.status === 'Active' && remainingBirds(batch) > 0)?.id || '';
    setForm({ batchId: selected, quantitySold: '1', pricePerBird: '', total: '', date: todayISO(), buyer: '', note: '' });
    setModal('sale');
  };
  const closeModal = () => { setModal(null); setPickedFile(null); setReceiptPreview(''); };
  const notify = (message: string) => setToast(message);
  const setField = (key: string, value: string) => setForm((previous) => {
    const next = { ...previous, [key]: value };
    if (key === 'quantity' || key === 'price') next.total = String((Number(next.quantity) || 0) * (Number(next.price) || 0));
    if (key === 'quantitySold' || key === 'pricePerBird') next.total = String((Number(next.quantitySold) || 0) * (Number(next.pricePerBird) || 0));
    return next;
  });
  const go = (nextPage: Page) => { setPage(nextPage); setMobileMenu(false); if (nextPage !== 'Expenses') setSelectedBatch(''); };
  const saveExpense = async (event: FormEvent) => {
    event.preventDefault();
    const quantity = Number(form.quantity); const price = Number(form.price); const total = calculateExpenseTotal(quantity, price);
    if (!form.productName.trim() || quantity <= 0 || price < 0 || !Number.isFinite(total)) { notify('Add a product name and a valid quantity and price.'); return; }
    const expense: Expense = { id: newId(), productName: form.productName.trim(), category: form.category as ExpenseCategory, quantity, unit: form.unit as Unit, price, total, supplier: form.supplier || '—', date: form.date || todayISO(), batchId: form.batchId, createdBy: user?.name ?? 'Farm team', note: form.note, ocrText: form.ocrText };
    setBusy(true);
    try {
      const saved = await createCloudExpense(expense, user?.uid, pickedFile ?? undefined);
      setData((previous) => {
        return { ...previous, expenses: [saved, ...previous.expenses], inventory: applyExpenseToInventory(previous.inventory, saved) };
      });
      closeModal(); notify(['Labour', 'Farm Space Rent'].includes(expense.category) ? 'Expense saved.' : 'Expense saved · inventory updated automatically.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save expense. Check Firebase configuration and rules.'); }
    finally { setBusy(false); }
  };
  const saveUsage = async (event: FormEvent) => {
    event.preventDefault();
    const item = data.inventory.find((candidate) => candidate.id === form.inventoryId);
    const quantity = Number(form.quantityUsed);
    if (!item || quantity <= 0) { notify('Choose a product and enter a valid quantity.'); return; }
    if (quantity > item.currentStock) { notify(`Only ${item.currentStock} ${item.unit} available. Stock cannot go below zero.`); return; }
    const usage: Usage = { id: newId(), productName: item.productName, inventoryId: item.id, quantityUsed: quantity, date: form.date || todayISO(), batchId: form.batchId, note: form.note };
    setBusy(true);
    try {
      await createCloudUsage(usage, user?.uid);
      setData((previous) => ({ ...previous, inventory: applyUsageToInventory(previous.inventory, item.id, quantity, usage.date), usage: [usage, ...previous.usage] }));
      closeModal(); notify('Usage recorded · inventory balance updated.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not record usage.'); }
    finally { setBusy(false); }
  };
  const saveBatch = async (event: FormEvent) => {
    event.preventDefault();
    const existing = form.id ? data.batches.find((item) => item.id === form.id) : undefined;
    const batch: Batch = { id: existing?.id ?? newId(), batchName: form.batchName.trim(), type: form.type as BatchType, totalChicks: Number(form.totalChicks), startDate: form.startDate, status: form.status as BatchStatus, notes: form.notes, deadChicks: existing?.deadChicks, soldChicks: existing?.soldChicks };
    if (!batch.batchName || !Number.isInteger(batch.totalChicks) || batch.totalChicks <= 0) { notify('Enter a batch name and a whole-number chick count greater than zero.'); return; }
    if (existing && batch.totalChicks < Number(existing.deadChicks || 0) + Number(existing.soldChicks || 0)) { notify('Total chicks cannot be less than chicks already lost or sold.'); return; }
    setBusy(true);
    try {
      if (existing) {
        await updateCloudBatch(batch);
        setData((previous) => ({ ...previous, batches: previous.batches.map((item) => item.id === batch.id ? batch : item) }));
        closeModal(); notify('Batch updated.');
      } else {
        await createCloudBatch(batch);
        setData((previous) => ({ ...previous, batches: [batch, ...previous.batches] }));
        closeModal(); notify('New batch created.');
      }
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save batch.'); }
    finally { setBusy(false); }
  };
  const saveSale = async (event: FormEvent) => {
    event.preventDefault();
    const batch = data.batches.find((item) => item.id === form.batchId);
    const quantitySold = Number(form.quantitySold);
    const pricePerBird = Number(form.pricePerBird);
    const total = quantitySold * pricePerBird;
    if (!batch || batch.status !== 'Active') { notify('Choose an active batch to record a sale.'); return; }
    if (!Number.isInteger(quantitySold) || quantitySold <= 0 || quantitySold > remainingBirds(batch)) { notify(`Enter a whole number from 1 to ${remainingBirds(batch)} birds.`); return; }
    if (!Number.isFinite(pricePerBird) || pricePerBird <= 0 || !Number.isFinite(total)) { notify('Enter a valid price per bird.'); return; }
    const sale: Sale = { id: newId(), batchId: batch.id, quantitySold, pricePerBird, total, date: form.date || todayISO(), buyer: form.buyer.trim() || '—', note: form.note.trim(), createdBy: user?.uid || '' };
    setBusy(true);
    try {
      const updatedBatch = await createCloudSale(sale);
      setData((current) => ({ ...current, sales: [sale, ...current.sales], batches: current.batches.map((item) => item.id === updatedBatch.id ? updatedBatch : item) }));
      closeModal(); notify(`Sale recorded · ${money(total)} income from ${batch.batchName}.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not record the sale. Check Firebase permissions.'); }
    finally { setBusy(false); }
  };
  const saveLabourLog = async (entry: Omit<LabourLog, 'id' | 'createdBy'>) => {
    const record: LabourLog = { ...entry, id: newId(), createdBy: user?.uid ?? '' };
    await createCloudLabour(record);
    setData((previous) => ({ ...previous, labour: [record, ...previous.labour] }));
  };
  const saveMortalityLog = async (entry: Omit<MortalityLog, 'id' | 'createdBy'>) => {
    const record: MortalityLog = { ...entry, id: newId(), createdBy: user?.uid ?? '' };
    const updatedBatch = await createCloudMortality(record);
    setData((previous) => ({
      ...previous,
      mortality: [record, ...previous.mortality],
      batches: previous.batches.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch),
    }));
  };
  const saveStock = async (event: FormEvent) => {
    event.preventDefault();
    const quantity = Number(form.quantity);
    let item = data.inventory.find((candidate) => candidate.id === form.inventoryId);
    if (form.createNew === 'true') {
      if (!form.productName.trim() || quantity <= 0) { notify('Enter an item name and a valid stock quantity.'); return; }
      item = { id: inventoryIdFor(form.productName), productName: form.productName.trim(), category: form.category as ExpenseCategory, currentStock: 0, unit: form.unit as Unit, lowStockLevel: Number(form.lowStockLevel) || 0, lastUpdated: form.date || todayISO() };
    }
    if (!item || quantity <= 0) { notify('Enter a quantity greater than zero.'); return; }
    const updated = addStockToInventory(item, quantity, form.date || todayISO());
    setBusy(true);
    try {
      await addCloudStock(updated, quantity);
      setData((previous) => ({ ...previous, inventory: previous.inventory.some((row) => row.id === item!.id) ? previous.inventory.map((row) => row.id === item!.id ? updated : row) : [updated, ...previous.inventory] }));
      closeModal(); notify(`${quantity} ${updated.unit} added to ${updated.productName}.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not update stock.'); }
    finally { setBusy(false); }
  };
  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isAdmin) { notify('Only Admins can edit expenses.'); return; }
    const previous = data.expenses.find((expense) => expense.id === form.id);
    if (!previous) return;
    const quantity = ['Labour', 'Farm Space Rent'].includes(form.category) ? 1 : Number(form.quantity);
    const price = Number(form.price);
    const total = calculateExpenseTotal(quantity, price);
    if (!form.productName.trim() || !form.date || quantity <= 0 || price < 0 || !Number.isFinite(total)) { notify('Enter a description, date, and valid amount.'); return; }
    const updated: Expense = { ...previous, productName: form.productName.trim(), category: form.category as ExpenseCategory, quantity, unit: ['Labour', 'Farm Space Rent'].includes(form.category) ? 'pcs' : form.unit as Unit, price, total, supplier: form.supplier || '—', date: form.date, batchId: form.category === 'Farm Space Rent' ? '' : form.batchId, note: form.note, ocrText: form.ocrText };
    setBusy(true);
    try {
      await updateCloudExpense(updated, previous, data.inventory);
      setData((current) => ({ ...current, expenses: current.expenses.map((expense) => expense.id === updated.id ? updated : expense), inventory: reconcileExpenseInventory(current.inventory, previous, updated) }));
      closeModal(); notify('Expense updated.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not update this expense.'); }
    finally { setBusy(false); }
  };
  const confirmDelete = async () => {
    const expense = data.expenses.find((row) => row.id === form.id);
    if (!expense || !isAdmin) return;
    const inventoryItem = expense.category === 'Labour' ? undefined : data.inventory.find((item) => norm(item.productName) === norm(expense.productName));
    setBusy(true);
    try {
      await deleteCloudExpense(expense, inventoryItem?.id);
      setData((previous) => ({ ...previous, expenses: previous.expenses.filter((row) => row.id !== expense.id), inventory: inventoryItem ? previous.inventory.map((item) => item.id === inventoryItem.id ? { ...item, currentStock: Math.max(0, item.currentStock - expense.quantity), lastUpdated: todayISO() } : item) : previous.inventory }));
      closeModal(); notify('Expense removed. Stock was adjusted.');
    } catch { notify('Could not delete the expense. Check your permissions.'); }
    finally { setBusy(false); }
  };
  const clearFarmRecords = async () => {
    if (!isAdmin || !user?.uid || !clearTarget) return;
    if (!clearPasswordInput) return;
    setBusy(true);
    try {
      if (clearTarget === 'all') await clearCloudFarmData(user.uid, clearPasswordInput);
      else await clearCloudFarmSection(clearTarget, user.uid, clearPasswordInput);
      setData(clearTarget === 'all' ? emptySnapshot() : await loadCloudSnapshot());
      notify(clearTarget === 'all' ? 'All farm records have been cleared. Receipt files, if any, and Admin access are unchanged.' : `${clearTarget[0].toUpperCase()}${clearTarget.slice(1)} records have been cleared.`);
      setClearTarget(null); setClearPasswordMode(null); setClearPasswordInput('');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not clear farm data. Check Firebase permissions and try again.');
    } finally { setBusy(false); }
  };
  const openClearDialog = (target: FarmDataSection | 'all' | null) => {
    setClearTarget(target);
    setClearPasswordInput('');
    setNewClearPassword('');
    setConfirmClearPassword('');
    setCurrentClearPassword('');
    setClearPasswordMode(target ? (clearPasswordConfigured ? 'verify' : 'setup') : null);
  };
  const saveFarmClearPassword = async () => {
    if (!user?.uid) return;
    if (newClearPassword !== confirmClearPassword) { notify('The new password entries do not match.'); return; }
    setBusy(true);
    try {
      if (clearPasswordMode === 'reset') await resetClearPassword(user.uid, currentClearPassword, newClearPassword);
      else await saveClearPassword(user.uid, newClearPassword, clearPasswordMode === 'change' ? currentClearPassword : undefined);
      setClearPasswordConfigured(true);
      setNewClearPassword('');
      setConfirmClearPassword('');
      setCurrentClearPassword('');
      if (clearPasswordMode === 'change' || clearPasswordMode === 'reset') {
        setClearPasswordMode(null);
        notify(clearPasswordMode === 'reset' ? 'Clear password reset. Enter the new password to clear data.' : 'Clear password changed.');
      } else {
        setClearPasswordInput('');
        setClearPasswordMode('verify');
        notify('Clear password saved. Enter it again to confirm the selected clearing action.');
      }
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save the clear password.'); }
    finally { setBusy(false); }
  };
  const chooseReceipt = async (file?: File) => {
    if (!file) return;
    setPickedFile(file);
    if (receiptPreview.startsWith('blob:')) URL.revokeObjectURL(receiptPreview);
    setReceiptPreview(URL.createObjectURL(file));
    setOcrBusy(true);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      const result = await worker.recognize(file);
      const text = result.data.text.trim();
      await worker.terminate();
      const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
      const totalLine = lines.filter((line) => /grand total|total|amount due|amount|paid|balance|sum/i.test(line)).pop();
      const explicitAmounts = totalLine?.match(/[\d,]+(?:\.\d{2})?/g)?.map((value) => Number(value.replace(/,/g, ''))).filter((value) => Number.isFinite(value) && value > 0) ?? [];
      const fallbackAmounts = [...text.matchAll(/[\d,]+(?:\.\d{2})?/g)].map((match) => Number(match[0].replace(/,/g, ''))).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => b - a);
      const candidate = explicitAmounts.at(-1) ?? fallbackAmounts[0];
      const dates = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
      let parsedDate = form.date;
      if (dates) {
        if (dates[1]) parsedDate = `${dates[1]}-${dates[2].padStart(2, '0')}-${dates[3].padStart(2, '0')}`;
        else parsedDate = `${dates[6]}-${dates[5].padStart(2, '0')}-${dates[4].padStart(2, '0')}`;
      }
      const product = lines.find((line) => /feed|chick|vaccine|vitamin|medicine|equipment|drink|bag|grain/i.test(line)) || '';
      setForm((previous) => ({ ...previous, ...(product && !previous.productName ? { productName: product.slice(0, 60) } : {}), ...(candidate ? { quantity: '1', price: String(candidate), total: String(candidate) } : {}), date: parsedDate, ocrText: text }));
      notify('Receipt scanned. Review the suggested details before saving.');
    } catch { notify('Receipt image added, but OCR could not read it. You can enter details manually.'); }
    finally { setOcrBusy(false); }
  };
  const handleLogin = async (event: FormEvent) => {
    event.preventDefault(); setLoginError(''); setRegistrationNotice(''); setAuthBusy(true);
    try {
      if (!firebaseReady) throw new Error('Sign-in is unavailable until Firebase is configured.');
      setUser(await loginWithFirebase(loginEmail, loginPass));
    } catch (error) { setLoginError(error instanceof Error ? error.message : 'Could not sign in.'); }
    finally { setAuthBusy(false); }
  };
  const handleRegisterWorker = async (event: FormEvent) => {
    event.preventDefault(); setLoginError(''); setRegistrationNotice(''); setAuthBusy(true);
    try {
      if (!firebaseReady) throw new Error('Sign-up is unavailable until Firebase is configured.');
      setUser(await registerWorkerWithFirebase(workerName, loginEmail, loginPass));
      setWorkerRegistration(false); setWorkerName(''); setLoginPass('');
      setPage('Dashboard');
    } catch (error) { setLoginError(error instanceof Error ? error.message : 'Could not register.'); }
    finally { setAuthBusy(false); }
  };
  const changeWorkerStatus = async (worker: WorkerAccount, status: WorkerStatus) => {
    setBusy(true); setWorkersError('');
    try {
      await setCloudWorkerStatus(worker.uid, status);
      setWorkerAccounts(await loadCloudWorkers());
      notify(status === 'disabled' ? `${worker.name} access revoked.` : `${worker.name} access restored.`);
    } catch (error) { setWorkersError(error instanceof Error ? error.message : 'Could not update worker access.'); }
    finally { setBusy(false); }
  };
  const handleLogout = async () => {
    if (firebaseReady) await logoutFirebase().catch(() => undefined);
    setUser(null); setData(emptySnapshot()); setPage('Dashboard'); setModal(null); setClearTarget(null); setClearPasswordMode(null);
    setClearPasswordInput(''); setNewClearPassword(''); setConfirmClearPassword(''); setCurrentClearPassword('');
    setClearPasswordConfigured(null); setClearPasswordLoadError('');
  };
  const exportExcel = async (rows: Expense[], filename: string) => {
    const XLSX = await import('xlsx');
    const sheet = XLSX.utils.json_to_sheet(rows.map((row) => ({ Date: row.date, Product: row.productName, Category: row.category, Quantity: row.quantity, Unit: row.unit, 'Unit price': row.price, Total: row.total, Supplier: row.supplier, Batch: data.batches.find((batch) => batch.id === row.batchId)?.batchName || '—' })));
    const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, sheet, 'Expenses'); XLSX.writeFile(workbook, filename);
  };
  const exportPdf = async (rows: Expense[], title: string) => {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: 'landscape' });
    pdf.setFillColor(14, 59, 46); pdf.rect(0, 0, 297, 30, 'F');
    pdf.setTextColor(255, 255, 255); pdf.setFontSize(16); pdf.text('TMO FARMS', 14, 13); pdf.setFontSize(10); pdf.text(title, 14, 22);
    pdf.setTextColor(40, 50, 45); pdf.setFontSize(9);
    const headers = ['Date', 'Product', 'Category', 'Qty', 'Price', 'Total', 'Supplier', 'Batch'];
    const widths = [28, 42, 36, 22, 30, 32, 46, 35]; let x = 14; let y = 42;
    headers.forEach((head, index) => { pdf.setFont('helvetica', 'bold'); pdf.text(head, x, y); x += widths[index]; });
    pdf.setFont('helvetica', 'normal');
    rows.slice(0, 24).forEach((row) => {
      y += 8; x = 14;
      const cells = [shortDate(row.date), row.productName.slice(0, 20), row.category, `${row.quantity} ${row.unit}`, money(row.price), money(row.total), row.supplier.slice(0, 23), data.batches.find((batch) => batch.id === row.batchId)?.batchName || '—'];
      cells.forEach((text, index) => { pdf.text(String(text), x, y); x += widths[index]; });
    });
    y += 10; pdf.setFont('helvetica', 'bold'); pdf.text(`Total: ${money(safeSum(rows))}`, 14, y); pdf.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
  };
  const exportButtons = (rows: Expense[], label: string) => <div className="export-row"><button className="btn btn-quiet btn-sm" onClick={() => exportPdf(rows, label)}><FileText size={15} /> PDF</button><button className="btn btn-quiet btn-sm" onClick={() => exportExcel(rows, `${label.toLowerCase().replace(/\s+/g, '-')}.xlsx`)}><FileSpreadsheet size={15} /> Excel</button></div>;
  const batchCost = (batchId: string) => safeSum(data.expenses.filter((expense) => expense.batchId === batchId));
  const reportRows = useMemo(() => {
    const now = new Date();
    if (reportPeriod === 'Per Batch') return selectedBatch ? data.expenses.filter((row) => row.batchId === selectedBatch) : data.expenses;
    if (reportPeriod === 'Daily') return data.expenses.filter((row) => row.date === todayISO());
    if (reportPeriod === 'Weekly') return data.expenses.filter((row) => row.date >= daysAgo(6) && row.date <= todayISO());
    return data.expenses.filter((row) => isSameMonth(row.date));
  }, [reportPeriod, selectedBatch, data.expenses]);

  if (!user) return <LoginScreen email={loginEmail} password={loginPass} setEmail={setLoginEmail} setPassword={setLoginPass} onSubmit={handleLogin} registering={workerRegistration} setRegistering={(value) => { setWorkerRegistration(value); setLoginError(''); setRegistrationNotice(''); }} workerName={workerName} setWorkerName={setWorkerName} onRegister={handleRegisterWorker} busy={authBusy} error={loginError} notice={registrationNotice} firebaseReady={firebaseReady} />;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="brand-lockup"><div className="brand-icon"><img src="/tmo-farms-logo.webp" alt="" aria-hidden="true" /></div><div><strong>TMO <span>FARMS</span></strong><small>POULTRY LOGBOOK</small></div><button className="mobile-close icon-btn" aria-label="Close menu" onClick={() => setMobileMenu(false)}><X size={19} /></button></div>
      <div className="side-caption">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">{visibleNav.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${page === name ? 'active' : ''}`} onClick={() => go(name)}><Icon size={19} strokeWidth={1.9} /><span>{name}</span>{name === 'Inventory' && lowStock.length > 0 && <span className="nav-count">{lowStock.length}</span>}</button>)}</nav>
      <div className="side-bottom"><div className="season-card"><div className="season-icon"><Sprout size={17} /></div><div><strong>Growing strong</strong><span>{activeBatches} active flocks</span></div><ChevronRight size={15} /></div><div className="side-user"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="side-user-text"><strong>{user.name}</strong><span>{user.role} · TMO Farms</span></div><button className="icon-btn side-logout" title="Sign out" onClick={handleLogout}><LogOut size={17} /></button></div></div>
    </aside>
    {mobileMenu && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-btn menu-toggle" aria-label="Open menu" onClick={() => setMobileMenu(true)}><Menu size={21} /></button><div className="breadcrumb"><span>Farm management</span><ChevronRight size={14} /><strong>{page}</strong></div></div><div className="topbar-right"><div className="today-pill"><CalendarDays size={15} /><span>{new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</span></div><div className="top-divider" /><button className="icon-btn notification-btn" title={lowStock.length ? `${lowStock.length} low stock alerts` : 'No new alerts'} onClick={() => lowStock.length ? go('Inventory') : notify('You are all caught up.')}><Bell size={18} />{lowStock.length > 0 && <i />}</button><button className="user-chip" onClick={() => isAdmin && go('Settings')} disabled={!isAdmin}><span className="avatar avatar-small">{user.name.slice(0, 1).toUpperCase()}</span><span>{user.name}</span><ChevronDown size={14} /></button></div></header>
      <div className="page-wrap">
        {!isAdmin && <div className="worker-readonly-banner" role="status"><ShieldCheck size={16} /><span><strong>Worker view · read only</strong> Approved access to farm records, including expenses and sales. Contact an Admin for changes.</span></div>}
        {recordsBusy && <div className="record-load-notice" role="status"><RefreshCw size={15} /> Loading farm records from Firebase project <strong>{firebaseProjectId || 'not configured'}</strong>…</div>}
        {recordsError && <div className="record-load-error" role="alert"><div><strong>Farm records could not be loaded</strong><p>{recordsError}</p></div><button className="btn btn-outline btn-sm" onClick={() => setRecordsRetry((attempt) => attempt + 1)} disabled={recordsBusy}><RefreshCw size={14} /> Retry</button></div>}
        {page === 'Dashboard' && <Dashboard data={data} user={user} isAdmin={isAdmin} totalMonth={totalMonth} totalToday={totalToday} feedStock={feedStock} activeBatches={activeBatches} lowStock={lowStock} onNavigate={go} onOpen={openModal} batchCost={batchCost} />}
        {page === 'Expenses' && <ExpensesPage expenses={filteredExpenses} allExpenses={data.expenses} batches={data.batches} search={search} setSearch={setSearch} category={categoryFilter} setCategory={setCategoryFilter} batch={batchFilter} setBatch={setBatchFilter} start={startFilter} setStart={setStartFilter} end={endFilter} setEnd={setEndFilter} selectedBatch={selectedBatch} setSelectedBatch={setSelectedBatch} onOpen={openModal} onExportPdf={exportPdf} onExportExcel={exportExcel} isAdmin={isAdmin} />}
        {page === 'Inventory' && <InventoryPage items={data.inventory} usage={data.usage} onOpen={openModal} isAdmin={isAdmin} />}
        {page === 'Batches' && <BatchesPage batches={data.batches} sales={data.sales} batchCost={batchCost} onOpen={openModal} onSelect={(id) => { setSelectedBatch(id); setPage('Expenses'); }} onRecordSale={openSaleForm} onEditBatch={openBatchEdit} isAdmin={isAdmin} />}
        {page === 'Sales' && <SalesPage sales={data.sales} batches={data.batches} onRecordSale={openSaleForm} isAdmin={isAdmin} />}
        {page === 'Farm Logs' && <FarmLogsPage batches={data.batches} labour={data.labour} mortality={data.mortality} onAddLabour={saveLabourLog} onAddMortality={saveMortalityLog} readOnly={!isAdmin} />}
        {page === 'Reports' && <ReportsPage period={reportPeriod} setPeriod={setReportPeriod} batch={selectedBatch} setBatch={setSelectedBatch} batches={data.batches} expenses={reportRows} allExpenses={data.expenses} onExportPdf={exportPdf} onExportExcel={exportExcel} />}
        {page === 'Users' && isAdmin && <UsersPage workers={workerAccounts} error={workersError} busy={busy} onSetStatus={changeWorkerStatus} />}
        {page === 'Settings' && isAdmin && <SettingsPage user={user} onLogout={handleLogout} firebaseReady={firebaseReady} firebaseProjectId={firebaseProjectId} data={data} isAdmin={isAdmin} passwordConfigured={clearPasswordConfigured} passwordLoadError={clearPasswordLoadError} clearTarget={clearTarget} passwordMode={clearPasswordMode} clearPassword={clearPasswordInput} setClearPassword={setClearPasswordInput} newPassword={newClearPassword} setNewPassword={setNewClearPassword} confirmPassword={confirmClearPassword} setConfirmPassword={setConfirmClearPassword} currentPassword={currentClearPassword} setCurrentPassword={setCurrentClearPassword} onClearTarget={openClearDialog} onChangePassword={() => { setClearPasswordMode('change'); setCurrentClearPassword(''); setNewClearPassword(''); setConfirmClearPassword(''); }} onResetPassword={() => { setClearPasswordMode('reset'); setCurrentClearPassword(''); setNewClearPassword(''); setConfirmClearPassword(''); }} onClear={clearFarmRecords} onSavePassword={saveFarmClearPassword} busy={busy} />}
        <footer className="page-footer"><span>© {new Date().getFullYear()} TMO Farms</span><span>Every good flock starts with a good record.</span></footer>
      </div>
    </main>
    <nav className="mobile-bottom-nav">{visibleNav.slice(0, 4).map(({ name, icon: Icon }) => <button key={name} className={page === name ? 'mobile-active' : ''} onClick={() => go(name)}><Icon size={19} /><span>{name === 'Dashboard' ? 'Home' : name}</span></button>)}<button onClick={() => setMobileMenu(true)}><MoreHorizontal size={19} /><span>More</span></button></nav>
    {modal && isAdmin && <FarmModal modal={modal} form={form} setField={setField} data={data} busy={busy} pickedFile={pickedFile} preview={receiptPreview} ocrBusy={ocrBusy} onReceipt={chooseReceipt} onClose={closeModal} onExpense={saveExpense} onSale={saveSale} onUsage={saveUsage} onBatch={saveBatch} onStock={saveStock} onEdit={saveEdit} onDelete={confirmDelete} isAdmin={isAdmin} />}
    {toast && <div className="toast"><span className="toast-check"><Check size={14} /></span>{toast}<button aria-label="Dismiss" onClick={() => setToast('')}><X size={15} /></button></div>}
  </div>;
}

function LoginScreen({ email, password, setEmail, setPassword, onSubmit, registering, setRegistering, workerName, setWorkerName, onRegister, busy, error, notice, firebaseReady }: {
  email: string; password: string; setEmail: (v: string) => void; setPassword: (v: string) => void;
  onSubmit: (e: FormEvent) => void; registering: boolean; setRegistering: (value: boolean) => void;
  workerName: string; setWorkerName: (value: string) => void; onRegister: (e: FormEvent) => void;
  busy: boolean; error: string; notice: string; firebaseReady: boolean;
}) {
  return <div className="login-page"><div className="login-left"><div className="login-brand"><div className="brand-icon"><img src="/tmo-farms-logo.webp" alt="" aria-hidden="true" /></div><strong>TMO <span>FARMS</span></strong></div><div className="login-story"><span className="eyebrow light-eyebrow"><span className="live-dot" /> FARM OPERATIONS, IN GOOD HANDS</span><h1>Good records.<br /><em>Stronger flocks.</em></h1><p>One calm place to keep track of your feed, spending, and every growing batch.</p></div><div className="login-decoration"><span className="decor-sun" /><span className="decor-hill hill-one" /><span className="decor-hill hill-two" /><span className="decor-house">TMO</span></div><small className="login-copyright">TMO Farms · Built for the people who raise them.</small></div><div className="login-right"><div className="login-form-wrap"><div className="login-form-icon"><Leaf size={22} /></div><span className="eyebrow">{registering ? 'WORKER ACCOUNT' : 'YOUR FARM, AT A GLANCE'}</span><h2>{registering ? 'Register as a worker' : 'Welcome back'}</h2><p>{registering ? 'Create an account and open the read-only worker dashboard immediately.' : 'Sign in to pick up where the farm left off.'}</p><form onSubmit={registering ? onRegister : onSubmit} className="form-stack">{registering && <label>Your name<input type="text" value={workerName} onChange={(e) => setWorkerName(e.target.value)} autoComplete="name" required minLength={2} maxLength={100} disabled={!firebaseReady} placeholder="Your full name" /></label>}<label>Email address<span className="input-wrap"><UserRound size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required disabled={!firebaseReady} placeholder="you@yourfarm.com" /></span></label><label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 6 : undefined} required disabled={!firebaseReady} placeholder={registering ? 'At least 6 characters' : 'Enter your password'} /></label>{error && <div className="form-error"><AlertTriangle size={15} />{error}</div>}{notice && <div className="registration-notice" role="status">{notice}</div>}<button className="btn btn-primary login-submit" disabled={busy || !firebaseReady}>{busy ? (registering ? 'Submitting…' : 'Signing in…') : registering ? 'Create worker account' : 'Sign in to TMO Farms'}<ChevronRight size={17} /></button></form><button className="login-mode-toggle" type="button" onClick={() => { setRegistering(!registering); setPassword(''); }} disabled={busy}>{registering ? 'Already registered? Sign in' : 'Worker? Register with your email'}</button>{!firebaseReady && <div className="firebase-unavailable" role="status"><strong>Sign-in unavailable</strong><span>Firebase is not configured for this deployment. Contact the farm administrator.</span></div>}<div className="login-secure"><ShieldCheck size={14} /> Secure farm access · {firebaseReady ? 'Firebase Authentication' : 'Firebase setup required'}</div></div></div></div>;
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow"><span className="heading-dot" />{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}</div>;
}
function MetricCard({ label, value, detail, icon: Icon, accent, trend }: { label: string; value: string; detail: string; icon: typeof Wallet; accent: string; trend?: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${accent}`}><Icon size={18} /></span></div><div className="metric-value">{value}</div><div className="metric-foot"><span>{detail}</span>{trend && <span className="metric-trend"><ArrowUpRight size={13} />{trend}</span>}</div></article>;
}
function Dashboard({ data, user, isAdmin, totalMonth, totalToday, feedStock, activeBatches, lowStock, onNavigate, onOpen, batchCost }: { data: FarmSnapshot; user: FarmUser; isAdmin: boolean; totalMonth: number; totalToday: number; feedStock: number; activeBatches: number; lowStock: InventoryItem[]; onNavigate: (page: Page) => void; onOpen: (modal: ModalName) => void; batchCost: (id: string) => number }) {
  const categoryData = categorySummary(data.expenses);
  const last7 = sevenDayChart(data.expenses);
  const recent = [...data.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
  return <><PageHeading eyebrow="FARM OVERVIEW" title={`${greeting}, ${user.name.split(' ')[0]}.`} subtitle="Here’s how things are growing around the farm today." action={isAdmin ? <button className="btn btn-primary" onClick={() => onOpen('expense')}><Plus size={17} /> Add expense</button> : undefined} />
    {lowStock.length > 0 && <button className="alert-banner" onClick={() => onNavigate('Inventory')}><span className="alert-icon"><AlertTriangle size={18} /></span><span><strong>A little attention needed</strong><small>{lowStock.length} {lowStock.length === 1 ? 'item is' : 'items are'} running low — check your feed and supplies.</small></span><span className="alert-action">Review inventory <ChevronRight size={15} /></span></button>}
    <div className="metrics-grid"><MetricCard label="Expenses this month" value={money(totalMonth)} detail="Across all farm purchases" icon={Wallet} accent="green" /><MetricCard label="Expenses today" value={money(totalToday)} detail={totalToday ? `${todayExpenses(data.expenses).length} entries today` : 'No entries recorded yet'} icon={ShoppingCart} accent="yellow" /><MetricCard label="Feed in stock" value={`${feedStock} bags`} detail="Across feed products" icon={Wheat} accent="sage" /><MetricCard label="Active batches" value={String(activeBatches).padStart(2, '0')} detail={`${data.batches.filter((batch) => batch.status === 'Active').reduce((sum, batch) => sum + remainingBirds(batch), 0).toLocaleString()} birds in care`} icon={Egg} accent="dark" /></div>
    {isAdmin && <div className="quick-actions"><span className="quick-label">QUICK ACTIONS</span><button onClick={() => onOpen('expense')}><span className="quick-icon qi-green"><Plus size={17} /></span><span><strong>Add expense</strong><small>Log a farm purchase</small></span><ChevronRight size={16} /></button><button onClick={() => onOpen('usage')}><span className="quick-icon qi-yellow"><ArrowDownRight size={17} /></span><span><strong>Record usage</strong><small>Track stock used</small></span><ChevronRight size={16} /></button><button onClick={() => onOpen('batch')}><span className="quick-icon qi-sage"><Egg size={17} /></span><span><strong>Add a batch</strong><small>Start a new flock</small></span><ChevronRight size={16} /></button><button onClick={() => onNavigate('Farm Logs')}><span className="quick-icon qi-yellow"><Activity size={17} /></span><span><strong>Farm logs</strong><small>Labour & mortality</small></span><ChevronRight size={16} /></button></div>}
    <div className="chart-grid"><section className="panel chart-panel"><div className="panel-head"><div><span className="eyebrow">SPENDING OVERVIEW</span><h3>Expenses by category</h3></div><span className="range-chip">This month <ChevronDown size={13} /></span></div>{categoryData.length ? <div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={categoryData} margin={{ top: 8, right: 8, left: 0, bottom: 6 }}><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf1ed" /><XAxis dataKey="category" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#79877e' }} interval={0} /><YAxis axisLine={false} tickLine={false} width={44} tick={{ fontSize: 10, fill: '#879187' }} tickFormatter={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)} /><Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, border: '1px solid #e8eee8', fontSize: 12 }} /><Bar dataKey="amount" radius={[6, 6, 0, 0]}>{categoryData.map((entry) => <Cell key={entry.category} fill={CATEGORY_SWATCH[entry.category]} />)}</Bar></BarChart></ResponsiveContainer></div> : <EmptyChart text="Add an expense to see your category breakdown." />}</section>
      <section className="panel chart-panel"><div className="panel-head"><div><span className="eyebrow">DAILY SPENDING</span><h3>Last 7 days</h3></div><span className="trend-total"><TrendingUp size={14} /> {money(last7.reduce((sum, item) => sum + item.amount, 0))}</span></div><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={last7} margin={{ top: 12, right: 8, left: 0, bottom: 5 }}><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#edf1ed" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#879187' }} /><YAxis axisLine={false} tickLine={false} width={44} tick={{ fontSize: 10, fill: '#879187' }} tickFormatter={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)} /><Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, border: '1px solid #e8eee8', fontSize: 12 }} /><Line type="monotone" dataKey="amount" stroke="#159264" strokeWidth={2.5} dot={{ r: 3, fill: '#fff', stroke: '#159264', strokeWidth: 2 }} activeDot={{ r: 5 }} /></LineChart></ResponsiveContainer></div></section></div>
    <section className="panel recent-panel"><div className="panel-head"><div><span className="eyebrow">LATEST FARM ACTIVITY</span><h3>Recent expenses</h3></div><button className="text-link" onClick={() => onNavigate('Expenses')}>View all expenses <ChevronRight size={15} /></button></div><ExpenseTable rows={recent} batches={data.batches} compact /></section>
    <div className="batch-strip"><div className="batch-strip-copy"><span className="batch-strip-mark"><Sprout size={18} /></span><div><strong>Your farm is in motion</strong><span>{activeBatches} active batches · {money(data.batches.filter((b) => b.status === 'Active').reduce((sum, b) => sum + batchCost(b.id), 0))} invested in active flocks</span></div></div><button className="text-link" onClick={() => onNavigate('Batches')}>Explore batches <ChevronRight size={15} /></button></div>
  </>;
}
function EmptyChart({ text }: { text: string }) { return <div className="empty-chart"><div className="empty-illustration"><Sprout size={25} /></div><span>{text}</span></div>; }
function ExpenseTable({ rows, batches, compact = false, isAdmin = false, onEdit, onDelete }: { rows: Expense[]; batches: Batch[]; compact?: boolean; isAdmin?: boolean; onEdit?: (row: Expense) => void; onDelete?: (row: Expense) => void }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Product</th><th>Category</th><th>Quantity</th>{!compact && <th>Price</th>}<th>Total</th><th>Supplier</th><th>Batch</th>{!compact && <th>Receipt</th>}{!compact && <th />}</tr></thead><tbody>{rows.length ? rows.map((row) => <tr key={row.id}><td className="muted-cell">{shortDate(row.date)}</td><td><div className="product-cell"><span className={`product-dot dot-${row.category === 'Feed' ? 'green' : row.category === 'Drugs/Vaccines' ? 'yellow' : 'sage'}`} /><strong>{row.productName}</strong></div></td><td><span className="category-pill"><i style={{ background: CATEGORY_SWATCH[row.category] }} />{row.category}</span></td><td>{row.quantity} <span className="muted-cell">{row.unit}</span></td>{!compact && <td>{money(row.price)}</td>}<td className="amount-cell">{money(row.total)}</td><td className="muted-cell">{row.supplier}</td><td><span className="batch-tag">{batches.find((batch) => batch.id === row.batchId)?.batchName || '—'}</span></td>{!compact && <td>{row.receiptImageUrl ? <a className="receipt-link" href={row.receiptImageUrl} target="_blank" rel="noreferrer"><FolderOpen size={14} /> View</a> : <span className="muted-cell">—</span>}</td>}{!compact && <td>{isAdmin && <div className="row-actions"><button className="icon-btn row-action" title="Edit expense" aria-label={`Edit expense ${row.productName}`} onClick={() => onEdit?.(row)}><Pencil size={15} /></button><button className="icon-btn row-action row-delete" title="Delete expense" aria-label={`Delete expense ${row.productName}`} onClick={() => onDelete?.(row)}><X size={15} /></button></div>}</td>}</tr>) : <tr><td colSpan={compact ? 7 : 10}><div className="table-empty"><ClipboardList size={20} /><span>No expenses match these filters.</span></div></td></tr>}</tbody></table></div>;
}
function ExpensesPage(props: { expenses: Expense[]; allExpenses: Expense[]; batches: Batch[]; search: string; setSearch: (v: string) => void; category: string; setCategory: (v: string) => void; batch: string; setBatch: (v: string) => void; start: string; setStart: (v: string) => void; end: string; setEnd: (v: string) => void; selectedBatch: string; setSelectedBatch: (v: string) => void; onOpen: (modal: ModalName, row?: Expense) => void; onExportPdf: (rows: Expense[], label: string) => void; onExportExcel: (rows: Expense[], filename: string) => void; isAdmin: boolean }) {
  return <><PageHeading eyebrow="FARM SPENDING" title="Expenses logbook" subtitle={props.isAdmin ? 'Every purchase, in one place. Find it, check it, or export it.' : 'View every farm purchase and expense record.'} action={props.isAdmin ? <button className="btn btn-primary" onClick={() => props.onOpen('expense')}><Plus size={17} /> Add expense</button> : undefined} />
    <section className="panel expense-panel"><div className="expense-toolbar"><div className="search-box"><Search size={16} /><input placeholder="Search products or supplier…" value={props.search} onChange={(e) => props.setSearch(e.target.value)} /></div><div className="filters-group"><div className="select-wrap"><Filter size={14} /><select value={props.category} onChange={(e) => props.setCategory(e.target.value)}><option>All categories</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></div><select className="filter-select" value={props.batch} onChange={(e) => { props.setBatch(e.target.value); props.setSelectedBatch(''); }}><option>All batches</option>{props.batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchName}</option>)}</select><div className="date-filter"><input type="date" aria-label="From date" value={props.start} onChange={(e) => props.setStart(e.target.value)} /><span>to</span><input type="date" aria-label="To date" value={props.end} onChange={(e) => props.setEnd(e.target.value)} /></div></div></div>{props.selectedBatch && <div className="selected-batch-note"><Egg size={15} /> Showing expenses for <strong>{props.batches.find((batch) => batch.id === props.selectedBatch)?.batchName}</strong><button onClick={() => props.setSelectedBatch('')}>Clear filter <X size={13} /></button></div>}<ExpenseTable rows={props.expenses} batches={props.batches} isAdmin={props.isAdmin} onEdit={(row) => props.onOpen('edit', row)} onDelete={(row) => props.onOpen('delete', row)} /><div className="table-foot"><span>{props.expenses.length} {props.expenses.length === 1 ? 'entry' : 'entries'} shown</span><div className="table-foot-right"><strong>Filtered total <b>{money(safeSum(props.expenses))}</b></strong></div></div><div className="logbook-export"><button className="btn btn-quiet btn-sm" onClick={() => props.onExportPdf(props.expenses, 'Farm Expenses')}><FileText size={15} /> Export PDF</button><button className="btn btn-quiet btn-sm" onClick={() => props.onExportExcel(props.expenses, 'tmo-farm-expenses.xlsx')}><FileSpreadsheet size={15} /> Export Excel</button></div></section>
  </>;
}
function InventoryPage({ items, usage, onOpen, isAdmin }: { items: InventoryItem[]; usage: Usage[]; onOpen: (modal: ModalName, item?: InventoryItem) => void; isAdmin: boolean }) {
  const feedItems = items.filter((item) => item.category === 'Feed'); const supplyItems = items.length - feedItems.length; const low = items.filter((item) => item.currentStock <= item.lowStockLevel).length;
  return <><PageHeading eyebrow="STOCK & SUPPLIES" title="Inventory" subtitle="Know what's on hand before the next delivery arrives." action={isAdmin ? <><button className="btn btn-outline" onClick={() => onOpen('usage')}><ArrowDownRight size={16} /> Record usage</button><button className="btn btn-primary" onClick={() => onOpen('stock')}><Plus size={17} /> Add stock</button></> : undefined} /><div className="inventory-summary"><div><span className="summary-icon sum-green"><Wheat size={18} /></span><div><small>Feed items</small><strong>{feedItems.length}</strong></div></div><div><span className="summary-icon sum-yellow"><Package size={18} /></span><div><small>Other supplies</small><strong>{supplyItems}</strong></div></div><div><span className="summary-icon sum-red"><AlertTriangle size={18} /></span><div><small>Need restocking</small><strong>{low}</strong></div></div><div><span className="summary-icon sum-sage"><Activity size={18} /></span><div><small>Usage records</small><strong>{usage.length}</strong></div></div></div><section className="panel inventory-panel"><div className="panel-head"><div><span className="eyebrow">STOCK ON HAND</span><h3>Farm supplies</h3></div><span className="stock-legend"><i className="legend-ok" /> In good shape <i className="legend-low" /> Restock soon</span></div><div className="table-scroll"><table className="data-table inventory-table"><thead><tr><th>Product</th><th>Category</th><th>Current stock</th><th>Low stock at</th><th>Status</th><th>Last updated</th>{isAdmin && <th />}</tr></thead><tbody>{items.map((item) => { const isLow = item.currentStock <= item.lowStockLevel; return <tr key={item.id}><td><div className="product-cell"><span className={`inventory-symbol ${item.category === 'Feed' ? 'inv-feed' : 'inv-other'}`}>{item.category === 'Feed' ? <Wheat size={16} /> : <Package size={16} />}</span><strong>{item.productName}</strong></div></td><td><span className="category-pill"><i style={{ background: CATEGORY_SWATCH[item.category] }} />{item.category}</span></td><td><strong className="stock-number">{item.currentStock}</strong> <span className="muted-cell">{item.unit}</span>{isLow && <div className="stock-meter"><span style={{ width: `${Math.min(100, Math.max(14, item.currentStock / Math.max(1, item.lowStockLevel) * 100))}%` }} /></div>}</td><td>{item.lowStockLevel} <span className="muted-cell">{item.unit}</span></td><td><span className={`status-badge ${isLow ? 'status-low' : 'status-ok'}`}><i />{isLow ? 'Low stock' : 'In stock'}</span></td><td className="muted-cell">{shortDate(item.lastUpdated)}</td>{isAdmin && <td><button className="btn btn-quiet btn-xs" onClick={() => onOpen('stock', item)}><Plus size={14} /> Add</button></td>}</tr>; })}{!items.length && <tr><td colSpan={isAdmin ? 7 : 6}><div className="table-empty">No inventory items yet.</div></td></tr>}</tbody></table></div><div className="inventory-mobile-list">{items.map((item) => { const isLow = item.currentStock <= item.lowStockLevel; return <article key={item.id} className="mobile-stock-card"><div className="mobile-stock-top"><span className={`inventory-symbol ${item.category === 'Feed' ? 'inv-feed' : 'inv-other'}`}>{item.category === 'Feed' ? <Wheat size={16} /> : <Package size={16} />}</span><div><strong>{item.productName}</strong><small>{item.category}</small></div><span className={`status-badge ${isLow ? 'status-low' : 'status-ok'}`}><i />{isLow ? 'Low' : 'OK'}</span></div><div className="mobile-stock-values"><div><small>On hand</small><strong>{item.currentStock} <span>{item.unit}</span></strong></div><div><small>Low at</small><strong>{item.lowStockLevel} <span>{item.unit}</span></strong></div>{isAdmin && <button className="btn btn-quiet btn-xs" onClick={() => onOpen('stock', item)}><Plus size={14} /> Add</button>}</div></article>; })}</div></section><div className="inventory-tip"><span><Leaf size={17} /></span><div><strong>Little and often keeps the farm moving.</strong><small>Stock increases automatically when you log a farm purchase. Record usage as feed and supplies are used.</small></div></div></>;
}
function BatchesPage({ batches, sales, batchCost, onOpen, onSelect, onRecordSale, onEditBatch, isAdmin }: { batches: Batch[]; sales: Sale[]; batchCost: (id: string) => number; onOpen: (modal: ModalName) => void; onSelect: (id: string) => void; onRecordSale: (id: string) => void; onEditBatch: (batch: Batch) => void; isAdmin: boolean }) {
  const activeBirds = batches.filter((batch) => batch.status === 'Active').reduce((sum, batch) => sum + remainingBirds(batch), 0);
  const allIncome = sales.reduce((sum, sale) => sum + sale.total, 0);
  return <><PageHeading eyebrow="FLOCK MANAGEMENT" title="Your batches" subtitle="Track flock costs, birds sold, and income through market day." action={isAdmin ? <button className="btn btn-primary" onClick={() => onOpen('batch')}><Plus size={17} /> Create batch</button> : undefined} /><div className="batch-overview"><div><span>Active flocks</span><strong>{batches.filter((batch) => batch.status === 'Active').length}</strong><small>under your care today</small></div><div><span>Birds on farm</span><strong>{activeBirds.toLocaleString()}</strong><small>across active batches</small></div><div><span>Sales income</span><strong>{money(allIncome)}</strong><small>all batches to date</small></div></div><div className="batches-grid">{batches.map((batch, index) => {
    const costs = batchCost(batch.id);
    const age = Math.max(0, Math.floor((Date.now() - new Date(`${batch.startDate}T12:00:00`).getTime()) / 86400000));
    const batchSales = sales.filter((sale) => sale.batchId === batch.id);
    const batchIncome = batchSales.reduce((sum, sale) => sum + sale.total, 0);
    return <article className={`batch-card ${batch.status.toLowerCase()}`} key={batch.id}><div className="batch-card-top"><span className={`flock-mark flock-${index % 3}`}><Egg size={22} /></span><span className={`status-badge ${batch.status === 'Active' ? 'status-ok' : batch.status === 'Sold' ? 'status-sold' : 'status-closed'}`}><i />{batch.status}</span></div><span className="batch-type">{batch.type.toUpperCase()} FLOCK</span><h3>{batch.batchName}</h3><p>{batch.notes || 'No batch notes added yet.'}</p><div className="batch-stats"><div><small>Birds remaining</small><strong>{remainingBirds(batch).toLocaleString()}</strong></div><div><small>Age</small><strong>{age} <em>days</em></strong></div><div><small>Started</small><strong>{shortDate(batch.startDate)}</strong></div></div><div className="batch-losses">{batch.totalChicks.toLocaleString()} placed · {(Number(batch.deadChicks) || 0).toLocaleString()} lost · {(Number(batch.soldChicks) || 0).toLocaleString()} sold</div><div className="batch-cost"><span>Total farm cost</span><strong>{money(costs)}</strong></div><div className="batch-cost"><span>Sales income · {batchSales.length} sale{batchSales.length === 1 ? '' : 's'}</span><strong>{money(batchIncome)}</strong></div><div className="batch-card-actions"><button className="batch-card-link" onClick={() => onSelect(batch.id)}>View batch expenses <ChevronRight size={15} /></button>{isAdmin && <button className="btn btn-outline btn-sm" onClick={() => onEditBatch(batch)}><Pencil size={14} /> Edit batch</button>}{isAdmin && batch.status === 'Active' && remainingBirds(batch) > 0 && <button className="btn btn-outline btn-sm" onClick={() => onRecordSale(batch.id)}>Record sale</button>}</div></article>;
  })}{!batches.length && (isAdmin ? <button className="empty-batch" onClick={() => onOpen('batch')}><Plus size={19} /><span>Create your first flock</span></button> : <div className="empty-batch"><span>No batches recorded yet.</span></div>)}</div></>;
}
function SalesPage({ sales, batches, onRecordSale, isAdmin }: { sales: Sale[]; batches: Batch[]; onRecordSale: (batchId?: string) => void; isAdmin: boolean }) {
  const totalIncome = sales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const totalBirds = sales.reduce((sum, sale) => sum + Number(sale.quantitySold || 0), 0);
  const sortedSales = [...sales].sort((a, b) => b.date.localeCompare(a.date));
  const activeBatches = batches.filter((batch) => batch.status === 'Active' && remainingBirds(batch) > 0);
  return <><PageHeading eyebrow="FARM INCOME" title="Sales & income" subtitle={isAdmin ? 'Record partial or full batch sales and see what each flock has earned.' : 'Review sales and income recorded for every batch.'} action={isAdmin ? <button className="btn btn-primary" onClick={() => onRecordSale()} disabled={!activeBatches.length}><Plus size={17} /> Record sale</button> : undefined} /><div className="batch-overview"><div><span>Total sales income</span><strong>{money(totalIncome)}</strong><small>all recorded sales</small></div><div><span>Birds sold</span><strong>{totalBirds.toLocaleString()}</strong><small>across all batches</small></div><div><span>Recorded transactions</span><strong>{sales.length}</strong><small>sale entries</small></div></div><section className="panel expense-panel"><div className="panel-head"><div><span className="eyebrow">SALES LEDGER</span><h3>Batch sales</h3></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Batch</th><th>Birds sold</th><th>Price per bird</th><th>Total income</th><th>Buyer</th><th>Notes</th></tr></thead><tbody>{sortedSales.length ? sortedSales.map((sale) => <tr key={sale.id}><td className="muted-cell">{shortDate(sale.date)}</td><td><strong>{batches.find((batch) => batch.id === sale.batchId)?.batchName || 'Batch removed'}</strong></td><td>{sale.quantitySold.toLocaleString()}</td><td>{money(sale.pricePerBird)}</td><td className="amount-cell">{money(sale.total)}</td><td className="muted-cell">{sale.buyer || '—'}</td><td className="muted-cell">{sale.note || '—'}</td></tr>) : <tr><td colSpan={7}><div className="table-empty"><Wallet size={20} /><span>No sales recorded yet. Add a sale from an active batch.</span></div></td></tr>}</tbody></table></div><div className="table-foot"><span>{sales.length} {sales.length === 1 ? 'sale' : 'sales'} shown</span><strong>Total income <b>{money(totalIncome)}</b></strong></div></section><section className="panel expense-panel"><div className="panel-head"><div><span className="eyebrow">BATCH TOTALS</span><h3>Income by flock</h3></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Batch</th><th>Birds placed</th><th>Birds sold</th><th>Remaining</th><th>Sales income</th></tr></thead><tbody>{batches.map((batch) => { const batchIncome = sales.filter((sale) => sale.batchId === batch.id).reduce((sum, sale) => sum + sale.total, 0); return <tr key={batch.id}><td><strong>{batch.batchName}</strong></td><td>{batch.totalChicks.toLocaleString()}</td><td>{(Number(batch.soldChicks) || 0).toLocaleString()}</td><td>{remainingBirds(batch).toLocaleString()}</td><td className="amount-cell">{money(batchIncome)}</td></tr>; })}{!batches.length && <tr><td colSpan={5}><div className="table-empty">Create a batch before tracking sales.</div></td></tr>}</tbody></table></div></section></>;
}
function ReportsPage({ period, setPeriod, batch, setBatch, batches, expenses, allExpenses, onExportPdf, onExportExcel }: { period: string; setPeriod: (v: string) => void; batch: string; setBatch: (v: string) => void; batches: Batch[]; expenses: Expense[]; allExpenses: Expense[]; onExportPdf: (rows: Expense[], label: string) => void; onExportExcel: (rows: Expense[], filename: string) => void }) {
  const categories = categorySummary(expenses); const total = safeSum(expenses);
  return <><PageHeading eyebrow="FARM FINANCIALS" title="Reports" subtitle="See where the farm budget is going, day by day or batch by batch." action={<div className="report-export"><button className="btn btn-quiet btn-sm" onClick={() => onExportPdf(expenses, `${period} Farm Report`)}><FileText size={15} /> PDF</button><button className="btn btn-primary" onClick={() => onExportExcel(expenses, `tmo-${period.toLowerCase()}-report.xlsx`)}><FileSpreadsheet size={15} /> Export report</button></div>} /><section className="report-controls panel"><div><span className="eyebrow">REPORT PERIOD</span><div className="period-tabs">{['Daily', 'Weekly', 'Monthly', 'Per Batch'].map((item) => <button key={item} className={period === item ? 'selected' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div></div>{period === 'Per Batch' && <label className="batch-select-label">Choose a batch<select value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">All batch records</option>{batches.map((item) => <option key={item.id} value={item.id}>{item.batchName}</option>)}</select></label>}</section><div className="report-highlight"><div className="report-highlight-icon"><Wallet size={20} /></div><div><span>TOTAL EXPENSES · {period.toUpperCase()}</span><strong>{money(total)}</strong><small>{expenses.length} recorded purchase{expenses.length === 1 ? '' : 's'} in this report</small></div><div className="report-highlight-side"><span>All-time farm spend</span><strong>{money(safeSum(allExpenses))}</strong></div></div><div className="report-layout"><section className="panel report-breakdown"><div className="panel-head"><div><span className="eyebrow">SPENDING MIX</span><h3>Category breakdown</h3></div></div>{categories.length ? categories.map((row, index) => <div className="breakdown-row" key={row.category}><div className="breakdown-head"><span><i style={{ background: CATEGORY_SWATCH[row.category] }} />{row.category}</span><strong>{money(row.amount)} <small>{total ? Math.round(row.amount / total * 100) : 0}%</small></strong></div><div className="breakdown-track"><span style={{ width: `${total ? row.amount / total * 100 : 0}%`, background: CATEGORY_SWATCH[row.category] }} /></div></div>) : <div className="empty-chart"><span>No expenses in this period.</span></div>}</section><section className="panel report-insight"><span className="eyebrow">FARM NOTE</span><div className="insight-icon"><Sprout size={21} /></div><h3>Small steps add up.</h3><p>Keep recording purchases and usage to spot changes in your costs early and plan the next flock with confidence.</p><div className="insight-stats"><span><b>{categories.length}</b> categories tracked</span><span><b>{expenses.length}</b> transactions</span></div></section></div><section className="panel report-list"><div className="panel-head"><div><span className="eyebrow">TRANSACTION DETAIL</span><h3>Expense entries</h3></div><span className="report-period-tag">{period} report</span></div><ExpenseTable rows={expenses} batches={batches} compact /></section></>;
}
function UsersPage({ workers, error, busy, onSetStatus }: { workers: WorkerAccount[]; error: string; busy: boolean; onSetStatus: (worker: WorkerAccount, status: WorkerStatus) => void }) {
  return <><PageHeading eyebrow="ADMINISTRATION" title="Worker access" subtitle="Manage worker accounts and control read-only access to all farm records." /><section className="panel worker-users-panel"><div className="panel-head"><div><span className="eyebrow">WORKER ACCOUNTS</span><h3>{workers.length} registered · access is available immediately</h3></div></div>{error && <div className="form-error" role="alert">{error}</div>}{workers.length ? <div className="worker-users-list">{workers.map((worker) => <article className="worker-user-row" key={worker.uid}><span className="worker-user-avatar">{worker.name.slice(0, 1).toUpperCase()}</span><div className="worker-user-info"><strong>{worker.name}</strong><span>{worker.email}</span><small>Registered {worker.createdAt ? shortDate(worker.createdAt.slice(0, 10)) : 'date unavailable'}</small></div><span className={`status-badge ${worker.status !== 'disabled' ? 'status-ok' : 'status-closed'}`}><i />{worker.status === 'disabled' ? 'disabled' : 'active'}</span>{worker.status !== 'disabled' ? <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => onSetStatus(worker, 'disabled')}>Revoke access</button> : <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onSetStatus(worker, 'approved')}>Restore access</button>}</article>)}</div> : !error && <div className="table-empty"><UserRound size={20} /><span>No worker registrations yet.</span></div>}<p className="worker-access-note"><ShieldCheck size={15} /> Workers get immediate read-only access to farm records, including expenses and sales. Admins can revoke or restore access; workers cannot add, edit, delete or clear records.</p></section></>;
}

function SettingsPage({ user, onLogout, firebaseReady, firebaseProjectId, data, isAdmin, passwordConfigured, passwordLoadError, clearTarget, passwordMode, clearPassword, setClearPassword, newPassword, setNewPassword, confirmPassword, setConfirmPassword, currentPassword, setCurrentPassword, onClearTarget, onChangePassword, onResetPassword, onClear, onSavePassword, busy }: {
  user: FarmUser; onLogout: () => void; firebaseReady: boolean; firebaseProjectId: string; data: FarmSnapshot; isAdmin: boolean;
  passwordConfigured: boolean | null; passwordLoadError: string; clearTarget: FarmDataSection | 'all' | null;
  passwordMode: 'verify' | 'setup' | 'change' | 'reset' | null; clearPassword: string; setClearPassword: (value: string) => void;
  newPassword: string; setNewPassword: (value: string) => void; confirmPassword: string; setConfirmPassword: (value: string) => void;
  currentPassword: string; setCurrentPassword: (value: string) => void; onClearTarget: (target: FarmDataSection | 'all' | null) => void;
  onChangePassword: () => void; onResetPassword: () => void; onClear: () => void; onSavePassword: () => void; busy: boolean;
}) {
  const sections: { key: FarmDataSection; title: string; count: number; note: string }[] = [
    { key: 'expenses', title: 'Expenses', count: data.expenses.length, note: 'Receipt files, if any, are left untouched; inventory balances are left as-is.' },
    { key: 'inventory', title: 'Inventory', count: data.inventory.length, note: 'Deletes inventory items; usage history is retained.' },
    { key: 'batches', title: 'Batches', count: data.batches.length, note: 'Deletes flock records and their linked sale entries; expenses and other logs are retained.' },
    { key: 'usage', title: 'Usage', count: data.usage.length, note: 'Deletes usage history; current stock balances are left as-is.' },
    { key: 'labour', title: 'Labour logs', count: data.labour.length, note: 'Deletes labour activity records.' },
    { key: 'mortality', title: 'Mortality logs', count: data.mortality.length, note: 'Deletes mortality records and resets batch dead-bird counters to zero.' },
    { key: 'sales', title: 'Sales', count: data.sales.length, note: 'Deletes sales history, resets sold-bird counters, and reopens batches marked Sold.' },
  ];
  const targetName = clearTarget === 'all' ? 'All farm data' : sections.find((section) => section.key === clearTarget)?.title ?? '';
  const dismissPasswordDialog = () => onClearTarget(null);
  return <>
    <PageHeading eyebrow="YOUR FARM ACCOUNT" title="Settings & profile" subtitle="Farm details, access level, and app connection status." />
    {isAdmin && <section className="panel clear-data-panel">
      <div className="clear-panel-top"><div><span className="eyebrow">ADMIN CONTROLS</span><h3>Clear farm data</h3></div>{passwordConfigured && <div className="clear-password-actions"><button className="btn btn-outline btn-sm" onClick={onChangePassword} disabled={busy || Boolean(passwordLoadError)}><KeyRound size={15} /> Change clear password</button><button className="clear-reset-link" onClick={onResetPassword} disabled={busy || Boolean(passwordLoadError)}>Forgot it? Reset</button></div>}</div>
      <p className="clear-data-intro">Clear one section or all farm records. These actions cannot be undone. Your Admin profile and Firebase sign-in account are preserved.</p>
      <div className="clear-password-status" role="status">{passwordLoadError ? <><AlertTriangle size={15} /> Password settings unavailable: {passwordLoadError}</> : passwordConfigured === null ? 'Checking the saved clear-password settings…' : passwordConfigured ? <><ShieldCheck size={15} /> Clear password is set and will be required for every clear.</> : <><KeyRound size={15} /> Set a persistent password the first time you choose a clear action.</>}</div>
      <div className="clear-section-list">{sections.map((section) => <div className="clear-section-row" key={section.key}><div><strong>{section.title}</strong><span>{section.count} {section.count === 1 ? 'record' : 'records'} · {section.note}</span></div><button className="btn btn-outline btn-sm" onClick={() => onClearTarget(section.key)} disabled={busy || passwordConfigured === null || Boolean(passwordLoadError)}>Clear section</button></div>)}</div>
      <div className="clear-all-row"><div><strong>Clear all farm data</strong><span>Deletes all six Firestore farm sections. Any receipt files are left untouched; Admin access is preserved.</span></div><button className="btn btn-danger" onClick={() => onClearTarget('all')} disabled={busy || passwordConfigured === null || Boolean(passwordLoadError)}>Clear all farm data</button></div>
    </section>}
    <div className="settings-layout"><section className="panel profile-panel"><div className="profile-cover"><div className="profile-avatar">{user.name.slice(0, 1).toUpperCase()}</div></div><div className="profile-body"><span className="eyebrow">SIGNED IN AS</span><h2>{user.name}</h2><p>{user.email}</p><span className="role-chip role-admin"><ShieldCheck size={14} />Admin access</span><div className="profile-divider" /><div className="profile-detail"><span>Farm</span><strong>TMO Farms</strong></div><div className="profile-detail"><span>Account email</span><strong>{user.email}</strong></div><div className="profile-detail"><span>Permissions</span><strong>Full farm access</strong></div><button className="btn btn-outline signout-btn" onClick={onLogout}><LogOut size={16} /> Sign out</button></div></section>
      <div className="settings-side"><section className="panel connection-card"><span className="connection-icon"><Cloud size={20} /></span><span className="eyebrow">DATA CONNECTION</span><h3>{firebaseReady ? 'Firebase is configured' : 'Firebase configuration required'}</h3><p>{firebaseReady ? 'Farm records are connected to the Firebase project shown below. Compare this ID with the project that contains your records.' : 'Farm access is disabled until Firebase is configured for this deployment.'}</p>{firebaseReady && <div className="profile-detail"><span>Firebase project ID</span><strong className="project-id">{firebaseProjectId}</strong></div>}<span className={`connection-status ${firebaseReady ? 'connected' : 'demo'}`}><i />{firebaseReady ? 'Configured' : 'Unavailable'}</span></section>
      <section className="panel settings-note"><div className="settings-note-icon"><ShieldCheck size={18} /></div><div><strong>Admin-only access</strong><p>Only accounts with a matching Firebase UID document in the Firestore <code>admins</code> collection can open this farm logbook. Add or remove admin access in Firebase Console.</p></div></section><div className="farm-brand-card"><img className="farm-brand-card-image" src="/tmo-farms-logo.webp" alt="TMO Farms logo" /><div><span>FARM BRAND</span><strong>TMO Farms</strong><small>Official poultry logbook mark</small></div></div></div>
    </div>
    {passwordMode && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) dismissPasswordDialog(); }}><section className="modal-card clear-confirm-card" role="dialog" aria-modal="true" aria-labelledby="clear-confirm-title"><div className="modal-head"><div><span className="eyebrow">ADMIN PASSWORD</span><h2 id="clear-confirm-title">{passwordMode === 'setup' ? 'Create a clear password' : passwordMode === 'change' ? 'Change clear password' : passwordMode === 'reset' ? 'Reset clear password' : `Confirm clearing ${targetName}?`}</h2></div><button className="icon-btn" onClick={dismissPasswordDialog} aria-label="Close dialog" disabled={busy}><X size={19} /></button></div>
      <div className="confirm-delete"><div className="delete-warning">{passwordMode === 'verify' ? <AlertTriangle size={20} /> : <KeyRound size={20} />}</div>
        {passwordMode === 'setup' && <><p>Create a password of at least 8 characters. A salted password hash is saved in Firestore so it remains in place after logout and on other devices. Creating it does not delete anything; you will enter it once more to confirm this action.</p><label>New clear password<input type="password" autoFocus autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label></>}
        {passwordMode === 'change' && <><p>Enter the current clear password, then choose a replacement. The updated salted hash will persist in Firestore.</p><label>Current clear password<input type="password" autoFocus autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label>New clear password<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label></>}
        {passwordMode === 'reset' && <><p>Verify your Firebase Admin account password, then choose a new clear password. This does not change your Firebase sign-in password or clear farm data.</p><label>Firebase account password<input type="password" autoFocus autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label>New clear password<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><label>Confirm new clear password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label></>}
        {passwordMode === 'verify' && <><p>{clearTarget === 'all' ? 'This permanently deletes expenses, inventory, batches, usage, labour and mortality records from Firestore. Any receipt files are left untouched. Admin profiles and Firebase Auth accounts are preserved.' : sections.find((section) => section.key === clearTarget)?.note} This cannot be undone.</p><label>Enter the persistent clear password<input type="password" autoFocus autoComplete="current-password" value={clearPassword} onChange={(event) => setClearPassword(event.target.value)} /></label></>}
        <div className="modal-footer"><span /><div><button className="btn btn-quiet" onClick={dismissPasswordDialog} disabled={busy}>Cancel</button>{passwordMode === 'verify' ? <button className="btn btn-danger" onClick={onClear} disabled={busy || !clearPassword}>{busy ? 'Clearing…' : `Clear ${clearTarget === 'all' ? 'all data' : targetName}`}</button> : <button className="btn btn-primary" onClick={onSavePassword} disabled={busy || newPassword.length < 8 || newPassword !== confirmPassword || ((passwordMode === 'change' || passwordMode === 'reset') && !currentPassword)}>{busy ? 'Saving…' : passwordMode === 'setup' ? 'Save password' : passwordMode === 'change' ? 'Change password' : 'Reset password'}</button>}</div></div>
      </div></section></div>}
  </>;
}
function FarmModal({ modal, form, setField, data, busy, pickedFile, preview, ocrBusy, onReceipt, onClose, onExpense, onSale, onUsage, onBatch, onStock, onEdit, onDelete, isAdmin }: { modal: ModalName; form: Record<string, string>; setField: (key: string, value: string) => void; data: FarmSnapshot; busy: boolean; pickedFile: File | null; preview: string; ocrBusy: boolean; onReceipt: (file?: File) => void; onClose: () => void; onExpense: (e: FormEvent) => void; onSale: (e: FormEvent) => void; onUsage: (e: FormEvent) => void; onBatch: (e: FormEvent) => void; onStock: (e: FormEvent) => void; onEdit: (e: FormEvent) => void; onDelete: () => void; isAdmin: boolean }) {
  if (!modal) return null;
  const title = { expense: 'Add a farm expense', sale: 'Record a batch sale', usage: 'Record stock usage', batch: 'Start a new batch', editBatch: 'Edit saved batch', stock: 'Add stock to inventory', edit: 'Edit expense details', delete: 'Remove this expense?' }[modal];
  const batchSelect = <label>Batch<select value={form.batchId} onChange={(e) => setField('batchId', e.target.value)}><option value="">No batch selected</option>{data.batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchName} · {batch.type}</option>)}</select></label>;
  const dateField = <label>Date<input type="date" value={form.date ?? todayISO()} onChange={(e) => setField('date', e.target.value)} required /></label>;
  return <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className={`modal-card ${modal === 'expense' || modal === 'edit' ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><span className="eyebrow">TMO FARMS · {modal === 'expense' ? 'PURCHASES' : modal === 'sale' ? 'BATCH SALES' : modal === 'usage' ? 'STOCK MOVEMENT' : modal === 'batch' ? 'FLOCK MANAGEMENT' : modal === 'delete' ? 'CONFIRM ACTION' : 'INVENTORY'}</span><h2 id="modal-title">{title}</h2></div><button className="icon-btn" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
    {(modal === 'expense' || modal === 'edit') && (!form.category && modal === 'expense' ? <div className="modal-form">
      <p className="muted-cell">Choose what you are recording to open the matching expense form.</p>
      <div className="expense-category-chooser">{CATEGORIES.map((category) => <button type="button" className="btn btn-outline" key={category} onClick={() => {
        setField('category', category);
        setField('productName', category === 'Farm Space Rent' ? 'Farm rent' : '');
        setField('quantity', ['Labour', 'Farm Space Rent'].includes(category) ? '1' : '1');
        setField('unit', category === 'External Heat Source' ? 'bags' : category === 'Day-Old Chicks' ? 'pcs' : 'bags');
        setField('price', '');
      }}>{category}</button>)}</div>
      <div className="modal-footer"><span /><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button></div>
    </div> : <form className="modal-form" onSubmit={modal === 'expense' ? onExpense : onEdit}>
      <div className="expense-form-category"><div><span className="eyebrow">EXPENSE CATEGORY</span><strong>{form.category}</strong></div>{modal === 'edit' ? <label>Change category<select value={form.category} onChange={(event) => {
        const category = event.target.value as ExpenseCategory;
        setField('category', category);
        setField('productName', category === 'Farm Space Rent' ? 'Farm rent' : '');
        setField('quantity', '1');
        setField('unit', category === 'External Heat Source' ? 'bags' : category === 'Day-Old Chicks' ? 'pcs' : 'bags');
        setField('price', '');
      }}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label> : <button type="button" className="btn btn-quiet btn-sm" onClick={() => setField('category', '')}>Change category</button>}</div>
      <div className="form-grid">
        <label className="span-two">{form.category === 'Feed' ? 'Feed product' : form.category === 'Drugs/Vaccines' ? 'Drug or vaccine' : form.category === 'Day-Old Chicks' ? 'Chick type or source' : form.category === 'Equipment' ? 'Equipment or item' : form.category === 'Labour' ? 'Work or service' : form.category === 'External Heat Source' ? 'Heat source' : form.category === 'Farm Space Rent' ? 'Farm space / rent description' : 'Expense description'}
          {form.category === 'External Heat Source' ? <select autoFocus value={form.productName} onChange={(event) => { setField('productName', event.target.value); setField('unit', event.target.value === 'Gas' ? 'kg' : 'bags'); }} required><option value="">Choose Charcoal or Gas</option><option>Charcoal</option><option>Gas</option></select> : <input autoFocus value={form.productName} onChange={(event) => setField('productName', event.target.value)} placeholder={form.category === 'Farm Space Rent' ? 'e.g. poultry house lease' : form.category === 'Labour' ? 'e.g. cleaning or repairs' : 'Enter a description'} required />}
        </label>
        {!['Labour', 'Farm Space Rent'].includes(form.category) && <label>{form.category === 'Day-Old Chicks' ? 'Number of chicks' : form.category === 'External Heat Source' ? (form.productName === 'Gas' ? 'Quantity of gas' : 'Number of charcoal bags') : 'Quantity'}<div className="input-with-unit"><input type="number" min="0.01" step="any" value={form.quantity} onChange={(event) => setField('quantity', event.target.value)} required /><select aria-label="Purchase unit" value={form.unit} disabled={form.category === 'External Heat Source'} onChange={(event) => setField('unit', event.target.value)}>{(form.category === 'External Heat Source' ? ['bags', 'kg'] : form.category === 'Day-Old Chicks' ? ['pcs'] : UNITS).map((unit) => <option key={unit}>{unit}</option>)}</select></div></label>}
        <label>{['Labour', 'Farm Space Rent'].includes(form.category) ? 'Amount paid (₦)' : form.category === 'External Heat Source' ? `Price per ${form.unit === 'kg' ? 'kg' : 'bag'}` : form.category === 'Day-Old Chicks' ? 'Price per chick' : 'Price per unit (₦)'}<input type="number" min="0" step="any" value={form.price} onChange={(event) => setField('price', event.target.value)} placeholder="0" required /></label>
        <label>Total amount<div className="total-input"><span>₦</span><input type="number" value={form.total || (['Labour', 'Farm Space Rent'].includes(form.category) ? form.price : '')} readOnly aria-label="Calculated total" /><small>AUTO</small></div></label>
        <label>{form.category === 'Farm Space Rent' ? 'Landlord / paid to' : form.category === 'Labour' ? 'Worker / paid to' : 'Supplier'}<input value={form.supplier} onChange={(event) => setField('supplier', event.target.value)} placeholder={form.category === 'Farm Space Rent' ? 'Landlord name' : 'Name'} /></label>
        {dateField}{form.category !== 'Farm Space Rent' && batchSelect}
        <label className="span-two">{form.category === 'Farm Space Rent' ? 'Rent period or details' : 'Notes'} <span className="optional-label">Optional</span><textarea rows={2} value={form.note} onChange={(event) => setField('note', event.target.value)} placeholder={form.category === 'Farm Space Rent' ? 'e.g. annual rent, paid through December' : 'Anything to remember about this expense?'} /></label>
      </div>
      {modal === 'expense' && <div className="receipt-upload"><div className="receipt-title"><span className="receipt-icon"><Camera size={17} /></span><div><strong>Receipt photo</strong><small>Optional · scanned in your browser to suggest details</small></div><span className="optional-label">Optional</span></div><label className="upload-zone"><input type="file" accept="image/*" capture="environment" onChange={(event) => onReceipt(event.target.files?.[0])} /><span className="upload-symbol"><Upload size={18} /></span><span><strong>{pickedFile ? pickedFile.name : 'Upload a receipt or take a photo'}</strong><small>{ocrBusy ? 'Reading receipt text…' : 'JPG, PNG · Tesseract OCR runs in your browser'}</small></span>{ocrBusy ? <span className="scan-spinner" /> : <span className="upload-action">Browse</span>}</label>{preview && <div className="receipt-preview"><img src={preview} alt="Receipt preview" /><div><strong>Receipt added</strong><span>Review any OCR suggestions above before saving.</span></div></div>}{form.ocrText && <details className="ocr-details"><summary><Check size={14} /> OCR text scanned · tap to review</summary><pre>{form.ocrText}</pre></details>}</div>}
      <div className="modal-footer"><span className="modal-foot-hint"><ShieldCheck size={14} /> {['Labour', 'Farm Space Rent'].includes(form.category) ? 'This expense does not change inventory.' : 'Stock increases when this purchase is saved.'}</span><div><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || ocrBusy}>{busy ? 'Saving…' : modal === 'edit' ? 'Save changes' : 'Save expense'}<ChevronRight size={16} /></button></div></div>
    </form>)}
    {modal === 'sale' && <form className="modal-form" onSubmit={onSale}><div className="form-grid"><label className="span-two">Batch<select value={form.batchId} onChange={(event) => setField('batchId', event.target.value)} required>{data.batches.filter((batch) => batch.status === 'Active' && remainingBirds(batch) > 0).map((batch) => <option key={batch.id} value={batch.id}>{batch.batchName} · {remainingBirds(batch).toLocaleString()} birds available</option>)}</select></label><label>Birds sold<input type="number" min="1" step="1" max={remainingBirds(data.batches.find((batch) => batch.id === form.batchId) || { totalChicks: 0 })} value={form.quantitySold} onChange={(event) => setField('quantitySold', event.target.value)} required /></label><label>Price per bird (₦)<input type="number" min="0.01" step="any" value={form.pricePerBird} onChange={(event) => setField('pricePerBird', event.target.value)} placeholder="0" required /></label><label>Total sale amount<div className="total-input"><span>₦</span><input type="number" value={form.total} readOnly aria-label="Calculated sale total" /><small>AUTO</small></div></label>{dateField}<label>Buyer <span className="optional-label">Optional</span><input value={form.buyer} onChange={(event) => setField('buyer', event.target.value)} placeholder="Buyer name" /></label><label className="span-two">Notes <span className="optional-label">Optional</span><textarea rows={2} value={form.note} onChange={(event) => setField('note', event.target.value)} placeholder="Payment details or sale notes" /></label></div><div className="modal-footer"><span className="modal-foot-hint"><ShieldCheck size={14} /> Sale quantity reduces the batch birds remaining.</span><div><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || !data.batches.some((batch) => batch.status === 'Active' && remainingBirds(batch) > 0)}>{busy ? 'Saving…' : 'Record sale'}<ChevronRight size={16} /></button></div></div></form>}
    {modal === 'usage' && <form className="modal-form" onSubmit={onUsage}><div className="form-grid"><label className="span-two">Product<select value={form.inventoryId} onChange={(e) => setField('inventoryId', e.target.value)} disabled={!data.inventory.length}>{data.inventory.length ? data.inventory.map((item) => <option key={item.id} value={item.id}>{item.productName} · {item.currentStock} {item.unit} available</option>) : <option value="">No inventory items yet — add stock first</option>}</select></label><label>Quantity used<input type="number" min="0.01" step="any" max={data.inventory.find((item) => item.id === form.inventoryId)?.currentStock ?? 0} value={form.quantityUsed} onChange={(e) => setField('quantityUsed', e.target.value)} required disabled={!data.inventory.length} /></label>{dateField}{batchSelect}<label className="span-two">Note <span className="optional-label">Optional</span><textarea rows={3} value={form.note} onChange={(e) => setField('note', e.target.value)} placeholder="What was this used for?" /></label></div><div className="stock-available"><Package size={16} /> Available stock: <strong>{data.inventory.find((item) => item.id === form.inventoryId)?.currentStock ?? 0} {data.inventory.find((item) => item.id === form.inventoryId)?.unit ?? ''}</strong><span>{data.inventory.length ? 'Stock cannot go below zero.' : 'Add an inventory item before recording usage.'}</span></div><div className="modal-footer"><span /><div><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || !data.inventory.length}>{busy ? 'Saving…' : 'Record usage'}<ChevronRight size={16} /></button></div></div></form>}
    {(modal === 'batch' || modal === 'editBatch') && <form className="modal-form" onSubmit={onBatch}><div className="form-grid"><label className="span-two">Batch name<input autoFocus value={form.batchName} onChange={(e) => setField('batchName', e.target.value)} placeholder="e.g. Batch 4" required /></label><label>Flock type<select value={form.type} onChange={(e) => setField('type', e.target.value)}><option>Broiler</option><option>Layer</option></select></label><label>Total chicks<input type="number" min="1" step="1" value={form.totalChicks} onChange={(e) => setField('totalChicks', e.target.value)} placeholder="500" required /></label><label>Start date<input type="date" value={form.startDate} onChange={(e) => setField('startDate', e.target.value)} required /></label><label>Status<select value={form.status} onChange={(e) => setField('status', e.target.value)}>{(['Active', 'Sold', 'Closed'] as BatchStatus[]).map((status) => <option key={status}>{status}</option>)}</select></label><label className="span-two">Notes <span className="optional-label">Optional</span><textarea rows={3} value={form.notes} onChange={(e) => setField('notes', e.target.value)} placeholder="House location, source, or flock notes" /></label></div><div className="modal-footer"><span /><div><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : modal === 'editBatch' ? 'Save batch changes' : 'Create batch'}<ChevronRight size={16} /></button></div></div></form>}
    {modal === 'stock' && <form className="modal-form" onSubmit={onStock}><div className="stock-mode"><span>{form.createNew === 'true' ? 'Create a new inventory item' : 'Add to existing stock'}</span><button type="button" onClick={() => setField('createNew', form.createNew === 'true' ? 'false' : 'true')}>{form.createNew === 'true' ? 'Choose existing' : '+ Add a new item'}</button></div>{form.createNew === 'true' ? <div className="form-grid"><label className="span-two">Product name<input autoFocus value={form.productName} onChange={(e) => setField('productName', e.target.value)} placeholder="e.g. Layer pellets" /></label><label>Category<select value={form.category} onChange={(e) => setField('category', e.target.value)}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label><label>Unit<select value={form.unit} onChange={(e) => setField('unit', e.target.value)}>{UNITS.map((unit) => <option key={unit}>{unit}</option>)}</select></label><label>Low-stock level<input type="number" min="0" step="any" value={form.lowStockLevel} onChange={(e) => setField('lowStockLevel', e.target.value)} /></label><label>Quantity to add<input type="number" min="0.01" step="any" value={form.quantity} onChange={(e) => setField('quantity', e.target.value)} placeholder="0" required /></label><label>Date added<input type="date" value={form.date} onChange={(e) => setField('date', e.target.value)} required /></label></div> : <div className="form-grid"><label className="span-two">Inventory item<select value={form.inventoryId} onChange={(e) => setField('inventoryId', e.target.value)}>{data.inventory.map((item) => <option key={item.id} value={item.id}>{item.productName} · {item.currentStock} {item.unit}</option>)}</select></label><label>Quantity to add<input type="number" min="0.01" step="any" value={form.quantity} onChange={(e) => setField('quantity', e.target.value)} placeholder="0" required /></label><label>Date added<input type="date" value={form.date} onChange={(e) => setField('date', e.target.value)} required /></label></div>}<div className="modal-footer"><span /><div><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Update stock'}<ChevronRight size={16} /></button></div></div></form>}
    {modal === 'delete' && <div className="confirm-delete"><div className="delete-warning"><AlertTriangle size={20} /></div><p>This removes the expense entry and adjusts the matching inventory balance. This can't be undone.</p>{!isAdmin && <span className="form-error">Only Admins can delete expenses.</span>}<div className="modal-footer"><span /><div><button className="btn btn-quiet" onClick={onClose}>Keep expense</button><button className="btn btn-danger" onClick={onDelete} disabled={busy || !isAdmin}>{busy ? 'Deleting…' : 'Delete expense'}</button></div></div></div>}
    </section></div>;
}

export default App;
