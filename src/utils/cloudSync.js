import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  onSnapshot
} from 'firebase/firestore';
import { getFirebaseDb, isFirebaseConfigured } from './firebase';
import { getCurrentCafeId, isCleanSlateActive, saveStoredInventory, saveStoredProcurement } from './storage';

// Production Firestore Collections
export const COLLECTIONS = {
  MENU: 'cafe_menu',
  PUBLIC_MENU: 'cafe_public_menu',
  INVENTORY: 'cafe_inventory',
  SALES: 'cafe_sales',
  PROCUREMENT: 'cafe_procurement',
  EXPENSES: 'cafe_expenses',
  WASTAGE: 'cafe_wastage',
  DINING_ORDERS: 'cafe_dining_orders',
  KHATA: 'cafe_khata',
  DAY_CLOSINGS: 'cafe_day_closings',
  SETTLEMENTS: 'cafe_settlements',
  DELETED_SALES: 'cafe_deleted_sales',
  SETTINGS: 'cafe_settings',
  LEGACY: 'cafe_management'
};

// Sanitize a menu item into a strictly customer-safe public projection (zero costPrice / recipe / margins)
export const toPublicMenuItem = (item) => {
  if (!item || !item.id) return null;
  const sellingPrice = Number(item.sellingPrice ?? item.price ?? 0) || 0;
  return sanitizeFirestoreData({
    id: String(item.id),
    name: String(item.name || '').trim(),
    category: String(item.category || 'Menu').trim(),
    sellingPrice,
    price: sellingPrice,
    isAvailable: item.isAvailable !== false,
    isVeg: item.isVeg !== undefined ? Boolean(item.isVeg) : (item.veg !== undefined ? Boolean(item.veg) : undefined),
    description: item.description || '',
    imageUrl: item.imageUrl || item.image || '',
    portion: item.portion || '',
    unit: item.unit || '',
    _lastSynced: item._lastSynced || new Date().toISOString()
  });
};

// Tenant Scoped References
export const getScopedCollectionRef = (db, collectionKey, cafeId = getCurrentCafeId()) => {
  if (cafeId && cafeId !== 'default') {
    const subCol = collectionKey.replace(/^cafe_/, '');
    return collection(db, 'cafes', cafeId, subCol);
  }
  return collection(db, collectionKey);
};

export const getScopedDocRef = (db, collectionKey, id, cafeId = getCurrentCafeId()) => {
  if (cafeId && cafeId !== 'default') {
    const subCol = collectionKey.replace(/^cafe_/, '');
    return doc(db, 'cafes', cafeId, subCol, String(id));
  }
  return doc(db, collectionKey, String(id));
};

export const fetchCloudCafeProfile = async (cafeId) => {
  const db = getFirebaseDb();
  if (!db || !cafeId || cafeId === 'default') return null;
  try {
    const snap = await getDoc(doc(db, 'cafes', cafeId));
    return snap.exists() ? { ...snap.data(), cafeId: snap.id } : null;
  } catch (e) {
    return null;
  }
};

// Helper to recursively strip undefined properties and local-only sync flags before writing to Firestore
export const sanitizeFirestoreData = (data) => {
  if (data === undefined) return null;
  if (data === null) return null;
  if (typeof data !== 'object') return data;
  if (data instanceof Date) return data.toISOString();
  if (Array.isArray(data)) {
    return data
      .filter(item => item !== undefined)
      .map(item => sanitizeFirestoreData(item));
  }
  const result = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && key !== '_syncPending') {
      result[key] = sanitizeFirestoreData(value);
    }
  }
  return result;
};

// Pending Delete Tracking (prevents cloud snapshots from resurrecting offline-deleted items)
const getPendingDeletesKey = (cafeId, collectionName) =>
  `ss_pending_deletes_v1_${cafeId || 'default'}_${collectionName}`;

export const getPendingDeletes = (collectionName, cafeId = getCurrentCafeId()) => {
  try {
    const raw = localStorage.getItem(getPendingDeletesKey(cafeId, collectionName));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
};

const savePendingDeletes = (collectionName, idSet, cafeId = getCurrentCafeId()) => {
  try {
    const key = getPendingDeletesKey(cafeId, collectionName);
    if (idSet.size === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(Array.from(idSet)));
    }
  } catch (e) {
    console.warn('Error saving pending deletes:', e);
  }
};

