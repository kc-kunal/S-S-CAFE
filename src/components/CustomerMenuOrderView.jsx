import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  X,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  UtensilsCrossed,
  ArrowLeft,
  Smartphone,
  Store,
  LayoutGrid,
  List,
  ShieldCheck,
  Receipt,
  ChevronRight,
  AlertCircle,
  XCircle,
  Download,
  QrCode,
} from 'lucide-react';
import { checkItemStock } from '../utils/storage';
import { getItemImageUrl, isItemVeg, DEFAULT_FOOD_IMAGE } from '../utils/foodImages';
import {
  buildUpiPaymentUri,
  resolveEffectiveUpiId,
  resolveCustomUpiQrUrl,
  generateDynamicUpiQrDataUrl,
  isRestrictedMerchantUpiId,
} from '../utils/thermalPrinter';

const TRACKING_STEPS = [
  {
    key: 'pending',
    label: 'Order Placed',
    sublabel: 'Sent to counter & kitchen',
    icon: Receipt,
  },
  {
    key: 'preparing',
    label: 'Accepted & Preparing',
    sublabel: 'Chef is freshly preparing your order',
    icon: ChefHat,
  },
  {
    key: 'served',
    label: 'Ready & Served',
    sublabel: 'Served at your table — enjoy!',
    icon: UtensilsCrossed,
  },
  {
    key: 'billed',
    label: 'Completed & Billed',
    sublabel: 'Bill settled — thank you for visiting!',
    icon: CheckCircle2,
  },
];

const STATUS_RANK = {
  pending: 0,
  preparing: 1,
  served: 2,
  billed: 3,
};

