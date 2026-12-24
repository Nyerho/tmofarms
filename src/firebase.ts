import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, onAuthStateChanged, reauthenticateWithCredential, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, getFirestore, limit, onSnapshot, query, runTransaction, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { deleteObject, getDownloadURL, getStorage, listAll, ref, uploadBytes, type StorageReference } from 'firebase/storage';
import type { Batch, Expense, FarmSnapshot, FarmUser, InventoryItem, LabourLog, MortalityLog, Sale, Usage, WorkerAccount, WorkerStatus } from './data';
import { emptySnapshot, newId } from './data';
import { applyMortalityToBatch, inventoryIdFor } from './farmLogic';
import { createClearPasswordRecord, verifyClearPasswordRecord } from './clearPasswordCrypto';
import { hasWorkerAccess } from './workerAccess';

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
export const firebaseProjectId = config.projectId || '';
const app = firebaseReady ? (getApps()[0] ?? initializeApp(config)) : null;
if (app && config.measurementId && typeof window !== 'undefined') {
  void isSupported().then((supported) => {
    if (supported) getAnalytics(app);
  }).catch(() => undefined);
}
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
export const storage = app ? getStorage(app) : null;
let workerRegistrationInProgress = false;
let workerProfileUnsubscribe: (() => void) | null = null;

const adminUser = (email: string, uid: string, profile: Record<string, unknown>): FarmUser => ({
  email,
  name: typeof profile.name === 'string' && profile.name.trim()
    ? profile.name.trim()
    : typeof profile.displayName === 'string' && profile.displayName.trim()
      ? profile.displayName.trim()
      : email.split('@')[0],
  role: 'Admin',
  uid,
});

const workerUser = (email: string, uid: string, profile: Record<string, unknown>): FarmUser => ({
  email,
  name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : email.split('@')[0],
  role: 'Worker',
  uid,
});

const resolveFarmUser = async (uid: string, email: string): Promise<FarmUser> => {
  if (!db) throw new Error('Firebase is not configured yet.');
  const adminProfile = await getDoc(doc(db, 'admins', uid));
  if (adminProfile.exists()) return adminUser(email, uid, adminProfile.data());
  const workerProfile = await getDoc(doc(db, 'users', uid));
  if (!workerProfile.exists()) {
    // Public worker registration is open: repair a missing profile as an active worker.
    const name = email.split('@')[0] || 'Worker';
    const profile = { name, email, status: 'approved', createdAt: new Date().toISOString() };
    await setDoc(doc(db, 'users', uid), profile);
    return workerUser(email, uid, profile);
  }
  const profile = workerProfile.data();
  if (!hasWorkerAccess(profile.status)) throw new Error('Your Worker account access is disabled. Contact a farm Admin.');
  return workerUser(email, uid, profile);
};

export const loginWithFirebase = async (email: string, password: string): Promise<FarmUser> => {
  if (!auth || !db) throw new Error('Firebase is not configured yet.');
  const credential = await signInWithEmailAndPassword(auth, email, password);
  try {
    return await resolveFarmUser(credential.user.uid, credential.user.email ?? email);
  } catch (error) {
    await signOut(auth).catch(() => undefined);
    throw error;
  }
};
export const logoutFirebase = async () => { if (auth) await signOut(auth); };
export const subscribeAuth = (callback: (user: FarmUser | null) => void) => auth ? onAuthStateChanged(auth, async (user) => {
  if (workerRegistrationInProgress) { callback(null); return; }
  if (!user) {
    workerProfileUnsubscribe?.();
    workerProfileUnsubscribe = null;
    callback(null);
    return;
  }
  try {
    const farmUser = await resolveFarmUser(user.uid, user.email ?? '');
    if (auth?.currentUser?.uid !== user.uid) return;
    workerProfileUnsubscribe?.();
    workerProfileUnsubscribe = null;
    if (farmUser.role === 'Worker' && db) {
      workerProfileUnsubscribe = onSnapshot(doc(db, 'users', user.uid), (profile) => {
        if (auth?.currentUser?.uid !== user.uid) return;
        if (!profile.exists() || !hasWorkerAccess(profile.data().status)) {
          workerProfileUnsubscribe?.();
          workerProfileUnsubscribe = null;
          callback(null);
          void signOut(auth!).catch(() => undefined);
        }
      }, () => {
        if (auth?.currentUser?.uid !== user.uid) return;
        callback(null);
        void signOut(auth!).catch(() => undefined);
      });
    }
    callback(farmUser);
  } catch {
    await signOut(auth!).catch(() => undefined);
    callback(null);
  }
}) : () => undefined;

