import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, getFirestore, limit, query, runTransaction, setDoc, where } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import type { Expense, FarmSnapshot, FarmUser, InventoryItem, Usage } from './data';
import { emptySnapshot, newId } from './data';
import { inventoryIdFor } from './farmLogic';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  ...(env.VITE_FIREBASE_MEASUREMENT_ID ? { measurementId: env.VITE_FIREBASE_MEASUREMENT_ID } : {}),
};
export const firebaseReady = [config.apiKey, config.authDomain, config.projectId, config.storageBucket, config.messagingSenderId, config.appId].every(Boolean);
const app = firebaseReady ? (getApps()[0] ?? initializeApp(config)) : null;
if (app && config.measurementId && typeof window !== 'undefined') {
  void isSupported().then((supported) => {
    if (supported) getAnalytics(app);
  }).catch(() => undefined);
}
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
export const storage = app ? getStorage(app) : null;

export const loginWithFirebase = async (email: string, password: string): Promise<FarmUser> => {
  if (!auth || !db) throw new Error('Firebase is not configured yet.');
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const profile = await getDoc(doc(db, 'users', credential.user.uid));
  if (!profile.exists()) {
    await signOut(auth).catch(() => undefined);
    throw new Error('Your account has no farm profile. Ask an administrator to configure your access.');
  }
  const saved = profile.data();
  if (saved.role !== 'Admin' && saved.role !== 'Worker') {
    await signOut(auth).catch(() => undefined);
    throw new Error('Your farm account has no valid role. Ask an administrator to review your access.');
  }
  const role = saved.role as FarmUser['role'];
  return { email: credential.user.email ?? email, name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim() : email.split('@')[0], role, uid: credential.user.uid };
};
export const logoutFirebase = async () => { if (auth) await signOut(auth); };
export const subscribeAuth = (callback: (user: FarmUser | null) => void) => auth ? onAuthStateChanged(auth, async (user) => {
  if (!user) { callback(null); return; }
  try {
    const profile = await getDoc(doc(db!, 'users', user.uid));
    if (!profile.exists()) {
      await signOut(auth!).catch(() => undefined);
      callback(null);
      return;
    }
    const data = profile.data();
    if (data.role !== 'Admin' && data.role !== 'Worker') {
      await signOut(auth!).catch(() => undefined);
      callback(null);
      return;
    }
    callback({ email: user.email ?? '', name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : user.email?.split('@')[0] || 'Farm user', role: data.role as FarmUser['role'], uid: user.uid });
  } catch { callback(null); }
}) : () => undefined;

export const loadCloudSnapshot = async (): Promise<FarmSnapshot> => {
  if (!db) return emptySnapshot();
  const names = ['expenses', 'inventory', 'batches', 'usage'] as const;
  const sets = await Promise.all(names.map((name) => getDocs(collection(db!, name))));
  const rows = sets.map((snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  return { expenses: rows[0] as Expense[], inventory: rows[1] as InventoryItem[], batches: rows[2] as FarmSnapshot['batches'], usage: rows[3] as Usage[] };
};
const userPath = (uid?: string) => uid || 'local-user';
export const createCloudExpense = async (expense: Expense, uid?: string, file?: File): Promise<Expense> => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  let receiptImageUrl = expense.receiptImageUrl;
  if (file && storage) {
    const fileRef = ref(storage, `receipts/${userPath(uid)}/${expense.id}-${file.name}`);
    await uploadBytes(fileRef, file);
    receiptImageUrl = await getDownloadURL(fileRef);
  }
  const inventoryQuery = query(collection(db, 'inventory'), where('productNameKey', '==', expense.productName.trim().toLowerCase()), limit(1));
  let inventoryMatches = await getDocs(inventoryQuery);
  if (inventoryMatches.empty) {
    inventoryMatches = await getDocs(query(collection(db, 'inventory'), where('productName', '==', expense.productName), limit(1)));
  }
  const invRef = inventoryMatches.empty ? doc(db, 'inventory', inventoryIdFor(expense.productName)) : inventoryMatches.docs[0].ref;
  const expenseRef = doc(db, 'expenses', expense.id);
  await runTransaction(db, async (transaction) => {
    const found = inventoryMatches.empty ? null : await transaction.get(invRef);
    if (found?.exists()) {
      const current = found.data();
      transaction.update(invRef, { currentStock: Number(current.currentStock || 0) + expense.quantity, lastUpdated: expense.date });
    } else {
      transaction.set(invRef, { productName: expense.productName, productNameKey: expense.productName.trim().toLowerCase(), category: expense.category, currentStock: expense.quantity, unit: expense.unit, lowStockLevel: Math.max(1, Math.ceil(expense.quantity * 0.2)), lastUpdated: expense.date });
    }
    transaction.set(expenseRef, { ...expense, receiptImageUrl, createdBy: uid || expense.createdBy });
  });
  return { ...expense, receiptImageUrl };
};
export const createCloudUsage = async (usage: Usage, uid?: string): Promise<void> => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  const inventoryRef = doc(db, 'inventory', usage.inventoryId);
  const usageRef = doc(db, 'usage', usage.id);
  await runTransaction(db, async (transaction) => {
    const currentDoc = await transaction.get(inventoryRef);
    if (!currentDoc.exists()) throw new Error('This inventory item no longer exists.');
    const current = Number(currentDoc.data().currentStock || 0);
    if (usage.quantityUsed > current) throw new Error(`Only ${current} is available in stock.`);
    transaction.update(inventoryRef, { currentStock: current - usage.quantityUsed, lastUpdated: usage.date });
    transaction.set(usageRef, { ...usage, createdBy: uid || 'local-user' });
  });
};
export const createCloudBatch = async (batch: FarmSnapshot['batches'][number]) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  await setDoc(doc(db, 'batches', batch.id), batch);
};
export const updateCloudExpense = async (expense: Expense) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  await setDoc(doc(db, 'expenses', expense.id), expense);
};
export const addCloudStock = async (item: InventoryItem, quantity: number) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  await runTransaction(db, async (transaction) => {
    const itemRef = doc(db!, 'inventory', item.id);
    const snapshot = await transaction.get(itemRef);
    if (snapshot.exists()) transaction.update(itemRef, { currentStock: Number(snapshot.data().currentStock || 0) + quantity, lastUpdated: item.lastUpdated });
    else transaction.set(itemRef, item);
  });
};
export const deleteCloudExpense = async (expense: Expense, inventoryId?: string) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  const expenseRef = doc(db, 'expenses', expense.id);
  await runTransaction(db, async (transaction) => {
    if (inventoryId) {
      const inventoryRef = doc(db!, 'inventory', inventoryId);
      const inventoryDoc = await transaction.get(inventoryRef);
      if (inventoryDoc.exists()) transaction.update(inventoryRef, { currentStock: Math.max(0, Number(inventoryDoc.data().currentStock || 0) - expense.quantity), lastUpdated: new Date().toISOString().slice(0, 10) });
    }
    transaction.delete(expenseRef);
  });
};
export const freshUsageId = () => newId();
export const removeCloudAuthListener = (unsubscribe: (() => void) | undefined) => unsubscribe?.();
