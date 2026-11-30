// redeploy trigger
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Plus, 
  Minus,
  ShoppingBag, 
  Trash2, 
  Search, 
  Zap, 
  CheckCircle2, 
  TrendingUp, 
  IndianRupee, 
  Layers, 
  Tag, 
  Banknote, 
  Smartphone, 
  FileSpreadsheet,
  Bike,
  Percent,
  Clock,
  Sparkles,
  Filter,
  RotateCcw,
  Receipt,
  ArrowRight,
  Check,
  Phone,
  Send,
  MessageSquare,
  Printer,
  BookOpen,
  Moon,
  Lock,
  Building2,
  Pencil
} from 'lucide-react';
import { checkItemStock, calculateAggregatorLedger, getTodayDateString, classifySalePaymentMethod } from '../utils/storage';
import OnlineOrderPunchModal from './OnlineOrderPunchModal';
import AggregatorSettlementModal from './AggregatorSettlementModal';

// 🔢 Helper to extract integer token number from token string (e.g. "#C-103" -> 103, "SWG-102" -> 102, "101" -> 101)
export const extractTokenNumber = (tokenStr) => {
  if (!tokenStr) return null;
  const str = String(tokenStr).trim();
  const cMatch = str.match(/(?:C|SWG|ZOM)-?(\d+)/i);
  if (cMatch && cMatch[1]) {
    const num = parseInt(cMatch[1], 10);
    if (!isNaN(num)) return num;
  }
  const anyNum = str.match(/(\d+)/);
  if (anyNum && anyNum[1]) {
    const num = parseInt(anyNum[1], 10);
    if (!isNaN(num)) return num;
  }
  return null;
};

// 🎫 Calculate next Counter Token for selected date based on punched salesLogs + localStorage
export const getNextCounterTokenInfo = (salesLogs = [], targetDate = '') => {
  const dateStr = String(targetDate || getTodayDateString(0)).trim();
  let maxPunched = 0;

  if (Array.isArray(salesLogs)) {
    salesLogs.forEach(s => {
      const sDate = String(s.date || '').trim();
      if (sDate === dateStr && s.platformOrderId) {
        const pm = String(s.paymentMethod || '').toLowerCase();
        const isCounterOrder = !pm || 
          pm.includes('cash') || 
          pm.includes('upi') || 
          pm.includes('online') || 
          pm.includes('khata') || 
          pm.includes('udhar') ||
          pm.includes('counter') ||
          /C-/i.test(s.platformOrderId);
          
        if (isCounterOrder) {
          const num = extractTokenNumber(s.platformOrderId);
          if (num !== null && num > maxPunched && num < 100000) {
            maxPunched = num;
          }
        }
      }
    });
  }

  let storedNext = 0;
  try {
    const stored = localStorage.getItem(`cafe_counter_token_${dateStr}`);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed > 0 && parsed < 100000) {
        storedNext = parsed;
      }
    }
  } catch (e) {
    // ignore localStorage errors
  }

  let nextNum = 101;
  if (maxPunched > 0) {
    nextNum = Math.max(maxPunched + 1, storedNext);
  } else if (salesLogs.length === 0 && storedNext > 0) {
    // If salesLogs has not finished loading from cloud, respect storedNext
    nextNum = storedNext;
  }

  return {
    nextNum,
    tokenStr: `C-${nextNum}`
  };
};

// 🛵 Calculate next Online Token for selected date & platform
export const getNextOnlineTokenInfo = (salesLogs = [], targetDate = '', platform = 'Swiggy') => {
  const dateStr = String(targetDate || getTodayDateString(0)).trim();
  const prefix = platform === 'Swiggy' ? 'SWG' : 'ZOM';
  let maxPunched = 0;

  if (Array.isArray(salesLogs)) {
    salesLogs.forEach(s => {
      if (s.date === dateStr && s.platformOrderId) {
        const isPlatform = s.paymentMethod && 
          String(s.paymentMethod).toLowerCase() === platform.toLowerCase();
        const hasPrefix = new RegExp(prefix, 'i').test(s.platformOrderId);

        if (isPlatform || hasPrefix) {
          const num = extractTokenNumber(s.platformOrderId);
          if (num !== null && num > maxPunched && num < 100000) {
            maxPunched = num;
          }
        }
      }
    });
  }

  let storedNext = 0;
  try {
    const stored = localStorage.getItem(`cafe_online_token_${platform}_${dateStr}`);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed > 0 && parsed < 100000) {
        storedNext = parsed;
      }
    }
  } catch (e) {
    // ignore
  }

  let nextNum = 101;
  if (maxPunched > 0) {
    nextNum = Math.max(maxPunched + 1, storedNext);
  } else if (storedNext > 0) {
    nextNum = storedNext;
  }

  return {
    nextNum,
    tokenStr: `${prefix}-${nextNum}`
  };
};

