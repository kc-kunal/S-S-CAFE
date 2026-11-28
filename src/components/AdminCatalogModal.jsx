import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  writeBatch
} from 'firebase/firestore';
import {
  X,
  Plus,
  Trash2,
  UtensilsCrossed,
  Boxes,
  Search,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileText,
  RefreshCw,
  Edit3,
  Check
} from 'lucide-react';
import { getActiveFirebaseConfig, getFirebaseDb } from '../utils/firebase';
import {
  getStoredMenu,
  saveStoredMenu,
  getStoredInventory,
  saveStoredInventory,
  setCleanSlateMarker,
  SS_CAFE_FULL_MENU,
  mergeCatalogMenuItems
} from '../utils/storage';

const MENU_CATEGORIES = [
  'Pizza',
  'Burgers',
  'Sandwich',
  'Fries',
  'Garlic Bread',
  'Momos',
  'Maggi',
  'Cold Coffee',
  'Shakes',
  'Mocktails',
  'Hot Beverages',
  'Desserts',
  'Snacks',
  'Main Course',
  'Beverages'
];

const INV_CATEGORIES = ['Groceries', 'Dairy', 'Bakery', 'Packaging', 'Spices & Seasoning', 'Beverages'];
const INV_UNITS = ['Kg', 'Gram', 'Liters', 'ml', 'Piece', 'Packet', 'Box', 'Bottle'];
const MENU_UNITS = ['Piece', 'Plate', 'Glass', 'Cup', 'Portion', 'Bowl', 'Pack'];

const getWorkerInstances = () => {
  const config = getActiveFirebaseConfig();
  if (!config || !config.apiKey || !config.projectId) return null;
  const appName = 'admin-catalog-worker';
  const workerApp = getApps().find(a => a.name === appName) || initializeApp(config, appName);
  return {
    auth: getAuth(workerApp),
    db: getFirestore(workerApp)
  };
};