export const recordPendingDelete = (collectionName, id, cafeId = getCurrentCafeId()) => {
  if (!id) return;
  const set = getPendingDeletes(collectionName, cafeId);
  set.add(String(id));
  savePendingDeletes(collectionName, set, cafeId);
};

export const clearPendingDelete = (collectionName, id, cafeId = getCurrentCafeId()) => {
  if (!id) return;
  const set = getPendingDeletes(collectionName, cafeId);
  if (set.delete(String(id))) {
    savePendingDeletes(collectionName, set, cafeId);
  }
};

/**
 * Merge cloud documents with local items without losing unsynced local writes.
 * - Cloud items whose ID is in pendingDeletes are excluded (and delete is retried).
 * - Local items with `_syncPending` or missing `_lastSynced` (for real tenants) are preserved and auto-uploaded.
 * - Previously synced local items missing from cloud are removed (reflecting deletes from other devices).
 */
export const mergeCloudAndLocal = (collectionName, cloudItems = [], localItems = [], cafeId = getCurrentCafeId(), onFlushed = null) => {
  const pendingDeletes = getPendingDeletes(collectionName, cafeId);
  const mergedMap = new Map();
  const cloudIds = new Set();

  if (Array.isArray(cloudItems)) {
    cloudItems.forEach((item) => {
      if (!item || !item.id) return;
      const idStr = String(item.id);
      if (pendingDeletes.has(idStr)) {
        // Retry pending delete in background
        deleteSingleDoc(collectionName, idStr, cafeId);
        return;
      }
      cloudIds.add(idStr);
      mergedMap.set(idStr, {
        ...item,
        _lastSynced: item._lastSynced || 'cloud',
        _syncPending: false
      });
    });
  }

  // Clear pending deletes that are already gone from cloud
  pendingDeletes.forEach((delId) => {
    if (!cloudIds.has(delId)) {
      clearPendingDelete(collectionName, delId, cafeId);
    }
  });

  const isRealTenant = Boolean(cafeId && cafeId !== 'default');
  const toUpload = [];

  if (Array.isArray(localItems)) {
    localItems.forEach((localItem) => {
      if (!localItem || !localItem.id) return;
      const idStr = String(localItem.id);
      if (pendingDeletes.has(idStr)) return;

      const isExplicitPending = Boolean(localItem._syncPending);
      const isNeverSynced = !localItem._lastSynced;

      if (isExplicitPending || (!cloudIds.has(idStr) && isNeverSynced)) {
        // Preserve unsynced local item or local pending edit over cloud snapshot
        mergedMap.set(idStr, localItem);
        // Only auto-upload starter/untagged items for real tenants, or explicit pending edits for any tenant
        if (isExplicitPending || (isRealTenant && isNeverSynced)) {
          toUpload.push(localItem);
        }
      }
    });
  }

  if (toUpload.length > 0 && isFirebaseConfigured()) {
    syncCollectionItems(collectionName, toUpload, cafeId).then((ok) => {
      if (ok && typeof onFlushed === 'function') {
        const syncedAt = new Date().toISOString();
        const uploadedIds = new Set(toUpload.map(i => String(i.id)));
        onFlushed(uploadedIds, syncedAt);
      }
    });
  }

  return {
    merged: Array.from(mergedMap.values()),
    pendingUploadCount: toUpload.length
  };
};

// Batch commit helper: Firestore allows max 500 ops per batch. We chunk by 400 safely.
const commitBatches = async (db, operations) => {
  if (!operations || operations.length === 0) return true;
  const CHUNK_SIZE = 400;

  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    chunk.forEach(({ type, ref, data }) => {
      if (type === 'set') {
        const cleanData = sanitizeFirestoreData(data);
        batch.set(ref, cleanData, { merge: true });
      } else if (type === 'delete') {
        batch.delete(ref);
      }
    });

    await batch.commit();
  }
  return true;
};