export default function SalesTracker({ 
  menuItems = [], 
  salesLogs = [], 
  inventoryItems = [], 
  settlements = [],
  currentCafe,
  onAddSale, 
  onAddBatchSales,
  onUpdateSale, 
  onUpdateOrderSales,
  onMarkOrderCompleted,
  onDeleteSale,
  onDeleteOrderSales,
  deletedSalesLogs = [],
  onRestoreTrashedSales,
  onPermanentDeleteTrash,
  onClearAllTrash,
  onOpenExportModal,
  onAddSettlement,
  onDeleteSettlement,
  onClearAllSettlements,
  onAddExpense,
  onOpenAlertSettings,
  onOpenReceiptPrinter,
  showToast,
  khataLedger = [],
  onAddKhataTransaction,
  onOpenKhataModal,
  onOpenDayClosingModal,
  isStaffMode = false,
  onPromptUnlockStaffMode
}) {
  const todayDateStr = getTodayDateString(0);
  const yesterdayDateStr = getTodayDateString(1);

  const getInitialTimeStr = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const [saleDate, setSaleDate] = useState(todayDateStr);
  const [punchTime, setPunchTime] = useState(getInitialTimeStr);
  const [isCustomPunchTime, setIsCustomPunchTime] = useState(false);
  const [paymentMode, setPaymentMode] = useState('Cash'); // 'Cash', 'Online', 'Swiggy', 'Zomato'
  const [filterDate, setFilterDate] = useState(todayDateStr); // Default to TODAY (present date) as requested!
  const [filterPaymentMode, setFilterPaymentMode] = useState('All');
  const [searchItem, setSearchItem] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [posSearch, setPosSearch] = useState('');
  const [warningMessage, setWarningMessage] = useState(null);

  // Keep live punch time refreshed to current minute unless user explicitly set custom time
  useEffect(() => {
    if (isCustomPunchTime) return;
    const interval = setInterval(() => {
      setPunchTime(getInitialTimeStr());
    }, 15000);
    return () => clearInterval(interval);
  }, [isCustomPunchTime]);

  const handleSaleDateChange = (newDate) => {
    setSaleDate(newDate);
    setFilterDate(newDate); // Automatically switch history view to the date user is punching
  };

  // ⚡ POS Terminal Mode: 'counter' (Cash & UPI) vs 'online' (Swiggy & Zomato)
  const [punchTab, setPunchTab] = useState('counter');

  // 🟢 Active Orders (Running) vs Completed Orders Tab
  const [orderStatusTab, setOrderStatusTab] = useState('active'); // 'active' | 'completed'

  // ✏️ Currently Editing Active Order: { token, saleIds, date, createdAt, time, paymentMethod, customerName, customerPhone, notes }
  const [editingOrderInfo, setEditingOrderInfo] = useState(null);

  // 🛒 Unified POS Cart State (Shared between Counter & Online channels)
  const [posCart, setPosCart] = useState({}); // { [itemId]: { item, qty, price } }
  const counterCart = posCart;
  const onlineCart = posCart;
  const setCounterCart = setPosCart;
  const setOnlineCart = setPosCart;

  // 💵 Counter Orders State (Multi-Item Cart + Token)
  const [counterPaymentMode, setCounterPaymentMode] = useState('Cash'); // 'Cash', 'Online' (Counter UPI), or 'Khata' (Udhar)
  const [khataCustomerName, setKhataCustomerName] = useState('');
  const [khataCustomerPhone, setKhataCustomerPhone] = useState('');
  const [counterTokenNum, setCounterTokenNum] = useState(() => {
    return getNextCounterTokenInfo(salesLogs, new Date().toISOString().split('T')[0]).nextNum;
  });
  const [counterToken, setCounterToken] = useState(() => {
    return getNextCounterTokenInfo(salesLogs, new Date().toISOString().split('T')[0]).tokenStr;
  });
  const [counterNotes, setCounterNotes] = useState('');
  const [counterDiscount, setCounterDiscount] = useState(0);
  const [cashTendered, setCashTendered] = useState(''); // Cash Given by Customer for Change Return

  // 🛵 Online Aggregator (Swiggy / Zomato) State
  const [onlinePlatform, setOnlinePlatform] = useState('Swiggy'); // 'Swiggy' or 'Zomato'
  const [onlineTokenNum, setOnlineTokenNum] = useState(() => {
    return getNextOnlineTokenInfo(salesLogs, new Date().toISOString().split('T')[0], 'Swiggy').nextNum;
  });
  const [onlineToken, setOnlineToken] = useState(() => {
    return getNextOnlineTokenInfo(salesLogs, new Date().toISOString().split('T')[0], 'Swiggy').tokenStr;
  });
  const [onlineRiderNotes, setOnlineRiderNotes] = useState('');
  const [onlineDiscountType, setOnlineDiscountType] = useState('none');
  const [onlineCustomDiscount, setOnlineCustomDiscount] = useState('');
  const [onlinePackaging, setOnlinePackaging] = useState(0);

  // 🔄 Sync Counter Token automatically with today's punched orders & localStorage
  const lastCounterDateRef = useRef(saleDate);
  useEffect(() => {
    const dateChanged = lastCounterDateRef.current !== saleDate;
    lastCounterDateRef.current = saleDate;

    const info = getNextCounterTokenInfo(salesLogs, saleDate);
    if (dateChanged || counterTokenNum < info.nextNum) {
      setCounterTokenNum(info.nextNum);
      setCounterToken(info.tokenStr);
    }
  }, [salesLogs, saleDate]);

  // 🔄 Sync Online Token automatically with today's punched online orders & localStorage
  const lastOnlineKeyRef = useRef(`${saleDate}_${onlinePlatform}`);
  useEffect(() => {
    const key = `${saleDate}_${onlinePlatform}`;
    const keyChanged = lastOnlineKeyRef.current !== key;
    lastOnlineKeyRef.current = key;

    const info = getNextOnlineTokenInfo(salesLogs, saleDate, onlinePlatform);
    if (keyChanged || onlineTokenNum < info.nextNum) {
      setOnlineTokenNum(info.nextNum);
      setOnlineToken(info.tokenStr);
    }
  }, [salesLogs, saleDate, onlinePlatform]);

  // Live session punch history
  const [sessionPunchedOrders, setSessionPunchedOrders] = useState([]);

  // 🎨 Dynamic theme colors for payment channels (Cash=Green, UPI=Sky Blue, Khata=Amber, Swiggy=Orange, Zomato=Red)
  // 🎨 Custom Color Palette:
  // --color-ivory: #F5F3ED (Clean, warm paper background)
  // --color-sand:  #EAE9DF (Muted parchment for light card contrast)
  // --color-sage:  #C6D3C0 (Soft sage accent)
  // --color-olive: #849681 (Muted natural olive for metadata)
  // --color-pine:  #293B35 (Deep forest green for text & contrast)
  const currentTheme = useMemo(() => {
    return {
      id: 'nature-pine-palette',
      name: 'Pine & Ivory Nature Palette',
      tabActive: 'bg-[#293B35] text-[#F5F3ED] shadow-sm font-black',
      tabIcon: 'bg-[#293B35] text-[#F5F3ED]',
      tabBadge: 'bg-[#EAE9DF] text-[#293B35] border-[#C6D3C0]',
      cartQtyPill: 'bg-[#293B35] text-[#F5F3ED]',
      pillActive: 'bg-[#293B35] text-[#F5F3ED] shadow-xs',
      dot: 'bg-[#849681]',
      cardActive: 'bg-[#EAE9DF]/70 border-[#849681] ring-2 ring-[#C6D3C0] shadow-xs',
      inCartBadge: 'bg-[#C6D3C0] text-[#293B35]',
      addBtn: 'bg-[#293B35] hover:bg-[#1e2e29] text-white shadow-xs',
      padIcon: 'bg-[#293B35] text-[#F5F3ED]',
      padBadge: 'bg-[#EAE9DF] text-[#293B35] border-[#C6D3C0]',
      padQtyBtn: 'bg-[#EAE9DF] hover:bg-[#C6D3C0] text-[#293B35] border border-[#C6D3C0]',
      totalText: 'text-[#293B35] font-black',
      punchBtn: 'bg-[#293B35] hover:bg-[#1e2e29] text-white shadow-sm shadow-[#293B35]/25 active:scale-98',
      emptyIconText: 'text-[#849681]',
      focusRing: 'focus:ring-[#C6D3C0]'
    };
  }, []);

  // Modals state
  const [isOnlinePunchOpen, setIsOnlinePunchOpen] = useState(false);
  const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false);
  const [settlementPlatform, setSettlementPlatform] = useState('Swiggy');
  const [settlementTab, setSettlementTab] = useState('orders');

  const showWarning = (msg) => {
    setWarningMessage(msg);
    setTimeout(() => setWarningMessage(null), 4000);
  };

  // Check if an item has sufficient raw materials in inventory
  const getRecipeStockStatus = (item) => {
    return checkItemStock(item, inventoryItems);
  };

  // Helper to smoothly scroll to POS punch terminal
  const scrollToPos = (tab) => {
    setPunchTab(tab);
    const el = document.getElementById('pos-order-punch-station');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // ========================
  // 💵 COUNTER CART HANDLERS
  // ========================
  const handleAddToCounterCart = (item, qtyToAdd = 1) => {
    if (item.isAvailable === false) {
      showWarning(`❌ "${item.name}" Menu me Band (Disabled) hai.`);
      return;
    }

    const stockStatus = getRecipeStockStatus(item);
    const currentQty = counterCart[item.id]?.qty || 0;
    const newQty = currentQty + qtyToAdd;

    if (stockStatus.isOutOfStock || stockStatus.maxPortions < newQty) {
      // Gentle warning that negative stock is being used, but allow adding!
      showWarning(`⚡ Note: "${item.name}" raw material kam/0 hai - Negative stock billing chalu hai.`);
    }

    setCounterCart(prev => ({
      ...prev,
      [item.id]: {
        item,
        qty: newQty,
        price: prev[item.id]?.price ?? item.sellingPrice
      }
    }));
  };

  const handleUpdateCounterCartQty = (itemId, delta) => {
    const entry = counterCart[itemId];
    if (!entry) return;
    const newQty = entry.qty + delta;
    if (newQty <= 0) {
      setCounterCart(prev => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    const stockStatus = getRecipeStockStatus(entry.item);
    if (delta > 0 && stockStatus.maxPortions < newQty) {
      showWarning(`⚠️ Stock limit: sirf ${stockStatus.maxPortions} portions bache hain!`);
      return;
    }
    setCounterCart(prev => ({
      ...prev,
      [itemId]: { ...entry, qty: newQty }
    }));
  };

  const handleClearCounterCart = () => {
    setCounterCart({});
    setCounterNotes('');
    setCounterDiscount(0);
    setCashTendered('');
  };

  const counterSubtotal = useMemo(() => {
    return Object.values(counterCart).reduce((sum, entry) => sum + (entry.price * entry.qty), 0);
  }, [counterCart]);

  const counterTotalUnits = useMemo(() => {
    return Object.values(counterCart).reduce((sum, entry) => sum + entry.qty, 0);
  }, [counterCart]);

  const counterFinalBill = useMemo(() => {
    return Math.max(0, counterSubtotal - Number(counterDiscount || 0));
  }, [counterSubtotal, counterDiscount]);

  const handleStartEditOrder = (order) => {
    // Reconstruct posCart from order.items
    const newCart = {};
    order.items.forEach((it, idx) => {
      const match = menuItems.find(m => m.id === it.itemId || m.name.toLowerCase() === it.name.toLowerCase()) || {
        id: it.itemId || `item-legacy-${idx}-${Date.now()}`,
        name: it.name,
        category: it.category || 'General',
        price: it.price,
        costPrice: 0
      };
      newCart[match.id] = {
        item: match,
        qty: it.qty,
        price: it.price
      };
    });

    setPosCart(newCart);
    setEditingOrderInfo({
      token: order.token,
      saleIds: order.saleIds,
      date: order.date,
      createdAt: order.createdAt,
      time: order.time,
      paymentMethod: order.paymentMethod,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      notes: order.notes
    });

    setCounterToken(order.token);
    if (order.paymentMethod) {
      const pm = String(order.paymentMethod).toLowerCase();
      if (pm.includes('khata') || pm.includes('udhar')) {
        setCounterPaymentMode('Khata');
        setKhataCustomerName(order.customerName || '');
        setKhataCustomerPhone(order.customerPhone || '');
      } else if (pm.includes('upi') || pm.includes('online')) {
        setCounterPaymentMode('Online');
      } else {
        setCounterPaymentMode('Cash');
      }
    }
    if (order.notes) {
      setCounterNotes(order.notes);
    }

    const el = document.getElementById('pos-order-punch-station');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    if (showToast) {
      showToast(`✏️ Order ${order.token} edit mode me load ho gaya! Naye items add karein.`);
    }
  };

  const handleCancelEditOrder = () => {
    setEditingOrderInfo(null);
    setCounterCart({});
    setCounterNotes('');
    setCounterDiscount(0);
    setCashTendered('');
    setKhataCustomerName('');
    setKhataCustomerPhone('');
    const info = getNextCounterTokenInfo(salesLogs, saleDate);
    setCounterTokenNum(info.nextNum);
    setCounterToken(info.tokenStr);
    if (showToast) {
      showToast('Order editing cancel kar di gayi.');
    }
  };

  const handleCompleteOrderFromCard = (order) => {
    if (onMarkOrderCompleted) {
      onMarkOrderCompleted(order.saleIds);
    }
    if (onOpenReceiptPrinter) {
      onOpenReceiptPrinter({
        tokenOrBillNo: order.token,
        orderType: order.paymentMethod,
        items: order.items.map(i => ({ name: i.name, qty: i.qty, price: i.price, total: i.total })),
        subtotal: order.totalRevenue,
        totalAmount: order.totalRevenue,
        paymentMethod: order.paymentMethod,
        customerName: order.customerName,
        notes: order.notes,
        date: order.date,
        time: order.time
      }, 'bill');
    }
    if (showToast) {
      showToast(`✅ Order ${order.token} complete ho gaya aur bill print ho gaya!`);
    }
  };

  const handlePunchCounterOrder = (printBill = false) => {
    const itemsInCart = Object.values(counterCart);
    if (itemsInCart.length === 0) {
      showWarning('Kripya kam se kam 1 item cart me add karein!');
      return;
    }

    if (counterPaymentMode === 'Khata' && !khataCustomerName.trim()) {
      showWarning('Kripya Customer ka Naam dalein (Khata / Udhar ke liye zaroori hai)!');
      return;
    }

    const isEditing = Boolean(editingOrderInfo);
    const rawToken = isEditing ? editingOrderInfo.token : (counterToken.trim() || `C-${counterTokenNum}`);
    const token = rawToken.startsWith('#') ? rawToken : `#${rawToken}`;
    const totalGross = counterSubtotal;
    const discTotal = Number(counterDiscount || 0);
    const orderFinalBill = counterFinalBill;

    // Build real Date object combining saleDate + punchTime (supports past orders & custom punch time)
    const selectedTimeStr = (isCustomPunchTime && punchTime) ? punchTime : getInitialTimeStr();
    const [h, m] = selectedTimeStr.split(':');
    const orderDateObj = new Date(`${saleDate}T${h || '12'}:${m || '00'}:00`);
    const finalCreatedAt = isEditing && editingOrderInfo.createdAt ? editingOrderInfo.createdAt : (!isNaN(orderDateObj.getTime()) ? orderDateObj.toISOString() : new Date().toISOString());
    const formattedDisplayTime = isEditing && editingOrderInfo.time ? editingOrderInfo.time : (!isNaN(orderDateObj.getTime())
      ? orderDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : selectedTimeStr);

    const targetDate = isEditing && editingOrderInfo.date ? editingOrderInfo.date : saleDate;
    const targetStatus = printBill ? 'completed' : 'active';

    const salesBatch = itemsInCart.map((entry, idx) => {
      const itemGross = entry.price * entry.qty;
      const itemDiscShare = totalGross > 0 ? Math.round((itemGross / totalGross) * discTotal) : 0;
      const itemNet = Math.max(0, itemGross - itemDiscShare);

      return {
        id: `sale-counter-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
        itemId: entry.item.id,
        itemName: entry.item.name,
        category: entry.item.category || 'General',
        quantitySold: entry.qty,
        sellingPrice: entry.price,
        costPrice: entry.item.costPrice || 0,
        totalRevenue: itemNet,
        totalCost: (entry.item.costPrice || 0) * entry.qty,
        paymentMethod: counterPaymentMode, // 'Cash', 'Online' (Counter UPI), or 'Khata'
        customerName: counterPaymentMode === 'Khata' ? khataCustomerName.trim() : undefined,
        customerPhone: counterPaymentMode === 'Khata' && khataCustomerPhone.trim() ? khataCustomerPhone.trim() : undefined,
        platformOrderId: token,
        orderStatus: targetStatus,
        discountAmount: itemDiscShare > 0 ? itemDiscShare : undefined,
        notes: counterNotes.trim() || undefined,
        date: targetDate,
        createdAt: finalCreatedAt,
        time: formattedDisplayTime,
        orderTime: formattedDisplayTime
      };
    });

    if (isEditing) {
      // 1. UPDATE EXISTING ACTIVE ORDER UNDER SAME TOKEN ID
      if (onUpdateOrderSales) {
        onUpdateOrderSales(editingOrderInfo.saleIds, salesBatch);
      } else if (onAddBatchSales) {
        onAddBatchSales(salesBatch);
      }

      if (printBill && onOpenReceiptPrinter) {
        onOpenReceiptPrinter({
          tokenOrBillNo: token,
          orderType: counterPaymentMode === 'Cash' 
            ? 'Counter (Cash)' 
            : counterPaymentMode === 'Khata' 
            ? `Khata (${khataCustomerName.trim()})` 
            : 'Counter (UPI)',
          items: itemsInCart.map(e => ({
            name: e.item.name,
            qty: e.qty,
            price: e.price,
            total: e.price * e.qty
          })),
          subtotal: totalGross,
          discount: discTotal,
          totalAmount: orderFinalBill,
          paymentMethod: counterPaymentMode,
          cashTendered: Number(cashTendered || 0),
          notes: counterNotes.trim(),
          date: targetDate,
          time: formattedDisplayTime
        }, 'bill');
      }

      setEditingOrderInfo(null);
      setCounterCart({});
      setCounterNotes('');
      setCounterDiscount(0);
      setCashTendered('');
      setKhataCustomerName('');
      setKhataCustomerPhone('');
      const info = getNextCounterTokenInfo(salesLogs, saleDate);
      setCounterTokenNum(info.nextNum);
      setCounterToken(info.tokenStr);

      if (showToast) {
        showToast(printBill ? `✅ Order ${token} complete ho gaya aur bill print ho gaya!` : `💾 Active Order ${token} update ho gaya!`);
      }
      return;
    }

    // NORMAL NEW PUNCH:
    // 1. COMMIT ORDER TO SALES & DEDUCT RAW MATERIALS (DATA SAVED IMMEDIATELY!)
    if (onAddBatchSales) {
      const success = onAddBatchSales(salesBatch);
      if (!success) return;
    } else if (onAddSale) {
      salesBatch.forEach(s => onAddSale(s));
    }

    // 2. IF KHATA / UDHAR, RECORD IN KHATA LEDGER
    if (counterPaymentMode === 'Khata' && onAddKhataTransaction) {
      const khataEntry = {
        id: `khata-dr-${Date.now()}`,
        type: 'debit',
        customerName: khataCustomerName.trim(),
        customerPhone: khataCustomerPhone.trim() || undefined,
        amount: orderFinalBill,
        orderToken: token,
        itemsSummary: itemsInCart.map(e => `${e.qty}x ${e.item.name}`).join(', '),
        date: saleDate,
        createdAt: finalCreatedAt,
        time: formattedDisplayTime,
        notes: counterNotes.trim() || undefined,
        isSettled: false
      };
      onAddKhataTransaction(khataEntry);
    }

    const sessionOrderData = {
      id: `session-${Date.now()}`,
      token,
      channel: counterPaymentMode === 'Cash' ? 'Cash' : counterPaymentMode === 'Khata' ? 'Khata (Udhar)' : 'Counter UPI',
      customerName: counterPaymentMode === 'Khata' ? khataCustomerName.trim() : undefined,
      itemsCount: counterTotalUnits,
      summary: itemsInCart.map(e => `${e.qty}x ${e.item.name}`).join(', '),
      items: itemsInCart.map(e => ({
        name: e.item.name,
        qty: e.qty,
        price: e.price,
        total: e.price * e.qty
      })),
      subtotal: totalGross,
      discount: discTotal,
      bill: orderFinalBill,
      date: saleDate,
      time: formattedDisplayTime,
      createdAt: finalCreatedAt
    };

    // Add to live session log tray
    setSessionPunchedOrders(prev => [sessionOrderData, ...prev]);

    // 🖨️ Direct Thermal Bill Print Station Trigger
    if (printBill && onOpenReceiptPrinter) {
      onOpenReceiptPrinter({
        ...sessionOrderData,
        tokenOrBillNo: token,
        orderType: counterPaymentMode === 'Cash' 
          ? 'Counter (Cash)' 
          : counterPaymentMode === 'Khata' 
          ? `Khata (${khataCustomerName.trim()})` 
          : 'Counter (UPI)',
        subtotal: totalGross,
        discount: discTotal,
        totalAmount: orderFinalBill,
        paymentMethod: counterPaymentMode,
        cashTendered: Number(cashTendered || 0),
        notes: counterNotes.trim(),
        date: saleDate,
        time: formattedDisplayTime
      }, 'bill');
    }

    // Reset Cart & advance Token immediately so cashier is instantly ready for next order
    setCounterCart({});
    setCounterNotes('');
    setCounterDiscount(0);
    setCashTendered('');
    setKhataCustomerName('');
    setKhataCustomerPhone('');
    const nextTokenNum = counterTokenNum + 1;
    setCounterTokenNum(nextTokenNum);
    setCounterToken(`C-${nextTokenNum}`);
    try {
      localStorage.setItem(`cafe_counter_token_${saleDate}`, String(nextTokenNum));
    } catch (e) {}

    // Ensure history filter shows this order's date immediately
    if (filterDate !== saleDate) {
      setFilterDate(saleDate);
    }

    if (!printBill) {
      setOrderStatusTab('active');
      if (showToast) showToast(`🟢 Order ${token} Active Orders me save ho gaya!`);
    } else {
      if (showToast) showToast(`✅ Order ${token} punch & bill print ho gaya!`);
    }

    if (showToast) {
      showToast(`⚡ Order ${token} Punched (₹${orderFinalBill})!`);
    }
  };

  // =======================
  // 🛵 ONLINE CART HANDLERS
  // =======================
  const handleAddToOnlineCart = (item, qtyToAdd = 1) => {
    if (item.isAvailable === false) {
      showWarning(`❌ "${item.name}" Menu me Band (Disabled) hai.`);
      return;
    }

    const stockStatus = getRecipeStockStatus(item);
    const currentQty = onlineCart[item.id]?.qty || 0;
    const newQty = currentQty + qtyToAdd;

    if (stockStatus.isOutOfStock || stockStatus.maxPortions < newQty) {
      // Gentle warning that negative stock is being used, but allow adding!
      showWarning(`⚡ Note: "${item.name}" raw material kam/0 hai - Negative stock billing chalu hai.`);
    }

    setOnlineCart(prev => ({
      ...prev,
      [item.id]: {
        item,
        qty: newQty,
        price: prev[item.id]?.price || item.sellingPrice
      }
    }));
  };

  const handleUpdateOnlineCartQty = (itemId, delta) => {
    const entry = onlineCart[itemId];
    if (!entry) return;
    const newQty = entry.qty + delta;
    if (newQty <= 0) {
      setOnlineCart(prev => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    const stockStatus = getRecipeStockStatus(entry.item);
    if (delta > 0 && stockStatus.maxPortions < newQty) {
      showWarning(`⚠️ Stock limit: sirf ${stockStatus.maxPortions} portions bache hain!`);
      return;
    }
    setOnlineCart(prev => ({
      ...prev,
      [itemId]: { ...entry, qty: newQty }
    }));
  };

  const handleUpdateOnlineCartPrice = (itemId, newPrice) => {
    const entry = onlineCart[itemId];
    if (!entry) return;
    setOnlineCart(prev => ({
      ...prev,
      [itemId]: { ...entry, price: Math.max(0, Number(newPrice) || 0) }
    }));
  };

  const handleClearOnlineCart = () => {
    setOnlineCart({});
    setOnlineDiscountType('none');
    setOnlineCustomDiscount('');
    setOnlinePackaging(0);
    setOnlineRiderNotes('');
  };

  const onlineSubtotal = useMemo(() => {
    return Object.values(onlineCart).reduce((sum, entry) => sum + (entry.price * entry.qty), 0);
  }, [onlineCart]);

  const onlineTotalUnits = useMemo(() => {
    return Object.values(onlineCart).reduce((sum, entry) => sum + entry.qty, 0);
  }, [onlineCart]);

  const onlineDiscountValue = useMemo(() => {
    if (onlineDiscountType === 'flat20') return Math.min(onlineSubtotal, 20);
    if (onlineDiscountType === 'flat50') return Math.min(onlineSubtotal, 50);
    if (onlineDiscountType === 'flat100') return Math.min(onlineSubtotal, 100);
    if (onlineDiscountType === 'pct20') return Math.round(onlineSubtotal * 0.20);
    if (onlineDiscountType === 'custom') return Math.min(onlineSubtotal, Number(onlineCustomDiscount) || 0);
    return 0;
  }, [onlineDiscountType, onlineCustomDiscount, onlineSubtotal]);

  const onlineFinalBill = useMemo(() => {
    return Math.max(0, onlineSubtotal - onlineDiscountValue + Number(onlinePackaging || 0));
  }, [onlineSubtotal, onlineDiscountValue, onlinePackaging]);

  const handlePunchOnlineOrder = () => {
    const itemsInCart = Object.values(onlineCart);
    if (itemsInCart.length === 0) {
      showWarning('Kripya kam se kam 1 item cart me add karein!');
      return;
    }

    const defaultPrefix = onlinePlatform === 'Swiggy' ? 'SWG' : 'ZOM';
    const rawToken = onlineToken.trim() || `${defaultPrefix}-${onlineTokenNum}`;
    const token = rawToken.startsWith('#') ? rawToken : `#${rawToken}`;
    const totalGross = onlineSubtotal;

    // Build real Date object combining saleDate + punchTime (supports past orders & custom punch time)
    const selectedTimeStr = (isCustomPunchTime && punchTime) ? punchTime : getInitialTimeStr();
    const [h, m] = selectedTimeStr.split(':');
    const orderDateObj = new Date(`${saleDate}T${h || '12'}:${m || '00'}:00`);
    const finalCreatedAt = !isNaN(orderDateObj.getTime()) ? orderDateObj.toISOString() : new Date().toISOString();
    const formattedDisplayTime = !isNaN(orderDateObj.getTime())
      ? orderDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : selectedTimeStr;

    const salesBatch = itemsInCart.map((entry, idx) => {
      const itemGross = entry.price * entry.qty;
      const itemDiscShare = totalGross > 0 ? Math.round((itemGross / totalGross) * onlineDiscountValue) : 0;
      const itemNet = Math.max(0, itemGross - itemDiscShare);
      // Include packaging fee on first item of order so total batch revenue strictly equals onlineFinalBill
      const packagingToAdd = idx === 0 && onlinePackaging > 0 ? Number(onlinePackaging) : 0;

      return {
        id: `sale-online-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
        itemId: entry.item.id,
        itemName: entry.item.name,
        category: entry.item.category || 'General',
        quantitySold: entry.qty,
        sellingPrice: entry.price,
        costPrice: entry.item.costPrice || 0,
        totalRevenue: itemNet + packagingToAdd,
        totalCost: (entry.item.costPrice || 0) * entry.qty,
        paymentMethod: onlinePlatform, // 'Swiggy' or 'Zomato'
        platformOrderId: token,
        discountAmount: itemDiscShare > 0 ? itemDiscShare : undefined,
        packagingCharge: idx === 0 && onlinePackaging > 0 ? onlinePackaging : undefined,
        notes: onlineRiderNotes.trim() || undefined,
        date: saleDate,
        createdAt: finalCreatedAt,
        time: formattedDisplayTime,
        orderTime: formattedDisplayTime
      };
    });

    if (onAddBatchSales) {
      const success = onAddBatchSales(salesBatch);
      if (!success) return;
    } else if (onAddSale) {
      salesBatch.forEach(s => onAddSale(s));
    }

    // Add to session log tray
    setSessionPunchedOrders(prev => [
      {
        id: `session-${Date.now()}`,
        token,
        channel: onlinePlatform,
        itemsCount: onlineTotalUnits,
        summary: itemsInCart.map(e => `${e.qty}x ${e.item.name}`).join(', '),
        bill: onlineFinalBill,
        date: saleDate,
        time: formattedDisplayTime,
        createdAt: finalCreatedAt
      },
      ...prev
    ]);

    // Reset Cart & advance Token
    setOnlineCart({});
    setOnlineDiscountType('none');
    setOnlineCustomDiscount('');
    setOnlinePackaging(0);
    setOnlineRiderNotes('');
    const nextTokenNum = onlineTokenNum + 1;
    setOnlineTokenNum(nextTokenNum);
    const nextPrefix = onlinePlatform === 'Swiggy' ? 'SWG' : 'ZOM';
    setOnlineToken(`${nextPrefix}-${nextTokenNum}`);
    try {
      localStorage.setItem(`cafe_online_token_${onlinePlatform}_${saleDate}`, String(nextTokenNum));
    } catch (e) {}

    // Ensure history filter shows this order's date immediately
    if (filterDate !== saleDate) {
      setFilterDate(saleDate);
    }
  };

  // Backward compatible quick sale helpers
  const handleQuickAddSale = (item, qtyToAdd = 1) => {
    handleAddToCounterCart(item, qtyToAdd);
  };

  const handleQuickRemoveSale = (item) => {
    handleUpdateCounterCartQty(item.id, -1);
  };

  // Aggregator Ledger (Pending payouts, total sales)
  const aggLedger = useMemo(() => {
    return calculateAggregatorLedger(salesLogs, settlements);
  }, [salesLogs, settlements]);

  // Calculate Sales Summary for selected date (defaults to saleDate)
  const summaryDate = filterDate || saleDate;
  
  const dailySummary = useMemo(() => {
    const logs = salesLogs.filter(s => s.date === summaryDate);
    const totalRevenue = logs.reduce((sum, s) => sum + (Number(s.totalRevenue) || 0), 0);
    
    // Breakdown by payment channel
    const cashRevenue = logs.reduce((sum, s) => {
      return sum + (classifySalePaymentMethod(s) === 'cash' ? (Number(s.totalRevenue) || 0) : 0);
    }, 0);

    const upiRevenue = logs.reduce((sum, s) => {
      return sum + (classifySalePaymentMethod(s) === 'upi' ? (Number(s.totalRevenue) || 0) : 0);
    }, 0);

    const swiggyRevenue = logs.reduce((sum, s) => {
      return sum + (classifySalePaymentMethod(s) === 'swiggy' ? (Number(s.totalRevenue) || 0) : 0);
    }, 0);

    const zomatoRevenue = logs.reduce((sum, s) => {
      return sum + (classifySalePaymentMethod(s) === 'zomato' ? (Number(s.totalRevenue) || 0) : 0);
    }, 0);

    const khataRevenue = logs.reduce((sum, s) => {
      return sum + (classifySalePaymentMethod(s) === 'khata' ? (Number(s.totalRevenue) || 0) : 0);
    }, 0);
    
    const totalCost = logs.reduce((sum, s) => sum + (Number(s.totalCost) || 0), 0);
    const totalQty = logs.reduce((sum, s) => sum + (Number(s.quantitySold) || 0), 0);
    const netProfit = totalRevenue - totalCost;
    const margin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

    // Top selling item calculation
    const itemMap = {};
    logs.forEach(l => {
      itemMap[l.itemName] = (itemMap[l.itemName] || 0) + (Number(l.quantitySold) || 0);
    });
    let topItem = '-';
    let maxQty = 0;
    Object.entries(itemMap).forEach(([name, qty]) => {
      if (qty > maxQty) { maxQty = qty; topItem = `${name} (${qty})`; }
    });

    return { 
      totalRevenue, 
      cashRevenue, 
      upiRevenue, 
      swiggyRevenue, 
      zomatoRevenue, 
      khataRevenue,
      totalCost, 
      totalQty, 
      netProfit, 
      margin, 
      topItem, 
      count: logs.length 
    };
  }, [salesLogs, summaryDate]);

  // Extract unique categories from menu items
  const categories = useMemo(() => {
    const cats = Array.from(new Set(menuItems.map(i => i.category || 'General')));
    return ['All', ...cats];
  }, [menuItems]);

  // Group menu items category-wise for POS Terminal
  const groupedMenuItems = useMemo(() => {
    const groups = {};
    menuItems.forEach(item => {
      const cat = item.category || 'General';
      if (selectedCategory !== 'All' && cat !== selectedCategory) return;
      if (posSearch && !item.name.toLowerCase().includes(posSearch.toLowerCase()) && !cat.toLowerCase().includes(posSearch.toLowerCase())) return;

      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  }, [menuItems, selectedCategory, posSearch]);

  // View mode for Sales History: 'tokens' (grouped by order token with item list & punch time) vs 'items' (individual line items)
  const [historyViewMode, setHistoryViewMode] = useState('tokens');

  // 🎫 All Grouped Token Orders from salesLogs (supports active running vs completed orders)
  const allGroupedTokenOrders = useMemo(() => {
    const map = new Map();

    salesLogs.forEach(sale => {
      const tokenKey = sale.platformOrderId ? `${sale.date}_${sale.platformOrderId}` : `single_${sale.id}`;

      let formattedTime = sale.time || sale.orderTime;
      if (!formattedTime && sale.createdAt) {
        try {
          formattedTime = new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (e) {
          formattedTime = '—';
        }
      }
      if (!formattedTime) formattedTime = '—';

      if (!map.has(tokenKey)) {
        map.set(tokenKey, {
          orderKey: tokenKey,
          token: sale.platformOrderId || `#ORD-${sale.id.slice(-4).toUpperCase()}`,
          orderStatus: sale.orderStatus || 'completed',
          date: sale.date,
          time: formattedTime,
          createdAt: sale.createdAt,
          paymentMethod: sale.paymentMethod || 'Cash',
          customerName: sale.customerName,
          customerPhone: sale.customerPhone,
          notes: sale.notes,
          items: [],
          totalRevenue: 0,
          totalUnits: 0,
          saleIds: []
        });
      }

      const order = map.get(tokenKey);
      // If any line item is active, mark whole order as active
      if (sale.orderStatus === 'active') {
        order.orderStatus = 'active';
      }
      order.items.push({
        saleId: sale.id,
        itemId: sale.itemId,
        name: sale.itemName,
        qty: Number(sale.quantitySold) || 1,
        price: Number(sale.sellingPrice) || 0,
        total: Number(sale.totalRevenue) || 0,
        category: sale.category || 'General'
      });
      order.totalRevenue += (Number(sale.totalRevenue) || 0);
      order.totalUnits += (Number(sale.quantitySold) || 1);
      order.saleIds.push(sale.id);
      if ((order.time === '—' || !order.time) && formattedTime !== '—') {
        order.time = formattedTime;
      }
    });

    const ordersList = Array.from(map.values());
    return ordersList.sort((a, b) => {
      const timeA = new Date(a.createdAt || `${a.date}T00:00:00`).getTime();
      const timeB = new Date(b.createdAt || `${b.date}T00:00:00`).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) return timeB - timeA;
      const numA = extractTokenNumber(a.token) || 0;
      const numB = extractTokenNumber(b.token) || 0;
      return numB - numA;
    });
  }, [salesLogs]);

  // Total Counts for Active vs Completed Tabs
  const activeOrdersCount = useMemo(() => {
    return allGroupedTokenOrders.filter(o => o.orderStatus === 'active').length;
  }, [allGroupedTokenOrders]);

  const completedOrdersCount = useMemo(() => {
    return allGroupedTokenOrders.filter(o => o.orderStatus !== 'active').length;
  }, [allGroupedTokenOrders]);

  // Filtered Token Orders (Respecting Active vs Completed tabs + Date + Channel + Search)
  const groupedTokenOrders = useMemo(() => {
    return allGroupedTokenOrders.filter(order => {
      // 1. Order Status Filter
      if (orderStatusTab === 'active') {
        if (order.orderStatus !== 'active') return false;
      } else {
        if (order.orderStatus === 'active') return false;
        if (filterDate && order.date !== filterDate) return false;
      }

      // 2. Search Filter
      if (searchItem) {
        const q = searchItem.toLowerCase();
        const matchesToken = (order.token || '').toLowerCase().includes(q);
        const matchesNotes = (order.notes || '').toLowerCase().includes(q);
        const matchesCustomer = (order.customerName || '').toLowerCase().includes(q);
        const matchesItem = order.items.some(i => (i.name || '').toLowerCase().includes(q));
        if (!matchesToken && !matchesNotes && !matchesCustomer && !matchesItem) return false;
      }

      // 3. Payment Mode Filter
      if (filterPaymentMode !== 'All') {
        const method = classifySalePaymentMethod(order);
        if (filterPaymentMode === 'Cash' && method !== 'cash') return false;
        if (filterPaymentMode === 'Online' && method !== 'upi') return false;
        if (filterPaymentMode === 'Swiggy' && method !== 'swiggy') return false;
        if (filterPaymentMode === 'Zomato' && method !== 'zomato') return false;
        if (filterPaymentMode === 'Khata' && method !== 'khata') return false;
      }

      return true;
    });
  }, [allGroupedTokenOrders, orderStatusTab, filterDate, searchItem, filterPaymentMode]);

  // Filtered line items for item-wise table
  const filteredLogs = useMemo(() => {
    return salesLogs.filter(s => {
      const isAct = s.orderStatus === 'active';
      if (orderStatusTab === 'active' && !isAct) return false;
      if (orderStatusTab === 'completed') {
        if (isAct) return false;
        if (filterDate && s.date !== filterDate) return false;
      }

      const q = searchItem.toLowerCase();
      const matchesSearch = !searchItem || 
        s.itemName.toLowerCase().includes(q) ||
        (s.platformOrderId && s.platformOrderId.toLowerCase().includes(q)) ||
        (s.notes && s.notes.toLowerCase().includes(q));
      
      let matchesMode = true;
      if (filterPaymentMode !== 'All') {
        const method = classifySalePaymentMethod(s);
        if (filterPaymentMode === 'Cash') matchesMode = method === 'cash';
        else if (filterPaymentMode === 'Online') matchesMode = method === 'upi';
        else if (filterPaymentMode === 'Swiggy') matchesMode = method === 'swiggy';
        else if (filterPaymentMode === 'Zomato') matchesMode = method === 'zomato';
        else if (filterPaymentMode === 'Khata') matchesMode = method === 'khata';
      }

      return matchesSearch && matchesMode;
    });
  }, [salesLogs, orderStatusTab, filterDate, searchItem, filterPaymentMode]);

  // 🔢 Total item quantity (units sold) across filtered logs
  const totalFilteredUnits = useMemo(() => {
    return filteredLogs.reduce((sum, s) => sum + (Number(s.quantitySold) || 1), 0);
  }, [filteredLogs]);

  // 🗑️ Group Deleted Sales (Trash) into Token Orders
  const groupedTrashedOrders = useMemo(() => {
    const filteredTrash = deletedSalesLogs.filter(s => {
      const mode = classifySalePaymentMethod(s);
      const matchesPay = filterPaymentMode === 'All' ||
        (filterPaymentMode === 'Cash' && mode === 'cash') ||
        (filterPaymentMode === 'Online' && (mode === 'online' || mode === 'upi')) ||
        (filterPaymentMode === 'Swiggy' && mode === 'swiggy') ||
        (filterPaymentMode === 'Zomato' && mode === 'zomato') ||
        (filterPaymentMode === 'Khata' && (mode === 'khata' || mode === 'udhar'));
      const query = searchItem.toLowerCase();
      const matchesSearch = !query ||
        (s.itemName || '').toLowerCase().includes(query) ||
        (s.platformOrderId || '').toLowerCase().includes(query) ||
        (s.customerName || '').toLowerCase().includes(query);
      return matchesPay && matchesSearch;
    });

    const map = new Map();
    filteredTrash.forEach((sale) => {
      const tokenRaw = (sale.platformOrderId || '').trim();
      const deletedBucket = (sale.deletedAt || '').slice(0, 19);
      const orderKey = tokenRaw
        ? `${tokenRaw}__${sale.date}__${deletedBucket}`
        : `single__${sale.id}`;

      if (!map.has(orderKey)) {
        let formattedTime = sale.time || sale.orderTime || '';
        if (!formattedTime && sale.createdAt) {
          try {
            formattedTime = new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          } catch (e) {
            formattedTime = '—';
          }
        }
        map.set(orderKey, {
          orderKey,
          token: tokenRaw || `Order #${String(sale.id).slice(-4)}`,
          date: sale.date,
          time: formattedTime || '—',
          deletedAt: sale.deletedAt || sale.createdAt || '',
          createdAt: sale.createdAt || '',
          paymentMethod: sale.paymentMethod || 'Cash',
          customerName: sale.customerName || '',
          notes: sale.notes || '',
          items: [],
          totalRevenue: 0,
          totalUnits: 0,
          saleIds: []
        });
      }

      const order = map.get(orderKey);
      order.items.push(sale);
      order.totalRevenue += Number(sale.totalRevenue) || 0;
      order.totalUnits += Number(sale.quantitySold) || 1;
      order.saleIds.push(sale.id);
    });

    return Array.from(map.values()).sort((a, b) => {
      const delA = new Date(a.deletedAt || 0).getTime();
      const delB = new Date(b.deletedAt || 0).getTime();
      return delB - delA;
    });
  }, [deletedSalesLogs, filterPaymentMode, searchItem]);

  // Handler to delete an entire Token Order (PIN-protected in App.jsx)
  const handleDeleteTokenOrder = (order) => {
    if (onDeleteOrderSales) {
      onDeleteOrderSales(order.saleIds, order.token);
    } else if (onDeleteSale) {
      order.saleIds.forEach(id => onDeleteSale(id));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
      
      {/* ⚡ UNIFIED STREAMLINED POS MENU STATION (Left 9 cols — ~75% / 70% width) */}
      <div id="pos-order-punch-station" className="lg:col-span-9 xl:col-span-9 2xl:col-span-9 bg-[#F5F3ED] rounded-2xl border border-[#EAE9DF] shadow-2xs p-2.5 sm:p-3 space-y-2.5 scroll-mt-4">
            
            {/* Search & Category Pills + Date */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {/* Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none flex-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      selectedCategory === cat
                        ? currentTheme.pillActive
                        : 'bg-white border border-[#EAE9DF] text-[#849681] hover:bg-[#EAE9DF]/60 hover:text-[#293B35]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* POS Menu Search & Date Picker */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-full sm:w-48 relative">
                  <Search className="w-3.5 h-3.5 text-[#849681] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    placeholder="Search dish to add..."
                    value={posSearch}
                    onChange={(e) => setPosSearch(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#EAE9DF] rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#C6D3C0] focus:border-[#849681] text-[#293B35] font-medium"
                  />
                </div>
                <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-[#EAE9DF] text-xs font-bold text-[#293B35] shrink-0 shadow-2xs">
                  <span className="text-[10px] uppercase text-[#849681] font-extrabold">Date:</span>
                  <input
                    type="date"
                    value={saleDate}
                    onChange={(e) => handleSaleDateChange(e.target.value)}
                    className="bg-transparent text-xs font-bold text-[#293B35] focus:outline-none cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Warning Banner */}
            {warningMessage && (
              <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl flex items-center justify-between animate-in fade-in">
                <div className="flex items-center space-x-2 text-rose-800 text-xs font-bold">
                  <span>⚠️</span>
                  <span>{warningMessage}</span>
                </div>
                <button
                  onClick={() => setWarningMessage(null)}
                  className="text-rose-500 hover:text-rose-800 text-xs font-bold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Touch Grid of Menu Items */}
            <div className="max-h-[500px] lg:max-h-[550px] xl:max-h-[600px] overflow-y-auto pr-1">
              {Object.keys(groupedMenuItems).length === 0 ? (
                <div className="py-8 text-center text-stone-400">
                  <ShoppingBag className="w-8 h-8 mx-auto mb-1.5 opacity-40" />
                  <p className="text-xs font-semibold">No menu items found for this filter.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {Object.entries(groupedMenuItems).map(([category, items]) => (
                    <div key={category} className="space-y-2.5">
                      <div className="flex items-center space-x-2 border-b border-stone-100 pb-1.5">
                        <span className={`w-2 h-2 rounded-full ${currentTheme.dot}`}></span>
                        <h4 className="text-xs font-black text-stone-800 uppercase tracking-wider">
                          {category} <span className="text-[11px] text-stone-400 font-normal">({items.length})</span>
                        </h4>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-5 gap-2">
                        {items.map((item) => {
                          const stockStatus = getRecipeStockStatus(item);
                          const currentCart = punchTab === 'counter' ? counterCart : onlineCart;
                          const inCartQty = currentCart[item.id]?.qty || 0;

                          return (
                            <div
                              key={item.id}
                              onClick={() => {
                                if (item.isAvailable !== false) {
                                  if (punchTab === 'counter') handleAddToCounterCart(item, 1);
                                  else handleAddToOnlineCart(item, 1);
                                }
                              }}
                              className={`p-2 sm:p-2.5 rounded-xl border transition-all flex flex-col justify-between cursor-pointer select-none group relative ${
                                item.isAvailable === false
                                  ? 'bg-stone-100 border-stone-200 opacity-50 cursor-not-allowed'
                                  : stockStatus.isOutOfStock
                                  ? inCartQty > 0
                                    ? currentTheme.cardActive
                                    : 'bg-amber-50/25 hover:bg-amber-100/40 border-amber-300 hover:border-amber-400 shadow-2xs hover:shadow-xs active:scale-[0.98]'
                                  : inCartQty > 0
                                  ? currentTheme.cardActive
                                  : 'bg-white hover:bg-[#EAE9DF]/50 border-[#EAE9DF] hover:border-[#849681] shadow-2xs hover:shadow-xs active:scale-[0.98]'
                              }`}
                            >
                              {/* Top: Name & Price */}
                              <div>
                                <div className="flex items-start justify-between gap-1.5">
                                  <h5 className="text-[11px] sm:text-xs font-bold text-[#293B35] break-words leading-snug group-hover:text-[#293B35]" title={item.name}>
                                    {item.name}
                                  </h5>
                                  <span className="text-[11px] sm:text-xs font-black text-[#293B35] shrink-0">
                                    ₹{item.sellingPrice}
                                  </span>
                                </div>

                                {/* Badges: Stock & In-Cart */}
                                <div className="flex items-center justify-between gap-1 mt-1 text-[9px]">
                                  {item.isAvailable === false ? (
                                    <span className="font-extrabold text-stone-500 bg-stone-100 px-1 py-0.2 rounded">
                                      Disabled
                                    </span>
                                  ) : stockStatus.isOutOfStock ? (
                                    <span 
                                      className="font-bold text-amber-800 bg-amber-100 px-1 py-0.2 rounded border border-amber-300 truncate max-w-[95px]"
                                      title="Negative stock allowed: Billing nahi rukegi, maal khareedne par auto-adjust hoga"
                                    >
                                      ⚠️ 0 left (Billing On)
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-emerald-800 bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200 truncate max-w-[70px]">
                                      ✓ {stockStatus.maxPortions} left
                                    </span>
                                  )}

                                  {inCartQty > 0 && (
                                    <span className={`font-black px-1.5 py-0.2 rounded-full text-white shrink-0 ${currentTheme.inCartBadge}`}>
                                      {inCartQty} in Cart
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Quick Add Buttons: [-1] [+Add/+1] [+5] */}
                              <div 
                                className="mt-1.5 pt-1.5 border-t border-stone-100 flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {inCartQty > 0 ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (punchTab === 'counter') handleUpdateCounterCartQty(item.id, -1);
                                        else handleUpdateOnlineCartQty(item.id, -1);
                                      }}
                                      className="w-6 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-black transition-all cursor-pointer active:scale-95 flex items-center justify-center shrink-0"
                                      title="Decrease Qty"
                                    >
                                      -1
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (punchTab === 'counter') handleAddToCounterCart(item, 1);
                                        else handleAddToOnlineCart(item, 1);
                                      }}
                                      disabled={item.isAvailable === false}
                                      className={`flex-1 py-1 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-0.5 cursor-pointer active:scale-95 ${
                                        item.isAvailable === false
                                          ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                                          : `${currentTheme.addBtn}`
                                      }`}
                                      title="Add 1 more"
                                    >
                                      <Plus className="w-3 h-3 stroke-[3]" />
                                      <span>+1</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (punchTab === 'counter') handleAddToCounterCart(item, 5);
                                        else handleAddToOnlineCart(item, 5);
                                      }}
                                      disabled={item.isAvailable === false}
                                      className="px-1.5 py-1 bg-[#EAE9DF] hover:bg-[#C6D3C0] text-[#293B35] border border-[#C6D3C0] rounded-lg text-[10px] font-bold cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                                      title="Add 5"
                                    >
                                      +5
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (punchTab === 'counter') handleAddToCounterCart(item, 1);
                                        else handleAddToOnlineCart(item, 1);
                                      }}
                                      disabled={item.isAvailable === false}
                                      className={`flex-1 py-1 rounded-lg text-[11px] font-extrabold transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95 ${
                                        item.isAvailable === false
                                          ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                                          : `${currentTheme.addBtn}`
                                      }`}
                                    >
                                      <Plus className="w-3 h-3 stroke-[3]" />
                                      <span>+Add</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (punchTab === 'counter') handleAddToCounterCart(item, 5);
                                        else handleAddToOnlineCart(item, 5);
                                      }}
                                      disabled={item.isAvailable === false}
                                      className="px-1.5 py-1 bg-[#EAE9DF] hover:bg-[#C6D3C0] text-[#293B35] border border-[#C6D3C0] rounded-lg text-[10px] font-bold cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                                      title="Quick Add 5"
                                    >
                                      +5
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* RIGHT COLUMN: LIVE ORDER PAD & CART (Compact 3 cols) — 100% STICKY / PINNED */}
          <div className="lg:col-span-3 xl:col-span-3 2xl:col-span-3 lg:row-span-2 p-2.5 sm:p-3 bg-[#F5F3ED] flex flex-col justify-between lg:sticky lg:top-20 lg:self-start h-auto lg:h-[calc(100vh-5.5rem)] rounded-2xl border border-[#EAE9DF] shadow-2xs overflow-hidden">
            
            {/* 🛵 Quick Channel Switcher (Counter vs Swiggy vs Zomato) — Nature Palette */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE9DF] rounded-xl mb-2 shrink-0">
              <button
                type="button"
                onClick={() => setPunchTab('counter')}
                className={`py-1.5 px-1 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  punchTab === 'counter'
                    ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                    : 'text-[#849681] hover:text-[#293B35] hover:bg-[#F5F3ED]'
                }`}
              >
                <Banknote className="w-3 h-3" />
                <span>Counter</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPunchTab('online');
                  setOnlinePlatform('Swiggy');
                  const info = getNextOnlineTokenInfo(salesLogs, saleDate, 'Swiggy');
                  setOnlineTokenNum(info.nextNum);
                  setOnlineToken(info.tokenStr);
                }}
                className={`py-1.5 px-1 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  punchTab === 'online' && onlinePlatform === 'Swiggy'
                    ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                    : 'text-[#849681] hover:text-[#293B35] hover:bg-[#F5F3ED]'
                }`}
              >
                <Bike className="w-3 h-3" />
                <span>Swiggy</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPunchTab('online');
                  setOnlinePlatform('Zomato');
                  const info = getNextOnlineTokenInfo(salesLogs, saleDate, 'Zomato');
                  setOnlineTokenNum(info.nextNum);
                  setOnlineToken(info.tokenStr);
                }}
                className={`py-1.5 px-1 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  punchTab === 'online' && onlinePlatform === 'Zomato'
                    ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                    : 'text-[#849681] hover:text-[#293B35] hover:bg-[#F5F3ED]'
                }`}
              >
                <Bike className="w-3 h-3" />
                <span>Zomato</span>
              </button>
            </div>

            {punchTab === 'counter' ? (
              /* ========================================================== */
              /* 💵 COUNTER ORDER PAD (CASH & UPI)                         */
              /* ========================================================== */
              <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
                {/* ✏️ Active Order Editing Banner */}
                {editingOrderInfo && (
                  <div className="bg-amber-100 border border-amber-300 text-amber-950 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 text-xs font-bold shrink-0 mb-1.5 shadow-2xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="text-amber-700 animate-pulse">✏️</span>
                      <span className="text-[11px] truncate">
                        Editing Token: <strong className="text-amber-900 font-black">{editingOrderInfo.token}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelEditOrder}
                      className="text-stone-700 hover:text-stone-900 bg-white/90 hover:bg-white px-2 py-0.5 rounded-lg border border-amber-300 text-[10px] font-black cursor-pointer shadow-2xs shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* 1. Header & Payment Controls (Shrink-0) */}
                <div className="shrink-0 space-y-1.5 pb-2 border-b border-stone-100">
                  {/* Cart Header */}
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-lg ${currentTheme.padIcon} flex items-center justify-center font-bold shadow-xs`}>
                        <Receipt className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-black text-stone-900">Current Order Pad</h4>
                          <span className={`text-[11px] font-black ${currentTheme.padBadge} px-1.5 py-0.2 rounded border`}>
                            #{counterToken}
                          </span>
                        </div>
                      </div>
                    </div>

                    {counterTotalUnits > 0 && (
                      <button
                        type="button"
                        onClick={handleClearCounterCart}
                        className="text-[11px] text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                        title="Clear all items in cart"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>

                  {/* 💳 Payment Mode + Token + Notes — Inline Controls */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCounterPaymentMode('Cash')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          counterPaymentMode === 'Cash'
                            ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                            : 'bg-white text-[#849681] hover:bg-[#EAE9DF]/50 hover:text-[#293B35] border border-[#EAE9DF]'
                        }`}
                      >
                        <Banknote className="w-3 h-3" />
                        <span>Cash</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCounterPaymentMode('Online')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          counterPaymentMode === 'Online'
                            ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                            : 'bg-white text-[#849681] hover:bg-[#EAE9DF]/50 hover:text-[#293B35] border border-[#EAE9DF]'
                        }`}
                      >
                        <Smartphone className="w-3 h-3" />
                        <span>UPI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCounterPaymentMode('Khata')}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          counterPaymentMode === 'Khata'
                            ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs font-black'
                            : 'bg-white text-[#849681] hover:bg-[#EAE9DF]/50 hover:text-[#293B35] border border-[#EAE9DF]'
                        }`}
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Khata</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center gap-1 bg-white border border-stone-200 px-1.5 py-0.5 rounded-lg shadow-2xs flex-1">
                        <span className="text-[9px] font-extrabold text-stone-400 uppercase">Token:</span>
                        <input
                          type="text"
                          value={counterToken}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCounterToken(val);
                            const parsed = extractTokenNumber(val);
                            if (parsed) {
                              setCounterTokenNum(parsed);
                              try { localStorage.setItem(`cafe_counter_token_${saleDate}`, String(parsed)); } catch (err) {}
                            }
                          }}
                          className="w-14 text-xs font-black text-stone-900 focus:outline-none uppercase"
                          placeholder="C-101"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = counterTokenNum + 1;
                            setCounterTokenNum(next);
                            setCounterToken(`C-${next}`);
                            try { localStorage.setItem(`cafe_counter_token_${saleDate}`, String(next)); } catch (err) {}
                          }}
                          className="text-[9px] font-extrabold bg-stone-100 hover:bg-stone-200 text-stone-700 px-1 py-0.2 rounded cursor-pointer"
                          title="Next Token"
                        >
                          +1
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Table / Notes..."
                        value={counterNotes}
                        onChange={(e) => setCounterNotes(e.target.value)}
                        className="flex-1 px-2 py-1 bg-white border border-stone-200 rounded-lg text-[11px] focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                    {/* Customer Khata Info */}
                    {counterPaymentMode === 'Khata' && (
                      <div className="flex flex-wrap items-center gap-1.5 bg-amber-50 border border-amber-200 p-1.5 rounded-lg animate-in fade-in">
                        <div className="flex items-center gap-1 text-[11px] font-bold text-amber-900 shrink-0">
                          <BookOpen className="w-3 h-3 text-amber-700" />
                          <span>Customer:</span>
                        </div>
                        <input
                          type="text"
                          list="khata-customer-names-list"
                          value={khataCustomerName}
                          onChange={(e) => {
                            setKhataCustomerName(e.target.value);
                            const found = khataLedger.find(k => k.customerName && k.customerName.toLowerCase() === e.target.value.toLowerCase());
                            if (found && found.customerPhone) setKhataCustomerPhone(found.customerPhone);
                          }}
                          placeholder="Name *"
                          className="flex-1 min-w-[80px] px-2 py-0.5 bg-white border border-amber-300 rounded-lg text-[11px] font-bold text-stone-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                          required
                        />
                        <datalist id="khata-customer-names-list">
                          {Array.from(new Set(khataLedger.map(k => k.customerName).filter(Boolean))).map((name, i) => (
                            <option key={i} value={name} />
                          ))}
                        </datalist>
                        <input
                          type="tel"
                          value={khataCustomerPhone}
                          onChange={(e) => setKhataCustomerPhone(e.target.value)}
                          placeholder="Mobile"
                          className="w-24 px-2 py-0.5 bg-white border border-amber-300 rounded-lg text-[11px] font-mono font-bold text-stone-900 focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Cart Items List (Flex-1 with auto-scroll) */}
                <div className="flex-1 min-h-[90px] overflow-y-auto pr-1 my-1">
                  {counterTotalUnits === 0 ? (
                    <div className="py-4 px-3 text-center text-stone-400 bg-white rounded-xl border border-dashed border-stone-300">
                      <p className="text-xs font-bold text-stone-600 flex items-center justify-center gap-1.5">
                        <ShoppingBag className={`w-4 h-4 opacity-50 ${currentTheme.emptyIconText}`} />
                        <span>Cart Khali Hai — Tap menu items</span>
                      </p>
                      <p className="text-[10px] text-stone-400 mt-0.5">
                        Ek customer ke multiple items ek token me punch karein
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {Object.values(counterCart).map((entry) => (
                        <div 
                          key={entry.item.id}
                          className="bg-white p-2 rounded-lg border border-stone-200 flex items-center justify-between gap-2 shadow-2xs"
                        >
                          <div className="min-w-0 flex-1">
                            <h6 className="text-xs font-bold text-stone-900 break-words leading-snug">{entry.item.name}</h6>
                            <div className="text-[11px] text-stone-500 font-semibold">
                              ₹{entry.price} × {entry.qty} = <span className={`font-bold ${currentTheme.totalText}`}>₹{entry.price * entry.qty}</span>
                            </div>
                          </div>

                          {/* Quantity Controls */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateCounterCartQty(entry.item.id, -1)}
                              className="w-5 h-5 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-5 text-center text-xs font-black text-stone-900">
                              {entry.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateCounterCartQty(entry.item.id, 1)}
                              className={`w-5 h-5 rounded ${currentTheme.padQtyBtn} flex items-center justify-center font-bold text-xs cursor-pointer`}
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateCounterCartQty(entry.item.id, -entry.qty)}
                              className="p-0.5 text-stone-300 hover:text-rose-600 rounded transition-colors ml-0.5 cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Counter Financials & Punch Button (Shrink-0, ALWAYS PINNED AT BOTTOM) */}
                <div className="shrink-0 space-y-1.5 pt-1.5 border-t border-stone-200 bg-stone-50/90">
                  {/* Optional Counter Discount */}
                  {counterTotalUnits > 0 && (
                    <div className="flex items-center justify-between text-xs bg-white px-2 py-1 rounded-lg border border-stone-200">
                      <span className="font-bold text-stone-600 flex items-center gap-1 text-[11px]">
                        <Tag className="w-3 h-3 text-amber-600" />
                        <span>Discount / Offer (₹):</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={counterDiscount || ''}
                        onChange={(e) => setCounterDiscount(Math.max(0, Number(e.target.value) || 0))}
                        placeholder="0"
                        className="w-16 px-1.5 py-0.5 text-right font-bold text-rose-600 border border-stone-200 rounded text-xs focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Bill Summary */}
                  <div className="bg-white p-2 rounded-xl border border-stone-200 space-y-0.5 shadow-2xs">
                    <div className="flex items-center justify-between text-[11px] text-stone-600">
                      <span>Total Items:</span>
                      <span className="font-bold text-stone-800">{counterTotalUnits} units</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-stone-600">
                      <span>Subtotal:</span>
                      <span className="font-bold text-stone-800">₹{counterSubtotal}</span>
                    </div>

                    {counterDiscount > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-rose-600 font-bold">
                        <span>Discount:</span>
                        <span>-₹{counterDiscount}</span>
                      </div>
                    )}

                    <div className="border-t border-stone-100 pt-1 flex items-center justify-between">
                      <span className="text-xs font-black text-stone-800 uppercase tracking-wider">
                        Total Bill:
                      </span>
                      <span className={`text-base font-black ${currentTheme.totalText}`}>
                        ₹{counterFinalBill}
                      </span>
                    </div>

                    {/* 💵 Cash Tendered & Change Return Helper */}
                    {counterPaymentMode === 'Cash' && counterTotalUnits > 0 && (
                      <div className="mt-1 pt-1 border-t border-stone-100 bg-emerald-50/70 -mx-2 -mb-2 p-1.5 rounded-b-xl space-y-0.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-emerald-900 text-[10px]">
                            💵 Cash Received:
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-emerald-700 font-bold text-xs">₹</span>
                            <input
                              type="number"
                              min="0"
                              placeholder={String(counterFinalBill)}
                              value={cashTendered}
                              onChange={(e) => setCashTendered(e.target.value)}
                              className="w-16 px-1.5 py-0.2 text-right font-black text-emerald-950 bg-white border border-emerald-300 rounded text-xs focus:outline-none"
                            />
                          </div>
                        </div>

                        {Number(cashTendered) > 0 && (
                          <div className="flex items-center justify-between pt-0.5 border-t border-emerald-200/60 font-bold text-[10px]">
                            <span className={Number(cashTendered) >= counterFinalBill ? 'text-emerald-800' : 'text-rose-700'}>
                              {Number(cashTendered) >= counterFinalBill ? '🤝 Change Return:' : '⚠️ Short Cash:'}
                            </span>
                            <span className={`text-xs font-black ${Number(cashTendered) >= counterFinalBill ? 'text-emerald-700' : 'text-rose-600'}`}>
                              ₹{Math.abs(Number(cashTendered) - counterFinalBill)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Punch Buttons */}
                  <div className="space-y-1">
                    {editingOrderInfo ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePunchCounterOrder(false)}
                          disabled={counterTotalUnits === 0}
                          className="w-full py-2 px-3 bg-[#293B35] hover:bg-[#1e2e29] text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-[#293B35]/25 active:scale-98 cursor-pointer disabled:opacity-40"
                          title="Save changes to active running order under same token"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#C6D3C0]" />
                          <span>💾 Update Active Order ({editingOrderInfo.token})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePunchCounterOrder(true)}
                          disabled={counterTotalUnits === 0}
                          className="w-full py-1.5 px-3 bg-[#849681] hover:bg-[#748671] text-white rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-xs active:scale-98 cursor-pointer disabled:opacity-40"
                          title="Save changes, complete order and print thermal bill"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#EAE9DF]" />
                          <span>🖨️ Complete & Print Bill (₹{counterFinalBill})</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePunchCounterOrder(false)}
                          disabled={counterTotalUnits === 0}
                          className={`w-full py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            counterTotalUnits === 0
                              ? 'bg-stone-200 text-stone-400 border border-stone-300 cursor-not-allowed'
                              : 'bg-[#293B35] hover:bg-[#1e2e29] text-white shadow-sm shadow-[#293B35]/25 active:scale-98'
                          }`}
                          title="Punch to Active Orders list (Customer sitting or running order)"
                        >
                          <Zap className="w-3.5 h-3.5 fill-current text-[#C6D3C0]" />
                          <span>Punch to Active Orders (₹{counterFinalBill})</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePunchCounterOrder(true)}
                          disabled={counterTotalUnits === 0}
                          className="w-full py-1.5 px-3 bg-[#849681] hover:bg-[#748671] text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-xs active:scale-98 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Punch Order aur Thermal Printer par Bill Print Karein (Complete & Close)"
                        >
                          <Printer className="w-3 h-3 text-[#EAE9DF]" />
                          <span>Punch & Print Bill (Complete)</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* ========================================================== */
              /* 🛵 ONLINE ORDER PAD (SWIGGY & ZOMATO)                     */
              /* ========================================================== */
              <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
                {/* 1. Header & Platform Controls (Shrink-0) */}
                <div className="shrink-0 space-y-1.5 pb-2 border-b border-stone-100">
                  <div className="flex items-center justify-between pb-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-lg text-white flex items-center justify-center font-bold ${currentTheme.padIcon} shadow-xs`}>
                        <Bike className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-black text-stone-900">{onlinePlatform} Order Pad</h4>
                          <span className={`text-[11px] font-black ${currentTheme.padBadge} px-1.5 py-0.2 rounded border`}>
                            #{onlineToken}
                          </span>
                        </div>
                      </div>
                    </div>

                    {onlineTotalUnits > 0 && (
                      <button
                        type="button"
                        onClick={handleClearOnlineCart}
                        className="text-[11px] text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                        title="Clear all items in cart"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>

                  {/* ID + Rider notes */}
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-white border border-stone-200 px-1.5 py-0.5 rounded-lg shadow-2xs">
                      <span className="text-[9px] font-extrabold text-stone-400 uppercase">ID:</span>
                      <input
                        type="text"
                        value={onlineToken}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOnlineToken(val);
                          const parsed = extractTokenNumber(val);
                          if (parsed) {
                            setOnlineTokenNum(parsed);
                            try { localStorage.setItem(`cafe_online_token_${onlinePlatform}_${saleDate}`, String(parsed)); } catch (err) {}
                          }
                        }}
                        className="w-16 text-xs font-black text-stone-900 focus:outline-none uppercase"
                        placeholder="5894"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = onlineTokenNum + 1;
                          setOnlineTokenNum(next);
                          setOnlineToken(String(next));
                          try { localStorage.setItem(`cafe_online_token_${onlinePlatform}_${saleDate}`, String(next)); } catch (err) {}
                        }}
                        className="text-[9px] font-extrabold bg-stone-100 hover:bg-stone-200 text-stone-700 px-1 py-0.2 rounded cursor-pointer"
                        title="Next Token"
                      >
                        +1
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Rider / Note..."
                      value={onlineRiderNotes}
                      onChange={(e) => setOnlineRiderNotes(e.target.value)}
                      className="flex-1 px-2 py-1 bg-white border border-stone-200 rounded-lg text-[11px] focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSettlementPlatform(onlinePlatform);
                        setSettlementTab('settle');
                        setIsSettlementModalOpen(true);
                      }}
                      className="px-1.5 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 border border-amber-300 transition-all cursor-pointer shrink-0"
                      title="Bank Payout Settle"
                    >
                      Settle
                    </button>
                  </div>
                </div>

                {/* 2. Online Cart Items List (Flex-1 with auto-scroll) */}
                <div className="flex-1 min-h-[90px] overflow-y-auto pr-1 my-1">
                  {onlineTotalUnits === 0 ? (
                    <div className="py-4 px-3 text-center text-stone-400 bg-white rounded-xl border border-dashed border-stone-300">
                      <p className="text-xs font-bold text-stone-600 flex items-center justify-center gap-1.5">
                        <ShoppingBag className={`w-4 h-4 opacity-50 ${currentTheme.emptyIconText}`} />
                        <span>Online Cart Khali Hai — Tap menu items</span>
                      </p>
                      <p className="text-[10px] text-stone-400 mt-0.5">
                        {onlinePlatform} delivery order me multiple items punch karein
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {Object.values(onlineCart).map((entry) => (
                        <div 
                          key={entry.item.id}
                          className="bg-white p-2 rounded-lg border border-stone-200 flex items-center justify-between gap-2 shadow-2xs"
                        >
                          <div className="min-w-0 flex-1">
                            <h6 className="text-xs font-bold text-stone-900 break-words leading-snug">{entry.item.name}</h6>
                            <div className="flex items-center gap-1 text-[11px] text-stone-500 mt-0.5">
                              <span>Rate: ₹</span>
                              <input
                                type="number"
                                value={entry.price}
                                onChange={(e) => handleUpdateOnlineCartPrice(entry.item.id, e.target.value)}
                                className="w-12 px-1 py-0.2 bg-stone-50 border border-stone-200 rounded font-bold text-stone-800 focus:outline-none"
                              />
                              <span>× {entry.qty} = <strong className={currentTheme.totalText}>₹{entry.price * entry.qty}</strong></span>
                            </div>
                          </div>

                          {/* Quantity Controls */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateOnlineCartQty(entry.item.id, -1)}
                              className="w-5 h-5 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-5 text-center text-xs font-black text-stone-900">
                              {entry.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateOnlineCartQty(entry.item.id, 1)}
                              className={`w-5 h-5 rounded ${currentTheme.padQtyBtn} flex items-center justify-center font-bold text-xs cursor-pointer`}
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateOnlineCartQty(entry.item.id, -entry.qty)}
                              className="p-0.5 text-stone-300 hover:text-rose-600 rounded transition-colors ml-0.5 cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Aggregator Offers, Packaging & Punch Button (Shrink-0, ALWAYS PINNED AT BOTTOM) */}
                <div className="shrink-0 space-y-1.5 pt-1.5 border-t border-stone-200 bg-stone-50/90">
                  {onlineTotalUnits > 0 && (
                    <div className="space-y-1">
                      {/* Offer / Discount Pills */}
                      <div className="bg-white p-1.5 rounded-lg border border-stone-200 space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold text-stone-600 uppercase flex items-center gap-1">
                            <Tag className="w-2.5 h-2.5 text-rose-500" />
                            <span>Offer:</span>
                          </span>
                          <div className="flex flex-wrap gap-0.5">
                            {[
                              { id: 'none', label: 'None' },
                              { id: 'flat20', label: '₹20' },
                              { id: 'flat50', label: '₹50' },
                              { id: 'pct20', label: '20%' },
                              { id: 'custom', label: 'Custom' }
                            ].map((d) => (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => setOnlineDiscountType(d.id)}
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold transition-all cursor-pointer ${
                                  onlineDiscountType === d.id
                                    ? 'bg-rose-600 text-white shadow-2xs'
                                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                }`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        {onlineDiscountType === 'custom' && (
                          <input
                            type="number"
                            placeholder="Discount ₹..."
                            value={onlineCustomDiscount}
                            onChange={(e) => setOnlineCustomDiscount(e.target.value)}
                            className="w-full px-1.5 py-0.2 text-[10px] border border-stone-200 rounded focus:outline-none font-bold text-rose-600"
                          />
                        )}
                      </div>

                      {/* Packaging Charge */}
                      <div className="bg-white p-1.5 rounded-lg border border-stone-200 flex items-center justify-between">
                        <span className="text-[10px] font-extrabold text-stone-600 uppercase">Packaging:</span>
                        <div className="flex gap-1">
                          {[0, 10, 15, 20].map((pkg) => (
                            <button
                              key={pkg}
                              type="button"
                              onClick={() => setOnlinePackaging(pkg)}
                              className={`px-1.5 py-0.2 rounded text-[9px] font-bold cursor-pointer transition-all ${
                                onlinePackaging === pkg
                                  ? 'bg-stone-800 text-amber-300'
                                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                              }`}
                            >
                              {pkg === 0 ? '₹0' : `+₹${pkg}`}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bill Summary */}
                  <div className="bg-white p-2 rounded-xl border border-stone-200 space-y-0.5 shadow-2xs">
                    <div className="flex items-center justify-between text-[11px] text-stone-600">
                      <span>Total Items:</span>
                      <span className="font-bold text-stone-800">{onlineTotalUnits} units</span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-stone-600">
                      <span>Gross Item Total:</span>
                      <span className="font-bold text-stone-800">₹{onlineSubtotal}</span>
                    </div>

                    {onlineDiscountValue > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-rose-600 font-bold">
                        <span>Offer Discount:</span>
                        <span>-₹{onlineDiscountValue}</span>
                      </div>
                    )}

                    {onlinePackaging > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-amber-700 font-bold">
                        <span>Packaging Charge:</span>
                        <span>+₹{onlinePackaging}</span>
                      </div>
                    )}

                    <div className="border-t border-stone-100 pt-1 flex items-center justify-between">
                      <span className="text-xs font-black text-stone-800 uppercase tracking-wider">
                        Payable Total:
                      </span>
                      <span className={`text-base font-black ${currentTheme.totalText}`}>
                        ₹{onlineFinalBill}
                      </span>
                    </div>
                  </div>

                  {/* Punch Button */}
                  <button
                    type="button"
                    onClick={handlePunchOnlineOrder}
                    disabled={onlineTotalUnits === 0}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer ${
                      onlineTotalUnits === 0
                        ? 'bg-stone-200 text-stone-400 border border-stone-300 cursor-not-allowed shadow-none'
                        : `${currentTheme.punchBtn} active:scale-98`
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 fill-white" />
                    <span>⚡ Punch {onlinePlatform} Order ({onlineTotalUnits} Items • ₹{onlineFinalBill})</span>
                  </button>
                </div>
              </div>
            )}

          </div>

          {/* LIVE SESSION PUNCH HISTORY RIBBON (CONFIRMATION TRAY - Left 9 cols) */}
          {sessionPunchedOrders.length > 0 && (
            <div className="lg:col-span-9 xl:col-span-9 2xl:col-span-9 bg-[#293B35] text-[#F5F3ED] px-4 py-3 rounded-2xl border border-[#849681]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C6D3C0] shrink-0" />
                <span className="text-xs font-bold text-[#EAE9DF]">Just Punched In This Session:</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto scrollbar-none pb-1 sm:pb-0">
                {sessionPunchedOrders.slice(0, 4).map((ord) => {
                  let badgeColor = 'text-[#C6D3C0] border-[#849681]/40';
                  if (ord.channel === 'Counter UPI') badgeColor = 'text-sky-300 border-sky-500/30';
                  else if (ord.channel === 'Swiggy') badgeColor = 'text-orange-300 border-orange-500/30';
                  else if (ord.channel === 'Zomato') badgeColor = 'text-rose-300 border-rose-500/30';

                  return (
                    <div 
                      key={ord.id} 
                      className={`bg-[#1e2e29] px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${badgeColor} flex items-center gap-2 shrink-0 shadow-2xs`}
                    >
                      <span className="font-extrabold text-[#C6D3C0]">{ord.token}</span>
                      <span className="text-[#849681]">({ord.channel})</span>
                      <span className="text-white font-bold">₹{ord.bill}</span>
                      <span className="text-[#EAE9DF] text-[10px]">✓ {ord.itemsCount} items</span>
                      <button
                        type="button"
                        onClick={() => onOpenReceiptPrinter && onOpenReceiptPrinter(ord, 'bill')}
                        className="px-1.5 py-0.5 bg-[#849681]/30 hover:bg-[#849681]/50 text-[#F5F3ED] rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors border border-[#849681]/40"
                        title="Thermal Bill Print Karein (58mm / 80mm)"
                      >
                        <Printer className="w-2.5 h-2.5" />
                        <span>Print</span>
                      </button>
                      <span className="text-[#849681] text-[10px]">{ord.time}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 📜 SALES LOGS & TOKEN ORDERS HISTORY (Left 9 cols — ~75% / 70% width) */}
          <div className="lg:col-span-9 xl:col-span-9 2xl:col-span-9 bg-[#F5F3ED] rounded-2xl border border-[#EAE9DF] p-4 sm:p-6 shadow-2xs space-y-4">
        
        {/* Header & View Mode Switcher */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border-b border-[#EAE9DF] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#EAE9DF] text-[#293B35] flex items-center justify-center font-bold">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-[#293B35]">Order & Sales History</h3>
                <span className="text-xs bg-white text-[#293B35] px-2.5 py-0.5 rounded-full font-bold border border-[#EAE9DF]">
                  {groupedTokenOrders.length} Token Orders • {totalFilteredUnits} Items
                </span>
              </div>
              <p className="text-[11px] text-[#849681]">
                Har token order ke items aur punch hone ka exact time
              </p>
            </div>
          </div>

          {/* View Mode Toggle: Tokens vs Item-wise */}
          <div className="flex items-center bg-stone-200/60 p-1 rounded-xl self-start md:self-auto border border-stone-200/70">
            <button
              type="button"
              onClick={() => setHistoryViewMode('tokens')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                historyViewMode === 'tokens'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <span>🎫 Token Orders ({groupedTokenOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryViewMode('items')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                historyViewMode === 'items'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <span>📋 Item-wise ({filteredLogs.length} rows)</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryViewMode('trash')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                historyViewMode === 'trash'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-rose-600 hover:bg-rose-50'
              }`}
              title="Deleted orders & Pass PIN protected Trash"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Trash ({groupedTrashedOrders.length})</span>
            </button>
          </div>
        </div>

        {/* Primary Status Tabs: Active Orders vs Completed Orders */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOrderStatusTab('active')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
                orderStatusTab === 'active'
                  ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs ring-2 ring-[#C6D3C0]'
                  : 'bg-white border border-[#EAE9DF] text-[#849681] hover:bg-[#EAE9DF]/60 hover:text-[#293B35]'
              }`}
              title="Currently Running / Unbilled Active Orders"
            >
              <span className="relative flex h-2 w-2">
                <span className={`${orderStatusTab === 'active' && activeOrdersCount > 0 ? 'animate-ping' : ''} absolute inline-flex h-full w-full rounded-full bg-[#C6D3C0] opacity-75`}></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#849681]"></span>
              </span>
              <span>Active Orders</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                orderStatusTab === 'active' ? 'bg-[#849681] text-white' : 'bg-[#EAE9DF] text-[#293B35]'
              }`}>
                {activeOrdersCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOrderStatusTab('completed')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
                orderStatusTab === 'completed'
                  ? 'bg-[#293B35] text-[#F5F3ED] shadow-xs ring-2 ring-[#C6D3C0]'
                  : 'bg-white border border-[#EAE9DF] text-[#849681] hover:bg-[#EAE9DF]/60 hover:text-[#293B35]'
              }`}
              title="Billed & Closed Completed Orders"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#849681]" />
              <span>Completed Orders</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                orderStatusTab === 'completed' ? 'bg-[#849681] text-white' : 'bg-[#EAE9DF] text-[#293B35]'
              }`}>
                {completedOrdersCount}
              </span>
            </button>
          </div>

          {/* Right: Payment Channels & Search Input */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterPaymentMode}
              onChange={(e) => setFilterPaymentMode(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-[#EAE9DF] rounded-xl text-xs font-bold text-[#293B35] focus:outline-none"
            >
              <option value="All">All Channels</option>
              <option value="Cash">💵 Cash</option>
              <option value="Online">📱 Counter UPI</option>
              <option value="Swiggy">🟠 Swiggy</option>
              <option value="Zomato">🔴 Zomato</option>
              <option value="Khata">📒 Khata (Udhar)</option>
            </select>

            <input
              type="text"
              placeholder="Search token / dish..."
              value={searchItem}
              onChange={(e) => setSearchItem(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#EAE9DF] rounded-xl text-xs w-36 sm:w-44 focus:outline-none focus:border-[#849681] text-[#293B35]"
            />

            {(filterDate !== todayDateStr || filterPaymentMode !== 'All' || searchItem) && (
              <button 
                onClick={() => { setFilterDate(todayDateStr); setFilterPaymentMode('All'); setSearchItem(''); }} 
                className="text-xs text-rose-600 hover:text-rose-700 font-bold cursor-pointer underline px-1"
                title="Reset filters"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Sub-bar for Completed Orders: Date Selector Pills */}
        {orderStatusTab === 'completed' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EAE9DF]">
            <span className="text-[11px] font-bold text-[#849681] uppercase tracking-wider mr-1">Date:</span>
            <button
              type="button"
              onClick={() => setFilterDate(todayDateStr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterDate === todayDateStr
                  ? 'bg-[#293B35] text-[#F5F3ED] font-black shadow-xs'
                  : 'bg-white border border-[#EAE9DF] text-[#849681] hover:bg-[#EAE9DF]/60 hover:text-[#293B35]'
              }`}
              title="Show Present Date Orders (Today)"
            >
              <span>📅 Today</span>
              <span className="text-[10px] opacity-80 font-mono">({todayDateStr.slice(5)})</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterDate(yesterdayDateStr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterDate === yesterdayDateStr
                  ? 'bg-[#293B35] text-[#F5F3ED] font-black shadow-xs'
                  : 'bg-white border border-[#EAE9DF] text-[#849681] hover:bg-[#EAE9DF]/60 hover:text-[#293B35]'
              }`}
              title="Show Last Day Orders (Yesterday)"
            >
              <span>⏪ Yesterday</span>
              <span className="text-[10px] opacity-80 font-mono">({yesterdayDateStr.slice(5)})</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterDate('')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filterDate === ''
                  ? 'bg-stone-800 text-white font-black shadow-xs'
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
              title="Show all historical records without date filter"
            >
              All Dates
            </button>

            <div className="flex items-center gap-1 bg-stone-100 px-2 py-1 rounded-xl border border-stone-200 text-xs">
              <span className="text-[10px] font-bold text-stone-500 uppercase">Custom:</span>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="bg-transparent font-bold text-stone-800 text-xs focus:outline-none cursor-pointer"
                title="Choose custom date to view history"
              />
            </div>
          </div>
        )}

        {/* 1. TOKEN ORDERS VIEW (GROUPED WITH ITEMS & TIME) */}
        {historyViewMode === 'trash' ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-50/70 border border-rose-200 rounded-2xl px-4 py-3">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-rose-900 flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  <span>Deleted Orders Trash ({groupedTrashedOrders.length})</span>
                </h4>
                <p className="text-[11px] text-rose-700/80">
                  Jo bhi punched order Pass PIN se delete hota hai wo yaha audit ke liye dikhta hai.
                </p>
              </div>
              {groupedTrashedOrders.length > 0 && onClearAllTrash && (
                <button
                  type="button"
                  onClick={onClearAllTrash}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Empty Trash (PIN)</span>
                </button>
              )}
            </div>

            {groupedTrashedOrders.length === 0 ? (
              <div className="bg-stone-50/80 rounded-2xl border border-dashed border-stone-300 p-8 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-stone-200 text-stone-500 flex items-center justify-center mx-auto">
                  <Trash2 className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-bold text-stone-800">Trash Khali Hai</h4>
                <p className="text-xs text-stone-500">
                  Koi bhi order delete karne par (Pass PIN ke baad) yaha par dikhayi dega.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groupedTrashedOrders.map((order) => {
                  const mode = classifySalePaymentMethod(order);
                  let badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                  let badgeLabel = '💵 Cash';
                  if (mode === 'online' || mode === 'upi') {
                    badgeClass = 'bg-sky-100 text-sky-800 border-sky-200';
                    badgeLabel = '📱 Counter UPI';
                  } else if (mode === 'khata' || mode === 'udhar') {
                    badgeClass = 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
                    badgeLabel = order.customerName ? `📒 Khata (${order.customerName})` : '📒 Khata';
                  } else if (mode === 'swiggy') {
                    badgeClass = 'bg-orange-100 text-orange-900 border-orange-300 font-black';
                    badgeLabel = '🟠 Swiggy';
                  } else if (mode === 'zomato') {
                    badgeClass = 'bg-rose-100 text-rose-900 border-rose-300 font-black';
                    badgeLabel = '🔴 Zomato';
                  }

                  let deletedTimeStr = '—';
                  if (order.deletedAt) {
                    try {
                      deletedTimeStr = new Date(order.deletedAt).toLocaleString([], {
                        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
                      });
                    } catch (e) {}
                  }

                  return (
                    <div
                      key={order.orderKey}
                      className="bg-rose-50/30 border border-rose-200 rounded-2xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-rose-100">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-stone-900 bg-white px-3 py-1 rounded-xl border border-rose-200 flex items-center gap-1.5">
                            <span className="text-rose-500">🗑️</span>
                            <span>{order.token}</span>
                          </span>
                          <span className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                          <span className="text-[11px] font-bold text-rose-700 bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200">
                            Deleted: {deletedTimeStr}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 justify-between sm:justify-end">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-stone-600 bg-white px-3 py-1.5 rounded-xl border border-stone-200">
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>{order.time}</span>
                            <span className="text-stone-300">•</span>
                            <span>{order.date}</span>
                          </div>
                          <span className="text-base font-black text-stone-800 font-mono line-through decoration-rose-500">
                            ₹{order.totalRevenue}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-stone-200 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-stone-800 truncate">{item.itemName}</div>
                              <div className="text-[10px] text-stone-500">
                                {item.quantitySold} × ₹{item.sellingPrice}
                              </div>
                            </div>
                            <span className="font-extrabold text-stone-700 shrink-0">₹{item.totalRevenue}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-100 text-xs">
                        <span className="text-stone-500 font-semibold">
                          Total {order.totalUnits} items
                        </span>
                        <div className="flex items-center gap-2">
                          {onRestoreTrashedSales && (
                            <button
                              type="button"
                              onClick={() => onRestoreTrashedSales(order.saleIds)}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl font-bold cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore Order</span>
                            </button>
                          )}
                          {onPermanentDeleteTrash && (
                            <button
                              type="button"
                              onClick={() => onPermanentDeleteTrash(order.saleIds)}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Forever (PIN)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : historyViewMode === 'tokens' ? (
          groupedTokenOrders.length === 0 ? (
            <div className="bg-stone-50/80 rounded-2xl border border-dashed border-stone-300 p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-stone-200 text-stone-600 flex items-center justify-center mx-auto text-xl font-bold shadow-inner">
                {orderStatusTab === 'active' ? '🟢' : '🎫'}
              </div>
              <div>
                <h4 className="text-sm font-bold text-stone-800">
                  {orderStatusTab === 'active' 
                    ? "Koi Active Order Running Nahi Hai"
                    : `No Completed Orders on ${filterDate === todayDateStr ? "Today" : filterDate === yesterdayDateStr ? "Yesterday" : filterDate || "Selected Filter"}`}
                </h4>
                <p className="text-xs text-stone-500 mt-0.5 max-w-md mx-auto leading-relaxed">
                  {orderStatusTab === 'active'
                    ? "Jab koi customer dish order karega aur aap punch karenge, toh order yaha Active Orders me rahega. Baad me customer aur dish add kare toh 'Edit / Add Items' karke usi same token me add kar sakte hain!"
                    : filterDate === todayDateStr 
                    ? "Aaj abhi tak koi order complete nahi hua hai. Bill print hone ke baad completed orders yaha dikhte hain."
                    : `Is date (${filterDate}) par koi completed order record nahi mila. Agar aapne kisi aur date me punch kiya tha toh upar date choose karein.`}
                </p>
              </div>
              {orderStatusTab === 'completed' && filterDate !== todayDateStr && (
                <button
                  type="button"
                  onClick={() => setFilterDate(todayDateStr)}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs rounded-xl cursor-pointer transition-colors shadow-xs"
                >
                  Show Today's Orders (Present Date)
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {groupedTokenOrders.map((order) => {
                const mode = classifySalePaymentMethod(order);
                let badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                let badgeLabel = '💵 Cash';

                if (mode === 'online' || mode === 'upi') {
                  badgeClass = 'bg-sky-100 text-sky-800 border-sky-200';
                  badgeLabel = '📱 Counter UPI';
                } else if (mode === 'khata' || mode === 'udhar') {
                  badgeClass = 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
                  badgeLabel = order.customerName ? `📒 Khata (${order.customerName})` : '📒 Khata';
                } else if (mode === 'swiggy') {
                  badgeClass = 'bg-orange-100 text-orange-900 border-orange-300 font-black';
                  badgeLabel = '🟠 Swiggy';
                } else if (mode === 'zomato') {
                  badgeClass = 'bg-rose-100 text-rose-900 border-rose-300 font-black';
                  badgeLabel = '🔴 Zomato';
                }

                return (
                  <div
                    key={order.orderKey}
                    className="bg-white hover:bg-stone-50/70 border border-stone-200 hover:border-amber-400/80 rounded-2xl p-4 sm:p-5 transition-all shadow-xs hover:shadow-md space-y-3"
                  >
                    {/* Token Card Header: Token Number, Channel Badge, Customer Note, Punch Time & Amount */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-stone-100">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm sm:text-base font-black text-stone-900 bg-stone-100 px-3 py-1 rounded-xl border border-stone-200 tracking-tight flex items-center gap-1.5">
                          <span className="text-amber-600">🎫</span>
                          <span>{order.token}</span>
                        </span>
                        <span className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                        {order.notes && (
                          <span className="text-xs text-stone-500 bg-stone-50 px-2.5 py-1 rounded-lg border border-stone-200 truncate max-w-xs">
                            Note: {order.notes}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        {/* 🕒 TIME OF PUNCH (exact punch time and punch date) */}
                        <div className="flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-stone-50 px-3 py-1.5 rounded-xl border border-stone-200">
                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="text-stone-900 font-extrabold">{order.time}</span>
                          <span className="text-stone-300 font-normal">•</span>
                          <span className="text-stone-500 font-medium">{order.date}</span>
                        </div>

                        {/* Bill Amount */}
                        <div className="text-right">
                          <span className="text-base sm:text-lg font-black text-emerald-700 font-mono">
                            ₹{order.totalRevenue}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Items List in this Token Order */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-2">
                        <span>Order Items ({order.totalUnits} {order.totalUnits === 1 ? 'item' : 'items'}):</span>
                        <span className="text-stone-400 font-medium lowercase">
                          {order.items.length} {order.items.length === 1 ? 'variety' : 'varieties'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {order.items.map((it, idx) => (
                          <div
                            key={`${it.saleId}-${idx}`}
                            className="inline-flex items-center gap-2 px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-800 shadow-2xs hover:bg-white transition-colors"
                          >
                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-900 flex items-center justify-center text-[11px] font-black">
                              {it.qty}
                            </span>
                            <span className="font-bold text-stone-900">{it.name}</span>
                            <span className="text-stone-400 font-medium text-[11px]">
                              (@₹{it.price}) = <strong className="text-stone-700 font-bold">₹{it.total}</strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Bar Footer */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-stone-100 text-xs">
                      <div className="text-[11px] flex items-center gap-1.5">
                        <span className="text-stone-500 font-medium">Status:</span>
                        {order.orderStatus === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-extrabold text-[11px] border border-emerald-300 shadow-2xs">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                            </span>
                            <span>🟢 Active / Running</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 font-bold text-[11px] border border-stone-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Completed & Billed</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {/* ✏️ Edit / Add Items: Sirf Active Orders par dikhega, Completed Orders me nahi */}
                        {order.orderStatus === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleStartEditOrder(order)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EAE9DF] hover:bg-[#C6D3C0] text-[#293B35] border border-[#C6D3C0] rounded-xl font-bold cursor-pointer transition-colors shadow-2xs active:scale-95"
                            title="Is active order me aur items add ya edit karein (Same token ID rahega)"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#293B35]" />
                            <span>✏️ Edit / Add Items</span>
                          </button>
                        )}

                        {/* 🖨️ Print Bill (If active, prints bill and completes the order) */}
                        <button
                          type="button"
                          onClick={() => {
                            if (order.orderStatus === 'active') {
                              handleCompleteOrderFromCard(order);
                            } else {
                              if (onOpenReceiptPrinter) {
                                onOpenReceiptPrinter({
                                  tokenOrBillNo: order.token,
                                  orderType: order.paymentMethod,
                                  items: order.items.map(i => ({ name: i.name, qty: i.qty, price: i.price, total: i.total })),
                                  subtotal: order.totalRevenue,
                                  totalAmount: order.totalRevenue,
                                  paymentMethod: order.paymentMethod,
                                  customerName: order.customerName,
                                  notes: order.notes,
                                  date: order.date,
                                  time: order.time
                                }, 'bill');
                              }
                            }
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-colors shadow-2xs active:scale-95 ${
                            order.orderStatus === 'active'
                              ? 'bg-[#293B35] hover:bg-[#1e2e29] text-white shadow-sm shadow-[#293B35]/25'
                              : 'bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200'
                          }`}
                          title={order.orderStatus === 'active' ? "Order Complete karein aur Thermal Bill Print karein" : "Thermal Receipt Reprint karein"}
                        >
                          <Printer className={`w-3.5 h-3.5 ${order.orderStatus === 'active' ? 'text-white' : 'text-stone-700'}`} />
                          <span>{order.orderStatus === 'active' ? '🖨️ Print Bill & Complete' : 'Print Bill'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteTokenOrder(order)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold cursor-pointer transition-colors active:scale-95"
                          title="Delete this order and restore stock"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* 2. ITEM-WISE TABLE VIEW (NOW INCLUDES EXACT PUNCH TIME COLUMN!) */
          filteredLogs.length === 0 ? (
            <p className="text-xs text-stone-400 py-8 text-center">No sales logged for the selected filter.</p>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-stone-950 text-amber-100 text-xs font-bold uppercase tracking-wider">
                      <th className="py-3.5 px-3">Date</th>
                      <th className="py-3.5 px-3">Time</th>
                      <th className="py-3.5 px-3">Token</th>
                      <th className="py-3.5 px-4">Item Name</th>
                      <th className="py-3.5 px-3">Category</th>
                      <th className="py-3.5 px-3 text-center">Channel</th>
                      <th className="py-3.5 px-3 text-center">Qty</th>
                      <th className="py-3.5 px-3 text-right">Price</th>
                      <th className="py-3.5 px-4 text-right">Revenue</th>
                      <th className="py-3.5 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 text-stone-700">
                    {filteredLogs.map((sale) => {
                      const mode = classifySalePaymentMethod(sale);
                      
                      let badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                      let badgeLabel = '💵 Cash';

                      if (mode === 'online' || mode === 'upi') {
                        badgeClass = 'bg-sky-100 text-sky-800 border-sky-200';
                        badgeLabel = '📱 Counter UPI';
                      } else if (mode === 'khata' || mode === 'udhar') {
                        badgeClass = 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
                        badgeLabel = sale.customerName ? `📒 Khata (${sale.customerName})` : '📒 Khata';
                      } else if (mode === 'swiggy') {
                        badgeClass = 'bg-orange-100 text-orange-900 border-orange-300 font-black';
                        badgeLabel = '🟠 Swiggy';
                      } else if (mode === 'zomato') {
                        badgeClass = 'bg-rose-100 text-rose-900 border-rose-300 font-black';
                        badgeLabel = '🔴 Zomato';
                      }

                      let saleTime = sale.time || sale.orderTime || '—';
                      if (saleTime === '—' && sale.createdAt) {
                        try {
                          saleTime = new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        } catch (e) {
                          saleTime = '—';
                        }
                      }

                      return (
                        <tr key={sale.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-3 px-3 text-xs font-semibold text-stone-500 whitespace-nowrap">{sale.date}</td>
                          <td className="py-3 px-3 text-xs font-bold text-stone-800 whitespace-nowrap">
                            <span className="flex items-center gap-1 text-stone-700">
                              <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>{saleTime}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-extrabold text-stone-900 bg-stone-100 px-1.5 py-0.5 rounded text-xs">
                              {sale.platformOrderId || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-stone-900">{sale.itemName}</div>
                            {sale.notes && <div className="text-[10px] text-stone-400">{sale.notes}</div>}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 font-semibold text-xs text-stone-700">
                              {sale.category || 'General'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1 border ${badgeClass}`}>
                              {badgeLabel}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-stone-900">
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                              {sale.quantitySold}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right text-stone-600 font-medium">₹{sale.sellingPrice}</td>
                          <td className="py-3 px-4 text-right font-extrabold text-emerald-700">₹{sale.totalRevenue}</td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenReceiptPrinter && onOpenReceiptPrinter(sale, 'bill')}
                                className="p-1.5 text-stone-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                                title="Thermal Bill Print Karein (58mm / 80mm)"
                              >
                                <Printer className="w-3.5 h-3.5 text-amber-600" />
                              </button>
                              <button
                                onClick={() => onDeleteSale(sale.id)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="Delete sale log entry"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden space-y-2.5">
                {filteredLogs.map((sale) => {
                  const mode = classifySalePaymentMethod(sale);
                  let badgeClass = 'bg-emerald-100 text-emerald-800';
                  let badgeLabel = '💵 Cash';

                  if (mode === 'online' || mode === 'upi') {
                    badgeClass = 'bg-sky-100 text-sky-800';
                    badgeLabel = '📱 UPI';
                  } else if (mode === 'khata' || mode === 'udhar') {
                    badgeClass = 'bg-amber-100 text-amber-900 border border-amber-300';
                    badgeLabel = sale.customerName ? `📒 Khata (${sale.customerName})` : '📒 Khata';
                  } else if (mode === 'swiggy') {
                    badgeClass = 'bg-orange-100 text-orange-900';
                    badgeLabel = '🟠 Swiggy';
                  } else if (mode === 'zomato') {
                    badgeClass = 'bg-rose-100 text-rose-900';
                    badgeLabel = '🔴 Zomato';
                  }

                  let saleTime = sale.time || sale.orderTime || '—';
                  if (saleTime === '—' && sale.createdAt) {
                    try {
                      saleTime = new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    } catch (e) {
                      saleTime = '—';
                    }
                  }

                  return (
                    <div key={sale.id} className="p-3 bg-stone-50/70 border border-stone-200 rounded-2xl flex items-center justify-between gap-3 shadow-2xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-stone-900 text-xs sm:text-sm truncate">{sale.itemName}</h4>
                          <span className="text-[9px] font-semibold text-stone-500 bg-white px-1.5 py-0.5 rounded border border-stone-200">
                            {sale.category || 'General'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-stone-500 mt-1 flex-wrap">
                          <span className="font-bold text-stone-700 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-600" />
                            {saleTime}
                          </span>
                          <span>•</span>
                          <span>{sale.date}</span>
                          <span>•</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                          {sale.platformOrderId && (
                            <span className="text-[10px] text-stone-600 font-bold bg-stone-200/60 px-1 rounded">
                              {sale.platformOrderId}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="font-black text-emerald-700 text-sm sm:text-base">₹{sale.totalRevenue}</div>
                          <span className="text-[10px] text-stone-500">{sale.quantitySold} × ₹{sale.sellingPrice}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenReceiptPrinter && onOpenReceiptPrinter(sale, 'bill')}
                            className="p-1.5 text-stone-500 hover:text-amber-600 hover:bg-amber-50 rounded-xl transition-colors cursor-pointer"
                            title="Thermal Bill Print Karein"
                          >
                            <Printer className="w-3.5 h-3.5 text-amber-600" />
                          </button>
                          <button
                            onClick={() => onDeleteSale(sale.id)}
                            className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                            title="Delete sale log"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )
        )}
      </div>

      {/* MODAL 1: PUNCH ONLINE ORDER (OFFERS & CUSTOM PRICES) */}
      <OnlineOrderPunchModal
        isOpen={isOnlinePunchOpen}
        onClose={() => setIsOnlinePunchOpen(false)}
        menuItems={menuItems}
        inventoryItems={inventoryItems}
        onAddSale={onAddSale}
        onAddBatchSales={onAddBatchSales}
      />

      {/* MODAL 2: SWIGGY & ZOMATO WEEKLY PAYOUT SETTLEMENTS */}
      <AggregatorSettlementModal
        isOpen={isSettlementModalOpen}
        onClose={() => setIsSettlementModalOpen(false)}
        salesLogs={salesLogs}
        settlements={settlements}
        initialPlatform={settlementPlatform}
        initialTab={settlementTab}
        onAddSettlement={onAddSettlement}
        onDeleteSettlement={onDeleteSettlement}
        onClearAllSettlements={onClearAllSettlements}
        onDeleteSale={onDeleteSale}
        onUpdateSale={onUpdateSale}
        onAddExpense={onAddExpense}
      />

    </div>
  );
}