export default function AdminCatalogModal({ isOpen, onClose, targetUser }) {
  const [activeTab, setActiveTab] = useState('menu'); // 'menu' | 'inventory'
  const [menuItems, setMenuItems] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'success' | 'error' | 'info', text }

  // Cloud write permission / unlock state
  const [needsCloudUnlock, setNeedsCloudUnlock] = useState(false);
  const [cloudUnlocked, setCloudUnlocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [workerDb, setWorkerDb] = useState(null);

  // Add Menu Item form
  const [newMenu, setNewMenu] = useState({
    name: '',
    category: 'Pizza',
    sellingPrice: '',
    costPrice: '',
    unit: 'Piece'
  });

  // Bulk Paste Menu text
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState('');

  // Inline Menu Price editing
  const [editingMenuId, setEditingMenuId] = useState(null);
  const [editingMenuPrice, setEditingMenuPrice] = useState('');

  // Add Inventory Item form
  const [newInv, setNewInv] = useState({
    materialName: '',
    category: 'Groceries',
    currentStock: '',
    unit: 'Kg',
    unitCost: '',
    reorderLevel: '5'
  });

  // Inline Inventory Stock/Rate editing
  const [editingInvId, setEditingInvId] = useState(null);
  const [editingInvStock, setEditingInvStock] = useState('');
  const [editingInvRate, setEditingInvRate] = useState('');

  const targetCafeId = targetUser?.uid || targetUser?.id || '';

  const getActiveDb = () => workerDb || getFirebaseDb();

  const fetchUserCatalog = async (overrideDb = null) => {
    if (!targetCafeId) return;
    setLoading(true);
    setStatusMsg(null);

    const localMenu = getStoredMenu(targetCafeId) || [];
    const localInv = getStoredInventory(targetCafeId) || [];
    setMenuItems(localMenu);
    setInventoryItems(localInv);

    const db = overrideDb || getActiveDb();
    if (!db) {
      setLoading(false);
      return;
    }

    try {
      const menuSnap = await getDocs(collection(db, 'cafes', targetCafeId, 'menu'));
      const cloudMenu = menuSnap.docs.map(d => ({ ...d.data(), id: d.id }));
      if (cloudMenu.length > 0 || menuSnap.docs.length === 0) {
        setMenuItems(cloudMenu.length > 0 ? cloudMenu : localMenu);
        if (cloudMenu.length > 0) saveStoredMenu(cloudMenu, targetCafeId);
      }
    } catch (err) {
      if (err?.code === 'permission-denied') {
        setNeedsCloudUnlock(true);
      }
    }

    try {
      const invSnap = await getDocs(collection(db, 'cafes', targetCafeId, 'inventory'));
      const cloudInv = invSnap.docs.map(d => ({ ...d.data(), id: d.id }));
      setInventoryItems(cloudInv);
      saveStoredInventory(cloudInv, targetCafeId);
      setNeedsCloudUnlock(false);
      setCloudUnlocked(true);
    } catch (err) {
      if (err?.code === 'permission-denied') {
        setNeedsCloudUnlock(true);
        setCloudUnlocked(false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !targetUser) return;
    setSearchQuery('');
    setEditingMenuId(null);
    setEditingInvId(null);
    setShowBulkPaste(false);
    setWorkerDb(null);
    setCloudUnlocked(false);
    const savedPwd = targetUser.password && !String(targetUser.password).includes('•') ? targetUser.password : '';
    setUnlockPassword(savedPwd);

    const init = async () => {
      // Auto-unlock Firebase worker silently if Admin Directory already holds owner password
      if (savedPwd && targetUser.email) {
        const worker = getWorkerInstances();
        if (worker) {
          try {
            await signInWithEmailAndPassword(worker.auth, targetUser.email.trim(), savedPwd);
            setWorkerDb(worker.db);
            setCloudUnlocked(true);
            setNeedsCloudUnlock(false);
            await fetchUserCatalog(worker.db);
            return;
          } catch (e) {
            // Fall back to manual unlock bar if password changed
          }
        }
      }
      await fetchUserCatalog();
    };
    init();
  }, [isOpen, targetCafeId]);

  const handleUnlockCloud = async (e) => {
    e.preventDefault();
    if (!targetUser?.email || !unlockPassword) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const worker = getWorkerInstances();
      if (!worker) throw new Error('Firebase configure nahi hai.');
      await signInWithEmailAndPassword(worker.auth, targetUser.email.trim(), unlockPassword);
      setWorkerDb(worker.db);
      setCloudUnlocked(true);
      setNeedsCloudUnlock(false);
      setStatusMsg({ type: 'success', text: `✅ ${targetUser.email} cloud session connect ho gaya!` });
      await fetchUserCatalog(worker.db);
    } catch (err) {
      setStatusMsg({ type: 'error', text: `Cloud unlock failed: ${err?.message || 'Wrong password'}` });
    } finally {
      setLoading(false);
    }
  };

  const persistMenuItems = async (itemsToUpsert, nextFullMenu) => {
    setMenuItems(nextFullMenu);
    saveStoredMenu(nextFullMenu, targetCafeId);
    setCleanSlateMarker(targetCafeId, true);

    const db = getActiveDb();
    if (!db || !targetCafeId || itemsToUpsert.length === 0) return true;

    try {
      const batch = writeBatch(db);
      const now = new Date().toISOString();
      itemsToUpsert.forEach(item => {
        const ref = doc(db, 'cafes', targetCafeId, 'menu', item.id);
        batch.set(ref, { ...item, _syncPending: false, _lastSynced: now });
      });
      batch.set(doc(db, 'cafes', targetCafeId), { isCleanSlate: true }, { merge: true });
      await batch.commit();
      return true;
    } catch (err) {
      if (err?.code === 'permission-denied') {
        setNeedsCloudUnlock(true);
        setStatusMsg({
          type: 'error',
          text: 'Local me save hua, par Cloud par save karne ke liye upar owner password se Cloud Unlock karein.'
        });
      } else {
        setStatusMsg({ type: 'error', text: `Cloud sync error: ${err.message}` });
      }
      return false;
    }
  };

  const handleAddSingleMenu = async (e) => {
    e.preventDefault();
    if (!newMenu.name.trim()) return;
    setSaving(true);
    const item = {
      id: `item-${Date.now()}`,
      name: newMenu.name.trim(),
      category: newMenu.category || 'Pizza',
      sellingPrice: Number(newMenu.sellingPrice) || 0,
      costPrice: Number(newMenu.costPrice) || 0,
      unit: newMenu.unit || 'Piece',
      imageUrl: '',
      isAvailable: true,
      recipe: []
    };
    const nextMenu = [item, ...menuItems];
    const ok = await persistMenuItems([item], nextMenu);
    if (ok) {
      setStatusMsg({ type: 'success', text: `✅ "${item.name}" (₹${item.sellingPrice}) add ho gaya!` });
      setNewMenu({ name: '', category: newMenu.category, sellingPrice: '', costPrice: '', unit: newMenu.unit });
    }
    setSaving(false);
  };

  const handleLoadSSMenuPreset = async () => {
    setSaving(true);
    const { addedItems, mergedMenu } = mergeCatalogMenuItems(menuItems, SS_CAFE_FULL_MENU);
    if (addedItems.length === 0) {
      setStatusMsg({ type: 'info', text: 'Saare S&S Cafe menu items pehle se is account me added hain.' });
      setSaving(false);
      return;
    }
    const ok = await persistMenuItems(addedItems, mergedMenu);
    if (ok) {
      setStatusMsg({ type: 'success', text: `🎉 ${addedItems.length} S&S Cafe menu items ${targetUser.cafeName} me add ho gaye!` });
    }
    setSaving(false);
  };

  const handleBulkPasteMenu = async () => {
    const lines = bulkText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    const parsed = [];
    const baseTs = Date.now();
    lines.forEach((line, idx) => {
      const m = line.match(/^(?:\[([^\]]+)\]\s*)?(.+?)\s*[-–:|]\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)$/i) ||
                line.match(/^(.+?)\s+(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)$/i);
      if (m) {
        const hasCat = m.length === 4;
        const cat = hasCat && m[1] ? m[1].trim() : newMenu.category;
        const name = (hasCat ? m[2] : m[1]).trim();
        const price = Number(hasCat ? m[3] : m[2]) || 0;
        if (name) {
          parsed.push({
            id: `item-${baseTs + idx}`,
            name,
            category: cat,
            sellingPrice: price,
            costPrice: 0,
            unit: newMenu.unit || 'Piece',
            imageUrl: '',
            isAvailable: true,
            recipe: []
          });
        }
      }
    });
    if (parsed.length === 0) {
      setStatusMsg({ type: 'error', text: 'Format samajh nahi aaya. Har line me "Item Name - Price" likhein (e.g. Oreo Shake - 99).' });
      return;
    }
    setSaving(true);
    const { addedItems, mergedMenu } = mergeCatalogMenuItems(menuItems, parsed);
    const ok = await persistMenuItems(addedItems, mergedMenu);
    if (ok) {
      setStatusMsg({ type: 'success', text: `✅ ${addedItems.length} bulk menu items add ho gaye!` });
      setBulkText('');
      setShowBulkPaste(false);
    }
    setSaving(false);
  };

  const handleSaveMenuPrice = async (item) => {
    const updatedItem = { ...item, sellingPrice: Number(editingMenuPrice) || 0 };
    const nextMenu = menuItems.map(m => m.id === item.id ? updatedItem : m);
    await persistMenuItems([updatedItem], nextMenu);
    setEditingMenuId(null);
  };

  const handleDeleteMenuItem = async (item) => {
    const nextMenu = menuItems.filter(m => m.id !== item.id);
    setMenuItems(nextMenu);
    saveStoredMenu(nextMenu, targetCafeId);
    const db = getActiveDb();
    if (db && targetCafeId) {
      try {
        await deleteDoc(doc(db, 'cafes', targetCafeId, 'menu', item.id));
        setStatusMsg({ type: 'success', text: `Deleted "${item.name}".` });
      } catch (err) {
        if (err?.code === 'permission-denied') setNeedsCloudUnlock(true);
      }
    }
  };

  const persistInventoryItem = async (item, nextFullInv) => {
    setInventoryItems(nextFullInv);
    saveStoredInventory(nextFullInv, targetCafeId);
    const db = getActiveDb();
    if (!db || !targetCafeId) return true;
    try {
      await setDoc(doc(db, 'cafes', targetCafeId, 'inventory', item.id), {
        ...item,
        _syncPending: false,
        _lastSynced: new Date().toISOString()
      });
      return true;
    } catch (err) {
      if (err?.code === 'permission-denied') {
        setNeedsCloudUnlock(true);
        setStatusMsg({
          type: 'error',
          text: 'Inventory Cloud par save karne ke liye upar owner password se Cloud Unlock karein.'
        });
      }
      return false;
    }
  };

  const handleAddInventory = async (e) => {
    e.preventDefault();
    if (!newInv.materialName.trim()) return;
    setSaving(true);
    const qty = Number(newInv.currentStock) || 0;
    const rate = Number(newInv.unitCost) || 0;
    const nowIso = new Date().toISOString();
    const item = {
      id: `inv-${Date.now()}`,
      materialName: newInv.materialName.trim(),
      category: newInv.category || 'Groceries',
      currentStock: qty,
      unit: newInv.unit || 'Kg',
      unitCost: rate,
      latestRate: rate,
      reorderLevel: Number(newInv.reorderLevel) || 5,
      stockBatches: qty > 0 ? [{ id: `batch-${Date.now()}`, qty, unitCost: rate, addedAt: nowIso }] : [],
      lastUpdated: nowIso,
      updatedAt: nowIso
    };
    const ok = await persistInventoryItem(item, [item, ...inventoryItems]);
    if (ok) {
      setStatusMsg({ type: 'success', text: `✅ "${item.materialName}" (${qty} ${item.unit}) inventory me add ho gaya!` });
      setNewInv({ materialName: '', category: newInv.category, currentStock: '', unit: newInv.unit, unitCost: '', reorderLevel: '5' });
    }
    setSaving(false);
  };

  const handleSaveInvEdit = async (item) => {
    const qty = Number(editingInvStock) || 0;
    const rate = Number(editingInvRate) || 0;
    const nowIso = new Date().toISOString();
    const updatedItem = {
      ...item,
      currentStock: qty,
      unitCost: rate,
      latestRate: rate,
      lastUpdated: nowIso,
      updatedAt: nowIso
    };
    const nextInv = inventoryItems.map(i => i.id === item.id ? updatedItem : i);
    await persistInventoryItem(updatedItem, nextInv);
    setEditingInvId(null);
  };

  const handleDeleteInvItem = async (item) => {
    const nextInv = inventoryItems.filter(i => i.id !== item.id);
    setInventoryItems(nextInv);
    saveStoredInventory(nextInv, targetCafeId);
    const db = getActiveDb();
    if (db && targetCafeId) {
      try {
        await deleteDoc(doc(db, 'cafes', targetCafeId, 'inventory', item.id));
        setStatusMsg({ type: 'success', text: `Deleted "${item.materialName}" from inventory.` });
      } catch (err) {
        if (err?.code === 'permission-denied') setNeedsCloudUnlock(true);
      }
    }
  };

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return menuItems;
    return menuItems.filter(m =>
      (m.name || '').toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q)
    );
  }, [menuItems, searchQuery]);

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return inventoryItems;
    return inventoryItems.filter(i =>
      (i.materialName || '').toLowerCase().includes(q) ||
      (i.category || '').toLowerCase().includes(q)
    );
  }, [inventoryItems, searchQuery]);

  if (!isOpen || !targetUser) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-stone-900 border border-stone-800 rounded-3xl w-full max-w-4xl max-h-[92vh] overflow-hidden text-stone-100 flex flex-col shadow-2xl my-auto">

        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-black text-amber-100">
                {targetUser.cafeName || 'Cafe'} — Menu &amp; Inventory Control
              </h3>
              {cloudUnlocked ? (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <Unlock className="w-3 h-3" /> Cloud Connected
                </span>
              ) : (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {needsCloudUnlock ? 'Cloud Locked' : 'Local / Read'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-400">
              Account: <span className="text-amber-300 font-mono">{targetUser.email}</span> • ID: <span className="font-mono">{targetCafeId}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchUserCatalog()}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
              title="Refresh from Cloud"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cloud Auth Unlock Banner (if Firestore requires owner auth) */}
        {needsCloudUnlock && (
          <form onSubmit={handleUnlockCloud} className="px-4 sm:px-5 py-2.5 bg-amber-950/50 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Firebase cloud me direct write karne ke liye owner ({targetUser.email}) ka password dalein:</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Owner password"
                required
                className="px-3 py-1.5 bg-stone-950 border border-amber-500/40 rounded-lg text-xs text-white"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-black rounded-lg cursor-pointer"
              >
                {loading ? 'Connecting...' : 'Unlock Cloud'}
              </button>
            </div>
          </form>
        )}

        {/* Status Message */}
        {statusMsg && (
          <div className={`mx-4 sm:mx-5 mt-3 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 border ${
            statusMsg.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : statusMsg.type === 'error'
              ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
              : 'bg-sky-950/60 border-sky-500/40 text-sky-300'
          }`}>
            <span className="flex items-center gap-1.5">
              {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              {statusMsg.text}
            </span>
            <button type="button" onClick={() => setStatusMsg(null)} className="opacity-70 hover:opacity-100 cursor-pointer">✕</button>
          </div>
        )}

        {/* Tabs */}
        <div className="px-4 sm:px-5 pt-3 flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
          <div className="inline-flex bg-stone-950 p-1 rounded-xl border border-stone-800">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer flex items-center gap-1.5 transition ${
                activeTab === 'menu' ? 'bg-amber-500 text-stone-950' : 'text-stone-400 hover:text-white'
              }`}
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Menu Items ({menuItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer flex items-center gap-1.5 transition ${
                activeTab === 'inventory' ? 'bg-amber-500 text-stone-950' : 'text-stone-400 hover:text-white'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>Inventory Stock ({inventoryItems.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeTab === 'menu' ? 'Search menu items...' : 'Search stock materials...'}
              className="w-full pl-8 pr-3 py-1.5 bg-stone-950 border border-stone-800 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {activeTab === 'menu' ? (
            <>
              {/* Quick Preset & Bulk Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-950/60 border border-stone-800 rounded-2xl p-3">
                <div className="text-xs text-stone-300">
                  <span className="font-bold text-amber-300">Quick Menu Push:</span> 1 click me poora S&amp;S Cafe menu ya bulk list add karein (purani recipes safe rahengi).
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleLoadSSMenuPreset}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Load S&amp;S Cafe Menu (83 Items)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkPaste(!showBulkPaste)}
                    className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-sky-400" />
                    <span>Bulk Paste Text</span>
                  </button>
                </div>
              </div>

              {showBulkPaste && (
                <div className="bg-stone-950 border border-stone-800 rounded-2xl p-3 space-y-2">
                  <label className="block text-[11px] font-bold text-stone-400">
                    Har line me item dalein (`Item Name - Price` ya `[Category] Item Name - Price`):
                  </label>
                  <textarea
                    rows={4}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={`[Pizza] Onion Cheese Pizza - 79\n[Fries] Peri Peri Fries - 69\n[Shakes] Oreo Shake - 99`}
                    className="w-full px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-xs font-mono text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkPaste(false)}
                      className="px-3 py-1.5 text-xs text-stone-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleBulkPasteMenu}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                    >
                      Import Lines
                    </button>
                  </div>
                </div>
              )}

              {/* Add Single Menu Item Form */}
              <form onSubmit={handleAddSingleMenu} className="grid grid-cols-2 sm:grid-cols-6 gap-2 bg-stone-950/60 border border-stone-800 rounded-2xl p-3 text-xs">
                <input
                  type="text"
                  required
                  value={newMenu.name}
                  onChange={(e) => setNewMenu(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Item Name *"
                  className="col-span-2 sm:col-span-2 px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-bold"
                />
                <select
                  value={newMenu.category}
                  onChange={(e) => setNewMenu(prev => ({ ...prev, category: e.target.value }))}
                  className="px-2.5 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-semibold"
                >
                  {MENU_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={newMenu.sellingPrice}
                  onChange={(e) => setNewMenu(prev => ({ ...prev, sellingPrice: e.target.value }))}
                  placeholder="Price (₹) *"
                  className="px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-bold"
                />
                <select
                  value={newMenu.unit}
                  onChange={(e) => setNewMenu(prev => ({ ...prev, unit: e.target.value }))}
                  className="px-2.5 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-semibold"
                >
                  {MENU_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {/* Menu List */}
              <div className="border border-stone-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-950 text-stone-400 uppercase text-[10px] font-black border-b border-stone-800">
                    <tr>
                      <th className="px-3 py-2.5">Item</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Price</th>
                      <th className="px-3 py-2.5">Recipe</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/70">
                    {filteredMenu.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-6 text-stone-500">Koi menu item nahi mila.</td>
                      </tr>
                    ) : filteredMenu.map(item => (
                      <tr key={item.id} className="hover:bg-stone-800/30">
                        <td className="px-3 py-2 font-bold text-stone-100">{item.name}</td>
                        <td className="px-3 py-2 text-stone-400">{item.category}</td>
                        <td className="px-3 py-2 font-mono font-bold text-amber-300">
                          {editingMenuId === item.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                value={editingMenuPrice}
                                onChange={(e) => setEditingMenuPrice(e.target.value)}
                                className="w-16 px-2 py-0.5 bg-stone-950 border border-amber-500 rounded text-white text-xs"
                              />
                              <button type="button" onClick={() => handleSaveMenuPrice(item)} className="text-emerald-400 cursor-pointer"><Check className="w-3.5 h-3.5" /></button>
                            </div>
                          ) : (
                            `₹${item.sellingPrice}`
                          )}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-stone-400">
                          {(item.recipe || []).length > 0 ? `${item.recipe.length} ing` : 'No recipe'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => { setEditingMenuId(item.id); setEditingMenuPrice(String(item.sellingPrice || 0)); }}
                              className="p-1.5 text-stone-400 hover:text-amber-300 cursor-pointer"
                              title="Edit Price"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMenuItem(item)}
                              className="p-1.5 text-stone-400 hover:text-rose-400 cursor-pointer"
                              title="Delete Item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              {/* Add Inventory Item Form */}
              <form onSubmit={handleAddInventory} className="grid grid-cols-2 sm:grid-cols-6 gap-2 bg-stone-950/60 border border-stone-800 rounded-2xl p-3 text-xs">
                <input
                  type="text"
                  required
                  value={newInv.materialName}
                  onChange={(e) => setNewInv(prev => ({ ...prev, materialName: e.target.value }))}
                  placeholder="Material Name *"
                  className="col-span-2 sm:col-span-2 px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-bold"
                />
                <select
                  value={newInv.category}
                  onChange={(e) => setNewInv(prev => ({ ...prev, category: e.target.value }))}
                  className="px-2.5 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-semibold"
                >
                  {INV_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <div className="flex gap-1">
                  <input
                    type="number"
                    step="any"
                    value={newInv.currentStock}
                    onChange={(e) => setNewInv(prev => ({ ...prev, currentStock: e.target.value }))}
                    placeholder="Stock"
                    className="w-full px-2.5 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-bold"
                  />
                  <select
                    value={newInv.unit}
                    onChange={(e) => setNewInv(prev => ({ ...prev, unit: e.target.value }))}
                    className="px-1.5 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-semibold"
                  >
                    {INV_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newInv.unitCost}
                  onChange={(e) => setNewInv(prev => ({ ...prev, unitCost: e.target.value }))}
                  placeholder="Rate ₹"
                  className="px-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-white font-bold"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stock</span>
                </button>
              </form>

              {/* Inventory Table */}
              <div className="border border-stone-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-950 text-stone-400 uppercase text-[10px] font-black border-b border-stone-800">
                    <tr>
                      <th className="px-3 py-2.5">Material</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Stock</th>
                      <th className="px-3 py-2.5">Rate</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/70">
                    {filteredInventory.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-6 text-stone-500">Koi inventory item nahi mila.</td>
                      </tr>
                    ) : filteredInventory.map(item => (
                      <tr key={item.id} className="hover:bg-stone-800/30">
                        <td className="px-3 py-2 font-bold text-stone-100">{item.materialName}</td>
                        <td className="px-3 py-2 text-stone-400">{item.category}</td>
                        <td className="px-3 py-2 font-mono font-bold text-emerald-300">
                          {editingInvId === item.id ? (
                            <input
                              type="number"
                              step="any"
                              value={editingInvStock}
                              onChange={(e) => setEditingInvStock(e.target.value)}
                              className="w-20 px-2 py-0.5 bg-stone-950 border border-amber-500 rounded text-white text-xs"
                            />
                          ) : (
                            `${item.currentStock} ${item.unit}`
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-amber-300">
                          {editingInvId === item.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="any"
                                value={editingInvRate}
                                onChange={(e) => setEditingInvRate(e.target.value)}
                                className="w-16 px-2 py-0.5 bg-stone-950 border border-amber-500 rounded text-white text-xs"
                              />
                              <button type="button" onClick={() => handleSaveInvEdit(item)} className="text-emerald-400 cursor-pointer"><Check className="w-3.5 h-3.5" /></button>
                            </div>
                          ) : (
                            `₹${item.unitCost || 0}/${item.unit}`
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingInvId(item.id);
                                setEditingInvStock(String(item.currentStock ?? 0));
                                setEditingInvRate(String(item.unitCost ?? 0));
                              }}
                              className="p-1.5 text-stone-400 hover:text-amber-300 cursor-pointer"
                              title="Edit Stock / Rate"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInvItem(item)}
                              className="p-1.5 text-stone-400 hover:text-rose-400 cursor-pointer"
                              title="Delete Material"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