function getItemPrice(item) {
  const raw = item?.sellingPrice ?? item?.price ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function getOrderTimestampMs(order) {
  if (!order?.createdAt) return 0;
  const ts = new Date(order.createdAt).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export default function CustomerMenuOrderView({
  tableNumber = '1',
  menuItems = [],
  inventoryItems = [],
  diningOrders = [],
  cafeProfile = null,
  onSubmitOrder,
  onCancelOrder,
  onUpdatePaymentStatus,
  onPollOrderStatus,
  onSwitchToAdmin,
  cafeName = 'S&S Cafe',
}) {
  const normalizedTable = String(tableNumber || '1').replace(/^table\s*/i, '');
  const cafeIdKey = cafeProfile?.cafeId || 'default';
  const storageKey = `cafe_qr_active_order_${cafeIdKey}_t${normalizedTable}`;

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [cart, setCart] = useState({}); // { itemId: { item, quantity } }
  const [showCartModal, setShowCartModal] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [paymentPreference, setPaymentPreference] = useState('Pay at Counter'); // 'Pay at Counter' | 'Pay Now via UPI'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [previewItem, setPreviewItem] = useState(null);

  // Tracking & Payment states
  const [trackedSnapshot, setTrackedSnapshot] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.savedAt && Date.now() - parsed.savedAt > 8 * 60 * 60 * 1000) {
        localStorage.removeItem(storageKey);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [showTrackerScreen, setShowTrackerScreen] = useState(() => Boolean(trackedSnapshot));
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [upiAppOpened, setUpiAppOpened] = useState(false);
  const [showCustomerCancelBox, setShowCustomerCancelBox] = useState(false);
  const [customerCancelReason, setCustomerCancelReason] = useState('Changed mind');
  const [cancellingMobile, setCancellingMobile] = useState(false);

  // Sync trackedSnapshot with localStorage
  useEffect(() => {
    try {
      if (trackedSnapshot) {
        localStorage.setItem(storageKey, JSON.stringify(trackedSnapshot));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [trackedSnapshot, storageKey]);

  // Scoped order status polled via `/api/qr/status` using per-order orderSecret
  const [polledOrder, setPolledOrder] = useState(null);

  useEffect(() => {
    const orderId = trackedSnapshot?.orderId;
    const orderSecret = trackedSnapshot?.orderSecret;
    const status = polledOrder?.status || trackedSnapshot?.status;
    if (!orderId || !orderSecret || !onPollOrderStatus) return;
    if (status === 'billed' || status === 'cancelled') return;

    let stopped = false;
    const poll = async () => {
      try {
        const latest = await onPollOrderStatus(orderId, orderSecret);
        if (!stopped && latest) {
          setPolledOrder(latest);
        }
      } catch {
        // ignore transient network errors during polling
      }
    };

    poll();
    const timer = setInterval(poll, 5000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [trackedSnapshot?.orderId, trackedSnapshot?.orderSecret, onPollOrderStatus, polledOrder?.status, trackedSnapshot?.status]);

  // Resolve live order from polled scoped status or Firestore/App state `diningOrders`
  const liveSyncedOrder = useMemo(() => {
    if (!trackedSnapshot) return null;
    if (polledOrder && String(polledOrder.id) === String(trackedSnapshot.orderId)) {
      return polledOrder;
    }
    const tableOrders = (diningOrders || []).filter(
      (o) => String(o.tableNumber).replace(/^table\s*/i, '') === normalizedTable
    );
    if (tableOrders.length === 0) return null;

    if (trackedSnapshot.orderId) {
      const exact = tableOrders.find((o) => String(o.id) === String(trackedSnapshot.orderId));
      if (exact) return exact;
    }

    const snapTs = trackedSnapshot.createdAt || 0;
    const candidates = tableOrders
      .map((o) => ({ order: o, ts: getOrderTimestampMs(o) }))
      .filter(({ ts }) => ts >= snapTs - 30000)
      .sort((a, b) => b.ts - a.ts);

    if (candidates.length > 0) {
      const sameTotal = candidates.find(
        ({ order }) => Math.abs(Number(order.totalAmount || 0) - Number(trackedSnapshot.totalAmount || 0)) < 0.5
      );
      return (sameTotal || candidates[0]).order;
    }

    return null;
  }, [diningOrders, normalizedTable, trackedSnapshot, polledOrder]);

  // Combined view object for tracker & payment screen
  const activeOrderView = useMemo(() => {
    if (!trackedSnapshot && !liveSyncedOrder) return null;
    const status = liveSyncedOrder?.status || trackedSnapshot?.status || 'pending';
    const totalAmount = Number(liveSyncedOrder?.totalAmount ?? trackedSnapshot?.totalAmount ?? 0);
    const items = liveSyncedOrder?.items?.length ? liveSyncedOrder.items : (trackedSnapshot?.items || []);
    const pref = liveSyncedOrder?.paymentPreference || trackedSnapshot?.paymentPreference || 'Pay at Counter';
    return {
      id: liveSyncedOrder?.id || trackedSnapshot?.orderId || '',
      orderSecret: trackedSnapshot?.orderSecret || '',
      tableNumber: liveSyncedOrder?.tableNumber || normalizedTable,
      status,
      totalAmount,
      items,
      paymentPreference: pref,
      customerName: liveSyncedOrder?.customerName || trackedSnapshot?.customerName || '',
      customerPhone: liveSyncedOrder?.customerPhone || trackedSnapshot?.customerPhone || '',
      customerNotes: liveSyncedOrder?.customerNotes || trackedSnapshot?.customerNotes || '',
      paymentStatus: liveSyncedOrder?.paymentStatus || trackedSnapshot?.paymentStatus || 'pending',
      paymentVerified: Boolean(liveSyncedOrder?.paymentVerified),
      cancelReason: liveSyncedOrder?.cancelReason || trackedSnapshot?.cancelReason || '',
      cancelledBy: liveSyncedOrder?.cancelledBy || trackedSnapshot?.cancelledBy || '',
      createdAt: liveSyncedOrder?.createdAt || trackedSnapshot?.createdAt,
      isSynced: Boolean(liveSyncedOrder),
    };
  }, [trackedSnapshot, liveSyncedOrder, normalizedTable]);

  // Close mobile cancel box immediately if counter moves order into preparing or beyond
  useEffect(() => {
    if (activeOrderView && activeOrderView.status !== 'pending' && showCustomerCancelBox) {
      setShowCustomerCancelBox(false);
    }
  }, [activeOrderView?.status, showCustomerCancelBox]);

  const effectiveUpiId = useMemo(
    () => resolveEffectiveUpiId(cafeProfile?.upiId || '', cafeProfile),
    [cafeProfile]
  );

  const isRestrictedMerchant = useMemo(
    () => isRestrictedMerchantUpiId(effectiveUpiId),
    [effectiveUpiId]
  );

  const customQrUrl = useMemo(
    () => resolveCustomUpiQrUrl({ ...(cafeProfile || {}), upiId: effectiveUpiId || cafeProfile?.upiId }),
    [cafeProfile, effectiveUpiId]
  );

  const upiPaymentUri = useMemo(() => {
    if (!activeOrderView || !effectiveUpiId || activeOrderView.totalAmount <= 0) return '';
    const refLabel = activeOrderView.id
      ? `TBL${normalizedTable}-${String(activeOrderView.id).slice(-5)}`
      : `TBL${normalizedTable}`;
    return buildUpiPaymentUri(
      effectiveUpiId,
      cafeName,
      activeOrderView.totalAmount,
      refLabel,
      cafeProfile
    );
  }, [activeOrderView, effectiveUpiId, cafeName, normalizedTable, cafeProfile]);

  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState('');
  useEffect(() => {
    let cancelled = false;
    if (!activeOrderView || activeOrderView.totalAmount <= 0 || isRestrictedMerchant || !effectiveUpiId) {
      setDynamicQrDataUrl('');
      return;
    }
    const refLabel = activeOrderView.id
      ? `TBL${normalizedTable}-${String(activeOrderView.id).slice(-5)}`
      : `TBL${normalizedTable}`;
    generateDynamicUpiQrDataUrl(effectiveUpiId, cafeName, activeOrderView.totalAmount, refLabel, cafeProfile)
      .then((url) => {
        if (!cancelled) setDynamicQrDataUrl(url || '');
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrderView?.id, activeOrderView?.totalAmount, effectiveUpiId, cafeName, normalizedTable, cafeProfile, isRestrictedMerchant]);

  const displayQrUrl = isRestrictedMerchant
    ? (customQrUrl || dynamicQrDataUrl)
    : (dynamicQrDataUrl || customQrUrl);

  const markUpiPaymentInitiated = async () => {
    setUpiAppOpened(true);
    setTrackedSnapshot((prev) => (prev ? { ...prev, paymentStatus: 'initiated' } : prev));
    if (activeOrderView?.id && onUpdatePaymentStatus) {
      try {
        await Promise.race([
          onUpdatePaymentStatus(activeOrderView.id, 'initiated', activeOrderView.orderSecret),
          new Promise((resolve) => setTimeout(resolve, 500))
        ]);
      } catch {
        // ignore network delay when switching to UPI app
      }
    }
  };

  const categories = useMemo(() => {
    const cats = new Set(menuItems.map((i) => i.category).filter(Boolean));
    return ['All', ...Array.from(cats)];
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (vegOnly && !isItemVeg(item)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.name?.toLowerCase().includes(q);
        const matchCat = item.category?.toLowerCase().includes(q);
        const matchDesc = item.description?.toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchDesc) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegOnly, searchQuery]);

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const cartCount = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartEntries]
  );
  const cartTotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + getItemPrice(entry.item) * entry.quantity, 0),
    [cartEntries]
  );

  const updateCartQuantity = (item, delta) => {
    if (delta > 0 && item?.isAvailable === false) return;
    setCart((prev) => {
      const existing = prev[item.id];
      const nextQty = (existing ? existing.quantity : 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return {
        ...prev,
        [item.id]: { item, quantity: nextQty },
      };
    });
  };

  const handlePlaceOrder = async () => {
    if (cartEntries.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError('');

    const nowDate = new Date();
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const orderItems = cartEntries.map(({ item, quantity }) => {
      const unitPrice = getItemPrice(item);
      return {
        id: item.id,
        name: item.name,
        price: unitPrice,
        sellingPrice: unitPrice,
        costPrice: Number(item.costPrice || 0),
        category: item.category || '',
        quantity,
        total: Number((unitPrice * quantity).toFixed(2)),
      };
    });

    const payload = {
      id: orderId,
      tableNumber: normalizedTable,
      items: orderItems,
      totalAmount: Number(cartTotal.toFixed(2)),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerNotes: customerNotes.trim(),
      paymentPreference,
      status: 'pending',
      createdAt: nowDate.toISOString(),
      date: nowDate.toISOString().split('T')[0],
    };

    try {
      let submitResult = null;
      if (onSubmitOrder) {
        submitResult = await onSubmitOrder(payload);
      }
      const serverOrder = submitResult?.order || null;
      const serverSecret = submitResult?.orderSecret || '';
      const resolvedOrderId = serverOrder?.id || orderId;
      const snapshot = {
        orderId: resolvedOrderId,
        orderSecret: serverSecret,
        tableNumber: serverOrder?.tableNumber || normalizedTable,
        totalAmount: Number(serverOrder?.totalAmount ?? payload.totalAmount),
        items: serverOrder?.items?.length ? serverOrder.items : orderItems,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        customerNotes: payload.customerNotes,
        paymentPreference: serverOrder?.paymentPreference || payload.paymentPreference,
        status: serverOrder?.status || 'pending',
        createdAt: nowDate.getTime(),
        savedAt: Date.now(),
      };
      setPolledOrder(serverOrder || null);
      setTrackedSnapshot(snapshot);
      setCart({});
      setCustomerNotes('');
      setShowCartModal(false);
      setJustSubmitted(true);
      setShowTrackerScreen(true);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to place order right now. Please try again or inform counter staff.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomerCancel = async () => {
    if (!activeOrderView || cancellingMobile || activeOrderView.status !== 'pending') return;
    const reasonText = (customerCancelReason || '').trim() || 'Cancelled by customer';
    setCancellingMobile(true);
    try {
      if (activeOrderView.id && onCancelOrder) {
        await onCancelOrder(activeOrderView.id, reasonText, 'customer', activeOrderView.orderSecret);
      }
      setTrackedSnapshot((prev) =>
        prev
          ? {
              ...prev,
              status: 'cancelled',
              cancelReason: reasonText,
              cancelledBy: 'customer',
            }
          : prev
      );
      setShowCustomerCancelBox(false);
    } finally {
      setCancellingMobile(false);
    }
  };

  const handleClearTrackerAndBrowse = () => {
    setTrackedSnapshot(null);
    setPolledOrder(null);
    setJustSubmitted(false);
    setShowCustomerCancelBox(false);
    setUpiAppOpened(false);
    setShowTrackerScreen(false);
  };

  const isCancelled = activeOrderView?.status === 'cancelled';
  const currentRank = STATUS_RANK[activeOrderView?.status || 'pending'] ?? 0;
  const currentStepInfo = TRACKING_STEPS[currentRank] || TRACKING_STEPS[0];
  const isPaidMarked = Boolean(activeOrderView?.paymentVerified);
  const isBilled = activeOrderView?.status === 'billed';

  // ============================================================================
  // THANK YOU + LIVE ORDER TRACKER + UPI PAYMENT VIEW
  // ============================================================================
  if (showTrackerScreen && activeOrderView) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F3F4F6] text-[#1F2937] pb-10">
        <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E5E7EB] shadow-sm">
          <div className="max-w-2xl mx-auto px-3 sm:px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowTrackerScreen(false)}
                className="w-9 h-9 rounded-xl bg-[#F5F6F8] hover:bg-[#E5E7EB]/60 border border-[#E5E7EB] flex items-center justify-center text-[#1D2530] transition-colors shrink-0"
                title="Back to Menu"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-sm sm:text-base text-[#1F2937] truncate">
                  {cafeName}
                </h1>
                <p className="text-[11px] sm:text-xs text-[#6B7280] flex items-center gap-1.5 truncate">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#047857] animate-pulse shrink-0" />
                  Live Tracker • Table #{normalizedTable}
                </p>
              </div>
            </div>

            <span className="px-2.5 sm:px-3 py-1 rounded-full bg-[#FDF5F6] text-[#C52031] border border-[#F5C6CB] text-[11px] sm:text-xs font-bold shrink-0">
              Table #{normalizedTable}
            </span>
          </div>
        </header>

        <main className="max-w-2xl mx-auto px-3 sm:px-4 pt-4 space-y-3.5">
          {/* Thank You / Cancellation Hero Card */}
          {isCancelled ? (
            <section className="bg-[#FFFFFF] border border-[#F5C6CB] rounded-2xl p-4 sm:p-5 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-[#C52031]" />
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FDF5F6] border border-[#F5C6CB] flex items-center justify-center text-[#C52031] shrink-0">
                  <XCircle className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading font-bold text-base sm:text-lg text-[#C52031]">
                      Order Cancelled — Sorry for the Inconvenience
                    </h2>
                    <span className="text-[10px] sm:text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border bg-[#FDF5F6] text-[#C52031] border-[#F5C6CB]">
                      Cancelled
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#4B5563]">
                    We sincerely apologize for the inconvenience caused. Your order for{' '}
                    <strong className="text-[#1F2937]">Table #{normalizedTable}</strong> (₹{activeOrderView.totalAmount.toFixed(2)}) has been cancelled
                    {activeOrderView.cancelledBy === 'customer' ? ' as requested.' : ' by the counter.'}
                  </p>
                  <div className="p-3 rounded-xl bg-[#FDF5F6] border border-[#F5C6CB] text-xs text-[#7F1D1D]">
                    <strong className="uppercase text-[10px] tracking-wider block text-[#C52031] mb-0.5">
                      Cancellation Reason:
                    </strong>
                    <span>{activeOrderView.cancelReason || 'Order could not be fulfilled at this moment.'}</span>
                  </div>
                  <p className="text-xs text-[#6B7280]">
                    Please feel free to browse the menu and place a fresh order or speak with our counter staff.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#C52031] via-[#E11D48] to-[#047857]" />
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#047857] shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading font-bold text-base sm:text-lg text-[#1F2937]">
                      {justSubmitted
                        ? 'Thank You! Order Placed'
                        : isBilled
                          ? 'Thank You for Dining With Us!'
                          : 'Your Order Status'}
                    </h2>
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                        isBilled
                          ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                          : activeOrderView.status === 'served'
                            ? 'bg-[#F5F6F8] text-[#1D2530] border-[#E5E7EB]'
                            : activeOrderView.status === 'preparing'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-[#FDF5F6] text-[#C52031] border-[#F5C6CB]'
                      }`}
                    >
                      {currentStepInfo.label}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#4B5563] mt-1">
                    {activeOrderView.customerName
                      ? `Hi ${activeOrderView.customerName}, order received for `
                      : 'Order received for '}
                    <strong className="text-[#1F2937]">Table #{normalizedTable}</strong>
                    {' • '}
                    <strong className="text-[#C52031] font-heading">
                      ₹{activeOrderView.totalAmount.toFixed(2)}
                    </strong>
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1">{currentStepInfo.sublabel}</p>
                </div>
              </div>
            </section>
          )}

          {/* Live 4-Step Order Tracker (Hidden when cancelled) */}
          {!isCancelled && (
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading font-bold text-xs sm:text-sm text-[#1F2937] uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#C52031] shrink-0" />
                Live Kitchen Progress
              </h3>
              <span className="text-[11px] font-medium text-[#047857] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#047857] animate-ping" />
                Live Sync
              </span>
            </div>

            <div className="space-y-4">
              {TRACKING_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const isDone = idx < currentRank || (idx === 3 && currentRank === 3);
                const isCurrent = idx === currentRank && currentRank < 3;
                const isUpcoming = idx > currentRank;

                return (
                  <div key={step.key} className="flex items-start gap-3 relative">
                    {idx < TRACKING_STEPS.length - 1 && (
                      <div
                        className={`absolute left-[17px] top-9 bottom-[-14px] w-0.5 ${
                          idx < currentRank ? 'bg-[#047857]' : 'bg-[#E5E7EB]'
                        }`}
                      />
                    )}

                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border-2 z-10 transition-colors ${
                        isDone
                          ? 'bg-[#047857] border-[#047857] text-white'
                          : isCurrent
                            ? 'bg-[#FDF5F6] border-[#C52031] text-[#C52031] ring-4 ring-[#C52031]/10'
                            : 'bg-[#F5F6F8] border-[#E5E7EB] text-[#9CA3AF]'
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </div>

                    <div className="pt-0.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={`font-heading font-semibold text-sm ${
                            isUpcoming ? 'text-[#9CA3AF]' : 'text-[#1F2937]'
                          }`}
                        >
                          {step.label}
                        </p>
                        {isCurrent && (
                          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#C52031] text-white">
                            In Progress
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-0.5 ${isUpcoming ? 'text-[#9CA3AF]' : 'text-[#6B7280]'}`}>
                        {step.sublabel}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mobile Cancel Order while still Pending; locked once Preparing or later */}
            {activeOrderView.status === 'pending' && onCancelOrder ? (
              <div className="mt-4 pt-3.5 border-t border-[#E5E7EB]">
                {!showCustomerCancelBox ? (
                  <button
                    type="button"
                    onClick={() => setShowCustomerCancelBox(true)}
                    className="text-xs font-semibold text-[#C52031] hover:underline flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Need to cancel this order? Cancel Order
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-[#FDF5F6] border border-[#F5C6CB] space-y-2.5">
                    <p className="text-xs font-bold text-[#1F2937]">Cancel Reason:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {['Changed mind', 'Ordered by mistake', 'Want to modify items'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCustomerCancelReason(preset)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            customerCancelReason === preset
                              ? 'bg-[#C52031] text-white border-[#C52031]'
                              : 'bg-white text-[#4B5563] border-[#E5E7EB]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customerCancelReason}
                      onChange={(e) => setCustomerCancelReason(e.target.value)}
                      placeholder="Enter cancel reason..."
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#E5E7EB] text-xs focus:border-[#C52031] focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCustomerCancelBox(false)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-semibold text-[#4B5563]"
                      >
                        Keep Order
                      </button>
                      <button
                        type="button"
                        onClick={handleCustomerCancel}
                        disabled={cancellingMobile}
                        className="px-3 py-1.5 rounded-lg bg-[#C52031] text-white text-xs font-bold disabled:opacity-60"
                      >
                        {cancellingMobile ? 'Cancelling...' : 'Confirm Cancel'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (activeOrderView.status === 'preparing' || activeOrderView.status === 'served') ? (
              <div className="mt-4 pt-3 border-t border-[#E5E7EB] flex items-center gap-2 text-[11px] text-[#6B7280]">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  {activeOrderView.status === 'preparing'
                    ? 'Order is now being prepared — cancellation is no longer available.'
                    : 'Order has been served — you can pay via UPI below or at the counter.'}
                </span>
              </div>
            ) : null}
          </section>
          )}

          {/* Payment Options Section (Hidden when cancelled — UPI App Button ONLY, no QR/UPI ID exposed) */}
          {!isCancelled && (
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-heading font-bold text-xs sm:text-sm text-[#1F2937] uppercase tracking-wider flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#C52031] shrink-0" />
                  Payment Options
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5 truncate">
                  Mode: <strong className="text-[#1F2937]">{activeOrderView.paymentPreference}</strong>
                </p>
              </div>
              <span className="font-heading font-bold text-base sm:text-lg text-[#C52031] shrink-0">
                ₹{activeOrderView.totalAmount.toFixed(2)}
              </span>
            </div>

            {isBilled || isPaidMarked ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-xs sm:text-sm">
                <ShieldCheck className="w-5 h-5 text-[#047857] shrink-0" />
                <div>
                  <p className="font-bold">Payment Completed & Order Marked Done</p>
                  <p className="text-xs text-emerald-800">
                    Counter bill has been triggered for Table #{normalizedTable}. Thank you for visiting!
                  </p>
                </div>
              </div>
            ) : (displayQrUrl || (effectiveUpiId && upiPaymentUri && !isRestrictedMerchant)) ? (
              <div className="space-y-3">
                {(activeOrderView.paymentStatus === 'cancelled' || activeOrderView.paymentStatus === 'failed') && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-[#C52031] shrink-0" />
                    <span>Previous payment was cancelled / not completed. You can retry below or pay at counter.</span>
                  </div>
                )}

                {displayQrUrl && (
                  <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E5E7EB] flex flex-col items-center text-center space-y-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FDF5F6] border border-[#F5C6CB] text-[#C52031] text-xs font-bold">
                      <QrCode className="w-3.5 h-3.5" />
                      <span>
                        {isRestrictedMerchant
                          ? `Scan & Pay ₹${activeOrderView.totalAmount.toFixed(2)}`
                          : `₹${activeOrderView.totalAmount.toFixed(2)} Auto-Filled QR`}
                      </span>
                    </div>

                    <div className="bg-white p-2.5 rounded-xl border border-[#E5E7EB] shadow-sm">
                      <img
                        src={displayQrUrl}
                        alt="Cafe UPI Payment QR"
                        className="w-44 h-44 object-contain"
                      />
                    </div>

                    <p className="text-[11px] text-[#4B5563] max-w-xs">
                      {isRestrictedMerchant
                        ? `Save QR below & upload from Gallery in Paytm / GPay / PhonePe, and enter ₹${activeOrderView.totalAmount.toFixed(2)} (₹0 fee).`
                        : 'Scan with any UPI app or save QR to pay from Gallery.'}
                    </p>

                    <a
                      href={displayQrUrl}
                      download={`Pay_Table_${normalizedTable}_Rs${activeOrderView.totalAmount.toFixed(0)}.png`}
                      onClick={markUpiPaymentInitiated}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1D2530] hover:bg-[#0C1620] text-white font-heading font-bold text-xs shadow-sm transition-colors"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Save QR to Pay from UPI Gallery</span>
                    </a>
                  </div>
                )}

                {effectiveUpiId && upiPaymentUri && !isRestrictedMerchant && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markUpiPaymentInitiated();
                      window.location.href = upiPaymentUri;
                    }}
                    className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-xs sm:text-sm shadow-sm transition-colors text-center cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>Pay ₹{activeOrderView.totalAmount.toFixed(2)} via UPI App</span>
                  </button>
                )}

                {(upiAppOpened || activeOrderView.paymentStatus === 'initiated') && (
                  <button
                    type="button"
                    onClick={() => {
                      setUpiAppOpened(false);
                      setTrackedSnapshot((prev) => (prev ? { ...prev, paymentStatus: 'cancelled' } : prev));
                      if (activeOrderView.id && onUpdatePaymentStatus) {
                        onUpdatePaymentStatus(activeOrderView.id, 'cancelled', activeOrderView.orderSecret);
                      }
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-[#F5F6F8] hover:bg-[#E5E7EB]/70 border border-[#E5E7EB] text-[#4B5563] font-semibold text-[11px] text-center transition-colors cursor-pointer"
                  >
                    UPI Payment Cancelled / Failed? Tap to Notify Staff
                  </button>
                )}

                <p className="text-[11px] text-[#6B7280] text-center">
                  {upiAppOpened || activeOrderView.paymentStatus === 'initiated'
                    ? 'Payment started — once you pay, counter staff will verify and send/print your bill.'
                    : 'Zero-fee direct UPI QR payment. Counter staff will verify & issue your bill.'}
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] flex items-center gap-3 text-xs sm:text-sm text-[#4B5563]">
                <Store className="w-5 h-5 text-[#C52031] shrink-0" />
                <span>
                  Please pay <strong className="text-[#1F2937]">₹{activeOrderView.totalAmount.toFixed(2)}</strong> at the counter via Cash, Card, or UPI.
                </span>
              </div>
            )}
          </section>
          )}

          {/* Order Items Summary */}
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-sm">
            <h3 className="font-heading font-bold text-xs sm:text-sm text-[#1F2937] uppercase tracking-wider mb-3">
              Ordered Items ({activeOrderView.items.reduce((s, i) => s + Number(i.quantity || 1), 0)})
            </h3>
            <div className="divide-y divide-[#E5E7EB]">
              {activeOrderView.items.map((item, idx) => (
                <div key={`${item.id || item.name}-${idx}`} className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-[#F5F6F8] border border-[#E5E7EB] font-bold text-xs text-[#1D2530] shrink-0">
                      {item.quantity}x
                    </span>
                    <span className="font-medium text-[#1F2937] truncate">{item.name}</span>
                  </div>
                  <span className="font-heading font-semibold text-[#1F2937] shrink-0">
                    ₹{(Number(item.price ?? item.sellingPrice ?? 0) * Number(item.quantity || 1)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            {activeOrderView.customerNotes && (
              <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong className="uppercase text-[10px] tracking-wider block">Your Note:</strong>
                "{activeOrderView.customerNotes}"
              </div>
            )}
          </section>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setJustSubmitted(false);
                setShowTrackerScreen(false);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#F5F6F8] border border-[#E5E7EB] text-[#1D2530] font-heading font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4 text-[#C52031]" />
              Order More Items
            </button>
            {(isBilled || isCancelled) && (
              <button
                type="button"
                onClick={handleClearTrackerAndBrowse}
                className="flex-1 py-3 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
              >
                {isCancelled ? 'Order Something Else' : 'Start Fresh Order'}
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // CUSTOMER DIGITAL MENU VIEW (MOBILE-FIRST RESPONSIVE LIGHT POS THEME)
  // ============================================================================
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#F3F4F6] text-[#1F2937] pb-28 selection:bg-[#FDF5F6] selection:text-[#C52031]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E5E7EB] shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-3 pb-2.5 space-y-2.5">
          {/* Brand Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#C52031] text-white flex items-center justify-center shadow-sm shrink-0">
                <UtensilsCrossed className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-base sm:text-lg text-[#1F2937] leading-tight truncate">
                  {cafeName}
                </h1>
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[#6B7280] truncate">
                  <span className="font-bold text-[#C52031] shrink-0">
                    Table #{normalizedTable}
                  </span>
                  <span>•</span>
                  <span className="truncate">Digital Menu</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* View Toggle (Visible on Mobile & Desktop) */}
              <div className="flex items-center bg-[#F5F6F8] border border-[#E5E7EB] rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#FFFFFF] text-[#C52031] shadow-sm'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                  title="Grid View"
                  aria-label="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#FFFFFF] text-[#C52031] shadow-sm'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                  title="List View"
                  aria-label="List View"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>

              {onSwitchToAdmin && (
                <button
                  type="button"
                  onClick={onSwitchToAdmin}
                  className="px-2.5 py-1.5 rounded-xl bg-[#F5F6F8] hover:bg-[#E5E7EB]/60 border border-[#E5E7EB] text-[11px] sm:text-xs font-semibold text-[#4B5563] shrink-0"
                >
                  Staff
                </button>
              )}
            </div>
          </div>

          {/* Search + Pure Veg Filter */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, drinks..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-xs sm:text-sm text-[#1F2937] placeholder:text-[#9CA3AF] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1F2937]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`px-2.5 sm:px-3 py-2 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                vegOnly
                  ? 'bg-emerald-50 border-[#047857] text-[#047857]'
                  : 'bg-[#FFFFFF] border-[#E5E7EB] text-[#4B5563] hover:border-[#047857]/50'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-[3px] border border-[#047857] flex items-center justify-center bg-white shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#047857]" />
              </span>
              <span>Veg</span>
            </button>
          </div>

          {/* Horizontal Scrollable Categories Strip */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                    isActive
                      ? 'bg-[#C52031] text-white shadow-sm'
                      : 'bg-[#F5F6F8] text-[#4B5563] border border-[#E5E7EB] hover:border-[#C52031]/40 hover:text-[#1F2937]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-4 pt-3.5 space-y-3.5">
        {/* Live Active Order Banner */}
        {activeOrderView && (
          <div
            onClick={() => setShowTrackerScreen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setShowTrackerScreen(true);
            }}
            className="w-full bg-[#1D2530] hover:bg-[#0C1620] text-white rounded-2xl p-3 px-3.5 flex items-center justify-between gap-2.5 shadow-sm cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#C52031] flex items-center justify-center shrink-0">
                <ChefHat className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <p className="font-heading font-bold text-xs sm:text-sm truncate">
                    {isCancelled ? 'Order Cancelled' : currentStepInfo.label}
                  </p>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                  ₹{activeOrderView.totalAmount.toFixed(0)} • Tap to track & pay
                </p>
              </div>
            </div>
            <span className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#C52031] text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 shrink-0">
              Track
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        )}

        {/* Menu Grid (2-col on mobile!) / List */}
        {filteredItems.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-8 sm:p-10 text-center space-y-2">
            <UtensilsCrossed className="w-10 h-10 text-[#9CA3AF] mx-auto" />
            <p className="font-heading font-semibold text-[#1F2937]">No items match your filter</p>
            <p className="text-xs text-[#6B7280]">Try clearing the search bar or switching categories.</p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {filteredItems.map((item) => {
              const isVeg = isItemVeg(item);
              const stockInfo = (inventoryItems.length > 0 && checkItemStock) ? checkItemStock(item, inventoryItems) : { isOutOfStock: false };
              const inStock = item.isAvailable !== false && item.inStock !== false && !stockInfo?.isOutOfStock;
              const qty = cart[item.id]?.quantity || 0;
              const price = getItemPrice(item);
              const imageUrl = getItemImageUrl(item);

              return (
                <article
                  key={item.id}
                  className={`bg-[#FFFFFF] border border-[#E5E7EB] border-t-[3px] ${
                    isVeg ? 'border-t-[#047857]' : 'border-t-[#C52031]'
                  } rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col ${
                    !inStock ? 'opacity-65' : ''
                  }`}
                >
                  {/* Top Image */}
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="relative w-full h-28 sm:h-36 bg-[#F5F6F8] overflow-hidden shrink-0 focus:outline-none"
                  >
                    <img
                      src={imageUrl}
                      alt={item.name}
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_FOOD_IMAGE;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-2 left-2 w-4 h-4 rounded-[3px] border bg-white/95 flex items-center justify-center shadow-sm ${
                        isVeg ? 'border-[#047857]' : 'border-[#C52031]'
                      }`}
                      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isVeg ? 'bg-[#047857]' : 'bg-[#C52031]'
                        }`}
                      />
                    </span>
                    {!inStock && (
                      <span className="absolute inset-0 bg-black/45 flex items-center justify-center text-white text-[11px] font-bold uppercase tracking-wider">
                        Sold Out
                      </span>
                    )}
                  </button>

                  {/* Body */}
                  <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      {item.category && (
                        <span className="inline-block text-[10px] font-semibold text-[#6B7280] bg-[#F5F6F8] px-1.5 py-0.5 rounded-md mb-1 truncate max-w-full">
                          {item.category}
                        </span>
                      )}
                      <h3 className="font-heading font-semibold text-xs sm:text-sm text-[#1F2937] leading-snug line-clamp-2">
                        {item.name}
                      </h3>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1">
                      <span className="font-heading font-bold text-sm sm:text-base text-[#1F2937] shrink-0">
                        ₹{price.toFixed(0)}
                      </span>

                      {!inStock ? (
                        <span className="text-[10px] font-bold text-[#6B7280] bg-[#F5F6F8] border border-[#E5E7EB] px-2 py-1 rounded-lg">
                          Unavailable
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl bg-[#FDF5F6] hover:bg-[#C52031] text-[#C52031] hover:text-white border border-[#F5C6CB] hover:border-[#C52031] font-heading font-bold text-[11px] sm:text-xs transition-colors shrink-0"
                        >
                          ADD +
                        </button>
                      ) : (
                        <div className="flex items-center bg-[#C52031] text-white rounded-xl overflow-hidden shadow-sm shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, -1)}
                            className="px-2 py-1 hover:bg-[#A91B2A] transition-colors"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-1.5 font-heading font-bold text-xs min-w-[18px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, 1)}
                            className="px-2 py-1 hover:bg-[#A91B2A] transition-colors"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 sm:gap-3">
            {filteredItems.map((item) => {
              const isVeg = isItemVeg(item);
              const stockInfo = (inventoryItems.length > 0 && checkItemStock) ? checkItemStock(item, inventoryItems) : { isOutOfStock: false };
              const inStock = item.isAvailable !== false && item.inStock !== false && !stockInfo?.isOutOfStock;
              const qty = cart[item.id]?.quantity || 0;
              const price = getItemPrice(item);
              const imageUrl = getItemImageUrl(item);

              return (
                <article
                  key={item.id}
                  className={`bg-[#FFFFFF] border border-[#E5E7EB] border-l-[3.5px] ${
                    isVeg ? 'border-l-[#047857]' : 'border-l-[#C52031]'
                  } rounded-2xl p-2.5 sm:p-3.5 shadow-sm flex gap-3 items-center ${
                    !inStock ? 'opacity-65' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#F5F6F8] border border-[#E5E7EB] shrink-0 focus:outline-none"
                  >
                    <img
                      src={imageUrl}
                      alt={item.name}
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_FOOD_IMAGE;
                      }}
                      className="w-full h-full object-cover"
                    />
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <span
                          className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 ${
                            isVeg ? 'border-[#047857]' : 'border-[#C52031]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isVeg ? 'bg-[#047857]' : 'bg-[#C52031]'
                            }`}
                          />
                        </span>
                        {item.category && (
                          <span className="text-[10px] font-semibold text-[#6B7280] bg-[#F5F6F8] px-2 py-0.5 rounded-full truncate">
                            {item.category}
                          </span>
                        )}
                      </div>

                      <h3 className="font-heading font-semibold text-sm text-[#1F2937] leading-snug line-clamp-2">
                        {item.name}
                      </h3>
                      {item.description && (
                        <p className="text-xs text-[#6B7280] mt-0.5 line-clamp-1">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className="font-heading font-bold text-sm sm:text-base text-[#1F2937]">
                        ₹{price.toFixed(0)}
                      </span>

                      {!inStock ? (
                        <span className="text-[11px] font-bold text-[#6B7280] bg-[#F5F6F8] border border-[#E5E7EB] px-2.5 py-1 rounded-lg">
                          Sold Out
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#FDF5F6] hover:bg-[#C52031] text-[#C52031] hover:text-white border border-[#F5C6CB] hover:border-[#C52031] font-heading font-bold text-xs transition-colors"
                        >
                          ADD +
                        </button>
                      ) : (
                        <div className="flex items-center bg-[#C52031] text-white rounded-xl overflow-hidden shadow-sm">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, -1)}
                            className="px-2.5 py-1.5 hover:bg-[#A91B2A] transition-colors"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 font-heading font-bold text-xs min-w-[20px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, 1)}
                            className="px-2.5 py-1.5 hover:bg-[#A91B2A] transition-colors"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Sticky Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-3 left-0 right-0 z-40 px-3 sm:px-4">
          <div className="max-w-2xl mx-auto bg-[#1D2530] text-white rounded-2xl p-2.5 sm:p-3 px-3.5 sm:px-4 shadow-xl border border-[#374151] flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#C52031] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-300 font-medium truncate">
                  {cartCount} {cartCount === 1 ? 'Item' : 'Items'} • Table #{normalizedTable}
                </p>
                <p className="font-heading font-bold text-sm sm:text-base text-white">
                  ₹{cartTotal.toFixed(2)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubmitError('');
                setShowCartModal(true);
              }}
              className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-xs sm:text-sm flex items-center gap-1 shrink-0 transition-colors"
            >
              <span>Review & Order</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cart Review & Checkout Modal */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FFFFFF] w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h2 className="font-heading font-bold text-base sm:text-lg text-[#1F2937]">
                  Review Your Order
                </h2>
                <p className="text-xs text-[#6B7280]">
                  {cafeName} • Table #{normalizedTable}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCartModal(false)}
                className="w-8 h-8 rounded-full bg-[#F5F6F8] hover:bg-[#E5E7EB] flex items-center justify-center text-[#4B5563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {submitError && (
                <div className="p-3 rounded-xl bg-[#FDF5F6] border border-[#F5C6CB] text-[#C52031] text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-2xl px-3 bg-[#FFFFFF]">
                {cartEntries.map(({ item, quantity }) => {
                  const unitPrice = getItemPrice(item);
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-heading font-semibold text-xs sm:text-sm text-[#1F2937] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] sm:text-xs text-[#6B7280]">
                          ₹{unitPrice.toFixed(0)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        <div className="flex items-center bg-[#FDF5F6] border border-[#F5C6CB] text-[#C52031] rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, -1)}
                            className="px-2 py-1 hover:bg-[#C52031] hover:text-white transition-colors"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 font-heading font-bold text-xs">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, 1)}
                            className="px-2 py-1 hover:bg-[#C52031] hover:text-white transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-heading font-bold text-xs sm:text-sm text-[#1F2937] w-14 text-right">
                          ₹{(unitPrice * quantity).toFixed(0)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Your Name (optional)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Mobile / WhatsApp Number (optional, for bill)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm"
                />
                <textarea
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Cooking instructions? e.g. Less spicy, extra cheese..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm resize-none"
                />
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                  Choose Payment Option
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentPreference('Pay at Counter')}
                    className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all flex items-start gap-2 ${
                      paymentPreference === 'Pay at Counter'
                        ? 'bg-[#FDF5F6] border-[#C52031] text-[#C52031] shadow-sm'
                        : 'bg-[#F5F6F8] border-[#E5E7EB] text-[#4B5563]'
                    }`}
                  >
                    <Store className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-heading font-bold text-xs">Pay at Counter</p>
                      <p className="text-[10px] sm:text-[11px] opacity-80">Cash / UPI after</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentPreference('Pay Now via UPI')}
                    className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all flex items-start gap-2 ${
                      paymentPreference === 'Pay Now via UPI'
                        ? 'bg-[#FDF5F6] border-[#C52031] text-[#C52031] shadow-sm'
                        : 'bg-[#F5F6F8] border-[#E5E7EB] text-[#4B5563]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-heading font-bold text-xs">Pay Now via UPI</p>
                      <p className="text-[10px] sm:text-[11px] opacity-80">Direct UPI App</p>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-[#E5E7EB] bg-[#F8FAFC] space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#6B7280] font-medium">Order Total</span>
                <span className="font-heading font-bold text-lg sm:text-xl text-[#1F2937]">
                  ₹{cartTotal.toFixed(2)}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePlaceOrder}
                disabled={isSubmitting || cartEntries.length === 0}
                className="w-full py-3 sm:py-3.5 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-sm shadow-sm transition-colors disabled:opacity-60"
              >
                {isSubmitting
                  ? 'Sending Order to Kitchen...'
                  : `Place Order • ₹${cartTotal.toFixed(2)}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dish Photo Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-[#FFFFFF] rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-[#E5E7EB]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-56 sm:h-60 bg-[#F5F6F8]">
              <img
                src={getItemImageUrl(previewItem)}
                alt={previewItem.name}
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_FOOD_IMAGE;
                }}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-[#1F2937] flex items-center justify-center shadow"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading font-bold text-base text-[#1F2937]">
                  {previewItem.name}
                </h3>
                <span className="font-heading font-bold text-base text-[#C52031] shrink-0">
                  ₹{getItemPrice(previewItem).toFixed(0)}
                </span>
              </div>
              {previewItem.description && (
                <p className="text-xs text-[#6B7280]">{previewItem.description}</p>
              )}
              <button
                type="button"
                onClick={() => {
                  updateCartQuantity(previewItem, 1);
                  setPreviewItem(null);
                }}
                className="w-full mt-2 py-2.5 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-xs"
              >
                Add to Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
