import React, { useState, useEffect, useMemo, useRef } from 'react';
import Navbar from './components/Navbar';
import FinancialDashboard from './components/FinancialDashboard';
import SalesTracker from './components/SalesTracker';
import InventoryTracker from './components/InventoryTracker';
import ItemTable from './components/ItemTable';
import ItemCards from './components/ItemCards';
import ItemModal from './components/ItemModal';
import DeleteConfirmModal from './components/DeleteConfirmModal';
import CloudConfigModal from './components/CloudConfigModal';
import ExcelExportModal from './components/ExcelExportModal';
import CustomerMenuOrderView from './components/CustomerMenuOrderView';
import DiningManager from './components/DiningManager';
import ExpenseTracker from './components/ExpenseTracker';
import AuthModal from './components/AuthModal';
import CafeProfileModal from './components/CafeProfileModal';
import CafeProfilePage from './components/CafeProfilePage';
import LandingPage from './components/LandingPage';
import AIMenuScannerModal from './components/AIMenuScannerModal';
import StockAlertSettingsModal from './components/StockAlertSettingsModal';
import ThermalBillModal from './components/ThermalBillModal';
import AdminPortal from './components/AdminPortal';
import StaffPinModal from './components/StaffPinModal';
import DayClosingModal from './components/DayClosingModal';
import CustomerKhataModal from './components/CustomerKhataModal';
import {
  subscribeToAuthChanges,
  getLocalActiveCafe,
  setLocalActiveCafe,
  updateCafeDetails,
  logoutCafeOwner
} from './utils/auth';
import { triggerAutomaticStockAlerts, sendTelegramNewOrderAlert } from './utils/telegramAlert';
import { playOrderChime } from './utils/audioAlert';
import { normalizeReceiptData, printThermalReceiptDirectly } from './utils/thermalPrinter';
import {
  setCurrentCafeId,
  getCurrentCafeId,
  isCleanSlateActive,
  setCleanSlateMarker,
  getStoredMenu, saveStoredMenu,
  getStoredSales, saveStoredSales,
  getStoredDeletedSales, saveStoredDeletedSales,
  getStoredProcurement, saveStoredProcurement,
  getStoredInventory, saveStoredInventory,
  getStoredExpenses, saveStoredExpenses,
  getStoredWastage, saveStoredWastage,
  getStoredDiningOrders, saveStoredDiningOrders,
  getStoredSettlements, saveStoredSettlements,
  getStoredKhata, saveStoredKhata,
  getStoredDayClosings, saveStoredDayClosings,
  getStoredOwnerPin, saveStoredOwnerPin,
  calculateAggregatorLedger,
  checkItemStock,
  convertQuantity,
  findMatchingInventoryItem,
  getTodayDateString,
  addStockBatchFIFO,
  deductStockFIFO,
  removeProcurementBatchFIFO,
  INITIAL_INVENTORY_ITEMS,
  RESTAURANT_HOTEL_INVENTORY_ITEMS,
  RESTAURANT_HOTEL_MENU_ITEMS,
  seedHotelRestaurantData,
  seedCafeData,
  hasStarterDemoItems,
  isStarterDemoMenuItem,
  isStarterDemoInventoryItem,
  SS_CAFE_FULL_MENU,
  mergeCatalogMenuItems
} from './utils/storage';
import { isFirebaseConfigured } from './utils/firebase';
import {
  COLLECTIONS,
  syncCloudMenu,
  syncPublicMenuFromMenu,
  syncCloudInventory,
  syncCloudSales,
  syncCloudProcurement,
  syncCloudExpenses,
  syncCloudWastage,
  syncCloudSettings,
  syncCloudSettlements,
  syncCloudDeletedSales,
  syncSingleMenuItem,
  syncSingleInventory,
  syncSingleSale,
  syncSingleDiningOrder,
  syncSingleKhata,
  syncSingleDayClosing,
  syncSingleSettlement,
  syncSingleDeletedSale,
  deleteSingleDiningOrder,
  deleteSingleSale,
  deleteSingleProcurement,
  deleteSingleExpense,
  deleteSingleWastage,
  deleteSingleInventory,
  deleteSingleMenuItem,
  deleteSingleSettlement,
  deleteSingleDeletedSale,
  fetchAllCloudData,
  fetchCloudCafeProfile,
  subscribeToCloudData,
  mergeCloudAndLocal,
  wipeCloudTenantCollections,
  restoreFriendRealData
} from './utils/cloudSync';
import {
  fetchPublicQrMenu,
  placeQrOrderApi,
  fetchQrOrderStatusApi,
  cancelQrOrderApi,
  updateQrPaymentStatusApi
} from './utils/qrClient';
import AggregatorSettlementModal from './components/AggregatorSettlementModal';
import { PieChart, ShoppingBag, PackageCheck, Coffee, CheckCircle2, Plus, Boxes, Receipt, UtensilsCrossed, Bike, Sparkles, Trash2, User, Menu, X } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('sales'); // 'sales', 'inventory', 'dashboard', 'procurement', 'menu'
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem('ss_sidebar_open_v1') === 'true';
    } catch (e) {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarOpen(prev => {
      const next = !prev;
      try {
        localStorage.setItem('ss_sidebar_open_v1', String(next));
      } catch (e) {}
      return next;
    });
  };

  // Multi-Tenant Cafe & User Auth State
  const [currentUser, setCurrentUser] = useState(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [currentCafe, setCurrentCafe] = useState(() => {
    // If opened via QR table link (?table=X&cafe=CAFE_ID), bind immediately to that cafe tenant
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTable = params.get('table');
      const urlCafe = params.get('cafe');
      if (urlTable && urlCafe) {
        return {
          cafeId: urlCafe,
          cafeName: 'S&S Cafe',
          ownerName: 'Owner',
          city: '',
          role: 'owner',
          businessType: 'cafe'
        };
      }
    } catch (e) {}

    const local = getLocalActiveCafe();
    if (local) {
      const isKc = (local.ownerEmail || '').toLowerCase() === 'kc@gmail.com' || local.cafeId === 'cafe_kc_hotel';
      if (isKc) {
        return {
          ...local,
          cafeName: local.cafeName && !local.cafeName.includes('My Cafe') ? local.cafeName : 'KC Grand Hotel & Family Restaurant',
          ownerName: local.ownerName && !local.ownerName.includes('Cafe Owner') ? local.ownerName : 'Kunal Chaudhary (KC)',
          businessType: 'restaurant'
        };
      }
      return local;
    }
    return {
      cafeId: 'default',
      cafeName: 'S&S Cafe',
      ownerName: 'Admin',
      city: 'Indore',
      role: 'owner',
      businessType: 'cafe'
    };
  });

  const activeIdOnBoot = currentCafe?.cafeId || 'default';
  const isBootQrCustomer = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('table')) return true;
      if (window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#\/?/, '').replace(/^order\??/, ''));
        return Boolean(hashParams.get('table'));
      }
    } catch {}
    return false;
  })();

  // Synchronously load stored states on boot ONLY when not in public customer QR mode
  const [menuItems, setMenuItems] = useState(() => (isBootQrCustomer ? [] : getStoredMenu(activeIdOnBoot)));
  const [salesLogs, setSalesLogs] = useState(() => (isBootQrCustomer ? [] : getStoredSales(activeIdOnBoot)));
  const [deletedSalesLogs, setDeletedSalesLogs] = useState(() => (isBootQrCustomer ? [] : getStoredDeletedSales(activeIdOnBoot)));
  const [procurementLogs, setProcurementLogs] = useState(() => (isBootQrCustomer ? [] : getStoredProcurement(activeIdOnBoot)));
  const [inventoryItems, setInventoryItems] = useState(() => (isBootQrCustomer ? [] : getStoredInventory(activeIdOnBoot)));
  const [expenses, setExpenses] = useState(() => (isBootQrCustomer ? [] : getStoredExpenses(activeIdOnBoot)));
  const [wastageLogs, setWastageLogs] = useState(() => (isBootQrCustomer ? [] : getStoredWastage(activeIdOnBoot)));
  const [settlements, setSettlements] = useState(() => (isBootQrCustomer ? [] : getStoredSettlements(activeIdOnBoot)));
  const [isAggregatorModalOpen, setIsAggregatorModalOpen] = useState(false);
  const [aggregatorModalPlatform, setAggregatorModalPlatform] = useState('Swiggy');
  const [aggregatorModalTab, setAggregatorModalTab] = useState('orders');

  const handleOpenSettlementsModal = (platform = 'Swiggy', tab = 'orders') => {
    setAggregatorModalPlatform(platform);
    setAggregatorModalTab(tab);
    setIsAggregatorModalOpen(true);
  };

  // Clean slate reactive state & direct clear demo confirmation modal state
  const [isCleanSlate, setIsCleanSlate] = useState(() => Boolean(currentCafe?.isCleanSlate || isCleanSlateActive(activeIdOnBoot)));
  const [isClearDemoModalOpen, setIsClearDemoModalOpen] = useState(false);
  const [clearDemoLoading, setClearDemoLoading] = useState(false);

  // Detect whether current catalog actually contains starter demo items vs user's real items
  const hasDemoMenuItems = useMemo(() => hasStarterDemoItems(menuItems, []), [menuItems]);
  const hasAnyStarterDemoItems = useMemo(() => hasStarterDemoItems(menuItems, inventoryItems), [menuItems, inventoryItems]);

  // Auto-sync clean-slate flag across devices/incognito once user has manually built non-demo items
  useEffect(() => {
    if (isBootQrCustomer || !currentUser) return;
    const activeId = currentCafe?.cafeId;
    if (!activeId || activeId === 'default') return;
    if (menuItems.length > 0 && !hasAnyStarterDemoItems) {
      if (!isCleanSlate) {
        setCleanSlateMarker(activeId, true);
        setIsCleanSlate(true);
      }
      if (!currentCafe.isCleanSlate) {
        const updatedCafe = { ...currentCafe, isCleanSlate: true };
        setCurrentCafe(updatedCafe);
        setLocalActiveCafe(updatedCafe);
        if (isFirebaseConfigured()) {
          updateCafeDetails(activeId, { isCleanSlate: true }).catch(() => {});
        }
      }
    }
  }, [menuItems.length, hasAnyStarterDemoItems, isCleanSlate, currentCafe, currentUser]);

  // 🔒 Priority 1: Staff PIN Lock State
  const [isStaffMode, setIsStaffMode] = useState(false);
  const [ownerPin, setOwnerPin] = useState(() => (isBootQrCustomer ? '1234' : getStoredOwnerPin(activeIdOnBoot)));
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinModalTargetTab, setPinModalTargetTab] = useState(null);
  const [pendingPinAction, setPendingPinAction] = useState(null);

  // 🌙 Priority 2: Day-End Cash Closing State
  const [dayClosings, setDayClosings] = useState(() => (isBootQrCustomer ? [] : getStoredDayClosings(activeIdOnBoot)));
  const [isDayClosingModalOpen, setIsDayClosingModalOpen] = useState(false);

  // 📒 Priority 3: Customer Khata / Udhar Ledger State
  const [khataLedger, setKhataLedger] = useState(() => (isBootQrCustomer ? [] : getStoredKhata(activeIdOnBoot)));
  const [isKhataModalOpen, setIsKhataModalOpen] = useState(false);

  const [userCafes, setUserCafes] = useState([]);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState('login'); // 'login' | 'signup'
  const [authModalPlan, setAuthModalPlan] = useState('');
  const [isCafeProfileModalOpen, setIsCafeProfileModalOpen] = useState(false);

  // Cloud Database Sync State
  const [isCloudConnected, setIsCloudConnected] = useState(isFirebaseConfigured());
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Excel Export Modal State
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // AI Menu Photo & Text Importer Modal State
  const [isAIScannerOpen, setIsAIScannerOpen] = useState(false);

  // Telegram Automated Stock & Order Alerts Modal State
  const [isAlertSettingsOpen, setIsAlertSettingsOpen] = useState(false);

  // 🖨️ Thermal Receipt / Bill & KOT Printer Modal State
  const [isReceiptPrinterOpen, setIsReceiptPrinterOpen] = useState(false);
  const [receiptPrinterOrder, setReceiptPrinterOrder] = useState(null);
  const [receiptPrinterMode, setReceiptPrinterMode] = useState('bill'); // 'bill' | 'kot'

  const handleOpenReceiptPrinter = (orderData, mode = 'bill') => {
    setReceiptPrinterOrder(orderData);
    setReceiptPrinterMode(mode);
    setIsReceiptPrinterOpen(true);
  };

  // 🛡️ Super Admin Hidden Route Detection (/admin, #/admin, ?admin=true)
  const checkIsAdminPath = () => {
    try {
      if (typeof window === 'undefined') return false;
      const path = (window.location.pathname || '').toLowerCase().replace(/\/+$/, '');
      const hash = (window.location.hash || '').toLowerCase().replace(/^#\/?/, '');
      const params = new URLSearchParams(window.location.search);
      return (
        path.endsWith('/admin') ||
        path === '/admin' ||
        hash === 'admin' ||
        hash.startsWith('admin') ||
        params.get('admin') === 'true' ||
        params.has('admin')
      );
    } catch (e) {
      return false;
    }
  };

  const [isAdminMode, setIsAdminMode] = useState(checkIsAdminPath);

  useEffect(() => {
    const handleUrlChange = () => {
      setIsAdminMode(checkIsAdminPath());
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  // Dine-In Customer QR Mode & Dining Orders State
  const getInitialTableParam = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const table = params.get('table');
      if (table) return table;
      if (window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#\/?/, '').replace(/^order\??/, ''));
        return hashParams.get('table');
      }
    } catch (e) {}
    return null;
  };

  const getInitialCafeParam = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const c = params.get('cafe');
      if (c) return c;
      if (window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#\/?/, '').replace(/^order\??/, ''));
        return hashParams.get('cafe');
      }
    } catch (e) {}
    return null;
  };

  const [customerTableNumber, setCustomerTableNumber] = useState(getInitialTableParam());
  const [isCustomerMode, setIsCustomerMode] = useState(Boolean(getInitialTableParam()));
  const [diningOrders, setDiningOrders] = useState([]);
  const [qrPublicMenu, setQrPublicMenu] = useState([]);
  const [qrPublicCafe, setQrPublicCafe] = useState(null);

  // Modal State for Menu
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deletingItem, setDeletingItem] = useState(null);
  const [viewMode, setViewMode] = useState('cards');

  const [toast, setToast] = useState(null);
  const lastSyncWarnRef = useRef(0);

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  };

  const warnSyncFailure = (label) => {
    const now = Date.now();
    if (now - lastSyncWarnRef.current > 8000) {
      lastSyncWarnRef.current = now;
      showToast(`⚠️ Cloud sync failed (${label}) — saved locally, will retry automatically`);
    }
  };

  const sortSalesDesc = (list) => [...list].sort((a, b) => {
    const timeA = new Date(a.createdAt || `${a.date}T00:00:00`).getTime();
    const timeB = new Date(b.createdAt || `${b.date}T00:00:00`).getTime();
    return timeB - timeA;
  });

  const markItemsSynced = (setState, saveStored, activeId, syncedIds, ok, label) => {
    if (!ok) {
      warnSyncFailure(label);
      return;
    }
    const syncedAt = new Date().toISOString();
    setState(prev => {
      const next = prev.map(item =>
        syncedIds.has(String(item.id))
          ? { ...item, _syncPending: false, _lastSynced: syncedAt }
          : item
      );
      saveStored(next, activeId);
      return next;
    });
  };

  const applyCloudCollection = ({ colKey, cloudItems, getStored, saveStored, setState, activeId, sortFn }) => {
    if (!Array.isArray(cloudItems)) return;
    const localItems = getStored(activeId) || [];
    const { merged } = mergeCloudAndLocal(colKey, cloudItems, localItems, activeId, (uploadedIds, syncedAt) => {
      setState(prev => {
        const next = prev.map(item =>
          uploadedIds.has(String(item.id))
            ? { ...item, _syncPending: false, _lastSynced: syncedAt }
            : item
        );
        saveStored(next, activeId);
        return next;
      });
    });
    const finalItems = sortFn ? sortFn(merged) : merged;
    setState(finalItems);
    saveStored(finalItems, activeId);
  };

  const sortDiningDesc = (list) => [...list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const sortKhataDesc = (list) => [...list].sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
  const sortClosingsDesc = (list) => [...list].sort((a, b) => (b.timestamp || b.date || '').localeCompare(a.timestamp || a.date || ''));
  const sortSettlementsDesc = (list) => [...list].sort((a, b) => (b.createdAt || b.settledDate || '').localeCompare(a.createdAt || a.settledDate || ''));

  const applyCloudSnapshot = (cloudData, activeId) => {
    if (!cloudData) return;
    applyCloudCollection({ colKey: COLLECTIONS.MENU, cloudItems: cloudData.menu, getStored: getStoredMenu, saveStored: saveStoredMenu, setState: setMenuItems, activeId });
    applyCloudCollection({ colKey: COLLECTIONS.INVENTORY, cloudItems: cloudData.inventory, getStored: getStoredInventory, saveStored: saveStoredInventory, setState: setInventoryItems, activeId });
    applyCloudCollection({ colKey: COLLECTIONS.SALES, cloudItems: cloudData.sales, getStored: getStoredSales, saveStored: saveStoredSales, setState: setSalesLogs, activeId, sortFn: sortSalesDesc });
    applyCloudCollection({ colKey: COLLECTIONS.PROCUREMENT, cloudItems: cloudData.procurement, getStored: getStoredProcurement, saveStored: saveStoredProcurement, setState: setProcurementLogs, activeId });
    applyCloudCollection({ colKey: COLLECTIONS.EXPENSES, cloudItems: cloudData.expenses, getStored: getStoredExpenses, saveStored: saveStoredExpenses, setState: setExpenses, activeId });
    applyCloudCollection({ colKey: COLLECTIONS.WASTAGE, cloudItems: cloudData.wastage, getStored: getStoredWastage, saveStored: saveStoredWastage, setState: setWastageLogs, activeId });
    applyCloudCollection({ colKey: COLLECTIONS.DINING_ORDERS, cloudItems: cloudData.diningOrders, getStored: getStoredDiningOrders, saveStored: saveStoredDiningOrders, setState: setDiningOrders, activeId, sortFn: sortDiningDesc });
    applyCloudCollection({ colKey: COLLECTIONS.KHATA, cloudItems: cloudData.khata, getStored: getStoredKhata, saveStored: saveStoredKhata, setState: setKhataLedger, activeId, sortFn: sortKhataDesc });
    applyCloudCollection({ colKey: COLLECTIONS.DAY_CLOSINGS, cloudItems: cloudData.dayClosings, getStored: getStoredDayClosings, saveStored: saveStoredDayClosings, setState: setDayClosings, activeId, sortFn: sortClosingsDesc });
    applyCloudCollection({ colKey: COLLECTIONS.SETTLEMENTS, cloudItems: cloudData.settlements, getStored: getStoredSettlements, saveStored: saveStoredSettlements, setState: setSettlements, activeId, sortFn: sortSettlementsDesc });
    applyCloudCollection({ colKey: COLLECTIONS.DELETED_SALES, cloudItems: cloudData.deletedSales, getStored: getStoredDeletedSales, saveStored: saveStoredDeletedSales, setState: setDeletedSalesLogs, activeId, sortFn: sortSalesDesc });
    if (cloudData.settings?.ownerPin) {
      setOwnerPin(String(cloudData.settings.ownerPin));
      saveStoredOwnerPin(String(cloudData.settings.ownerPin), activeId);
    }
  };

  // Helper to load and consolidate data for a specific cafe tenant
  const loadCafeData = (cafeId) => {
    const activeId = cafeId || 'default';
    setCurrentCafeId(activeId);
    setIsCleanSlate(isCleanSlateActive(activeId));

    const cleanSlate = isCleanSlateActive(activeId);

    let rawMenu = getStoredMenu(activeId);
    let rawSales = getStoredSales(activeId);
    let rawProc = getStoredProcurement(activeId);
    let rawInv = getStoredInventory(activeId);

    // Only seed hotel demo data if the user explicitly opens the offline demo hotel 'cafe_kc_hotel'
    // REAL USERS (like kc9998008@gmail.com) WILL NEVER BE OVERWRITTEN!
    if (activeId === 'cafe_kc_hotel' && (!cleanSlate) && (!rawMenu || rawMenu.length === 0)) {
      seedHotelRestaurantData(activeId);
      rawMenu = getStoredMenu(activeId);
      rawSales = getStoredSales(activeId);
      rawProc = getStoredProcurement(activeId);
      rawInv = getStoredInventory(activeId);
    }

    setMenuItems(rawMenu);
    setSalesLogs(rawSales);
    setDeletedSalesLogs(getStoredDeletedSales(activeId));
    setProcurementLogs(rawProc);
    setInventoryItems(rawInv);
    setExpenses(getStoredExpenses(activeId));
    setWastageLogs(getStoredWastage(activeId));
    setDiningOrders(getStoredDiningOrders(activeId));
    setSettlements(getStoredSettlements(activeId));
    setKhataLedger(getStoredKhata(activeId));
    setDayClosings(getStoredDayClosings(activeId));
    setOwnerPin(getStoredOwnerPin(activeId));
  };

  // 0. Auto-load stored data on boot for active cafe (SKIPPED in customer QR mode)
  useEffect(() => {
    if (isCustomerMode) return;
    const activeId = currentCafe?.cafeId || 'default';
    loadCafeData(activeId);
  }, [isCustomerMode]);

  // 1. Subscribe to Firebase Auth State Changes & Multi-Tenant Profile
  useEffect(() => {
    if (isCustomerMode) return () => {};

    const unsubAuth = subscribeToAuthChanges(({ user, cafe, cafes }) => {
      setCurrentUser(user);
      if (user && cafe) {
        setIsDemoMode(false);
        if (cafe.isCleanSlate) {
          setCleanSlateMarker(cafe.cafeId, true);
        }
        setCurrentCafe(cafe);
        setUserCafes(cafes);
        loadCafeData(cafe.cafeId);
        if (cafe.isCleanSlate) {
          setIsCleanSlate(true);
        }
      } else if (cafe) {
        if (cafe.isCleanSlate) {
          setCleanSlateMarker(cafe.cafeId, true);
        }
        setCurrentCafe(cafe);
        setUserCafes(cafes || [cafe]);
        loadCafeData(cafe.cafeId);
        if (cafe.isCleanSlate) {
          setIsCleanSlate(true);
        }
      } else if (!user) {
        loadCafeData('default');
      }
    });

    return () => unsubAuth();
  }, [isCustomerMode]);

  // 2A. Isolated Public QR Loader (Customer Mode ONLY fetches public_menu + sanitized cafe profile — NEVER private owner collections)
  useEffect(() => {
    if (!isCustomerMode) return;
    const urlCafe = getInitialCafeParam() || currentCafe?.cafeId || 'default';
    if (!urlCafe || urlCafe === 'default') return;

    let cancelled = false;
    const loadPublicQr = async () => {
      const { cafe, menu } = await fetchPublicQrMenu(urlCafe);
      if (cancelled) return;
      if (cafe) {
        setQrPublicCafe(cafe);
        setCurrentCafe(prev => ({ ...(prev || {}), ...cafe, cafeId: urlCafe }));
      }
      if (Array.isArray(menu)) {
        setQrPublicMenu(menu);
      }
    };
    loadPublicQr();

    return () => {
      cancelled = true;
    };
  }, [isCustomerMode]);

  // 2B. Real-time Firebase Sync listener for active authenticated Cafe POS (STRICTLY skipped in QR customer mode)
  useEffect(() => {
    if (isCustomerMode) {
      return;
    }
    if (!isFirebaseConfigured()) {
      setIsCloudConnected(false);
      return;
    }

    setIsCloudConnected(true);
    const activeId = currentCafe?.cafeId || 'default';
    if (!currentUser && activeId === 'default' && !isDemoMode) {
      return;
    }

    // Initial fetch from cloud for active cafe (merge-safe & role-scoped)
    const activeRole = currentCafe?.role || 'owner';
    fetchAllCloudData(activeId, activeRole).then((cloudData) => {
      if (cloudData) {
        applyCloudSnapshot(cloudData, activeId);

        // Keep sanitized public_menu projection populated for existing cafes on owner load
        if (currentUser && activeId !== 'default' && Array.isArray(cloudData.menu) && cloudData.menu.length > 0) {
          syncPublicMenuFromMenu(cloudData.menu, activeId).catch(() => {});
        }

        // One-time safe seed of S&S Cafe Full Menu (83 items) for kc9998008@gmail.com account
        const isTargetSSCafe =
          activeId === 'f1lV4SBf0uf4iKUMQTsWvQq8djG3' ||
          String(currentCafe?.ownerEmail || '').trim().toLowerCase() === 'kc9998008@gmail.com';
        const alreadySeeded = Boolean(
          currentCafe?.ssCafeFullMenuAdded ||
          localStorage.getItem('ss_cafe_full_menu_seeded_v1') === 'true'
        );

        if (currentUser && isTargetSSCafe && !alreadySeeded) {
          const baseMenu = (cloudData.menu && cloudData.menu.length > 0)
            ? cloudData.menu
            : (getStoredMenu(activeId) || []);
          const { addedItems, mergedMenu } = mergeCatalogMenuItems(baseMenu, SS_CAFE_FULL_MENU);
          localStorage.setItem('ss_cafe_full_menu_seeded_v1', 'true');
          setCleanSlateMarker(activeId, true);
          setIsCleanSlate(true);

          if (addedItems.length > 0) {
            saveStoredMenu(mergedMenu, activeId);
            setMenuItems(mergedMenu);
            syncCloudMenu(addedItems, activeId);
            showToast(`✅ S&S Cafe ke ${addedItems.length} menu items account me add & sync ho gaye!`);
          }

          if (currentCafe) {
            const updatedCafe = {
              ...currentCafe,
              ssCafeFullMenuAdded: true,
              isCleanSlate: true,
              upiId: 'paytm.s3ktpda@pty',
              upiQrImage: '/kc-upi-qr.png'
            };
            setCurrentCafe(updatedCafe);
            setLocalActiveCafe(updatedCafe);
            updateCafeDetails(activeId, {
              ssCafeFullMenuAdded: true,
              isCleanSlate: true,
              upiId: 'paytm.s3ktpda@pty',
              upiQrImage: '/kc-upi-qr.png'
            }).catch(() => {});
          }
        }

        // Ensure kc9998008@gmail.com always has the exact Paytm QR & corrected UPI ID
        if (currentUser && isTargetSSCafe && (currentCafe?.upiId === 'paytm.s3ktdpda@pty' || !currentCafe?.upiId || !currentCafe?.upiQrImage)) {
          const syncedProfileUpdates = {
            upiId: 'paytm.s3ktpda@pty',
            upiQrImage: '/kc-upi-qr.png'
          };
          const updatedCafe = { ...currentCafe, ...syncedProfileUpdates };
          setCurrentCafe(updatedCafe);
          setLocalActiveCafe(updatedCafe);
          updateCafeDetails(activeId, syncedProfileUpdates).catch(() => {});
        }
      }
    });

    // Realtime subscription across devices for this active cafe (merge-safe)
    const unsubscribe = subscribeToCloudData({
      onMenuUpdate: (newMenu) => {
        applyCloudCollection({ colKey: COLLECTIONS.MENU, cloudItems: newMenu, getStored: getStoredMenu, saveStored: saveStoredMenu, setState: setMenuItems, activeId });
      },
      onInventoryUpdate: (newInv) => {
        applyCloudCollection({ colKey: COLLECTIONS.INVENTORY, cloudItems: newInv, getStored: getStoredInventory, saveStored: saveStoredInventory, setState: setInventoryItems, activeId });
      },
      onSalesUpdate: (newSales) => {
        applyCloudCollection({ colKey: COLLECTIONS.SALES, cloudItems: newSales, getStored: getStoredSales, saveStored: saveStoredSales, setState: setSalesLogs, activeId, sortFn: sortSalesDesc });
      },
      onProcurementUpdate: (newProc) => {
        applyCloudCollection({ colKey: COLLECTIONS.PROCUREMENT, cloudItems: newProc, getStored: getStoredProcurement, saveStored: saveStoredProcurement, setState: setProcurementLogs, activeId });
      },
      onExpensesUpdate: (newExp) => {
        applyCloudCollection({ colKey: COLLECTIONS.EXPENSES, cloudItems: newExp, getStored: getStoredExpenses, saveStored: saveStoredExpenses, setState: setExpenses, activeId });
      },
      onWastageUpdate: (newWaste) => {
        applyCloudCollection({ colKey: COLLECTIONS.WASTAGE, cloudItems: newWaste, getStored: getStoredWastage, saveStored: saveStoredWastage, setState: setWastageLogs, activeId });
      },
      onDiningOrdersUpdate: (newOrders) => {
        if (Array.isArray(newOrders)) {
          const localOrders = getStoredDiningOrders(activeId) || [];
          const { merged } = mergeCloudAndLocal(COLLECTIONS.DINING_ORDERS, newOrders, localOrders, activeId, (uploadedIds, syncedAt) => {
            setDiningOrders(prev => {
              const next = prev.map(o => uploadedIds.has(String(o.id)) ? { ...o, _syncPending: false, _lastSynced: syncedAt } : o);
              saveStoredDiningOrders(next, activeId);
              return next;
            });
          });
          setDiningOrders(prevOrders => {
            const prevIds = new Set(prevOrders.map(o => o.id));
            const hasNewIncoming = merged.some(o => !prevIds.has(o.id) && o.status === 'pending');
            if (hasNewIncoming) {
              const newest = merged.find(o => !prevIds.has(o.id) && o.status === 'pending') || merged.find(o => !prevIds.has(o.id));
              playOrderChime({
                tableNumber: newest?.tableNumber || '',
                totalAmount: newest?.totalAmount || ''
              });
              showToast(`🔔 Naya Dine-In Order: Table #${newest ? newest.tableNumber : ''} (₹${newest ? newest.totalAmount : ''})`);
            }
            return merged;
          });
          saveStoredDiningOrders(merged, activeId);
        }
      },
      onKhataUpdate: (newKhata) => {
        applyCloudCollection({ colKey: COLLECTIONS.KHATA, cloudItems: newKhata, getStored: getStoredKhata, saveStored: saveStoredKhata, setState: setKhataLedger, activeId, sortFn: sortKhataDesc });
      },
      onDayClosingsUpdate: (newClosings) => {
        applyCloudCollection({ colKey: COLLECTIONS.DAY_CLOSINGS, cloudItems: newClosings, getStored: getStoredDayClosings, saveStored: saveStoredDayClosings, setState: setDayClosings, activeId, sortFn: sortClosingsDesc });
      },
      onSettlementsUpdate: (newSettlements) => {
        applyCloudCollection({ colKey: COLLECTIONS.SETTLEMENTS, cloudItems: newSettlements, getStored: getStoredSettlements, saveStored: saveStoredSettlements, setState: setSettlements, activeId, sortFn: sortSettlementsDesc });
      },
      onDeletedSalesUpdate: (newDeleted) => {
        applyCloudCollection({ colKey: COLLECTIONS.DELETED_SALES, cloudItems: newDeleted, getStored: getStoredDeletedSales, saveStored: saveStoredDeletedSales, setState: setDeletedSalesLogs, activeId, sortFn: sortSalesDesc });
      },
      onSettingsUpdate: (newSettings) => {
        if (newSettings?.ownerPin) {
          setOwnerPin(String(newSettings.ownerPin));
          saveStoredOwnerPin(String(newSettings.ownerPin), activeId);
        }
      }
    }, activeId, activeRole);

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [isCloudConnected, currentCafe?.cafeId, currentCafe?.role, isCustomerMode, currentUser, isDemoMode]);

  // 3. Multi-Device Auto-Sync on Tab Focus & Mobile Unlock (Skipped in isolated QR customer mode)
  useEffect(() => {
    const handleMultiDeviceRefresh = () => {
      if (document.visibilityState === 'visible') {
        if (isCustomerMode) {
          const urlCafe = getInitialCafeParam() || currentCafe?.cafeId;
          if (urlCafe && urlCafe !== 'default') {
            fetchPublicQrMenu(urlCafe).then(({ cafe, menu }) => {
              if (cafe) setQrPublicCafe(cafe);
              if (Array.isArray(menu)) setQrPublicMenu(menu);
            });
          }
          return;
        }
        const activeId = currentCafe?.cafeId || 'default';
        const activeRole = currentCafe?.role || 'owner';
        if (isFirebaseConfigured() && activeId && (currentUser || isDemoMode)) {
          fetchAllCloudData(activeId, activeRole).then((cloudData) => {
            if (cloudData) {
              applyCloudSnapshot(cloudData, activeId);
            }
          });
        }
      }
    };

    window.addEventListener('focus', handleMultiDeviceRefresh);
    document.addEventListener('visibilitychange', handleMultiDeviceRefresh);
    return () => {
      window.removeEventListener('focus', handleMultiDeviceRefresh);
      document.removeEventListener('visibilitychange', handleMultiDeviceRefresh);
    };
  }, [currentCafe?.cafeId, isCustomerMode, currentUser, isDemoMode]);


  // Save State (LocalStorage + Cloud Firestore) scoped to active cafe
  const syncCollectionUpdate = (newItems, setState, saveStored, syncCloudFn, label) => {
    const activeId = currentCafe?.cafeId || 'default';
    const tagged = newItems.map(item =>
      item._lastSynced ? item : { ...item, _syncPending: true }
    );
    setState(tagged);
    saveStored(tagged, activeId);
    if (isFirebaseConfigured() && tagged.length > 0) {
      const toSync = tagged.filter(i => i._syncPending || !i._lastSynced);
      const syncTarget = toSync.length > 0 ? toSync : tagged;
      syncCloudFn(syncTarget, activeId).then((ok) => {
        markItemsSynced(setState, saveStored, activeId, new Set(syncTarget.map(i => String(i.id))), ok, label);
      });
    }
  };

  const updateMenu = (newItems) => {
    syncCollectionUpdate(newItems, setMenuItems, saveStoredMenu, syncCloudMenu, 'menu');
  };

  const handleImportScannedMenuItems = (scannedList, mode) => {
    if (!scannedList || scannedList.length === 0) return;
    let updatedMenu = [];
    if (mode === 'replace') {
      updatedMenu = scannedList;
      showToast(`✨ Successfully imported ${scannedList.length} items to your cafe menu!`);
    } else {
      // Merge mode: preserve existing items, append only items with different names
      const existingNames = new Set(menuItems.map(m => m.name.toLowerCase().trim()));
      const newItems = scannedList.filter(s => !existingNames.has(s.name.toLowerCase().trim()));
      updatedMenu = [...menuItems, ...newItems];
      showToast(`✨ Added ${newItems.length} new items to your menu (${existingNames.size} retained)!`);
    }
    updateMenu(updatedMenu);
  };
  const updateSales = (newSales) => {
    syncCollectionUpdate(newSales, setSalesLogs, saveStoredSales, syncCloudSales, 'sales');
  };
  const updateProcurement = (newProc) => {
    syncCollectionUpdate(newProc, setProcurementLogs, saveStoredProcurement, syncCloudProcurement, 'procurement');
  };
  const updateInventory = (newInv) => {
    const activeId = currentCafe?.cafeId || 'default';
    syncCollectionUpdate(newInv, setInventoryItems, saveStoredInventory, syncCloudInventory, 'inventory');
    triggerAutomaticStockAlerts(newInv);
  };
  const updateExpenses = (newExp) => {
    syncCollectionUpdate(newExp, setExpenses, saveStoredExpenses, syncCloudExpenses, 'expenses');
  };
  const updateWastage = (newWaste) => {
    syncCollectionUpdate(newWaste, setWastageLogs, saveStoredWastage, syncCloudWastage, 'wastage');
  };

  // 💸 Expenses & Overhead Handlers
  const handleAddExpense = (newExp) => {
    const updated = [newExp, ...expenses];
    updateExpenses(updated);
    showToast(`Logged bill/expense: "${newExp.title}" (₹${newExp.amount})`);
  };

  const handleUpdateExpense = (updatedExp) => {
    const pendingExp = { ...updatedExp, _syncPending: true };
    const updated = expenses.map(e => e.id === pendingExp.id ? pendingExp : e);
    updateExpenses(updated);
    showToast(`Updated expense: "${updatedExp.title}"`);
  };

  const handleDeleteExpense = (id) => {
    const activeId = currentCafe?.cafeId || 'default';
    const updated = expenses.filter(e => e.id !== id);
    updateExpenses(updated);
    if (isFirebaseConfigured()) deleteSingleExpense(id, activeId);
    showToast('Expense entry deleted');
  };

  // 🛵 Aggregator Settlement Handlers (Swiggy / Zomato Weekly Payouts) — synced to Firestore
  const handleAddSettlement = (newSettlement) => {
    const activeId = currentCafe?.cafeId || 'default';
    const pendingSettlement = { ...newSettlement, _syncPending: true };
    const updated = [pendingSettlement, ...settlements];
    setSettlements(updated);
    saveStoredSettlements(updated, activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      syncSingleSettlement(pendingSettlement, activeId).then((ok) => {
        markItemsSynced(setSettlements, saveStoredSettlements, activeId, new Set([String(pendingSettlement.id)]), ok, 'settlement');
      });
    }
    showToast(`✅ ${newSettlement.platform} Weekly Settlement of ₹${newSettlement.grossAmount} recorded!`);
  };

  const handleDeleteSettlement = (id) => {
    const activeId = currentCafe?.cafeId || 'default';
    const updated = settlements.filter(s => s.id !== id);
    setSettlements(updated);
    saveStoredSettlements(updated, activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      deleteSingleSettlement(id, activeId);
    }
    showToast('Settlement record deleted');
  };

  const handleClearAllSettlements = () => {
    const activeId = currentCafe?.cafeId || 'default';
    const prevIds = settlements.map(s => s.id).filter(Boolean);
    setSettlements([]);
    saveStoredSettlements([], activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      prevIds.forEach(id => deleteSingleSettlement(id, activeId));
    }
    showToast('All settlement history cleared');
  };

  // Auth & Multi-Cafe Handlers
  const handleAuthSuccess = ({ user, cafe, cafes }) => {
    setCurrentUser(user);
    if (cafe) {
      setCurrentCafe(cafe);
      setUserCafes(cafes);
      loadCafeData(cafe.cafeId);
      setIsCleanSlate(Boolean(cafe.isCleanSlate || isCleanSlateActive(cafe.cafeId)));
    }
    showToast(`🎉 Swagat hai, ${cafe?.cafeName || 'Cafe Owner'}!`);
  };

  const handleSwitchCafe = (cafe) => {
    setCurrentCafe(cafe);
    loadCafeData(cafe.cafeId);
    showToast(`Switched to "${cafe.cafeName}"`);
  };

  const handleLogout = async () => {
    await logoutCafeOwner();
    setCurrentUser(null);
    setIsDemoMode(false);
    showToast('Logged out successfully');
  };

  // 🧹 1-Click Clean Slate / Reset All Demo Data (for Production Cafe Testing)
  const handleResetToCleanSlate = async (options = {}) => {
    const {
      clearMenu = true,
      clearInventory = true,
      clearPurchases = true,
      clearWastage = true,
      clearSales = false,
      clearExpenses = false,
      onlyDemoItems = false
    } = options;

    const activeId = currentCafe?.cafeId || 'default';

    // 1. Mark clean slate active so auto-seeding and demo fallbacks are blocked
    setCleanSlateMarker(activeId, true);
    setIsCleanSlate(true);

    if (onlyDemoItems) {
      // Preserve manually added real items and remove only starter demo items
      const demoMenusToRemove = menuItems.filter(isStarterDemoMenuItem);
      const customMenu = menuItems.filter(item => !isStarterDemoMenuItem(item));
      if (clearMenu && demoMenusToRemove.length > 0) {
        saveStoredMenu(customMenu, activeId);
        setMenuItems(customMenu);
        if (isFirebaseConfigured()) {
          await Promise.all(demoMenusToRemove.map(item => deleteSingleMenuItem(item.id, activeId)));
        }
      }

      const demoInvToRemove = inventoryItems.filter(isStarterDemoInventoryItem);
      const customInv = inventoryItems.filter(item => !isStarterDemoInventoryItem(item));
      if (clearInventory && demoInvToRemove.length > 0) {
        saveStoredInventory(customInv, activeId);
        setInventoryItems(customInv);
        if (isFirebaseConfigured()) {
          await Promise.all(demoInvToRemove.map(item => deleteSingleInventory(item.id, activeId)));
        }
      }
    } else {
      if (clearMenu) {
        saveStoredMenu([], activeId);
        setMenuItems([]);
      }
      if (clearInventory) {
        saveStoredInventory([], activeId);
        setInventoryItems([]);
      }
      if (clearPurchases) {
        saveStoredProcurement([], activeId);
        setProcurementLogs([]);
      }
      if (clearWastage) {
        saveStoredWastage([], activeId);
        setWastageLogs([]);
      }
      if (clearSales) {
        saveStoredSales([], activeId);
        setSalesLogs([]);
      }
      if (clearExpenses) {
        saveStoredExpenses([], activeId);
        setExpenses([]);
      }
    }

    if (currentCafe) {
      const updatedCafe = { ...currentCafe, isCleanSlate: true };
      setCurrentCafe(updatedCafe);
      setLocalActiveCafe(updatedCafe);
      if (activeId !== 'default' && isFirebaseConfigured()) {
        updateCafeDetails(activeId, { isCleanSlate: true }).catch(() => {});
      }
    }

    if (!onlyDemoItems) {
      try {
        await wipeCloudTenantCollections(activeId, {
          clearMenu,
          clearInventory,
          clearProcurement: clearPurchases,
          clearPurchases,
          clearWastage,
          clearSales,
          clearExpenses
        });
      } catch (e) {
        console.warn('Could not wipe cloud tenant data:', e);
      }
    }

    showToast('✨ Demo data hat gaya! Aapke manually add kiye items safe hain.');
  };

  // 🍽️ Load Business Catalog Preset (Hotel & Family Restaurant vs Fast Food Cafe)
  const handleLoadCatalogPreset = async (presetType = 'hotel') => {
    const activeId = currentCafe?.cafeId || 'default';
    setCleanSlateMarker(activeId, false);
    setIsCleanSlate(false);
    if (activeId !== 'default' && isFirebaseConfigured()) {
      updateCafeDetails(activeId, { isCleanSlate: false }).catch(() => {});
    }
    if (presetType === 'hotel') {
      seedHotelRestaurantData(activeId);
      const menu = getStoredMenu(activeId);
      const inv = getStoredInventory(activeId);
      const proc = getStoredProcurement(activeId);
      const exp = getStoredExpenses(activeId);
      const sales = getStoredSales(activeId);
      const waste = getStoredWastage(activeId);

      setMenuItems(menu);
      setInventoryItems(inv);
      setProcurementLogs(proc);
      setExpenses(exp);
      setSalesLogs(sales);
      setWastageLogs(waste);

      const updatedCafe = {
        ...currentCafe,
        businessType: 'restaurant',
        cafeName: currentCafe?.cafeName?.includes('Cafe')
          ? currentCafe.cafeName.replace(/Cafe/i, 'Hotel & Restaurant')
          : (currentCafe?.cafeName || 'KC Grand Hotel & Family Restaurant')
      };
      setCurrentCafe(updatedCafe);
      setLocalActiveCafe(updatedCafe);

      if (isFirebaseConfigured()) {
        try {
          syncCloudMenu(menu, activeId);
          syncCloudInventory(inv, activeId);
          syncCloudProcurement(proc, activeId);
          syncCloudExpenses(exp, activeId);
        } catch (e) {}
      }

      showToast('🍽️ Hotel & Family Restaurant Catalog Loaded (25+ Dishes, Recipes & Stock)!');
    } else {
      seedCafeData(activeId);
      const menu = getStoredMenu(activeId);
      const inv = getStoredInventory(activeId);
      const proc = getStoredProcurement(activeId);
      const exp = getStoredExpenses(activeId);
      const sales = getStoredSales(activeId);
      const waste = getStoredWastage(activeId);

      setMenuItems(menu);
      setInventoryItems(inv);
      setProcurementLogs(proc);
      setExpenses(exp);
      setSalesLogs(sales);
      setWastageLogs(waste);

      const updatedCafe = {
        ...currentCafe,
        businessType: 'cafe'
      };
      setCurrentCafe(updatedCafe);
      setLocalActiveCafe(updatedCafe);

      if (isFirebaseConfigured()) {
        try {
          syncCloudMenu(menu, activeId);
          syncCloudInventory(inv, activeId);
          syncCloudProcurement(proc, activeId);
          syncCloudExpenses(exp, activeId);
        } catch (e) {}
      }

      showToast('☕ Fast Food Cafe Catalog Loaded (Pizzas, Burgers & Cold Coffee)!');
    }
  };

  // 🗑️ Raw Material Spoilage / Wastage Handlers (Auto Stock Deduction with Unit Conversion)
  const handleAddWastage = (entry) => {
    // 1. Deduct raw material quantity from current stock in inventory with smart unit conversion
    let matchedItemName = entry.ingredientName || '';
    let deductedQty = 0;
    let invUnit = entry.unit || '';

    const updatedInv = inventoryItems.map(item => {
      const isMatch = item.id === entry.ingredientId ||
        (entry.ingredientName && item.materialName.toLowerCase() === entry.ingredientName.toLowerCase());

      if (isMatch) {
        matchedItemName = item.materialName;
        invUnit = item.unit;
        // Convert wastage entry unit to the inventory base unit (e.g. Kg <-> gm, L <-> ml)
        const convertedDeduct = convertQuantity(Number(entry.quantity) || 0, entry.unit, item.unit);
        deductedQty = convertedDeduct;
        const { updatedItem } = deductStockFIFO(item, convertedDeduct);
        return { ...updatedItem, _syncPending: true };
      }
      return item;
    });
    updateInventory(updatedInv);

    // 2. Add to wastage records
    const updatedWastage = [entry, ...wastageLogs];
    updateWastage(updatedWastage);

    const conversionNote = (entry.unit && invUnit && entry.unit.toLowerCase() !== invUnit.toLowerCase())
      ? ` (${deductedQty} ${invUnit} inventory stock)`
      : '';
    showToast(`⚠️ Kharab Maal Logged: Deducted ${entry.quantity} ${entry.unit}${conversionNote} from "${matchedItemName || entry.ingredientName}". Loss: ₹${entry.costValue}`);
  };

  const handleDeleteWastage = (id) => {
    const toDelete = wastageLogs.find(w => w.id === id);
    if (toDelete) {
      // Revert raw material stock with smart unit conversion
      const updatedInv = inventoryItems.map(item => {
        const isMatch = item.id === toDelete.ingredientId ||
          (toDelete.ingredientName && item.materialName.toLowerCase() === toDelete.ingredientName.toLowerCase());

        if (isMatch) {
          const convertedRevert = convertQuantity(Number(toDelete.quantity) || 0, toDelete.unit, item.unit);
          const restored = addStockBatchFIFO(item, convertedRevert, Number(item.unitCost) || 0);
          return { ...restored, _syncPending: true };
        }
        return item;
      });
      updateInventory(updatedInv);
    }
    const updatedWastage = wastageLogs.filter(w => w.id !== id);
    updateWastage(updatedWastage);
    const activeId = currentCafe?.cafeId || 'default';
    if (isFirebaseConfigured() && typeof deleteSingleWastage === 'function') deleteSingleWastage(id, activeId);
    showToast('Wastage record deleted & raw material stock restored');
  };

  // Shared inventory deduction engine for both single and batch sales (recipes + packaging)
  const applyInventoryDeductionForSales = (salesList, startingInv) => {
    let currentInv = [...startingInv];
    const deductedSummary = [];
    const packagingDeducted = [];

    const isOnlineOrDelivery = salesList.some(s => {
      const pm = (s.paymentMethod || '').toLowerCase();
      return pm === 'swiggy' || pm === 'zomato' || Number(s.packagingCharge) > 0;
    });

    const isDineInTableOrder = salesList.some(s =>
      /^table\s*#/i.test(String(s.platformOrderId || '').trim())
    );

    const todayStr = new Date().toISOString().split('T')[0];

    // 1. Deduct all recipe ingredients (or direct name match) for every sold item
    const recipeDeductedPerSale = new Map();
    salesList.forEach((sale, saleIdx) => {
      const targetMenuItem = menuItems.find(m =>
        m.id === sale.itemId ||
        m.name === sale.itemName ||
        (m.name && sale.itemName && m.name.toLowerCase().trim() === sale.itemName.toLowerCase().trim())
      );
      const qty = Number(sale.quantitySold) || 1;
      const deductedIdsForSale = new Set();

      if (targetMenuItem && Array.isArray(targetMenuItem.recipe) && targetMenuItem.recipe.length > 0) {
        targetMenuItem.recipe.forEach(r => {
          const matchedInvIdx = currentInv.findIndex(invItem =>
            Boolean(
              findMatchingInventoryItem(r.ingredientId, [invItem]) ||
              findMatchingInventoryItem(r.name, [invItem])
            )
          );
          if (matchedInvIdx !== -1) {
            const invItem = currentInv[matchedInvIdx];
            const recipeNeeded = (Number(r.quantity) || 0) * qty;
            const deductAmount = convertQuantity(recipeNeeded, r.unit || invItem.unit, invItem.unit);
            const { updatedItem } = deductStockFIFO(invItem, deductAmount);
            currentInv[matchedInvIdx] = { ...updatedItem, _syncPending: true };
            deductedIdsForSale.add(String(invItem.id));
            deductedSummary.push(`${deductAmount} ${invItem.unit} ${invItem.materialName}`);
          }
        });
      } else if (targetMenuItem) {
        const directIndex = currentInv.findIndex(
          i => i.materialName && i.materialName.toLowerCase().trim() === targetMenuItem.name.toLowerCase().trim()
        );
        if (directIndex !== -1) {
          const inv = currentInv[directIndex];
          const { updatedItem } = deductStockFIFO(inv, qty);
          currentInv[directIndex] = { ...updatedItem, _syncPending: true };
          deductedIdsForSale.add(String(inv.id));
          deductedSummary.push(`${qty} ${inv.unit} ${inv.materialName}`);
        }
      }

      recipeDeductedPerSale.set(saleIdx, { targetMenuItem, deductedIdsForSale });
    });

    // 2. Carry Bag deduction for Online / Delivery orders
    if (isOnlineOrDelivery) {
      const bagIndex = currentInv.findIndex(i =>
        i.category === 'Packaging' &&
        (i.packagingChannel === 'online' || i.packagingChannel === 'both' || !i.packagingChannel) &&
        (i.materialName.toLowerCase().includes('carry bag') ||
         i.materialName.toLowerCase().includes('paper bag') ||
         i.materialName.toLowerCase().includes('parcel bag'))
      );
      if (bagIndex !== -1) {
        const { updatedItem } = deductStockFIFO(currentInv[bagIndex], 1);
        currentInv[bagIndex] = { ...updatedItem, _syncPending: true };
        packagingDeducted.push(`1x ${currentInv[bagIndex].materialName}`);
      }
    }

    // 3. Item-specific Packaging Auto-Deduction (Explicit linkedItemIds + Smart Category Fallback)
    salesList.forEach((sale, saleIdx) => {
      const { targetMenuItem, deductedIdsForSale } = recipeDeductedPerSale.get(saleIdx) || {
        targetMenuItem: null,
        deductedIdsForSale: new Set()
      };
      const qty = Number(sale.quantitySold) || 1;
      const itemId = targetMenuItem?.id || sale.itemId;
      const itemName = (sale.itemName || targetMenuItem?.name || '').toLowerCase();
      const catLower = ((sale.category || '') + ' ' + (targetMenuItem?.category || '')).toLowerCase();

      const isChannelAllowed = (inv) => {
        const channel = inv.packagingChannel || (
          inv.materialName.toLowerCase().includes('box') ? 'online'
            : inv.materialName.toLowerCase().includes('plate') ? 'dinein'
            : 'both'
        );
        if (channel === 'both') return true;
        if (isDineInTableOrder) return channel === 'dinein';
        if (isOnlineOrDelivery) return channel === 'online';
        // Counter POS (Cash / UPI / Khata) serves both takeaway boxes and counter plates
        return channel === 'online' || channel === 'dinein';
      };

      // A. PRIORITY 1: Deduct ALL packaging items explicitly linked to this menu item (skipping any already deducted via recipe)
      const explicitIndices = [];
      currentInv.forEach((inv, idx) => {
        if (inv.category !== 'Packaging') return;
        if (deductedIdsForSale.has(String(inv.id))) return;
        if (!isChannelAllowed(inv)) return;
        if (Array.isArray(inv.linkedItemIds) && inv.linkedItemIds.length > 0) {
          const isLinked =
            inv.linkedItemIds.includes(itemId) ||
            (targetMenuItem && inv.linkedItemIds.includes(targetMenuItem.id)) ||
            inv.linkedItemIds.includes(sale.itemName);
          if (isLinked) explicitIndices.push(idx);
        }
      });

      if (explicitIndices.length > 0) {
        explicitIndices.forEach(idx => {
          const { updatedItem } = deductStockFIFO(currentInv[idx], qty);
          currentInv[idx] = { ...updatedItem, _syncPending: true };
          packagingDeducted.push(`${qty}x ${currentInv[idx].materialName}`);
        });
        return;
      }

      // If recipe already deducted a packaging item (box/cup/plate/glass), don't run generic fallback
      const hasPackagingInRecipe = targetMenuItem && Array.isArray(targetMenuItem.recipe) &&
        targetMenuItem.recipe.some(r => {
          const nameLower = (r.name || '').toLowerCase();
          return nameLower.includes('box') || nameLower.includes('cup') || nameLower.includes('plate') || nameLower.includes('glass');
        });
      if (hasPackagingInRecipe) return;

      // B. PRIORITY 2: Smart Auto-Matching by Category / Item Name
      let fallbackIdx = -1;
      if (!isDineInTableOrder && (catLower.includes('pizza') || itemName.includes('pizza'))) {
        fallbackIdx = currentInv.findIndex(i =>
          i.category === 'Packaging' && i.materialName.toLowerCase().includes('pizza') && !deductedIdsForSale.has(String(i.id))
        );
      } else if (isOnlineOrDelivery && (catLower.includes('burger') || itemName.includes('burger'))) {
        fallbackIdx = currentInv.findIndex(i =>
          i.category === 'Packaging' && i.materialName.toLowerCase().includes('burger') && !deductedIdsForSale.has(String(i.id))
        );
      } else if (catLower.includes('coffee') || catLower.includes('shake') || itemName.includes('shake') || itemName.includes('coffee') || itemName.includes('mojito') || itemName.includes('drink')) {
        fallbackIdx = currentInv.findIndex(i =>
          i.category === 'Packaging' && (i.materialName.toLowerCase().includes('cup') || i.materialName.toLowerCase().includes('glass')) && !deductedIdsForSale.has(String(i.id))
        );
      } else if (!isOnlineOrDelivery) {
        fallbackIdx = currentInv.findIndex(i =>
          i.category === 'Packaging' && i.materialName.toLowerCase().includes('plate') && !deductedIdsForSale.has(String(i.id))
        );
      }

      if (fallbackIdx !== -1) {
        const { updatedItem } = deductStockFIFO(currentInv[fallbackIdx], qty);
        currentInv[fallbackIdx] = { ...updatedItem, _syncPending: true };
        packagingDeducted.push(`${qty}x ${currentInv[fallbackIdx].materialName}`);
      }
    });

    return { updatedInv: currentInv, deductedSummary, packagingDeducted };
  };

  // ⚡ Sales Handlers with Automatic Recipe Raw Material & Packaging Deduction
  // (Billing NEVER blocks: if ingredients run out, stock goes negative and adjusts automatically on purchase!)
  const handleAddSale = (newSale) => {
    const targetMenuItem = menuItems.find(m =>
      m.id === newSale.itemId ||
      m.name === newSale.itemName ||
      (m.name && newSale.itemName && m.name.toLowerCase().trim() === newSale.itemName.toLowerCase().trim())
    );
    const qty = Number(newSale.quantitySold) || 1;

    // Check if item is explicitly disabled by owner
    if (targetMenuItem && targetMenuItem.isAvailable === false) {
      showToast(`🚫 Item Disabled: "${newSale.itemName}" menu me band hai.`);
      return false;
    }

    // Inform if stock was insufficient, but DO NOT block billing!
    if (targetMenuItem) {
      const stockStatus = checkItemStock(targetMenuItem, inventoryItems);
      if (stockStatus.isOutOfStock) {
        const missingList = stockStatus.missing && stockStatus.missing.length > 0
          ? stockStatus.missing.map(m => m.name).join(', ')
          : 'Raw Material 0 stock';
        console.warn(`⚡ Negative Inventory Sale: "${newSale.itemName}" punched (${missingList}).`);
      }
    }

    // Commit Sale (granular single-doc sync + local pending safeguard)
    const activeId = currentCafe?.cafeId || 'default';
    const pendingSale = { ...newSale, _syncPending: true };
    const updatedSales = [pendingSale, ...salesLogs];
    setSalesLogs(updatedSales);
    saveStoredSales(updatedSales, activeId);
    if (isFirebaseConfigured()) {
      syncSingleSale(pendingSale, activeId).then((ok) => {
        markItemsSynced(setSalesLogs, saveStoredSales, activeId, new Set([String(pendingSale.id)]), ok, 'order');
      });
    }

    const { updatedInv, deductedSummary, packagingDeducted } = applyInventoryDeductionForSales([pendingSale], inventoryItems);
    if (deductedSummary.length > 0 || packagingDeducted.length > 0) {
      updateInventory(updatedInv);
      const packMsg = packagingDeducted.length > 0 ? ` • Packaging: ${packagingDeducted.join(', ')}` : '';
      const rawMsg = deductedSummary.length > 0 ? ` • Deducted: ${deductedSummary.join(', ')}` : '';
      showToast(`⚡ Sale: ${qty}x ${newSale.itemName}${rawMsg}${packMsg}`);
      return true;
    }

    showToast(`Logged sale: ${qty}x ${newSale.itemName} (₹${newSale.totalRevenue})`);
    return true;
  };

  // ⚡ High-Speed Batch Sales Handler (For multi-item Counter, Dine-In & Swiggy/Zomato orders)
  // Billing NEVER blocks on stock shortfall: negative stock tracks ingredient deficit!
  const handleAddBatchSales = (salesList) => {
    if (!salesList || salesList.length === 0) return true;

    const pendingBatch = salesList.map(s => ({ ...s, _syncPending: true }));
    const currentSales = [...pendingBatch, ...salesLogs];

    const { updatedInv, packagingDeducted } = applyInventoryDeductionForSales(pendingBatch, inventoryItems);

    const activeId = currentCafe?.cafeId || 'default';
    setSalesLogs(currentSales);
    saveStoredSales(currentSales, activeId);
    if (isFirebaseConfigured()) {
      syncCloudSales(pendingBatch, activeId).then((ok) => {
        markItemsSynced(setSalesLogs, saveStoredSales, activeId, new Set(pendingBatch.map(s => String(s.id))), ok, 'order');
      });
    }
    updateInventory(updatedInv);

    const totalRev = salesList.reduce((s, x) => s + (Number(x.totalRevenue) || 0), 0);
    const orderRef = salesList[0]?.platformOrderId || '';
    const platform = salesList[0]?.paymentMethod || 'Online';
    const packMsg = packagingDeducted.length > 0 ? ` • Packaging: ${packagingDeducted.join(', ')}` : '';
    const totalUnitsPunched = salesList.reduce((s, x) => s + (Number(x.quantitySold) || 1), 0);
    showToast(`⚡ ${platform} Order ${orderRef ? `${orderRef} ` : ''}Punched! (${totalUnitsPunched} items • ₹${totalRev})${packMsg}`);
    return true;
  };


  const handleUpdateSale = (updatedSale) => {
    const activeId = currentCafe?.cafeId || 'default';
    const oldSale = salesLogs.find(s => s.id === updatedSale.id);
    const diff = oldSale ? (Number(oldSale.quantitySold) - Number(updatedSale.quantitySold)) : 0;

    const pendingSale = { ...updatedSale, _syncPending: true };
    const updatedSales = salesLogs.map(s => s.id === pendingSale.id ? pendingSale : s);
    setSalesLogs(updatedSales);
    saveStoredSales(updatedSales, activeId);
    if (isFirebaseConfigured()) {
      syncSingleSale(pendingSale, activeId).then((ok) => {
        markItemsSynced(setSalesLogs, saveStoredSales, activeId, new Set([String(pendingSale.id)]), ok, 'sale update');
      });
    }

    // If sale quantity changed (diff !== 0), adjust recipe ingredients in inventory
    if (diff !== 0) {
      const targetMenuItem = menuItems.find(m => m.id === updatedSale.itemId || m.name === updatedSale.itemName);
      if (targetMenuItem && Array.isArray(targetMenuItem.recipe) && targetMenuItem.recipe.length > 0) {
        const updatedInv = inventoryItems.map(invItem => {
          const recipeMatch = targetMenuItem.recipe.find(r => {
            const matched = findMatchingInventoryItem(r.ingredientId, [invItem]) ||
              findMatchingInventoryItem(r.name, [invItem]);
            return Boolean(matched);
          });
          if (recipeMatch) {
            // If diff > 0 (reduced qty): restore into stock; if diff < 0 (increased qty): deduct additional stock
            const recipeChange = (Number(recipeMatch.quantity) || 0) * diff;
            const changeAmount = convertQuantity(recipeChange, recipeMatch.unit, invItem.unit);
            const nextItem = changeAmount > 0
              ? addStockBatchFIFO(invItem, changeAmount, Number(invItem.unitCost) || 0)
              : deductStockFIFO(invItem, Math.abs(changeAmount)).updatedItem;
            return { ...nextItem, _syncPending: true };
          }
          return invItem;
        });
        updateInventory(updatedInv);
      }
    }

    showToast(`Updated sale log: ${updatedSale.itemName} (${updatedSale.quantitySold} pcs)`);
  };

  // 🔄 Update an entire active order under the SAME token ID (e.g. customer adds burger after pizza)
  const handleUpdateOrderSales = (oldSaleIds = [], newSalesList = []) => {
    const activeId = currentCafe?.cafeId || 'default';
    const oldIdSet = new Set(oldSaleIds);
    
    // 1. Restore inventory for old sales being replaced
    const oldSales = salesLogs.filter(s => oldIdSet.has(s.id));
    let currentInv = inventoryItems;
    oldSales.forEach(oldSale => {
      const targetMenuItem = menuItems.find(m => m.id === oldSale.itemId || m.name === oldSale.itemName);
      if (targetMenuItem && Array.isArray(targetMenuItem.recipe)) {
        currentInv = currentInv.map(invItem => {
          const r = targetMenuItem.recipe.find(rc => 
            findMatchingInventoryItem(rc.ingredientId, [invItem]) || findMatchingInventoryItem(rc.name, [invItem])
          );
          if (r) {
            const recipeQty = (Number(r.quantity) || 0) * (Number(oldSale.quantitySold) || 1);
            const qtyInInvUnit = convertQuantity(recipeQty, r.unit, invItem.unit);
            return addStockBatchFIFO(invItem, qtyInInvUnit, Number(invItem.unitCost) || 0);
          }
          return invItem;
        });
      }
    });

    // 2. Deduct inventory for new items in the order
    const { updatedInv } = applyInventoryDeductionForSales(newSalesList, currentInv);
    updateInventory(updatedInv);

    // 3. Replace old sales with new sales under the same token ID
    const remainingSales = salesLogs.filter(s => !oldIdSet.has(s.id));
    const pendingNewSales = newSalesList.map(s => ({ ...s, _syncPending: true }));
    const finalSales = [...pendingNewSales, ...remainingSales];

    setSalesLogs(finalSales);
    saveStoredSales(finalSales, activeId);

    // 4. Cloud sync
    if (isFirebaseConfigured()) {
      oldSaleIds.forEach(id => deleteSingleSale(id, activeId));
      syncCloudSales(pendingNewSales, activeId).then(ok => {
        markItemsSynced(setSalesLogs, saveStoredSales, activeId, new Set(pendingNewSales.map(s => String(s.id))), ok, 'order update');
      });
    }

    const orderRef = newSalesList[0]?.platformOrderId || '';
    showToast(`⚡ Active Order ${orderRef} updated successfully!`);
    return true;
  };

  // ✅ Mark an active running order as completed (billed/closed)
  const handleMarkOrderCompleted = (saleIds = []) => {
    const activeId = currentCafe?.cafeId || 'default';
    const idSet = new Set(saleIds);
    const updatedSales = salesLogs.map(s => {
      if (idSet.has(s.id)) {
        return { ...s, orderStatus: 'completed', _syncPending: true };
      }
      return s;
    });
    setSalesLogs(updatedSales);
    saveStoredSales(updatedSales, activeId);
    if (isFirebaseConfigured()) {
      const changed = updatedSales.filter(s => idSet.has(s.id));
      syncCloudSales(changed, activeId);
    }
    showToast(`✅ Order marked as Completed & Billed!`);
    return true;
  };

  const executeDeleteSales = (idsToDelete) => {
    const idList = Array.isArray(idsToDelete) ? idsToDelete : [idsToDelete];
    const idSet = new Set(idList);
    const activeId = currentCafe?.cafeId || 'default';
    const salesToDelete = salesLogs.filter(s => idSet.has(s.id));
    if (salesToDelete.length === 0) return;

    const deletedAt = new Date().toISOString();
    const trashedEntries = salesToDelete.map(s => ({ ...s, deletedAt, _syncPending: true }));
    const updatedTrash = [...trashedEntries, ...deletedSalesLogs];
    setDeletedSalesLogs(updatedTrash);
    saveStoredDeletedSales(updatedTrash, activeId);

    const updatedSales = salesLogs.filter(s => !idSet.has(s.id));
    setSalesLogs(updatedSales);
    saveStoredSales(updatedSales, activeId);
    if (isFirebaseConfigured()) {
      salesToDelete.forEach(s => deleteSingleSale(s.id, activeId));
      if (activeId !== 'default') {
        syncCloudDeletedSales(trashedEntries, activeId).then((ok) => {
          markItemsSynced(setDeletedSalesLogs, saveStoredDeletedSales, activeId, new Set(trashedEntries.map(t => String(t.id))), ok, 'deleted sales');
        });
      }
    }

    // Restore all recipe ingredients for all deleted sales
    let nextInv = [...inventoryItems];
    let stockChanged = false;
    salesToDelete.forEach(saleToDelete => {
      const targetMenuItem = menuItems.find(m => m.id === saleToDelete.itemId || m.name === saleToDelete.itemName);
      if (targetMenuItem && Array.isArray(targetMenuItem.recipe) && targetMenuItem.recipe.length > 0) {
        const returnUnits = Number(saleToDelete.quantitySold) || 1;
        nextInv = nextInv.map(invItem => {
          const recipeMatch = targetMenuItem.recipe.find(r => {
            const matched = findMatchingInventoryItem(r.ingredientId, [invItem]) ||
              findMatchingInventoryItem(r.name, [invItem]);
            return Boolean(matched);
          });
          if (recipeMatch) {
            const returnInRecipe = (Number(recipeMatch.quantity) || 0) * returnUnits;
            const returnAmount = convertQuantity(returnInRecipe, recipeMatch.unit, invItem.unit);
            const restored = addStockBatchFIFO(invItem, returnAmount, Number(invItem.unitCost) || 0);
            stockChanged = true;
            return { ...restored, _syncPending: true };
          }
          return invItem;
        });
      }
    });
    if (stockChanged) {
      updateInventory(nextInv);
    }

    const label = salesToDelete.length === 1
      ? `"${salesToDelete[0].itemName}"`
      : `Order (${salesToDelete.length} items)`;
    showToast(`🗑️ ${label} Trash me move ho gaya & stock restore ho gaya`);
  };

  const handleDeleteSale = (id) => {
    const saleToDelete = salesLogs.find(s => s.id === id);
    if (!saleToDelete) return;
    setPendingPinAction({
      type: 'delete_sales',
      ids: [id],
      title: 'Order Delete Pass PIN',
      subtitle: `"${saleToDelete.itemName}" (${saleToDelete.platformOrderId || 'Sale'}) ko delete karke Trash me bhejne ke liye 4-digit Pass PIN dalein.`
    });
    setIsPinModalOpen(true);
  };

  const handleDeleteOrderSales = (ids, tokenLabel = '') => {
    if (!ids || ids.length === 0) return;
    setPendingPinAction({
      type: 'delete_sales',
      ids,
      title: 'Order Delete Pass PIN',
      subtitle: `Token ${tokenLabel ? `"${tokenLabel}" ` : ''}ko delete karke Trash me bhejne ke liye 4-digit Pass PIN dalein.`
    });
    setIsPinModalOpen(true);
  };

  const handleRestoreTrashedSales = (ids) => {
    const idList = Array.isArray(ids) ? ids : [ids];
    const idSet = new Set(idList);
    const activeId = currentCafe?.cafeId || 'default';
    const itemsToRestore = deletedSalesLogs.filter(s => idSet.has(s.id));
    if (itemsToRestore.length === 0) return;

    const restoredSales = itemsToRestore.map(({ deletedAt, ...rest }) => ({
      ...rest,
      _syncPending: true
    }));

    const nextSales = [...restoredSales, ...salesLogs];
    setSalesLogs(nextSales);
    saveStoredSales(nextSales, activeId);

    const nextTrash = deletedSalesLogs.filter(s => !idSet.has(s.id));
    setDeletedSalesLogs(nextTrash);
    saveStoredDeletedSales(nextTrash, activeId);

    const { updatedInv } = applyInventoryDeductionForSales(restoredSales, inventoryItems);
    updateInventory(updatedInv);

    if (isFirebaseConfigured()) {
      syncCloudSales(restoredSales, activeId).then((ok) => {
        markItemsSynced(setSalesLogs, saveStoredSales, activeId, new Set(restoredSales.map(s => String(s.id))), ok, 'order');
      });
      if (activeId !== 'default') {
        idList.forEach(id => deleteSingleDeletedSale(id, activeId));
      }
    }

    showToast(`♻️ ${restoredSales.length === 1 ? `"${restoredSales[0].itemName}"` : `Order (${restoredSales.length} items)`} Trash se restore ho gaya!`);
  };

  const handlePermanentDeleteTrash = (ids) => {
    const idList = Array.isArray(ids) ? ids : [ids];
    if (idList.length === 0) return;
    setPendingPinAction({
      type: 'permanent_delete_trash',
      ids: idList,
      title: 'Permanent Delete Pass PIN',
      subtitle: 'Trash se hamesha ke liye delete karne ke liye 4-digit Pass PIN dalein.'
    });
    setIsPinModalOpen(true);
  };

  const handleClearAllTrash = () => {
    if (deletedSalesLogs.length === 0) return;
    setPendingPinAction({
      type: 'clear_trash',
      title: 'Empty Trash Pass PIN',
      subtitle: 'Pura Trash hamesha ke liye clear karne ke liye 4-digit Pass PIN dalein.'
    });
    setIsPinModalOpen(true);
  };

  // 🛒 Procurement Handlers (Purchases automatically increase raw material stock with Unit Conversion & Smart Alias Matching)
  const handleAddProcurement = (newProc, recipeLinkInfo = null) => {
    const updated = [newProc, ...procurementLogs];
    updateProcurement(updated);

    const qty = Number(newProc.quantityReceived) || 0;
    // 1. Find matching existing inventory item using smart alias & fuzzy matcher
    const matchedItem = findMatchingInventoryItem(newProc.materialName, inventoryItems);

    let updatedInv;
    if (matchedItem) {
      // Convert purchased qty to the inventory item's unit!
      const convertedQty = convertQuantity(qty, newProc.unit, matchedItem.unit);
      const totalPurchasedCost = Number(newProc.totalCost) || (qty * (Number(newProc.ratePerUnit) || 0));
      // Unit rate must be calculated per INVENTORY UNIT (e.g. per gram or per ml, NOT per kg or per liter)
      const costPerInvUnit = convertedQty > 0 ? (totalPurchasedCost / convertedQty) : (Number(newProc.ratePerUnit) || matchedItem.unitCost);
      const roundedCostPerInvUnit = Math.round(costPerInvUnit * 10000) / 10000;
      const effectiveRate = roundedCostPerInvUnit > 0 ? roundedCostPerInvUnit : (Number(matchedItem.unitCost) || 0);

      const updatedItem = {
        ...addStockBatchFIFO(matchedItem, convertedQty, effectiveRate, { procurementId: newProc.id }),
        _syncPending: true
      };
      // Place recently replenished item right at the top
      updatedInv = [updatedItem, ...inventoryItems.filter(i => i.id !== matchedItem.id)];

      const conversionNote = (newProc.unit !== matchedItem.unit)
        ? ` (${qty} ${newProc.unit} = ${convertedQty} ${matchedItem.unit})`
        : '';
      showToast(`Logged purchase: Added ${convertedQty} ${matchedItem.unit}${conversionNote} to "${matchedItem.materialName}" stock!`);
    } else {
      // New raw material: Add with user's exact name, category, and unit
      const matName = newProc.materialName.trim();
      const matUnit = newProc.unit || 'Piece';
      const matCategory = newProc.category || 'Groceries';
      const totalPurchasedCost = Number(newProc.totalCost) || (qty * (Number(newProc.ratePerUnit) || 0));
      const costPerInvUnit = qty > 0 ? (totalPurchasedCost / qty) : (Number(newProc.ratePerUnit) || 0);
      const roundedCostPerInvUnit = Math.round(costPerInvUnit * 10000) / 10000;
      const nowIso = new Date().toISOString();

      const newItem = {
        id: `inv-${Date.now()}`,
        materialName: matName,
        category: matCategory,
        currentStock: qty,
        unit: matUnit,
        reorderLevel: 5,
        unitCost: roundedCostPerInvUnit,
        latestRate: roundedCostPerInvUnit,
        stockBatches: qty > 0 ? [{ id: `batch-${Date.now()}`, qty, unitCost: roundedCostPerInvUnit, addedAt: nowIso, procurementId: newProc.id }] : [],
        lastUpdated: nowIso,
        updatedAt: nowIso,
        _syncPending: true
      };
      updatedInv = [newItem, ...inventoryItems];
      showToast(`Logged purchase: Added ${qty} ${matUnit} to "${matName}" stock!`);
    }

    updateInventory(updatedInv);

    // Auto-link to menu recipes if specified
    if (recipeLinkInfo && Array.isArray(recipeLinkInfo.itemIds) && recipeLinkInfo.itemIds.length > 0) {
      const targetItemObj = matchedItem || updatedInv[0];
      linkIngredientToMenuItems(targetItemObj, recipeLinkInfo);
    }
  };

  // Atomically import a batch of purchase entries without stale state closure overwrites
  const handleAddBatchProcurement = (entries = []) => {
    if (!Array.isArray(entries) || entries.length === 0) return;

    const updatedProc = [...entries, ...procurementLogs];
    updateProcurement(updatedProc);

    let workingInv = [...inventoryItems];
    const nowIso = new Date().toISOString();

    entries.forEach((newProc, idx) => {
      const qty = Number(newProc.quantityReceived) || 0;
      if (!newProc.materialName || qty <= 0) return;

      const matchedItem = findMatchingInventoryItem(newProc.materialName, workingInv);
      if (matchedItem) {
        const convertedQty = convertQuantity(qty, newProc.unit, matchedItem.unit);
        const totalPurchasedCost = Number(newProc.totalCost) || (qty * (Number(newProc.ratePerUnit) || 0));
        const costPerInvUnit = convertedQty > 0 ? (totalPurchasedCost / convertedQty) : (Number(newProc.ratePerUnit) || matchedItem.unitCost);
        const roundedCostPerInvUnit = Math.round(costPerInvUnit * 10000) / 10000;
        const effectiveRate = roundedCostPerInvUnit > 0 ? roundedCostPerInvUnit : (Number(matchedItem.unitCost) || 0);

        const updatedItem = {
          ...addStockBatchFIFO(matchedItem, convertedQty, effectiveRate, { procurementId: newProc.id }),
          _syncPending: true
        };
        workingInv = [updatedItem, ...workingInv.filter(i => i.id !== matchedItem.id)];
      } else {
        const matName = newProc.materialName.trim();
        const matUnit = newProc.unit || 'Piece';
        const matCategory = newProc.category || 'Groceries';
        const totalPurchasedCost = Number(newProc.totalCost) || (qty * (Number(newProc.ratePerUnit) || 0));
        const costPerInvUnit = qty > 0 ? (totalPurchasedCost / qty) : (Number(newProc.ratePerUnit) || 0);
        const roundedCostPerInvUnit = Math.round(costPerInvUnit * 10000) / 10000;

        const newItem = {
          id: `inv-${Date.now()}-${idx}`,
          materialName: matName,
          category: matCategory,
          currentStock: qty,
          unit: matUnit,
          reorderLevel: 5,
          unitCost: roundedCostPerInvUnit,
          latestRate: roundedCostPerInvUnit,
          stockBatches: qty > 0 ? [{ id: `batch-${Date.now()}-${idx}`, qty, unitCost: roundedCostPerInvUnit, addedAt: nowIso, procurementId: newProc.id }] : [],
          lastUpdated: nowIso,
          updatedAt: nowIso,
          _syncPending: true
        };
        workingInv = [newItem, ...workingInv];
      }
    });

    updateInventory(workingInv);
    const totalSpend = entries.reduce((sum, e) => sum + (Number(e.totalCost) || 0), 0);
    showToast(`✅ ${entries.length} purchase items imported (₹${Math.round(totalSpend).toLocaleString()}) & stock updated!`);
  };

  const handleDeleteProcurement = (id) => {
    const toDelete = procurementLogs.find(p => p.id === id);
    if (toDelete) {
      const qty = Number(toDelete.quantityReceived) || 0;
      const matchedItem = findMatchingInventoryItem(toDelete.materialName, inventoryItems);
      if (matchedItem && qty > 0) {
        const convertedQty = convertQuantity(qty, toDelete.unit, matchedItem.unit);
        const updatedInv = inventoryItems.map(inv => {
          if (inv.id === matchedItem.id) {
            return {
              ...removeProcurementBatchFIFO(inv, convertedQty, toDelete.id),
              _syncPending: true
            };
          }
          return inv;
        });
        updateInventory(updatedInv);
      }
    }
    const updated = procurementLogs.filter(p => p.id !== id);
    updateProcurement(updated);
    const activeId = currentCafe?.cafeId || 'default';
    if (isFirebaseConfigured()) deleteSingleProcurement(id, activeId);
    showToast('Procurement log entry deleted & inventory stock adjusted');
  };

  // 👨‍🍳 Helper to auto-link a raw material to menu items' recipes (supports per-item qty & unit)
  const linkIngredientToMenuItems = (rawItem, recipeLinkInfo) => {
    if (!recipeLinkInfo || !Array.isArray(recipeLinkInfo.itemIds) || !rawItem) return;
    const targetIds = new Set(recipeLinkInfo.itemIds);
    const fallbackQty = Number(recipeLinkInfo.quantity) || 1;
    const reqUnit = recipeLinkInfo.unit || rawItem.unit || 'Piece';
    const itemQuantities = recipeLinkInfo.itemQuantities || {};
    const itemUnits = recipeLinkInfo.itemUnits || {};
    const prevNameLower = (recipeLinkInfo.previousName || '').toLowerCase().trim();
    const curNameLower = String(rawItem.materialName || '').toLowerCase().trim();
    let menuModified = false;

    const updatedMenu = menuItems.map(m => {
      const isTarget = targetIds.has(m.id);
      const curRecipe = Array.isArray(m.recipe) ? [...m.recipe] : [];
      const matchIdx = curRecipe.findIndex(r => {
        const rId = r.ingredientId ? String(r.ingredientId).toLowerCase() : '';
        const rName = r.name ? String(r.name).toLowerCase().trim() : '';
        return (
          (rId && rId === String(rawItem.id).toLowerCase()) ||
          (rName && rName === curNameLower) ||
          (prevNameLower && rName === prevNameLower)
        );
      });

      if (isTarget) {
        const itemQty = (itemQuantities[m.id] !== undefined && itemQuantities[m.id] !== '')
          ? (Number(itemQuantities[m.id]) || fallbackQty)
          : fallbackQty;
        const itemUnit = itemUnits[m.id] || reqUnit;

        const ingObj = {
          ingredientId: rawItem.id,
          name: rawItem.materialName,
          quantity: itemQty,
          unit: itemUnit,
          isCustom: false
        };
        if (matchIdx >= 0) {
          curRecipe[matchIdx] = ingObj;
        } else {
          curRecipe.push(ingObj);
        }
        menuModified = true;
        return { ...m, recipe: curRecipe, _syncPending: true };
      } else if (matchIdx >= 0 && recipeLinkInfo.syncUnchecked) {
        // If explicitly unchecked during edit, remove from that menu item's recipe
        curRecipe.splice(matchIdx, 1);
        menuModified = true;
        return { ...m, recipe: curRecipe, _syncPending: true };
      }
      return m;
    });

    if (menuModified) {
      updateMenu(updatedMenu);
      if (targetIds.size > 0) {
        showToast(`👨‍🍳 Recipe updated: "${rawItem.materialName}" linked across ${targetIds.size} menu items!`);
      }
    }
  };

  const buildQuickProcurementEntry = (item, addedQty, sourceLabel = 'Quick Stock Add', paymentMode = 'Cash') => {
    const now = new Date();
    const rate = Number(item.unitCost) || 0;
    return {
      id: `proc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      materialName: item.materialName,
      category: item.category || 'Groceries',
      quantityReceived: addedQty,
      unit: item.unit || 'Piece',
      ratePerUnit: rate,
      totalCost: Math.round(addedQty * rate * 100) / 100,
      supplier: sourceLabel,
      paymentMode: paymentMode || 'Cash',
      date: getTodayDateString(0),
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: now.toISOString(),
      _syncPending: true
    };
  };

  // 📦 Inventory Management Handlers
  const handleSaveInventoryItem = (itemToSave, recipeLinkInfo, purchaseSyncOptions = null) => {
    const existingItem = inventoryItems.find(i => i.id === itemToSave.id);
    const prevStock = existingItem ? (Number(existingItem.currentStock) || 0) : 0;
    const newStock = Number(itemToSave.currentStock) || 0;
    const addedStock = Math.round((newStock - prevStock) * 100) / 100;
    const newRate = Number(itemToSave.unitCost) || 0;
    const nowIso = new Date().toISOString();

    let procEntry = null;
    if (addedStock > 0 && purchaseSyncOptions?.recordAsPurchase !== false) {
      procEntry = buildQuickProcurementEntry(
        itemToSave,
        addedStock,
        existingItem ? 'Quick Edit Stock Add' : 'Opening / Initial Stock',
        purchaseSyncOptions?.paymentMode || 'Cash'
      );
    }

    let finalItem = {
      ...itemToSave,
      lastUpdated: nowIso,
      updatedAt: nowIso,
      _syncPending: true
    };

    if (existingItem) {
      if (addedStock > 0) {
        finalItem = {
          ...addStockBatchFIFO(
            { ...existingItem, ...itemToSave, currentStock: prevStock },
            addedStock,
            newRate,
            { procurementId: procEntry?.id }
          ),
          _syncPending: true
        };
      } else if (addedStock < 0) {
        const { updatedItem } = deductStockFIFO(
          { ...existingItem, ...itemToSave, currentStock: prevStock },
          Math.abs(addedStock)
        );
        finalItem = { ...updatedItem, _syncPending: true };
      } else if (existingItem.stockBatches?.length === 1) {
        finalItem.stockBatches = [{ ...existingItem.stockBatches[0], unitCost: newRate }];
        finalItem.latestRate = newRate;
      }
    } else if (newStock > 0) {
      finalItem.stockBatches = [{
        id: `batch-${Date.now()}`,
        qty: newStock,
        unitCost: newRate,
        addedAt: nowIso,
        procurementId: procEntry?.id
      }];
      finalItem.latestRate = newRate;
    }

    const enrichedItem = finalItem;
    let updated;
    if (existingItem) {
      updated = [enrichedItem, ...inventoryItems.filter(i => i.id !== itemToSave.id)];
      showToast(`Updated material "${itemToSave.materialName}"`);
    } else {
      updated = [enrichedItem, ...inventoryItems];
      showToast(`Added raw material "${itemToSave.materialName}" to inventory`);
    }
    updateInventory(updated);

    if (procEntry) {
      updateProcurement([procEntry, ...procurementLogs]);
    }

    if (recipeLinkInfo) {
      linkIngredientToMenuItems(enrichedItem, {
        ...recipeLinkInfo,
        previousName: existingItem?.materialName || ''
      });
    }
  };

  const handleDeleteInventoryItem = (id) => {
    const activeId = currentCafe?.cafeId || 'default';
    const item = inventoryItems.find(i => i.id === id);
    const updated = inventoryItems.filter(i => i.id !== id);
    updateInventory(updated);
    if (isFirebaseConfigured()) deleteSingleInventory(id, activeId);
    showToast(`Deleted "${item ? item.materialName : 'Item'}" from inventory`);
  };

  const handleAdjustStock = (id, delta, options = {}) => {
    const target = inventoryItems.find(i => i.id === id);
    if (!target || !delta) return;

    if (delta > 0) {
      const rate = options.ratePerUnit !== undefined ? (Number(options.ratePerUnit) || 0) : (Number(target.unitCost) || 0);
      const shouldLogPurchase = options.recordAsPurchase !== false;
      const procEntry = shouldLogPurchase
        ? buildQuickProcurementEntry(
            { ...target, unitCost: rate },
            delta,
            options.note?.trim() || 'Quick Stock Add',
            options.paymentMode || 'Cash'
          )
        : null;
      const updatedItem = {
        ...addStockBatchFIFO(target, delta, rate, { procurementId: procEntry?.id }),
        _syncPending: true
      };
      const updated = [updatedItem, ...inventoryItems.filter(i => i.id !== id)];
      updateInventory(updated);
      if (procEntry) {
        updateProcurement([procEntry, ...procurementLogs]);
        showToast(`+${delta} ${target.unit} added to "${target.materialName}" & Purchase History!`);
      } else {
        showToast(`+${delta} ${target.unit} added to "${target.materialName}"!`);
      }
    } else {
      const qtyReduced = Math.abs(delta);
      const { updatedItem, deductedCost } = deductStockFIFO(target, qtyReduced);
      const updated = [{ ...updatedItem, _syncPending: true }, ...inventoryItems.filter(i => i.id !== id)];
      updateInventory(updated);

      const shouldLogWastage = options.recordAsWastage !== false;
      if (shouldLogWastage) {
        const lossValue = Math.round((Number(deductedCost) || (qtyReduced * (Number(target.unitCost) || 0))) * 100) / 100;
        const reasonText = options.reason?.trim() || options.note?.trim() || 'Spoiled / Kharab';
        const wastageEntry = {
          id: `waste-${Date.now()}`,
          date: getTodayDateString(0),
          ingredientId: target.id,
          ingredientName: target.materialName,
          quantity: Math.round(qtyReduced * 1000) / 1000,
          unit: target.unit,
          reason: reasonText,
          costValue: lossValue,
          loggedBy: 'Inventory Adjust',
          remarks: options.note?.trim() || '',
          _syncPending: true
        };
        updateWastage([wastageEntry, ...wastageLogs]);
        showToast(`-${qtyReduced} ${target.unit} "${target.materialName}" deducted & ₹${lossValue} logged to P&L Dashboard (Wastage)!`);
      } else {
        showToast(`Stock corrected (${delta} ${target.unit}) for "${target.materialName}"`);
      }
    }
  };

  const handleRestoreFriendData = async () => {
    const activeId = currentCafe?.cafeId || 'default';
    const restored = await restoreFriendRealData(activeId);
    if (restored) {
      setInventoryItems(restored.inventory);
      setProcurementLogs(restored.procurement);
      showToast('🎉 Friend ke real Stock items (7 Items) & Purchase data successfully restore ho gaye!');
    }
  };

  // ☕ Menu Handlers
  const handleSaveMenuItem = (itemToSave) => {
    const activeId = currentCafe?.cafeId || 'default';
    const targetId = editingItem ? editingItem.id : (itemToSave.id || `item-${Date.now()}`);
    const cleanItem = {
      ...itemToSave,
      id: targetId,
      name: (itemToSave.name || '').trim(),
      category: itemToSave.category || 'Burgers',
      sellingPrice: Number(itemToSave.sellingPrice) || 0,
      costPrice: Number(itemToSave.costPrice) || 0,
      unit: itemToSave.unit || 'Piece',
      imageUrl: itemToSave.imageUrl || '',
      isAvailable: itemToSave.isAvailable !== false,
      recipe: Array.isArray(itemToSave.recipe) ? itemToSave.recipe : [],
      _syncPending: true
    };

    let newMenu;
    if (editingItem) {
      newMenu = menuItems.map(i => i.id === editingItem.id ? cleanItem : i);
      showToast(`Updated menu item "${cleanItem.name}" & recipe`);
    } else {
      newMenu = [cleanItem, ...menuItems];
      showToast(`Added "${cleanItem.name}" with recipe to menu`);
    }

    // 1. Immediately save to local storage & state
    updateMenu(newMenu);

    // 2. Fast granular Firestore upsert of the single menu item doc
    if (isFirebaseConfigured()) {
      syncSingleMenuItem(cleanItem, activeId);
    }

    // Auto-register any new recipe ingredients into inventory with 0 stock if not already present
    if (Array.isArray(cleanItem.recipe) && cleanItem.recipe.length > 0) {
      let invUpdated = false;
      let currentInv = [...inventoryItems];

      cleanItem.recipe.forEach(r => {
        const exists = currentInv.some(
          inv => inv.id === r.ingredientId || (inv.materialName && r.name && inv.materialName.toLowerCase() === r.name.toLowerCase())
        );
        if (!exists && r.name && r.name.trim()) {
          const newInvItem = {
            id: r.ingredientId || `inv-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            materialName: r.name.trim(),
            category: 'Groceries',
            currentStock: 0,
            unit: r.unit || 'Piece',
            reorderLevel: 5,
            unitCost: 0,
            lastUpdated: new Date().toISOString().split('T')[0]
          };
          currentInv.push(newInvItem);
          invUpdated = true;
          if (isFirebaseConfigured()) {
            syncSingleInventory(newInvItem, activeId);
          }
        }
      });

      if (invUpdated) {
        updateInventory(currentInv);
      }
    }

    setIsModalOpen(false);
  };

  const handleDuplicateMenuItem = (sourceItem) => {
    if (!sourceItem) return;
    const activeId = currentCafe?.cafeId || 'default';

    const duplicatedItem = {
      ...sourceItem,
      id: `item-${Date.now()}`,
      name: `${sourceItem.name} (Copy)`,
      recipe: Array.isArray(sourceItem.recipe)
        ? JSON.parse(JSON.stringify(sourceItem.recipe))
        : []
    };

    const newMenu = [duplicatedItem, ...menuItems];
    updateMenu(newMenu);
    if (isFirebaseConfigured()) {
      syncSingleMenuItem(duplicatedItem, activeId);
    }
    showToast(`📋 "${sourceItem.name}" duplicate ho gaya! Ab aap ise customize kar sakte hain.`);

    // Immediately open editor for this duplicated item
    setEditingItem(duplicatedItem);
    setIsModalOpen(true);
  };

  const handleDeleteMenuItem = (id) => {
    const activeId = currentCafe?.cafeId || 'default';
    const item = menuItems.find(i => i.id === id);
    const updated = menuItems.filter(i => i.id !== id);
    updateMenu(updated);
    if (isFirebaseConfigured()) {
      deleteSingleMenuItem(id, activeId);
    }
    showToast(`Deleted "${item ? item.name : 'Item'}" from menu`);
    setDeletingItem(null);
  };

  const handleToggleMenuItemStatus = (id) => {
    const activeId = currentCafe?.cafeId || 'default';
    let targetItem = null;
    const updated = menuItems.map(i => {
      if (i.id === id) {
        const next = !i.isAvailable;
        targetItem = { ...i, isAvailable: next, _syncPending: true };
        showToast(`"${i.name}" marked as ${next ? 'Available' : 'Disabled'}`);
        return targetItem;
      }
      return i;
    });
    updateMenu(updated);
    if (isFirebaseConfigured() && targetItem) {
      syncSingleMenuItem(targetItem, activeId);
    }
  };

  // 🛎️ Dine-In Order Handlers
  const handleCustomerPlaceOrder = async (newOrder) => {
    const activeId = getInitialCafeParam() || currentCafe?.cafeId || 'default';

    // Isolated Customer QR flow: submit strictly through trusted `/api/qr/order` backend
    if (isCustomerMode && activeId !== 'default') {
      try {
        const apiResult = await placeQrOrderApi({
          cafeId: activeId,
          tableNumber: newOrder.tableNumber,
          items: newOrder.items,
          customerName: newOrder.customerName,
          customerPhone: newOrder.customerPhone,
          customerNotes: newOrder.customerNotes,
          paymentPreference: newOrder.paymentPreference
        });
        showToast(`Order Placed for Table #${newOrder.tableNumber}!`);
        return apiResult;
      } catch (err) {
        // In production builds, never allow unauthenticated direct client price writes
        if (import.meta.env.PROD || err?.message !== 'QR_API_UNAVAILABLE') {
          throw err;
        }
      }
    }

    const pendingOrder = { ...newOrder, cafeId: activeId, _syncPending: true };
    const updated = [pendingOrder, ...diningOrders];
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);

    if (isFirebaseConfigured()) {
      const ok = await syncSingleDiningOrder(pendingOrder, activeId);
      markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(pendingOrder.id)]), ok, 'dining order');
      if (!ok && isCustomerMode) {
        throw new Error('Cloud sync blocked or offline. Please inform counter staff!');
      }
    }

    // Silent instant Telegram Bot Notification to Cafe Owner
    sendTelegramNewOrderAlert(newOrder, activeId).catch(err => console.error('Telegram alert error:', err));

    // Play Meesho chime + voice alert ("Dine-in ka order aaya hai, check karein")
    playOrderChime({
      tableNumber: newOrder.tableNumber,
      totalAmount: newOrder.totalAmount
    });
    showToast(`Order Placed for Table #${newOrder.tableNumber}!`);
    return { order: pendingOrder, orderSecret: '' };
  };

  // Keep ref to avoid redundant auto-settlements of customer UPI payments on counter POS
  const autoSettledUpiIdsRef = useRef(new Set());

  const handleUpdateDiningOrderStatus = (orderId, newStatus) => {
    const activeId = currentCafe?.cafeId || 'default';
    const updated = diningOrders.map(o => o.id === orderId ? { ...o, status: newStatus, _syncPending: true } : o);
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);

    const target = updated.find(o => o.id === orderId);
    if (target && isFirebaseConfigured()) {
      syncSingleDiningOrder(target, activeId).then((ok) => {
        markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(target.id)]), ok, 'dining status');
      });
    }

    showToast(`Table #${target ? target.tableNumber : ''} Order: ${newStatus.toUpperCase()}`);
  };

  const handleCancelDiningOrder = async (orderId, cancelReason = '', cancelledBy = 'counter', orderSecret = '') => {
    const activeId = getInitialCafeParam() || currentCafe?.cafeId || 'default';

    if (isCustomerMode && cancelledBy === 'customer' && activeId !== 'default' && orderSecret) {
      try {
        await cancelQrOrderApi({ cafeId: activeId, orderId, orderSecret, cancelReason });
        showToast('❌ Order Cancelled');
        return;
      } catch (err) {
        if (import.meta.env.PROD || err?.message !== 'QR_API_UNAVAILABLE') {
          showToast(`⚠️ ${err?.message || 'Unable to cancel order'}`);
          throw err;
        }
      }
    }

    if (cancelledBy === 'customer') {
      const existing = diningOrders.find(o => o.id === orderId);
      if (existing && existing.status !== 'pending') {
        showToast('⚠️ Order is already being prepared and cannot be cancelled.');
        return;
      }
    }
    const cleanReason = String(cancelReason || '').trim() || (cancelledBy === 'customer' ? 'Cancelled by customer' : 'Cancelled by counter');
    const nowIso = new Date().toISOString();

    const updated = diningOrders.map(o =>
      o.id === orderId
        ? {
            ...o,
            status: 'cancelled',
            cancelReason: cleanReason,
            cancelledBy,
            cancelledAt: nowIso,
            _syncPending: true
          }
        : o
    );
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);

    const target = updated.find(o => o.id === orderId);
    if (target && isFirebaseConfigured()) {
      const ok = await syncSingleDiningOrder(target, activeId);
      markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(target.id)]), ok, 'cancel dining order');
    }

    showToast(`❌ Table #${target ? target.tableNumber : ''} Order Cancelled (${cleanReason})`);
  };

  const handleUpdateDiningPaymentStatus = async (orderId, paymentStatus, extraFieldsOrSecret = {}) => {
    const activeId = getInitialCafeParam() || currentCafe?.cafeId || 'default';
    const orderSecret = typeof extraFieldsOrSecret === 'string' ? extraFieldsOrSecret : (extraFieldsOrSecret?.orderSecret || '');
    const extraFields = (typeof extraFieldsOrSecret === 'object' && extraFieldsOrSecret !== null) ? extraFieldsOrSecret : {};

    if (isCustomerMode && activeId !== 'default' && orderSecret) {
      try {
        await updateQrPaymentStatusApi({ cafeId: activeId, orderId, orderSecret, paymentStatus });
        return;
      } catch (err) {
        if (import.meta.env.PROD || err?.message !== 'QR_API_UNAVAILABLE') {
          return;
        }
      }
    }

    const nowIso = new Date().toISOString();
    const isPaid = !isCustomerMode && paymentStatus === 'paid';
    const updated = diningOrders.map(o =>
      o.id === orderId
        ? {
            ...o,
            ...extraFields,
            paymentStatus,
            paymentVerified: isPaid,
            paymentUpdatedAt: nowIso,
            _syncPending: true
          }
        : o
    );
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);

    const target = updated.find(o => o.id === orderId);
    const syncPayload = target || {
      id: orderId,
      ...extraFields,
      paymentStatus,
      paymentVerified: isPaid,
      paymentUpdatedAt: nowIso
    };
    if (orderId && isFirebaseConfigured()) {
      const ok = await syncSingleDiningOrder(syncPayload, activeId);
      if (target) {
        markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(target.id)]), ok, 'payment status');
      }
    }

    if (!isCustomerMode) {
      if (paymentStatus === 'paid') {
        showToast(`✅ Table #${target ? target.tableNumber : ''} Payment Confirmed! You can now Print or WhatsApp the bill.`);
      } else if (paymentStatus === 'cancelled' || paymentStatus === 'failed') {
        showToast(`❌ Table #${target ? target.tableNumber : ''} Payment Cancelled / Failed`);
      }
    }
  };

  const handleSettleDiningOrderToSales = (order, paymentMode = 'Cash') => {
    if (!order || !order.items || order.items.length === 0) return;

    // Prevent duplicate punch if already punched for this diningOrderId
    const alreadyPunched = salesLogs.some(s => String(s.diningOrderId) === String(order.id));
    if (!alreadyPunched) {
      const salesBatch = order.items.map((item, idx) => ({
        id: `sale-dining-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
        diningOrderId: order.id,
        itemId: item.id,
        itemName: item.name,
        category: item.category || 'General',
        quantitySold: Number(item.quantity) || 1,
        sellingPrice: Number(item.price ?? item.sellingPrice ?? 0),
        costPrice: item.costPrice || 0,
        totalRevenue: item.total || (Number(item.price ?? item.sellingPrice ?? 0) * (item.quantity || 1)),
        totalCost: (item.costPrice || 0) * (item.quantity || 1),
        paymentMethod: paymentMode,
        platformOrderId: `Table #${order.tableNumber}`,
        date: new Date().toISOString().split('T')[0],
        createdAt: new Date().toISOString()
      }));

      handleAddBatchSales(salesBatch);
    }

    autoSettledUpiIdsRef.current.add(String(order.id));
    const activeId = currentCafe?.cafeId || 'default';
    const updated = diningOrders.map(o =>
      o.id === order.id
        ? {
            ...o,
            status: 'billed',
            paymentStatus: 'paid',
            paymentVerified: true,
            paymentMethod: paymentMode,
            counterSettled: true,
            counterBillPrinted: true,
            _syncPending: true
          }
        : o
    );
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);
    const target = updated.find(o => o.id === order.id);
    if (target && isFirebaseConfigured()) {
      syncSingleDiningOrder(target, activeId).then((ok) => {
        markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(target.id)]), ok, 'dining settle');
      });
    }

    showToast(`✅ Table #${order.tableNumber} Order Completed & Punched to Daily Sales!`);
  };

  // Auto-complete & print counter bill ONLY when an automated webhook (e.g. n8n) explicitly sets autoSettleOnVerify + paymentVerified
  useEffect(() => {
    if (isCustomerMode || (!currentUser && !isDemoMode) || !currentCafe?.cafeId) return;

    const pendingUpiOrders = diningOrders.filter(o =>
      o.paymentVerified === true &&
      o.autoSettleOnVerify === true &&
      !o.counterSettled &&
      o.status !== 'cancelled' &&
      !autoSettledUpiIdsRef.current.has(String(o.id)) &&
      Array.isArray(o.items) &&
      o.items.length > 0
    );

    if (pendingUpiOrders.length === 0) return;

    const activeId = currentCafe.cafeId;
    const allSalesToPunch = [];
    const settledIds = new Set();

    pendingUpiOrders.forEach(order => {
      const idStr = String(order.id);
      autoSettledUpiIdsRef.current.add(idStr);
      settledIds.add(idStr);

      const alreadyInSales = salesLogs.some(s => String(s.diningOrderId) === idStr);
      if (!alreadyInSales) {
        order.items.forEach((item, idx) => {
          const unitPrice = Number(item.price ?? item.sellingPrice ?? 0);
          const qty = Number(item.quantity) || 1;
          allSalesToPunch.push({
            id: `sale-dining-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
            diningOrderId: order.id,
            itemId: item.id,
            itemName: item.name,
            category: item.category || 'General',
            quantitySold: qty,
            sellingPrice: unitPrice,
            costPrice: item.costPrice || 0,
            totalRevenue: item.total || (unitPrice * qty),
            totalCost: (item.costPrice || 0) * qty,
            paymentMethod: 'Online',
            platformOrderId: `Table #${order.tableNumber}`,
            date: new Date().toISOString().split('T')[0],
            createdAt: new Date().toISOString()
          });
        });
      }
    });

    if (allSalesToPunch.length > 0) {
      handleAddBatchSales(allSalesToPunch);
    }

    const updatedOrders = diningOrders.map(o =>
      settledIds.has(String(o.id))
        ? { ...o, status: 'billed', counterSettled: true, counterBillPrinted: true, _syncPending: true }
        : o
    );
    setDiningOrders(updatedOrders);
    saveStoredDiningOrders(updatedOrders, activeId);

    if (isFirebaseConfigured()) {
      updatedOrders
        .filter(o => settledIds.has(String(o.id)))
        .forEach(target => {
          syncSingleDiningOrder(target, activeId).then((ok) => {
            markItemsSynced(setDiningOrders, saveStoredDiningOrders, activeId, new Set([String(target.id)]), ok, 'auto settle upi');
          });
        });
    }

    // Direct thermal bill print at counter for each newly paid order
    pendingUpiOrders.forEach(order => {
      const receiptData = normalizeReceiptData(
        {
          ...order,
          tokenOrBillNo: `Table #${order.tableNumber}`,
          tableNumber: order.tableNumber,
          orderType: 'Dine-In',
          paymentMethod: 'Online',
          customerPhone: order.customerPhone || ''
        },
        currentCafe
      );
      if (receiptData) {
        printThermalReceiptDirectly(receiptData, currentCafe, {
          paperWidth: '58mm',
          isKot: false,
          showUpiQr: true,
          showGst: true
        });
      }
      showToast(`🖨️ Table #${order.tableNumber} UPI Payment Received — Order Completed & Counter Bill Printed!`);
    });
  }, [diningOrders, isCustomerMode, currentUser, isDemoMode, currentCafe?.cafeId]);

  const handleDeleteDiningOrder = (orderId) => {
    const activeId = currentCafe?.cafeId || 'default';
    const updated = diningOrders.filter(o => o.id !== orderId);
    setDiningOrders(updated);
    saveStoredDiningOrders(updated, activeId);
    if (isFirebaseConfigured()) {
      deleteSingleDiningOrder(orderId, activeId);
    }
    showToast('Dining order removed');
  };

  // 🔒 Priority 1: Staff PIN Lock Handlers
  const handleLockToStaffMode = () => {
    setIsStaffMode(true);
    if (activeTab === 'dashboard' || activeTab === 'expenses' || activeTab === 'inventory') {
      setActiveTab('sales');
    }
    showToast('🔒 Staff Mode Active (Owner P&L & Expenses Locked)');
  };

  const handlePromptUnlockStaffMode = () => {
    setPinModalTargetTab(null);
    setIsPinModalOpen(true);
  };

  const handleUnlockPinSuccess = () => {
    setIsPinModalOpen(false);
    if (pendingPinAction) {
      const action = pendingPinAction;
      setPendingPinAction(null);
      const activeId = currentCafe?.cafeId || 'default';
      if (action.type === 'delete_sales') {
        executeDeleteSales(action.ids);
      } else if (action.type === 'permanent_delete_trash') {
        const idSet = new Set(action.ids);
        const nextTrash = deletedSalesLogs.filter(s => !idSet.has(s.id));
        setDeletedSalesLogs(nextTrash);
        saveStoredDeletedSales(nextTrash, activeId);
        if (isFirebaseConfigured() && activeId !== 'default') {
          action.ids.forEach(id => deleteSingleDeletedSale(id, activeId));
        }
        showToast('🗑️ Trash se permanently delete ho gaya');
      } else if (action.type === 'clear_trash') {
        const prevIds = deletedSalesLogs.map(s => s.id).filter(Boolean);
        setDeletedSalesLogs([]);
        saveStoredDeletedSales([], activeId);
        if (isFirebaseConfigured() && activeId !== 'default') {
          prevIds.forEach(id => deleteSingleDeletedSale(id, activeId));
        }
        showToast('🗑️ Pura Trash clear ho gaya');
      }
      return;
    }

    setIsStaffMode(false);
    if (pinModalTargetTab) {
      setActiveTab(pinModalTargetTab);
      setPinModalTargetTab(null);
    }
    showToast('👑 Owner Mode Unlocked!');
  };

  const handleUpdateOwnerPin = (newPin) => {
    const activeId = currentCafe?.cafeId || 'default';
    setOwnerPin(newPin);
    saveStoredOwnerPin(newPin, activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      syncCloudSettings({ ownerPin: newPin }, activeId);
    }
    showToast('✅ Naya Owner PIN Save Ho Gaya!');
  };

  // 🌙 Priority 2: Day-End Cash Closing Handlers — synced to Firestore
  const handleSaveDayClosing = (closingRecord) => {
    const activeId = currentCafe?.cafeId || 'default';
    const pendingClosing = { ...closingRecord, _syncPending: true };
    const updated = [pendingClosing, ...dayClosings];
    setDayClosings(updated);
    saveStoredDayClosings(updated, activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      syncSingleDayClosing(pendingClosing, activeId).then((ok) => {
        markItemsSynced(setDayClosings, saveStoredDayClosings, activeId, new Set([String(pendingClosing.id)]), ok, 'day closing');
      });
    }
    showToast('✅ Day Closing Record Saved Successfully!');
  };

  // 📒 Priority 3: Customer Khata / Udhar Ledger Handlers — synced to Firestore
  const handleAddKhataTransaction = (tx) => {
    const activeId = currentCafe?.cafeId || 'default';
    const pendingTx = { ...tx, _syncPending: true };
    const updated = [pendingTx, ...khataLedger];
    setKhataLedger(updated);
    saveStoredKhata(updated, activeId);
    if (isFirebaseConfigured() && activeId !== 'default') {
      syncSingleKhata(pendingTx, activeId).then((ok) => {
        markItemsSynced(setKhataLedger, saveStoredKhata, activeId, new Set([String(pendingTx.id)]), ok, 'khata ledger');
      });
    }
  };

  // Outstanding Khata Balance across all customers
  const totalKhataOutstanding = useMemo(() => {
    const customerDues = {};
    khataLedger.forEach(k => {
      const key = (k.customerPhone && k.customerPhone.trim()) || (k.customerName || '').trim().toLowerCase();
      if (!customerDues[key]) customerDues[key] = 0;
      if (k.type === 'debit') customerDues[key] += (Number(k.amount) || 0);
      else if (k.type === 'credit') customerDues[key] -= (Number(k.amount) || 0);
    });
    return Object.values(customerDues).reduce((sum, bal) => sum + Math.max(0, bal), 0);
  }, [khataLedger]);

  // Server-enforced member role (`owner` | `manager` | `cashier` | `kitchen` | `demo`)
  const memberRole = currentCafe?.role || 'owner';
  const isOwnerRole = memberRole === 'owner' || memberRole === 'demo';
  const isManagerOrOwner = isOwnerRole || memberRole === 'manager';
  const isCashierOrKitchen = memberRole === 'cashier' || memberRole === 'kitchen';
  const effectiveStaffRestricted = isStaffMode || isCashierOrKitchen;

  useEffect(() => {
    if (memberRole === 'kitchen' && activeTab !== 'dining') {
      setActiveTab('dining');
    } else if (memberRole === 'cashier' && ['dashboard', 'expenses', 'inventory', 'procurement', 'profile'].includes(activeTab)) {
      setActiveTab('sales');
    }
  }, [memberRole, activeTab]);

  // Tab switching guard for Staff Mode & Role-Based Access Control
  const handleTabClick = (tab) => {
    if (memberRole === 'kitchen' && tab !== 'dining') {
      showToast('🍳 Kitchen account sirf Dine-In & KOT orders dekh sakta hai.');
      return;
    }
    if (memberRole === 'cashier' && ['dashboard', 'expenses', 'inventory', 'procurement', 'profile'].includes(tab)) {
      showToast('🔒 Yeh financial section sirf Owner / Manager ke liye hai.');
      return;
    }
    if (isStaffMode && (tab === 'dashboard' || tab === 'expenses' || tab === 'inventory' || tab === 'profile')) {
      setPinModalTargetTab(tab);
      setIsPinModalOpen(true);
      return;
    }
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  // 🛡️ SUPER ADMIN HIDDEN PORTAL (/admin, #/admin)
  // Completely isolated from regular user UI — only triggers when /admin is entered in URL
  if (isAdminMode) {
    return (
      <AdminPortal
        onExit={() => {
          setIsAdminMode(false);
          try {
            window.history.pushState({}, '', window.location.pathname.replace(/\/admin\/?$/i, '') || '/');
          } catch (e) {}
        }}
        onSwitchCafe={(cafeProfile) => {
          setIsAdminMode(false);
          handleSwitchCafe(cafeProfile);
          try {
            window.history.pushState({}, '', '/');
          } catch (e) {}
        }}
      />
    );
  }

  // If customer scanned QR code (?table=X), show isolated Customer Menu View directly!
  if (isCustomerMode) {
    const activeQrCafeId = getInitialCafeParam() || currentCafe?.cafeId || 'default';
    return (
      <CustomerMenuOrderView
        tableNumber={customerTableNumber || '1'}
        menuItems={qrPublicMenu.length > 0 ? qrPublicMenu : menuItems}
        inventoryItems={[]}
        diningOrders={[]}
        cafeProfile={qrPublicCafe || currentCafe}
        onSubmitOrder={handleCustomerPlaceOrder}
        onCancelOrder={handleCancelDiningOrder}
        onUpdatePaymentStatus={handleUpdateDiningPaymentStatus}
        onPollOrderStatus={(orderId, orderSecret) =>
          fetchQrOrderStatusApi({ cafeId: activeQrCafeId, orderId, orderSecret })
        }
        onSwitchToAdmin={() => {
          setIsCustomerMode(false);
          try {
            window.history.pushState({}, '', window.location.pathname);
          } catch (e) {}
        }}
        cafeName={qrPublicCafe?.cafeName || currentCafe?.cafeName || 'S&S Cafe'}
      />
    );
  }

  // 🚀 If NOT logged in and NOT in demo mode (and not in customer QR mode):
  // Show the Grand SaaS Landing / Home Page!
  if (!currentUser && !isDemoMode) {
    return (
      <>
        {toast && (
          <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2.5 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-xl border border-slate-800 animate-in fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span className="text-sm font-semibold">{toast}</span>
          </div>
        )}

        <LandingPage
          onOpenLogin={() => {
            setAuthModalTab('login');
            setAuthModalPlan('');
            setIsAuthModalOpen(true);
          }}
          onOpenSignup={(planName = '') => {
            setAuthModalTab('signup');
            setAuthModalPlan(planName || 'Pro Growth');
            setIsAuthModalOpen(true);
          }}
          onLaunchDemo={() => {
            setIsDemoMode(true);
            const demoCafe = {
              cafeId: 'default',
              cafeName: 'CafePulse Demo Cafe',
              ownerName: 'Demo Manager',
              city: 'Indore',
              role: 'demo'
            };
            setCurrentCafe(demoCafe);
            loadCafeData('default');
            showToast('🎉 Interactive Live Demo Started! Explore orders, inventory & reports.');
          }}
        />

        {/* 🔐 Auth Modal can open on top of Landing Page */}
        <AuthModal
          isOpen={isAuthModalOpen}
          initialTab={authModalTab}
          selectedPlan={authModalPlan}
          onClose={() => setIsAuthModalOpen(false)}
          onAuthSuccess={handleAuthSuccess}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F4F6] text-[#1F2937] font-sans selection:bg-[#FDF5F6] selection:text-[#C52031] overflow-x-clip">

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2.5 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-xl border border-slate-800 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span className="text-sm font-semibold">{toast}</span>
        </div>
      )}

      {/* Top Navbar */}
      <Navbar
        currentCafe={currentCafe}
        currentUser={currentUser}
        isDemoMode={isDemoMode}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={handleToggleSidebar}
        pendingDiningCount={diningOrders.filter(o => o.status === 'pending' || o.status === 'preparing').length}
        onOpenDiningTab={() => handleTabClick('dining')}
        onOpenAuthModal={(tab = 'signup') => {
          setAuthModalTab(tab);
          setIsAuthModalOpen(true);
        }}
        onOpenCafeProfileModal={() => handleTabClick('profile')}
        onOpenProfilePage={() => handleTabClick('profile')}
        onOpenAlertSettings={() => setIsAlertSettingsOpen(true)}
        onExitDemo={() => setIsDemoMode(false)}
        onLogout={handleLogout}
        isStaffMode={effectiveStaffRestricted}
        onLockToStaffMode={handleLockToStaffMode}
        onPromptUnlockStaffMode={isCashierOrKitchen ? () => showToast('🔒 Yeh Owner-only feature hai.') : handlePromptUnlockStaffMode}
      />

      {/* Main Container with Smooth Collapsible Sidebar & Content */}
      <div className={`flex-1 w-full max-w-[1920px] mx-auto px-2 sm:px-4 lg:px-6 py-2.5 sm:py-3.5 flex flex-col md:flex-row items-start transition-all duration-300 ease-in-out ${isSidebarOpen ? 'gap-3' : 'gap-0'}`}>

        {/* 🧭 SMOOTH COLLAPSIBLE SIDEBAR NAVIGATION (Hamburger Toggle) */}
        <aside
          aria-hidden={!isSidebarOpen}
          className={`shrink-0 md:order-last bg-white rounded-xl border border-[#E5E7EB] shadow-xs md:sticky md:top-20 lg:top-[5.25rem] md:max-h-[calc(100vh-5.5rem)] md:overflow-y-auto z-20 self-start scrollbar-none transition-all duration-300 ease-in-out ${
            isSidebarOpen
              ? 'w-full md:w-52 lg:w-56 xl:w-60 p-2 sm:p-2.5 space-y-2 opacity-100 translate-x-0 max-h-[500px]'
              : 'w-full md:w-0 max-h-0 md:max-h-[calc(100vh-5.5rem)] p-0 border-0 opacity-0 translate-x-4 overflow-hidden pointer-events-none shadow-none'
          }`}
        >
          
          <div className="hidden md:flex items-center justify-between px-2.5 py-1 text-[#6B7280] border-b border-[#E5E7EB] pb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">Navigation</span>
            <button
              type="button"
              onClick={handleToggleSidebar}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F5F6F8] hover:bg-[#FDF5F6] hover:text-[#C52031] text-[#1F2937] border border-[#E5E7EB] cursor-pointer flex items-center gap-1"
              title="Sidebar Chhupayein"
            >
              <X className="w-3 h-3" />
              <span>Hide</span>
            </button>
          </div>

          {/* Navigation Items (Vertical on md+, Horizontal scroll on mobile) — /poss Marketplace Rail Style */}
          <nav className="flex flex-row md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar p-0.5">
            
            {/* 1. Sale Tab (hidden for kitchen-only role) */}
            {memberRole !== 'kitchen' && (
              <button
                type="button"
                onClick={() => handleTabClick('sales')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'sales'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className={`w-4 h-4 ${activeTab === 'sales' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>Sale</span>
                </div>
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                  activeTab === 'sales' ? 'bg-[#C52031] text-white' : 'bg-[#F3F4F6] text-[#6B7280] hidden md:inline'
                }`}>
                  POS
                </span>
              </button>
            )}

            {/* 2. Dine-In & QR Orders Tab */}
            <button
              type="button"
              onClick={() => handleTabClick('dining')}
              className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                activeTab === 'dining'
                  ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                  : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <UtensilsCrossed className={`w-4 h-4 ${activeTab === 'dining' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                <span>Dine-In & Tables</span>
              </div>
              {diningOrders.filter(o => o.status === 'pending').length > 0 ? (
                <span className="w-2.5 h-2.5 rounded-full bg-[#C52031] animate-ping"></span>
              ) : (
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                  activeTab === 'dining' ? 'bg-[#C52031] text-white' : 'bg-[#F3F4F6] text-[#6B7280] hidden md:inline'
                }`}>
                  QR
                </span>
              )}
            </button>

            {/* 3. Raw Material Inventory & Stock-In Tab (Owner/Manager only) */}
            {isManagerOrOwner && (
              <button
                type="button"
                onClick={() => handleTabClick('inventory')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'inventory' || activeTab === 'procurement'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
                title={isStaffMode ? 'Owner PIN Protected' : 'Inventory, Purchases & Menu Usage'}
              >
                <div className="flex items-center gap-2.5">
                  <Boxes className={`w-4 h-4 ${activeTab === 'inventory' || activeTab === 'procurement' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>Inventory</span>
                </div>
                {isStaffMode ? (
                  <span className="text-[10px]">🔒</span>
                ) : (
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    activeTab === 'inventory' || activeTab === 'procurement' ? 'bg-[#C52031] text-white' : 'bg-[#F3F4F6] text-[#6B7280] hidden md:inline'
                  }`}>
                    {inventoryItems.length}
                  </span>
                )}
              </button>
            )}

            {/* 5. Bills & Expenses Tab (Owner/Manager only) */}
            {isManagerOrOwner && (
              <button
                type="button"
                onClick={() => handleTabClick('expenses')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'expenses'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
                title={isStaffMode ? 'Owner PIN Protected' : 'Cafe Bills & Expenses'}
              >
                <div className="flex items-center gap-2.5">
                  <Receipt className={`w-4 h-4 ${activeTab === 'expenses' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>Bills & Expenses</span>
                </div>
                {isStaffMode && <span className="text-[10px]">🔒</span>}
              </button>
            )}

            {/* 6. P&L Dashboard Tab (Owner/Manager only) */}
            {isManagerOrOwner && (
              <button
                type="button"
                onClick={() => handleTabClick('dashboard')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'dashboard'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
                title={isStaffMode ? 'Owner PIN Protected' : 'Financial P&L Dashboard'}
              >
                <div className="flex items-center gap-2.5">
                  <PieChart className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>P&L Dashboard</span>
                </div>
                {isStaffMode && <span className="text-[10px]">🔒</span>}
              </button>
            )}

            {/* 7. Menu Catalog & Recipes Tab (hidden for kitchen-only role) */}
            {memberRole !== 'kitchen' && (
              <button
                type="button"
                onClick={() => handleTabClick('menu')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'menu'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Coffee className={`w-4 h-4 ${activeTab === 'menu' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>Menu & Recipes</span>
                </div>
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                  activeTab === 'menu' ? 'bg-[#C52031] text-white' : 'bg-[#F3F4F6] text-[#6B7280] hidden md:inline'
                }`}>
                  {menuItems.length}
                </span>
              </button>
            )}

            {/* 8. Cafe Profile Tab (Owner only) */}
            {isOwnerRole && (
              <button
                type="button"
                onClick={() => handleTabClick('profile')}
                className={`flex items-center justify-between px-3 py-2.5 rounded-r-lg text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer shrink-0 md:w-full border-l-[3px] ${
                  activeTab === 'profile'
                    ? 'border-l-[#C52031] bg-[#FDF5F6] text-[#C52031] font-bold'
                    : 'border-l-transparent text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                }`}
                title={isStaffMode ? 'Owner PIN Protected' : 'Cafe & Business Profile Settings'}
              >
                <div className="flex items-center gap-2.5">
                  <User className={`w-4 h-4 ${activeTab === 'profile' ? 'text-[#C52031]' : 'text-[#6B7280]'}`} />
                  <span>Cafe Profile</span>
                </div>
                {isStaffMode ? (
                  <span className="text-[10px]">🔒</span>
                ) : (
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    activeTab === 'profile' ? 'bg-[#C52031] text-white' : 'bg-[#FDF5F6] text-[#C52031] hidden md:inline'
                  }`}>
                    Pro
                  </span>
                )}
              </button>
            )}

          </nav>

          {/* Sidebar Footer Info / Quick actions for Desktop */}
          <div className="hidden md:block pt-3 border-t border-slate-100 space-y-2">
            <div className="p-2.5 bg-slate-50 rounded-2xl border border-slate-100 text-[11px] text-slate-500 space-y-1">
              <div className="flex items-center justify-between font-bold text-slate-700">
                <span>{currentCafe?.businessType === 'restaurant' ? '🍽️ Restaurant' : '☕ Cafe Mode'}</span>
                <span className="text-emerald-600 font-black">● Live</span>
              </div>
              <p className="text-[10px] truncate text-slate-400">{currentCafe?.cafeName}</p>
            </div>

            {activeTab === 'menu' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => { setEditingItem(null); setIsModalOpen(true); }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-[#C52031] hover:bg-[#A91B2A] text-white text-xs font-bold rounded-[4px] shadow-xs cursor-pointer active:scale-95 transition-all"
                >
                  <Plus className="w-3.5 h-3.5 text-white" />
                  <span>+ Add Item</span>
                </button>
              </div>
            )}
          </div>

        </aside>

        {/* 💻 MAIN CONTENT VIEW */}
        <main className="flex-1 min-w-0 w-full space-y-3.5">
          {activeTab === 'sales' && (
            <SalesTracker
            menuItems={menuItems}
            salesLogs={salesLogs}
            inventoryItems={inventoryItems}
            settlements={settlements}
            currentCafe={currentCafe}
            onAddSale={handleAddSale}
            onAddBatchSales={handleAddBatchSales}
            onUpdateSale={handleUpdateSale}
            onUpdateOrderSales={handleUpdateOrderSales}
            onMarkOrderCompleted={handleMarkOrderCompleted}
            onDeleteSale={handleDeleteSale}
            onDeleteOrderSales={handleDeleteOrderSales}
            deletedSalesLogs={deletedSalesLogs}
            onRestoreTrashedSales={handleRestoreTrashedSales}
            onPermanentDeleteTrash={handlePermanentDeleteTrash}
            onClearAllTrash={handleClearAllTrash}
            onOpenExportModal={() => setIsExportModalOpen(true)}
            onAddSettlement={handleAddSettlement}
            onDeleteSettlement={handleDeleteSettlement}
            onClearAllSettlements={handleClearAllSettlements}
            onAddExpense={handleAddExpense}
            onOpenAlertSettings={() => setIsAlertSettingsOpen(true)}
            onOpenReceiptPrinter={handleOpenReceiptPrinter}
            showToast={showToast}
            khataLedger={khataLedger}
            onAddKhataTransaction={handleAddKhataTransaction}
            onOpenKhataModal={() => setIsKhataModalOpen(true)}
            onOpenDayClosingModal={() => setIsDayClosingModalOpen(true)}
            isStaffMode={isStaffMode}
            onPromptUnlockStaffMode={handlePromptUnlockStaffMode}
          />
        )}

        {/* 🛎️ Dine-In & Table QR Manager Tab View */}
        {activeTab === 'dining' && (
          <DiningManager
            diningOrders={diningOrders}
            currentCafe={currentCafe}
            onUpdateOrderStatus={handleUpdateDiningOrderStatus}
            onUpdatePaymentStatus={handleUpdateDiningPaymentStatus}
            onSettleOrderToSales={handleSettleDiningOrderToSales}
            onCancelOrder={handleCancelDiningOrder}
            onDeleteOrder={handleDeleteDiningOrder}
            onPreviewCustomerView={(tableNum) => {
              setCustomerTableNumber(tableNum);
              setIsCustomerMode(true);
            }}
            onOpenAlertSettings={() => setIsAlertSettingsOpen(true)}
            onOpenReceiptPrinter={handleOpenReceiptPrinter}
            showToast={showToast}
          />
        )}

        {/* 📦 Unified Raw Material Inventory, Stock-In & Menu Usage Tab */}
        {(activeTab === 'inventory' || activeTab === 'procurement') && (
          <InventoryTracker
            inventoryItems={inventoryItems}
            menuItems={menuItems}
            procurementLogs={procurementLogs}
            onSaveItem={handleSaveInventoryItem}
            onDeleteItem={handleDeleteInventoryItem}
            onAdjustStock={handleAdjustStock}
            onAddProcurement={handleAddProcurement}
            onAddBatchProcurement={handleAddBatchProcurement}
            onDeleteProcurement={handleDeleteProcurement}
            initialSubTab={activeTab === 'procurement' ? 'purchases' : 'stock'}
          />
        )}

        {activeTab === 'dashboard' && (
          <FinancialDashboard
            salesLogs={salesLogs}
            procurementLogs={procurementLogs}
            menuItems={menuItems}
            inventoryItems={inventoryItems}
            expenses={expenses}
            wastageLogs={wastageLogs}
            settlements={settlements}
            onOpenExportModal={() => setIsExportModalOpen(true)}
            onOpenSettlementsModal={handleOpenSettlementsModal}
            isStaffMode={isStaffMode}
            onPromptUnlock={handlePromptUnlockStaffMode}
          />
        )}

        {/* 💸 Bills & Wastage Tab View */}
        {activeTab === 'expenses' && (
          <ExpenseTracker
            expenses={expenses}
            wastageLogs={wastageLogs}
            inventoryItems={inventoryItems}
            onAddExpense={handleAddExpense}
            onUpdateExpense={handleUpdateExpense}
            onDeleteExpense={handleDeleteExpense}
            onAddWastage={handleAddWastage}
            onDeleteWastage={handleDeleteWastage}
          />
        )}

        {activeTab === 'menu' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-stone-200">
              <div>
                <h3 className="text-base font-bold text-stone-900">{currentCafe?.cafeName || 'S&S Cafe'} Menu & Recipes</h3>
                <p className="text-xs text-stone-500">Manage cafe products, selling prices, categories and raw material recipes.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setEditingItem(null); setIsModalOpen(true); }}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#C52031] hover:bg-[#A91B2A] text-white font-bold text-xs rounded-[4px] shadow-xs cursor-pointer active:scale-95 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Add Item</span>
                </button>
                {!isCleanSlate && hasDemoMenuItems && (
                  <button
                    type="button"
                    onClick={() => setIsClearDemoModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl cursor-pointer transition-colors shadow-xs"
                    title="Wipe demo items & start blank slate for your own cafe"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    <span>Clear Demo Data</span>
                  </button>
                )}
                <div className="flex items-center bg-stone-100 p-1 rounded-xl text-xs">
                  <button
                    onClick={() => setViewMode('cards')}
                    className={`px-3 py-1 rounded-lg font-bold ${viewMode === 'cards' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}
                  >
                    Category Cards
                  </button>
                  <button
                    onClick={() => setViewMode('table')}
                    className={`px-3 py-1 rounded-lg font-bold ${viewMode === 'table' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}
                  >
                    Table
                  </button>
                </div>
              </div>
            </div>

            {viewMode === 'cards' ? (
              <ItemCards
                items={menuItems}
                inventoryItems={inventoryItems}
                salesLogs={salesLogs}
                onEdit={(item) => { setEditingItem(item); setIsModalOpen(true); }}
                onDelete={(item) => setDeletingItem(item)}
                onToggleStatus={handleToggleMenuItemStatus}
                onSaveItem={handleSaveMenuItem}
                onDuplicate={handleDuplicateMenuItem}
                onOpenAddItem={() => { setEditingItem(null); setIsModalOpen(true); }}
              />
            ) : (
              <ItemTable
                items={menuItems}
                inventoryItems={inventoryItems}
                salesLogs={salesLogs}
                onEdit={(item) => { setEditingItem(item); setIsModalOpen(true); }}
                onDelete={(item) => setDeletingItem(item)}
                onToggleStatus={handleToggleMenuItemStatus}
                onSaveItem={handleSaveMenuItem}
                onDuplicate={handleDuplicateMenuItem}
              />
            )}
          </div>
        )}

        {/* 🏬 Dedicated Cafe & Business Profile Tab View */}
        {activeTab === 'profile' && (
          <CafeProfilePage
            currentCafe={currentCafe}
            currentUser={currentUser}
            allCafes={userCafes}
            menuCount={menuItems.length}
            inventoryCount={inventoryItems.length}
            onSwitchCafe={handleSwitchCafe}
            onLogout={handleLogout}
            onUpdateCafe={(updated) => {
              setCurrentCafe(updated);
              showToast(`Cafe details updated: ${updated.cafeName}`);
            }}
            onBackToPos={() => setActiveTab('sales')}
            onResetToCleanSlate={handleResetToCleanSlate}
            onLoadCatalogPreset={handleLoadCatalogPreset}
            showToast={showToast}
          />
        )}

        </main>
      </div>

      {/* 🧹 Clear Demo Data Confirmation Modal */}
      {isClearDemoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-stone-900">Clear Demo Data (Clean Slate)</h3>
                <p className="text-xs text-stone-500">Remove sample menu dishes and starter stock</p>
              </div>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed bg-amber-50 border border-amber-200 p-3 rounded-xl">
              Kya aap sample menu items aur demo raw material stock ko hatana chahte hain? Iske baad aap apna original cafe menu aur recipes add kar sakte hain. Yeh button demo data hatne ke baad hamesha ke liye gayab ho jayega.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                disabled={clearDemoLoading}
                onClick={() => setIsClearDemoModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearDemoLoading}
                onClick={async () => {
                  setClearDemoLoading(true);
                  try {
                    await handleResetToCleanSlate({
                      clearMenu: true,
                      clearInventory: true,
                      clearPurchases: false,
                      clearWastage: false,
                      clearSales: false,
                      clearExpenses: false,
                      onlyDemoItems: true
                    });
                    setIsCleanSlate(true);
                    setIsClearDemoModalOpen(false);
                    showToast('✨ Demo data successfully cleared! Ab aap apna real menu & recipe add karein.');
                  } catch (err) {
                    showToast('❌ Error clearing demo data: ' + (err?.message || 'Error'));
                  } finally {
                    setClearDemoLoading(false);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {clearDemoLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{clearDemoLoading ? 'Clearing...' : 'Haan, Demo Data Clear Karein'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Form Modal with Recipe Builder */}
      <ItemModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveMenuItem}
        editingItem={editingItem}
        onDuplicate={handleDuplicateMenuItem}
        existingCategories={Array.from(new Set(menuItems.map(i => i.category)))}
        inventoryItems={inventoryItems}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={!!deletingItem}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleDeleteMenuItem}
        item={deletingItem}
      />

      {/* Cloud Configuration Modal */}
      <CloudConfigModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        currentMenu={menuItems}
        currentInventory={inventoryItems}
        currentSales={salesLogs}
        currentProcurement={procurementLogs}
        currentExpenses={expenses}
        currentWastage={wastageLogs}
        onConnected={() => {
          const connected = isFirebaseConfigured();
          setIsCloudConnected(connected);
          showToast(connected ? '🟢 Firebase Cloud Database Connected!' : 'Local Storage Mode');
        }}
        onRestoreData={(restored) => {
          if (restored.menu && Array.isArray(restored.menu)) updateMenu(restored.menu);
          if (restored.inventory && Array.isArray(restored.inventory)) updateInventory(restored.inventory);
          if (restored.sales && Array.isArray(restored.sales)) updateSales(restored.sales);
          if (restored.procurement && Array.isArray(restored.procurement)) updateProcurement(restored.procurement);
          if (restored.expenses && Array.isArray(restored.expenses)) updateExpenses(restored.expenses);
          if (restored.wastage && Array.isArray(restored.wastage)) updateWastage(restored.wastage);
          showToast('✅ Complete Cafe Data Restored from Backup File!');
        }}
      />

      {/* Excel Export Modal (Weekly / Monthly / Custom Data) */}
      <ExcelExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        salesLogs={salesLogs}
        procurementLogs={procurementLogs}
        expenses={expenses}
        wastageLogs={wastageLogs}
        inventoryItems={inventoryItems}
        menuItems={menuItems}
        settlements={settlements}
        onExportSuccess={(msg) => showToast(msg)}
      />

      {/* Swiggy & Zomato Weekly Payout Settlement Modal */}
      <AggregatorSettlementModal
        isOpen={isAggregatorModalOpen}
        onClose={() => setIsAggregatorModalOpen(false)}
        salesLogs={salesLogs}
        settlements={settlements}
        initialPlatform={aggregatorModalPlatform}
        initialTab={aggregatorModalTab}
        onAddSettlement={handleAddSettlement}
        onDeleteSettlement={handleDeleteSettlement}
        onClearAllSettlements={handleClearAllSettlements}
        onDeleteSale={handleDeleteSale}
        onUpdateSale={handleUpdateSale}
        onAddExpense={handleAddExpense}
      />

      {/* 🔐 Multi-Tenant Cafe Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialTab={authModalTab}
        selectedPlan={authModalPlan}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* 🏬 Multi-Cafe Outlets & Profile Management Modal */}
      <CafeProfileModal
        isOpen={isCafeProfileModalOpen}
        onClose={() => setIsCafeProfileModalOpen(false)}
        currentCafe={currentCafe}
        currentUser={currentUser}
        allCafes={userCafes}
        menuCount={menuItems.length}
        inventoryCount={inventoryItems.length}
        onSwitchCafe={handleSwitchCafe}
        onLogout={handleLogout}
        onResetToCleanSlate={handleResetToCleanSlate}
        onLoadCatalogPreset={handleLoadCatalogPreset}
        onUpdateCafe={(updated) => {
          setCurrentCafe(updated);
          showToast(`Cafe details updated: ${updated.cafeName}`);
        }}
      />

      {/* 📸 AI Menu Scanner Modal (OCR Photo / Bulk Text / Starter Packs) */}
      <AIMenuScannerModal
        isOpen={isAIScannerOpen}
        onClose={() => setIsAIScannerOpen(false)}
        onImportItems={handleImportScannedMenuItems}
        currentMenuCount={menuItems.length}
      />

      {/* 🤖 Telegram Automated Stock & Dine-In Order Alerts Modal */}
      <StockAlertSettingsModal
        isOpen={isAlertSettingsOpen}
        onClose={() => setIsAlertSettingsOpen(false)}
        showToast={showToast}
        currentCafe={currentCafe}
      />

      {/* 🖨️ Thermal Bill & Kitchen KOT Receipt Printer Modal */}
      <ThermalBillModal
        isOpen={isReceiptPrinterOpen}
        onClose={() => setIsReceiptPrinterOpen(false)}
        orderData={receiptPrinterOrder}
        cafeProfile={currentCafe}
        initialMode={receiptPrinterMode}
        showToast={showToast}
      />

      {/* 🔒 Priority 1: Staff PIN Lock Modal */}
      <StaffPinModal
        isOpen={isPinModalOpen}
        onClose={() => {
          setIsPinModalOpen(false);
          setPinModalTargetTab(null);
          setPendingPinAction(null);
        }}
        onSuccessUnlock={handleUnlockPinSuccess}
        currentPin={ownerPin}
        onUpdatePin={handleUpdateOwnerPin}
        title={pendingPinAction?.title || 'Owner PIN Lock'}
        subtitle={pendingPinAction?.subtitle || 'Owner financial P&L, stock adjustments, and cafe expenses are protected in Staff Mode.'}
      />

      {/* 🌙 Priority 2: Day-End Cash Closing Modal (Z-Report) */}
      <DayClosingModal
        isOpen={isDayClosingModalOpen}
        onClose={() => setIsDayClosingModalOpen(false)}
        salesLogs={salesLogs}
        expenses={expenses}
        procurementLogs={procurementLogs}
        wastageLogs={wastageLogs}
        khataLedger={khataLedger}
        settlements={settlements}
        closingHistory={dayClosings}
        onSaveDayClosing={handleSaveDayClosing}
        currentCafe={currentCafe}
        showToast={showToast}
      />

      {/* 📒 Priority 3: Customer Khata / Udhar Ledger Modal */}
      <CustomerKhataModal
        isOpen={isKhataModalOpen}
        onClose={() => setIsKhataModalOpen(false)}
        khataLedger={khataLedger}
        onAddKhataTransaction={handleAddKhataTransaction}
        currentCafe={currentCafe}
        showToast={showToast}
      />

      {/* Sticky Mobile Bottom Navigation Bar */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] py-1.5 px-3 flex items-center justify-around shadow-lg safe-area-pb">
        <button
          onClick={() => handleTabClick('sales')}
          className={`flex flex-col items-center gap-1 py-1 px-2.5 rounded-xl transition-all cursor-pointer ${activeTab === 'sales' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span className="text-[10px]">Sales</span>
        </button>

        <button
          onClick={() => handleTabClick('dining')}
          className={`flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all cursor-pointer relative ${activeTab === 'dining' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <UtensilsCrossed className="w-4 h-4" />
          <span className="text-[9px]">Dine-In</span>
          {diningOrders.filter(o => o.status === 'pending').length > 0 && (
            <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-[#C52031] animate-ping"></span>
          )}
        </button>

        <button
          onClick={() => handleTabClick('inventory')}
          className={`flex flex-col items-center gap-1 py-1 px-2.5 rounded-xl transition-all cursor-pointer ${activeTab === 'inventory' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <Boxes className="w-4 h-4" />
          <span className="text-[10px]">Inventory{isStaffMode ? '🔒' : ''}</span>
        </button>

        <button
          onClick={() => handleTabClick('dashboard')}
          className={`flex flex-col items-center gap-1 py-1 px-2.5 rounded-xl transition-all cursor-pointer ${activeTab === 'dashboard' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <PieChart className="w-4 h-4" />
          <span className="text-[10px]">P&L{isStaffMode ? '🔒' : ''}</span>
        </button>

        <button
          onClick={() => handleTabClick('expenses')}
          className={`flex flex-col items-center gap-1 py-1 px-1.5 rounded-xl transition-all cursor-pointer ${activeTab === 'expenses' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <Receipt className="w-4 h-4" />
          <span className="text-[9px]">Bills{isStaffMode ? '🔒' : ''}</span>
        </button>

        <button
          onClick={() => handleTabClick('menu')}
          className={`flex flex-col items-center gap-1 py-1 px-1.5 rounded-xl transition-all cursor-pointer ${activeTab === 'menu' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <Coffee className="w-4 h-4" />
          <span className="text-[9px]">Menu</span>
        </button>

        <button
          onClick={() => handleTabClick('profile')}
          className={`flex flex-col items-center gap-1 py-1 px-1.5 rounded-xl transition-all cursor-pointer ${activeTab === 'profile' ? 'text-[#C52031] font-bold scale-105' : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
        >
          <User className="w-4 h-4" />
          <span className="text-[9px]">Profile</span>
        </button>
      </nav>

      {/* Footer commented out as requested (sale tab me niche wala footer nahi dikhana hai)
      <footer className="bg-stone-950 text-stone-400 py-6 border-t border-stone-800 text-xs text-center mt-12 mb-14 sm:mb-0">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-stone-300 font-semibold">
            <img src="/logo.jpg" alt="Logo" className="w-5 h-5 rounded-full" onError={(e) => e.target.style.display = 'none'} />
            <span>S&S Cafe — Daily Sales, Category Menu & P&L Control System</span>
          </div>
          <p className="text-stone-500">© {new Date().getFullYear()} S&S Cafe.</p>
        </div>
      </footer>
      */}

    </div>
  );
}