// Generic single document upsert
const upsertSingleDoc = async (collectionName, item, cafeId = getCurrentCafeId()) => {
  const db = getFirebaseDb();
  if (!db || !item) return false;
  try {
    const id = item.id || `item_${Date.now()}`;
    clearPendingDelete(collectionName, id, cafeId);
    const docRef = getScopedDocRef(db, collectionName, id, cafeId);
    const cleanData = sanitizeFirestoreData({ ...item, id, _lastSynced: new Date().toISOString() });
    await setDoc(docRef, cleanData, { merge: true });
    return true;
  } catch (err) {
    console.error(`Error upserting doc in ${collectionName}:`, err);
    return false;
  }
};

// Generic single document delete
const deleteSingleDoc = async (collectionName, id, cafeId = getCurrentCafeId()) => {
  if (!id) return false;
  recordPendingDelete(collectionName, id, cafeId);
  const db = getFirebaseDb();
  if (!db) return false;
  try {
    const docRef = getScopedDocRef(db, collectionName, id, cafeId);
    await deleteDoc(docRef);
    clearPendingDelete(collectionName, id, cafeId);
    return true;
  } catch (err) {
    console.error(`Error deleting doc in ${collectionName}:`, err);
    return false;
  }
};

// Sync Collection with Batching (handles O(N) items without 1MB single-document limit)
// Sync Collection with Batching (handles O(N) items without 1MB single-document limit)
// NOTE: We only upsert/merge active items. Individual deletes are performed by explicit deleteSingle* handlers
// or wipeCloudTenantCollections. This guarantees zero accidental data loss for real cafe users!
const syncCollectionItems = async (collectionName, items, cafeId = getCurrentCafeId()) => {
  const db = getFirebaseDb();
  if (!db || !Array.isArray(items) || items.length === 0) return true;

  try {
    const operations = [];

    // Set / update all active items
    items.forEach((item) => {
      const id = item.id || `item_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      operations.push({
        type: 'set',
        ref: getScopedDocRef(db, collectionName, id, cafeId),
        data: sanitizeFirestoreData({ ...item, id, _lastSynced: new Date().toISOString() })
      });
    });

    await commitBatches(db, operations);
    return true;
  } catch (err) {
    console.error(`Error syncing collection ${collectionName}:`, err);
    return false;
  }
};

// ==========================================
// 1. Bulk Sync Methods (Contract compatible)
// ==========================================

export const syncCloudMenu = async (items, cafeId = getCurrentCafeId()) => {
  const ok = await syncCollectionItems(COLLECTIONS.MENU, items, cafeId);
  if (cafeId && cafeId !== 'default' && Array.isArray(items) && items.length > 0) {
    const publicItems = items.map(toPublicMenuItem).filter(Boolean);
    if (publicItems.length > 0) {
      syncCollectionItems(COLLECTIONS.PUBLIC_MENU, publicItems, cafeId).catch(() => {});
    }
  }
  return ok;
};

export const syncPublicMenuFromMenu = async (items = [], cafeId = getCurrentCafeId()) => {
  if (!cafeId || cafeId === 'default' || !Array.isArray(items) || items.length === 0) return true;
  const publicItems = items.map(toPublicMenuItem).filter(Boolean);
  if (publicItems.length === 0) return true;
  return syncCollectionItems(COLLECTIONS.PUBLIC_MENU, publicItems, cafeId);
};

export const syncCloudInventory = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.INVENTORY, items, cafeId);
};

export const syncCloudSales = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.SALES, items, cafeId);
};

export const syncCloudProcurement = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.PROCUREMENT, items, cafeId);
};

export const syncCloudExpenses = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.EXPENSES, items, cafeId);
};

export const syncCloudWastage = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.WASTAGE, items, cafeId);
};

export const syncCloudKhata = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.KHATA, items, cafeId);
};

export const syncCloudDayClosings = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.DAY_CLOSINGS, items, cafeId);
};

export const syncCloudSettlements = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.SETTLEMENTS, items, cafeId);
};

export const syncCloudDeletedSales = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.DELETED_SALES, items, cafeId);
};

export const syncCloudSettings = async (settingsData = {}, cafeId = getCurrentCafeId()) => {
  const db = getFirebaseDb();
  if (!db || !cafeId || cafeId === 'default') return false;
  try {
    const clean = sanitizeFirestoreData({
      ...settingsData,
      id: 'config',
      _lastSynced: new Date().toISOString()
    });
    await setDoc(getScopedDocRef(db, COLLECTIONS.SETTINGS, 'config', cafeId), clean, { merge: true });
    return true;
  } catch (err) {
    console.error('Error syncing cloud settings:', err);
    return false;
  }
};

// ==========================================
// 2. Granular Fast CRUD Sync Methods
// ==========================================

export const syncSingleSale = (sale, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.SALES, sale, cafeId);
export const deleteSingleSale = (saleId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.SALES, saleId, cafeId);

export const syncSingleInventory = (item, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.INVENTORY, item, cafeId);
export const deleteSingleInventory = (itemId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.INVENTORY, itemId, cafeId);

export const syncSingleMenuItem = async (item, cafeId = getCurrentCafeId()) => {
  const ok = await upsertSingleDoc(COLLECTIONS.MENU, item, cafeId);
  if (cafeId && cafeId !== 'default') {
    const pubItem = toPublicMenuItem(item);
    if (pubItem) {
      upsertSingleDoc(COLLECTIONS.PUBLIC_MENU, pubItem, cafeId).catch(() => {});
    }
  }
  return ok;
};
export const deleteSingleMenuItem = async (itemId, cafeId = getCurrentCafeId()) => {
  const ok = await deleteSingleDoc(COLLECTIONS.MENU, itemId, cafeId);
  if (cafeId && cafeId !== 'default') {
    deleteSingleDoc(COLLECTIONS.PUBLIC_MENU, itemId, cafeId).catch(() => {});
  }
  return ok;
};

export const syncSingleProcurement = (proc, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.PROCUREMENT, proc, cafeId);
export const deleteSingleProcurement = (procId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.PROCUREMENT, procId, cafeId);

export const syncSingleExpense = (exp, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.EXPENSES, exp, cafeId);
export const deleteSingleExpense = (expId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.EXPENSES, expId, cafeId);

export const syncSingleWastage = (waste, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.WASTAGE, waste, cafeId);
export const deleteSingleWastage = (wasteId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.WASTAGE, wasteId, cafeId);

export const syncSingleKhata = (tx, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.KHATA, tx, cafeId);
export const deleteSingleKhata = (txId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.KHATA, txId, cafeId);

export const syncSingleDayClosing = (closing, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.DAY_CLOSINGS, closing, cafeId);
export const deleteSingleDayClosing = (closingId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.DAY_CLOSINGS, closingId, cafeId);

export const syncSingleSettlement = (settlement, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.SETTLEMENTS, settlement, cafeId);
export const deleteSingleSettlement = (settlementId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.SETTLEMENTS, settlementId, cafeId);

export const syncSingleDeletedSale = (sale, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.DELETED_SALES, sale, cafeId);
export const deleteSingleDeletedSale = (saleId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.DELETED_SALES, saleId, cafeId);

export const syncCloudDiningOrders = async (items, cafeId = getCurrentCafeId()) => {
  return syncCollectionItems(COLLECTIONS.DINING_ORDERS, items, cafeId);
};
export const syncSingleDiningOrder = (order, cafeId = getCurrentCafeId()) => upsertSingleDoc(COLLECTIONS.DINING_ORDERS, order, cafeId);
export const deleteSingleDiningOrder = (orderId, cafeId = getCurrentCafeId()) => deleteSingleDoc(COLLECTIONS.DINING_ORDERS, orderId, cafeId);

// ==========================================
// 3. Fetch All Cloud Data (with Auto-Migration)
// ==========================================

export const fetchAllCloudData = async (cafeId = getCurrentCafeId(), role = 'owner') => {
  const db = getFirebaseDb();
  if (!db) return null;

  const isOwnerOrManager = !role || role === 'owner' || role === 'manager' || role === 'demo';
  const isCashierOrAbove = isOwnerOrManager || role === 'cashier';

  const safeDocs = (colKey) =>
    getDocs(getScopedCollectionRef(db, colKey, cafeId)).catch((err) => {
      if (err?.code !== 'permission-denied') {
        console.warn(`Fetch failed for ${colKey}:`, err);
      }
      return { docs: [] };
    });

  try {
    // 1. Query tenant-scoped production collections according to member role
    const [
      menuSnap,
      invSnap,
      salesSnap,
      procSnap,
      expSnap,
      wasteSnap,
      diningSnap,
      khataSnap,
      closingsSnap,
      settlementsSnap,
      deletedSalesSnap,
      settingsSnap
    ] = await Promise.all([
      safeDocs(COLLECTIONS.MENU),
      isCashierOrAbove ? safeDocs(COLLECTIONS.INVENTORY) : Promise.resolve({ docs: [] }),
      isCashierOrAbove ? safeDocs(COLLECTIONS.SALES) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.PROCUREMENT) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.EXPENSES) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.WASTAGE) : Promise.resolve({ docs: [] }),
      safeDocs(COLLECTIONS.DINING_ORDERS),
      isCashierOrAbove ? safeDocs(COLLECTIONS.KHATA) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.DAY_CLOSINGS) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.SETTLEMENTS) : Promise.resolve({ docs: [] }),
      isOwnerOrManager ? safeDocs(COLLECTIONS.DELETED_SALES) : Promise.resolve({ docs: [] }),
      cafeId && cafeId !== 'default'
        ? getDoc(getScopedDocRef(db, COLLECTIONS.SETTINGS, 'config', cafeId)).catch(() => null)
        : Promise.resolve(null)
    ]);

    const mapCloudSnap = (snap) =>
      snap.docs.map(d => {
        const data = d.data();
        return { ...data, id: d.id, _lastSynced: data._lastSynced || 'cloud' };
      });

    const result = {
      menu: mapCloudSnap(menuSnap),
      inventory: mapCloudSnap(invSnap),
      sales: mapCloudSnap(salesSnap),
      procurement: mapCloudSnap(procSnap),
      expenses: mapCloudSnap(expSnap),
      wastage: mapCloudSnap(wasteSnap),
      diningOrders: mapCloudSnap(diningSnap),
      khata: mapCloudSnap(khataSnap),
      dayClosings: mapCloudSnap(closingsSnap),
      settlements: mapCloudSnap(settlementsSnap),
      deletedSales: mapCloudSnap(deletedSalesSnap),
      settings: settingsSnap && settingsSnap.exists() ? settingsSnap.data() : null
    };

    // Only auto-restore local sample inventory/procurement for 'default' demo mode when not clean-slate
    const allowDefaultSampleFallback = cafeId === 'default' && !isCleanSlateActive(cafeId);
    if (allowDefaultSampleFallback && (!result.inventory || result.inventory.length === 0)) {
      result.inventory = [...FRIEND_REAL_INVENTORY_ITEMS];
    }
    if (allowDefaultSampleFallback && (!result.procurement || result.procurement.length === 0)) {
      result.procurement = [...FRIEND_REAL_PROCUREMENT_LOGS];
    }

    return result;
  } catch (err) {
    console.error('Error fetching cloud data:', err);
    return null;
  }
};

// ==========================================
// 4. Real-time Multi-Device Subscription
// ==========================================

export const subscribeToCloudData = (callbacks = {}, cafeId = getCurrentCafeId(), role = 'owner') => {
  const db = getFirebaseDb();
  if (!db) return () => {};

  const isOwnerOrManager = !role || role === 'owner' || role === 'manager' || role === 'demo';
  const isCashierOrAbove = isOwnerOrManager || role === 'cashier';
  const unsubscribers = [];

  try {
    const mapSnap = (snapshot) =>
      snapshot.docs.map(d => {
        const data = d.data();
        return { ...data, id: d.id, _lastSynced: data._lastSynced || 'cloud' };
      });

    // Menu Listener
    if (callbacks.onMenuUpdate) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.MENU, cafeId), (snapshot) => {
        callbacks.onMenuUpdate(mapSnap(snapshot));
      }, (err) => console.error('Menu real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Inventory Listener
    if (callbacks.onInventoryUpdate && isCashierOrAbove) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.INVENTORY, cafeId), (snapshot) => {
        callbacks.onInventoryUpdate(mapSnap(snapshot));
      }, (err) => console.error('Inventory real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Sales Listener (sorted descending by timestamp/date)
    if (callbacks.onSalesUpdate && isCashierOrAbove) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.SALES, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
        callbacks.onSalesUpdate(items);
      }, (err) => console.error('Sales real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Procurement Listener
    if (callbacks.onProcurementUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.PROCUREMENT, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        callbacks.onProcurementUpdate(items);
      }, (err) => console.error('Procurement real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Expenses Listener
    if (callbacks.onExpensesUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.EXPENSES, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        callbacks.onExpensesUpdate(items);
      }, (err) => console.error('Expenses real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Wastage Listener
    if (callbacks.onWastageUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.WASTAGE, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        callbacks.onWastageUpdate(items);
      }, (err) => console.error('Wastage real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Dining Table Orders Real-Time Listener (Instant Kitchen / Counter Alerts)
    if (callbacks.onDiningOrdersUpdate) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.DINING_ORDERS, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        callbacks.onDiningOrdersUpdate(items);
      }, (err) => console.error('Dining orders real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Khata Ledger Real-Time Listener
    if (callbacks.onKhataUpdate && isCashierOrAbove) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.KHATA, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
        callbacks.onKhataUpdate(items);
      }, (err) => console.error('Khata real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Day Closings Real-Time Listener
    if (callbacks.onDayClosingsUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.DAY_CLOSINGS, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.timestamp || b.date || '').localeCompare(a.timestamp || a.date || ''));
        callbacks.onDayClosingsUpdate(items);
      }, (err) => console.error('Day closings real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Settlements Real-Time Listener
    if (callbacks.onSettlementsUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.SETTLEMENTS, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.createdAt || b.settledDate || '').localeCompare(a.createdAt || a.settledDate || ''));
        callbacks.onSettlementsUpdate(items);
      }, (err) => console.error('Settlements real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Deleted Sales Trash Real-Time Listener
    if (callbacks.onDeletedSalesUpdate && isOwnerOrManager) {
      const unsub = onSnapshot(getScopedCollectionRef(db, COLLECTIONS.DELETED_SALES, cafeId), (snapshot) => {
        const items = mapSnap(snapshot);
        items.sort((a, b) => (b.deletedAt || b.date || '').localeCompare(a.deletedAt || a.date || ''));
        callbacks.onDeletedSalesUpdate(items);
      }, (err) => console.error('Deleted sales real-time error:', err));
      unsubscribers.push(unsub);
    }

    // Cafe Settings Real-Time Listener (Owner PIN, overheads)
    if (callbacks.onSettingsUpdate && cafeId && cafeId !== 'default') {
      const unsub = onSnapshot(getScopedDocRef(db, COLLECTIONS.SETTINGS, 'config', cafeId), (snapshot) => {
        if (snapshot.exists()) {
          callbacks.onSettingsUpdate(snapshot.data());
        }
      }, (err) => console.error('Settings real-time error:', err));
      unsubscribers.push(unsub);
    }
  } catch (e) {
    console.error('Failed to setup real-time cloud subscriptions:', e);
  }

  return () => {
    unsubscribers.forEach(unsub => {
      try {
        unsub();
      } catch {
        // ignore unmount errors
      }
    });
  };
};

// ==========================================
// 5. 1-Click Upload All Local to Cloud
// ==========================================

export const uploadAllLocalToCloud = async (
  menu = [],
  inventory = [],
  sales = [],
  procurement = [],
  expenses = [],
  wastage = [],
  cafeId = getCurrentCafeId(),
  extra = {}
) => {
  const db = getFirebaseDb();
  if (!db) {
    throw new Error('Firebase Firestore connect nahi hai. Kripya pehle Settings me jakar config save karein.');
  }

  const tasks = [];
  if (menu && menu.length > 0) tasks.push(syncCloudMenu(menu, cafeId));
  if (inventory && inventory.length > 0) tasks.push(syncCloudInventory(inventory, cafeId));
  if (sales && sales.length > 0) tasks.push(syncCloudSales(sales, cafeId));
  if (procurement && procurement.length > 0) tasks.push(syncCloudProcurement(procurement, cafeId));
  if (expenses && expenses.length > 0) tasks.push(syncCloudExpenses(expenses, cafeId));
  if (wastage && wastage.length > 0) tasks.push(syncCloudWastage(wastage, cafeId));
  if (extra?.khata && extra.khata.length > 0) tasks.push(syncCloudKhata(extra.khata, cafeId));
  if (extra?.dayClosings && extra.dayClosings.length > 0) tasks.push(syncCloudDayClosings(extra.dayClosings, cafeId));
  if (extra?.settlements && extra.settlements.length > 0) tasks.push(syncCloudSettlements(extra.settlements, cafeId));
  if (extra?.deletedSales && extra.deletedSales.length > 0) tasks.push(syncCloudDeletedSales(extra.deletedSales, cafeId));

  await Promise.all(tasks);
  return true;
};

// ==========================================
// 6. JSON Backup & Restore Utilities
// ==========================================

export const exportCafeDataToJson = (data) => {
  const payload = {
    exportDate: new Date().toISOString(),
    version: '3.0',
    appName: 'S&S Cafe Enterprise POS',
    data: {
      menu: data.menu || [],
      inventory: data.inventory || [],
      sales: data.sales || [],
      procurement: data.procurement || [],
      expenses: data.expenses || [],
      wastage: data.wastage || [],
      diningOrders: data.diningOrders || [],
      khata: data.khata || [],
      dayClosings: data.dayClosings || [],
      settlements: data.settlements || [],
      deletedSales: data.deletedSales || []
    }
  };

  const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(payload, null, 2))}`;
  const downloadAnchor = document.createElement('a');
  const dateStr = new Date().toISOString().split('T')[0];
  downloadAnchor.setAttribute('href', jsonString);
  downloadAnchor.setAttribute('download', `SS_Cafe_Backup_${dateStr}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  return true;
};

// ==========================================
// 7. Wipe Tenant Data for Clean Slate (Production Mode)
// ==========================================
export const wipeCloudTenantCollections = async (cafeId = getCurrentCafeId(), options = {}) => {
  const db = getFirebaseDb();
  if (!db || !cafeId) return false;

  const {
    clearMenu = true,
    clearInventory = true,
    clearProcurement = true,
    clearPurchases = true,
    clearWastage = true,
    clearSales = false,
    clearExpenses = false,
    clearDiningOrders = true
  } = options;

  const shouldClearPurchases = clearProcurement || clearPurchases;

  const targetCollections = [];
  if (clearMenu) {
    targetCollections.push(COLLECTIONS.MENU);
    targetCollections.push(COLLECTIONS.PUBLIC_MENU);
  }
  if (clearInventory) targetCollections.push(COLLECTIONS.INVENTORY);
  if (shouldClearPurchases) targetCollections.push(COLLECTIONS.PROCUREMENT);
  if (clearWastage) targetCollections.push(COLLECTIONS.WASTAGE);
  if (clearSales) targetCollections.push(COLLECTIONS.SALES);
  if (clearExpenses) targetCollections.push(COLLECTIONS.EXPENSES);
  if (clearDiningOrders) targetCollections.push(COLLECTIONS.DINING_ORDERS);

  for (const colKey of targetCollections) {
    try {
      const colRef = getScopedCollectionRef(db, colKey, cafeId);
      const snap = await getDocs(colRef);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (e) {
      console.warn(`Could not clear cloud collection ${colKey}:`, e);
    }
  }

  // If cafeId is default, also wipe legacy single documents so old demo data never revives
  if (cafeId === 'default') {
    try {
      const legacyKeys = [];
      if (clearMenu) legacyKeys.push('menu');
      if (clearInventory) legacyKeys.push('inventory');
      if (shouldClearPurchases) legacyKeys.push('procurement');
      if (clearWastage) legacyKeys.push('wastage');
      if (clearSales) legacyKeys.push('sales');
      if (clearExpenses) legacyKeys.push('expenses');

      for (const k of legacyKeys) {
        try {
          await deleteDoc(doc(db, COLLECTIONS.LEGACY, k));
        } catch (err) {}
      }
    } catch (e) {}
  }

  return true;
};

// ==========================================
// 6. Friend's Real Stock & Purchase Data
// ==========================================

export const FRIEND_REAL_INVENTORY_ITEMS = [
  {
    id: 'custom-1791547995467',
    materialName: 'ketchup',
    category: 'Groceries',
    currentStock: 1,
    unit: 'Gram',
    unitCost: 80,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'custom-1791548026393',
    materialName: 'onion',
    category: 'Groceries',
    currentStock: 1,
    unit: 'Gram',
    unitCost: 62,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'custom-1791548061364',
    materialName: 'chipotale',
    category: 'Dairy & Cheese',
    currentStock: 3.01,
    unit: 'Liters',
    unitCost: 173.25,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'inv-1790662856273',
    materialName: 'Mozzarella Cheese',
    category: 'Dairy & Cheese',
    currentStock: 7.05,
    unit: 'Kg',
    unitCost: 488.25,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'inv-1791544770402',
    materialName: 'Burger Buns',
    category: 'Bakery & Breads',
    currentStock: 8,
    unit: 'Packs',
    unitCost: 7.5,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'inv-1791546930556',
    materialName: 'French Fries (Frozen)',
    category: 'Frozen & Pre-Cooked',
    currentStock: 7500,
    unit: 'Gram',
    unitCost: 0.096,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  },
  {
    id: 'inv-1791548337575',
    materialName: 'herb chilli patty',
    category: 'Frozen & Pre-Cooked',
    currentStock: 75,
    unit: 'Units',
    unitCost: 7.8,
    reorderLevel: 5,
    lastUpdated: '2026-10-12'
  }
];

export const FRIEND_REAL_PROCUREMENT_LOGS = [
  {
    id: 'proc-1791546764221',
    materialName: 'Veg Aloo Patty',
    category: 'Groceries',
    quantityReceived: 60,
    unit: 'Piece',
    ratePerUnit: 8.75,
    totalCost: 525,
    supplier: 'tirupati trading company',
    date: '2026-10-12',
    createdAt: '2026-10-12T10:00:00.000Z'
  },
  {
    id: 'proc-1791546930555',
    materialName: 'French Fries (Frozen)',
    category: 'Groceries',
    quantityReceived: 7.5,
    unit: 'Kg',
    ratePerUnit: 96,
    totalCost: 720,
    supplier: 'Tirupati Trading Company',
    date: '2026-10-12',
    createdAt: '2026-10-12T10:05:00.000Z'
  },
  {
    id: 'proc-1791547129266',
    materialName: 'Veg Aloo Patty',
    category: 'Groceries',
    quantityReceived: 75,
    unit: 'Piece',
    ratePerUnit: 7.8,
    totalCost: 585,
    supplier: 'tirupati trading company',
    date: '2026-10-12',
    createdAt: '2026-10-12T10:10:00.000Z'
  },
  {
    id: 'proc-1791547190163',
    materialName: 'Mozzarella Cheese',
    category: 'Dairy & Cheese',
    quantityReceived: 4,
    unit: 'Kg',
    ratePerUnit: 488.25,
    totalCost: 1953,
    supplier: 'tirupati trading company',
    date: '2026-10-12',
    createdAt: '2026-10-12T10:15:00.000Z'
  }
];

export const restoreFriendRealData = async (cafeId = getCurrentCafeId()) => {
  const db = getFirebaseDb();
  const invItems = [...FRIEND_REAL_INVENTORY_ITEMS];
  const procItems = [...FRIEND_REAL_PROCUREMENT_LOGS];

  if (db) {
    // Save to tenant cloud collections
    await Promise.all([
      syncCloudInventory(invItems, cafeId),
      syncCloudProcurement(procItems, cafeId)
    ]);
  }

  // Save to local storage
  saveStoredInventory(invItems, cafeId);
  saveStoredProcurement(procItems, cafeId);

  return { inventory: invItems, procurement: procItems };
};