export const registerWorkerWithFirebase = async (name: string, email: string, password: string): Promise<FarmUser> => {
  if (!auth || !db) throw new Error('Firebase is not configured yet.');
  workerRegistrationInProgress = true;
  let credential: Awaited<ReturnType<typeof createUserWithEmailAndPassword>> | undefined;
  let profileCreated = false;
  try {
    credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await setDoc(doc(db, 'users', credential.user.uid), {
      name: name.trim(), email: credential.user.email ?? email.trim(), status: 'approved', createdAt: new Date().toISOString(),
    });
    profileCreated = true;
    return workerUser(credential.user.email ?? email.trim(), credential.user.uid, { name: name.trim() });
  } catch (error) {
    if (credential && !profileCreated) await deleteUser(credential.user).catch(() => undefined);
    await signOut(auth).catch(() => undefined);
    throw error;
  } finally {
    workerRegistrationInProgress = false;
  }
};

const requireAdminSession = async () => {
  if (!auth?.currentUser || !db) throw new Error('Sign in as an Admin to manage worker access.');
  const profile = await getDoc(doc(db, 'admins', auth.currentUser.uid));
  if (!profile.exists()) throw new Error('Only Admins can manage worker access.');
  return auth.currentUser.uid;
};

export const loadCloudWorkers = async (): Promise<WorkerAccount[]> => {
  await requireAdminSession();
  if (!db) return [];
  const snapshot = await getDocs(collection(db, 'users'));
  return snapshot.docs.map((item) => {
    const profile = item.data();
    return {
      uid: item.id,
      email: typeof profile.email === 'string' ? profile.email : '',
      name: typeof profile.name === 'string' ? profile.name : 'Worker',
      status: profile.status === 'approved' || profile.status === 'disabled' ? profile.status : 'pending',
      createdAt: typeof profile.createdAt === 'string' ? profile.createdAt : '',
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
};

export const setCloudWorkerStatus = async (uid: string, status: WorkerStatus): Promise<void> => {
  await requireAdminSession();
  if (!db) throw new Error('Firebase is not configured yet.');
  await updateDoc(doc(db, 'users', uid), { status, updatedAt: new Date().toISOString() });
};

export const loadCloudSnapshot = async (): Promise<FarmSnapshot> => {
  if (!db) return emptySnapshot();
  const names = ['expenses', 'inventory', 'batches', 'usage', 'labour', 'mortality', 'sales'] as const;
  const results = await Promise.allSettled(names.map((name) => getDocs(collection(db!, name))));
  const failures = results.flatMap((result, index) => result.status === 'rejected'
    ? [`${names[index]}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`]
    : []);
  if (failures.length) throw new Error(`Could not read farm data from Firebase project "${firebaseProjectId || 'not configured'}" (${failures.join('; ')}). Check the active Firebase project and Firestore rules.`);
  const sets = results.map((result) => result.status === 'fulfilled' ? result.value : null).filter((result): result is NonNullable<typeof result> => result !== null);
  const rows = sets.map((snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  return { expenses: rows[0] as Expense[], inventory: rows[1] as InventoryItem[], batches: rows[2] as Batch[], usage: rows[3] as Usage[], labour: rows[4] as LabourLog[], mortality: rows[5] as MortalityLog[], sales: rows[6] as Sale[] };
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
  const savedExpense = { ...expense, ...(receiptImageUrl ? { receiptImageUrl } : {}) };
  if (expense.category === 'Labour' || expense.category === 'Farm Space Rent') {
    const expenseRef = doc(db, 'expenses', expense.id);
    await setDoc(expenseRef, { ...savedExpense, createdBy: uid || expense.createdBy });
    return savedExpense;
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
    transaction.set(expenseRef, { ...savedExpense, createdBy: uid || expense.createdBy });
  });
  return savedExpense;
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
export const updateCloudBatch = async (batch: FarmSnapshot['batches'][number]) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  await updateDoc(doc(db, 'batches', batch.id), {
    batchName: batch.batchName,
    type: batch.type,
    totalChicks: batch.totalChicks,
    startDate: batch.startDate,
    status: batch.status,
    notes: batch.notes,
  });
};
export const createCloudLabour = async (entry: LabourLog) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  await setDoc(doc(db, 'labour', entry.id), entry);
};
export const createCloudMortality = async (entry: MortalityLog): Promise<Batch> => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  const batchRef = doc(db, 'batches', entry.batchId);
  const mortalityRef = doc(db, 'mortality', entry.id);
  return runTransaction(db, async (transaction) => {
    const batchSnapshot = await transaction.get(batchRef);
    if (!batchSnapshot.exists()) throw new Error('This batch no longer exists.');
    const currentBatch = { id: batchSnapshot.id, ...batchSnapshot.data() } as Batch;
    if (currentBatch.status !== 'Active') throw new Error('Mortality can only be recorded for an active batch.');
    const updatedBatch = applyMortalityToBatch(currentBatch, entry.quantity);
    transaction.update(batchRef, { deadChicks: updatedBatch.deadChicks });
    transaction.set(mortalityRef, entry);
    return updatedBatch;
  });
};
export const createCloudSale = async (sale: Sale): Promise<Batch> => {
  if (!db) throw new Error('Firebase is not configured; this sale was not saved.');
  const batchRef = doc(db, 'batches', sale.batchId);
  const saleRef = doc(db, 'sales', sale.id);
  return runTransaction(db, async (transaction) => {
    const batchSnapshot = await transaction.get(batchRef);
    if (!batchSnapshot.exists()) throw new Error('This batch no longer exists.');
    const batch = { id: batchSnapshot.id, ...batchSnapshot.data() } as Batch;
    if (batch.status !== 'Active') throw new Error('Sales can only be recorded for an active batch.');
    const remaining = Math.max(0, Number(batch.totalChicks || 0) - Number(batch.deadChicks || 0) - Number(batch.soldChicks || 0));
    if (!Number.isInteger(sale.quantitySold) || sale.quantitySold <= 0) throw new Error('Enter a whole number of birds sold.');
    if (sale.quantitySold > remaining) throw new Error(`Only ${remaining} birds remain available in ${batch.batchName}.`);
    const soldChicks = Number(batch.soldChicks || 0) + sale.quantitySold;
    const isFullySold = Number(batch.totalChicks || 0) - Number(batch.deadChicks || 0) - soldChicks <= 0;
    const updatedBatch: Batch = { ...batch, soldChicks, status: isFullySold ? 'Sold' : 'Active' };
    transaction.update(batchRef, { soldChicks, status: updatedBatch.status });
    transaction.set(saleRef, sale);
    return updatedBatch;
  });
};

export const updateCloudExpense = async (expense: Expense, previous: Expense, inventoryItems: InventoryItem[]) => {
  if (!db) throw new Error('Firebase is not configured; this record was not saved.');
  const tracksStock = (item: Expense) => item.category !== 'Labour' && item.category !== 'Farm Space Rent';
  const oldItem = tracksStock(previous) ? inventoryItems.find((item) => item.productName.trim().toLowerCase() === previous.productName.trim().toLowerCase()) : undefined;
  const nextItem = tracksStock(expense) ? inventoryItems.find((item) => item.productName.trim().toLowerCase() === expense.productName.trim().toLowerCase()) : undefined;
  const oldRef = oldItem ? doc(db, 'inventory', oldItem.id) : undefined;
  const nextRef = tracksStock(expense) ? doc(db, 'inventory', nextItem?.id ?? inventoryIdFor(expense.productName)) : undefined;
  await runTransaction(db, async (transaction) => {
    const deltas = new Map<string, { ref: ReturnType<typeof doc>; delta: number }>();
    if (oldRef) deltas.set(oldRef.path, { ref: oldRef, delta: -previous.quantity });
    if (nextRef) {
      const current = deltas.get(nextRef.path);
      deltas.set(nextRef.path, { ref: nextRef, delta: (current?.delta ?? 0) + expense.quantity });
    }
    const refs = [...deltas.values()];
    const snapshots = await Promise.all(refs.map(({ ref: inventoryRef }) => transaction.get(inventoryRef)));
    refs.forEach(({ ref: inventoryRef, delta }, index) => {
      const snapshot = snapshots[index];
      const isNext = nextRef?.path === inventoryRef.path;
      if (snapshot.exists()) {
        const currentStock = Number(snapshot.data().currentStock || 0);
        transaction.update(inventoryRef, {
          currentStock: Math.max(0, currentStock + delta),
          lastUpdated: expense.date,
          ...(isNext ? { category: expense.category, unit: expense.unit } : {}),
        });
      } else if (isNext && delta > 0) {
        transaction.set(inventoryRef, {
          productName: expense.productName,
          productNameKey: expense.productName.trim().toLowerCase(),
          category: expense.category,
          currentStock: delta,
          unit: expense.unit,
          lowStockLevel: Math.max(1, Math.ceil(delta * 0.2)),
          lastUpdated: expense.date,
        });
      }
    });
    transaction.set(doc(db, 'expenses', expense.id), expense);
  });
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

export type FarmDataSection = 'expenses' | 'inventory' | 'batches' | 'usage' | 'labour' | 'mortality' | 'sales';
const farmSections: FarmDataSection[] = ['expenses', 'inventory', 'batches', 'usage', 'labour', 'mortality', 'sales'];
const clearPasswordRef = () => doc(db!, 'adminSettings', 'clearDataPassword');

const verifyAdmin = async (uid?: string) => {
  if (!auth?.currentUser || !db || !uid || auth.currentUser.uid !== uid) {
    throw new Error('Your admin session is no longer valid. Sign in again before clearing farm data.');
  }
  const profile = await getDoc(doc(db, 'admins', uid));
  if (!profile.exists()) throw new Error('Admin access is required to clear farm data.');
};

export const getClearPasswordConfigured = async (uid?: string) => {
  await verifyAdmin(uid);
  return (await getDoc(clearPasswordRef())).exists();
};

export const verifyClearPassword = async (uid: string | undefined, password: string) => {
  await verifyAdmin(uid);
  const stored = await getDoc(clearPasswordRef());
  if (!stored.exists()) return false;
  const { salt, hash, iterations } = stored.data();
  if (typeof salt !== 'string' || typeof hash !== 'string' || typeof iterations !== 'number') throw new Error('Saved clear password settings are invalid. Contact an Admin.');
  return verifyClearPasswordRecord(password, { salt, hash, iterations });
};

const persistClearPassword = async (newPassword: string) => {
  const record = await createClearPasswordRecord(newPassword);
  await setDoc(clearPasswordRef(), { ...record, updatedAt: new Date().toISOString() });
};

export const saveClearPassword = async (uid: string | undefined, newPassword: string, currentPassword?: string) => {
  await verifyAdmin(uid);
  const settings = await getDoc(clearPasswordRef());
  if (settings.exists() && (!currentPassword || !(await verifyClearPassword(uid, currentPassword)))) {
    throw new Error('The current clear password is incorrect.');
  }
  await persistClearPassword(newPassword);
};

export const resetClearPassword = async (uid: string | undefined, firebasePassword: string, newPassword: string) => {
  await verifyAdmin(uid);
  const currentUser = auth?.currentUser;
  if (!currentUser?.email) throw new Error('Your Firebase account email is unavailable. Sign in again before resetting the clear password.');
  try {
    await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, firebasePassword));
  } catch {
    throw new Error('Firebase account password is incorrect. The clear password was not changed.');
  }
  await persistClearPassword(newPassword);
};

const deleteDocuments = async (section: FarmDataSection) => {
  const snapshot = await getDocs(collection(db!, section));
  for (let offset = 0; offset < snapshot.docs.length; offset += 450) {
    const batch = writeBatch(db!);
    snapshot.docs.slice(offset, offset + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
};

const deleteReceiptFiles = async (folder: StorageReference): Promise<void> => {
  const listing = await listAll(folder);
  await Promise.all(listing.items.map((item) => deleteObject(item)));
  await Promise.all(listing.prefixes.map((prefix) => deleteReceiptFiles(prefix)));
};

const resetMortalityCounters = async () => {
  const batches = await getDocs(collection(db!, 'batches'));
  for (let offset = 0; offset < batches.docs.length; offset += 450) {
    const batch = writeBatch(db!);
    let changed = false;
    batches.docs.slice(offset, offset + 450).forEach((item) => {
      if (Number(item.data().deadChicks || 0) !== 0) { batch.update(item.ref, { deadChicks: 0 }); changed = true; }
    });
    if (changed) await batch.commit();
  }
};

const resetSalesCounters = async () => {
  const batches = await getDocs(collection(db!, 'batches'));
  for (let offset = 0; offset < batches.docs.length; offset += 450) {
    const batch = writeBatch(db!);
    let changed = false;
    batches.docs.slice(offset, offset + 450).forEach((item) => {
      const data = item.data();
      if (Number(data.soldChicks || 0) !== 0 || data.status === 'Sold') {
        batch.update(item.ref, { soldChicks: 0, ...(data.status === 'Sold' ? { status: 'Active' } : {}) });
        changed = true;
      }
    });
    if (changed) await batch.commit();
  }
};

export const clearCloudFarmSection = async (section: FarmDataSection, uid: string | undefined, password: string) => {
  await verifyAdmin(uid);
  if (!(await verifyClearPassword(uid, password))) throw new Error('The clear password is incorrect.');
  if (section === 'batches') await deleteDocuments('sales');
  if (section === 'mortality') await resetMortalityCounters();
  if (section === 'sales') await resetSalesCounters();
  await deleteDocuments(section);
};

export const clearCloudFarmData = async (uid: string | undefined, password: string) => {
  await verifyAdmin(uid);
  if (!(await verifyClearPassword(uid, password))) throw new Error('The clear password is incorrect.');
  for (const section of farmSections) await deleteDocuments(section);
};

export const freshUsageId = () => newId();
export const removeCloudAuthListener = (unsubscribe: (() => void) | undefined) => unsubscribe?.();
