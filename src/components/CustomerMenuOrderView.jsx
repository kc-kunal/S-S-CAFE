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
  QrCode,
  Smartphone,
  Store,
  Copy,
  LayoutGrid,
  List,
  ShieldCheck,
  Bell,
  Receipt,
  ChevronRight,
} from 'lucide-react';
import { checkItemStock } from '../utils/storage';
import { getItemImageUrl, isItemVeg, DEFAULT_FOOD_IMAGE } from '../utils/foodImages';
import {
  buildUpiPaymentUri,
  generateDynamicUpiQrDataUrl,
  resolveEffectiveUpiId,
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
  onMarkOrderPaid,
  onSwitchToAdmin,
  cafeName = 'S&S Cafe',
}) {
  const cafeIdKey = cafeProfile?.cafeId || 'default';
  const storageKey = `cafe_qr_active_order_${cafeIdKey}_t${tableNumber}`;

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [cart, setCart] = useState({}); // { itemId: { item, quantity } }
  const [showCartModal, setShowCartModal] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [paymentPreference, setPaymentPreference] = useState('Pay at Counter'); // 'Pay at Counter' | 'Pay Now via UPI'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);

  // Tracking & Payment states
  const [trackedSnapshot, setTrackedSnapshot] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // Expire after 8 hours so stale sessions clear naturally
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
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);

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

  // Resolve live order from Firestore/App state `diningOrders`
  const liveSyncedOrder = useMemo(() => {
    if (!trackedSnapshot) return null;
    const tableOrders = (diningOrders || []).filter(
      (o) => String(o.tableNumber) === String(tableNumber)
    );
    if (tableOrders.length === 0) return null;

    // 1. Exact ID match if available
    if (trackedSnapshot.orderId) {
      const exact = tableOrders.find((o) => String(o.id) === String(trackedSnapshot.orderId));
      if (exact) return exact;
    }

    // 2. Match nearest order for this table placed around trackedSnapshot.createdAt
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
  }, [diningOrders, tableNumber, trackedSnapshot]);

  // Combined view object for tracker & payment screen
  const activeOrderView = useMemo(() => {
    if (!trackedSnapshot && !liveSyncedOrder) return null;
    const status = liveSyncedOrder?.status || trackedSnapshot?.status || 'pending';
    const totalAmount = Number(liveSyncedOrder?.totalAmount ?? trackedSnapshot?.totalAmount ?? 0);
    const items = liveSyncedOrder?.items?.length ? liveSyncedOrder.items : (trackedSnapshot?.items || []);
    const pref = liveSyncedOrder?.paymentPreference || trackedSnapshot?.paymentPreference || 'Pay at Counter';
    return {
      id: liveSyncedOrder?.id || trackedSnapshot?.orderId || '',
      tableNumber: liveSyncedOrder?.tableNumber || tableNumber,
      status,
      totalAmount,
      items,
      paymentPreference: pref,
      customerName: liveSyncedOrder?.customerName || trackedSnapshot?.customerName || '',
      customerNotes: liveSyncedOrder?.customerNotes || trackedSnapshot?.customerNotes || '',
      createdAt: liveSyncedOrder?.createdAt || trackedSnapshot?.createdAt,
      isSynced: Boolean(liveSyncedOrder),
    };
  }, [trackedSnapshot, liveSyncedOrder, tableNumber]);

  const effectiveUpiId = useMemo(
    () => resolveEffectiveUpiId(cafeProfile?.upiId || '', cafeProfile),
    [cafeProfile]
  );

  const upiPaymentUri = useMemo(() => {
    if (!activeOrderView || !effectiveUpiId || activeOrderView.totalAmount <= 0) return '';
    const refLabel = activeOrderView.id
      ? `TBL${tableNumber}-${String(activeOrderView.id).slice(-5)}`
      : `TBL${tableNumber}`;
    return buildUpiPaymentUri(
      effectiveUpiId,
      cafeName,
      activeOrderView.totalAmount,
      refLabel,
      cafeProfile
    );
  }, [activeOrderView, effectiveUpiId, cafeName, tableNumber, cafeProfile]);

  // Generate dynamic amount-filled QR code whenever order total or UPI config changes
  useEffect(() => {
    let active = true;
    if (!activeOrderView || !effectiveUpiId || activeOrderView.totalAmount <= 0) {
      setUpiQrDataUrl('');
      return;
    }
    const refLabel = activeOrderView.id
      ? `TBL${tableNumber}-${String(activeOrderView.id).slice(-5)}`
      : `TBL${tableNumber}`;

    generateDynamicUpiQrDataUrl(
      effectiveUpiId,
      cafeName,
      activeOrderView.totalAmount,
      refLabel,
      cafeProfile
    ).then((url) => {
      if (active && url) setUpiQrDataUrl(url);
    });

    return () => {
      active = false;
    };
  }, [activeOrderView?.id, activeOrderView?.totalAmount, effectiveUpiId, cafeName, tableNumber, cafeProfile]);

  // Available menu categories
  const categories = useMemo(() => {
    const cats = new Set(menuItems.map((i) => i.category).filter(Boolean));
    return ['All', ...Array.from(cats)];
  }, [menuItems]);

  // Filtered menu items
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

  // Cart totals
  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const cartCount = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartEntries]
  );
  const cartTotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + Number(entry.item.price || 0) * entry.quantity, 0),
    [cartEntries]
  );

  const updateCartQuantity = (item, delta) => {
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

    const nowTs = Date.now();
    const orderItems = cartEntries.map(({ item, quantity }) => ({
      id: item.id,
      name: item.name,
      price: Number(item.price || 0),
      quantity,
      category: item.category || '',
    }));

    const payload = {
      tableNumber: String(tableNumber),
      items: orderItems,
      totalAmount: Number(cartTotal.toFixed(2)),
      customerName: customerName.trim(),
      customerNotes: customerNotes.trim(),
      paymentPreference,
    };

    try {
      const created = onSubmitOrder ? await onSubmitOrder(payload) : null;
      const snapshot = {
        orderId: created?.id || null,
        tableNumber: String(tableNumber),
        totalAmount: payload.totalAmount,
        items: orderItems,
        customerName: payload.customerName,
        customerNotes: payload.customerNotes,
        paymentPreference: payload.paymentPreference,
        status: created?.status || 'pending',
        createdAt: created?.createdAt ? getOrderTimestampMs(created) : nowTs,
        savedAt: nowTs,
      };
      setTrackedSnapshot(snapshot);
      setCart({});
      setCustomerNotes('');
      setShowCartModal(false);
      setJustSubmitted(true);
      setShowTrackerScreen(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyUpi = async () => {
    if (!effectiveUpiId) return;
    try {
      await navigator.clipboard.writeText(effectiveUpiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleNotifyCounterPaid = async () => {
    if (!activeOrderView || markingPaid) return;
    setMarkingPaid(true);
    try {
      if (activeOrderView.id && onMarkOrderPaid) {
        await onMarkOrderPaid(activeOrderView.id);
      }
      setTrackedSnapshot((prev) =>
        prev ? { ...prev, paymentPreference: 'UPI Paid (Customer)' } : prev
      );
    } finally {
      setMarkingPaid(false);
    }
  };

  const handleClearTrackerAndBrowse = () => {
    setTrackedSnapshot(null);
    setJustSubmitted(false);
    setShowTrackerScreen(false);
  };

  const currentRank = STATUS_RANK[activeOrderView?.status || 'pending'] ?? 0;
  const currentStepInfo = TRACKING_STEPS[currentRank] || TRACKING_STEPS[0];
  const isPaidMarked = activeOrderView?.paymentPreference === 'UPI Paid (Customer)';
  const isBilled = activeOrderView?.status === 'billed';

  // ============================================================================
  // THANK YOU + LIVE ORDER TRACKER + UPI PAYMENT VIEW
  // ============================================================================
  if (showTrackerScreen && activeOrderView) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] text-[#1F2937] pb-10">
        {/* Clean Light Top Bar */}
        <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E5E7EB] shadow-xs">
          <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowTrackerScreen(false)}
                className="w-9 h-9 rounded-xl bg-[#F5F6F8] hover:bg-[#E5E7EB]/60 border border-[#E5E7EB] flex items-center justify-center text-[#1D2530] transition-colors shrink-0"
                title="Back to Menu"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-base text-[#1F2937] truncate">
                  {cafeName}
                </h1>
                <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#047857] animate-pulse" />
                  Live Order Tracker • Table #{tableNumber}
                </p>
              </div>
            </div>

            <span className="px-3 py-1 rounded-full bg-[#FDF5F6] text-[#C52031] border border-[#F5C6CB] text-xs font-bold shrink-0">
              Table #{tableNumber}
            </span>
          </div>
        </header>

        <main className="max-w-2xl mx-auto px-4 pt-5 space-y-4">
          {/* Thank You / Confirmation Card */}
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-5 shadow-xs relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#C52031] via-[#E11D48] to-[#047857]" />
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#047857] shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading font-bold text-lg text-[#1F2937]">
                    {justSubmitted
                      ? 'Thank You! Order Placed'
                      : isBilled
                        ? 'Thank You for Dining With Us!'
                        : 'Your Order Status'}
                  </h2>
                  <span
                    className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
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
                <p className="text-sm text-[#4B5563] mt-1">
                  {activeOrderView.customerName
                    ? `Hi ${activeOrderView.customerName}, we have received your order for `
                    : 'Your order for '}
                  <strong className="text-[#1F2937]">Table #{tableNumber}</strong>
                  {' • '}
                  <strong className="text-[#C52031] font-heading">
                    ₹{activeOrderView.totalAmount.toFixed(2)}
                  </strong>
                </p>
                <p className="text-xs text-[#6B7280] mt-1">{currentStepInfo.sublabel}</p>
              </div>
            </div>
          </section>

          {/* Live 4-Step Order Tracker */}
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading font-bold text-sm text-[#1F2937] uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#C52031]" />
                Live Kitchen Progress
              </h3>
              <span className="text-[11px] font-medium text-[#047857] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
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
                  <div key={step.key} className="flex items-start gap-3.5 relative">
                    {/* Vertical connector line */}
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
                      <div className="flex items-center gap-2">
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
          </section>

          {/* Payment Options Section (UPI App Deep Link + Scannable Dynamic QR + Notify Counter) */}
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-heading font-bold text-sm text-[#1F2937] uppercase tracking-wider flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#C52031]" />
                  Payment Options
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Selected mode:{' '}
                  <strong className="text-[#1F2937]">{activeOrderView.paymentPreference}</strong>
                </p>
              </div>
              <span className="font-heading font-bold text-lg text-[#C52031]">
                ₹{activeOrderView.totalAmount.toFixed(2)}
              </span>
            </div>

            {isBilled ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-sm font-medium">
                <ShieldCheck className="w-5 h-5 text-[#047857] shrink-0" />
                <span>Your bill has been marked as settled by the counter. Visit again soon!</span>
              </div>
            ) : isPaidMarked ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-sm">
                <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0" />
                <div>
                  <p className="font-bold">Payment Notification Sent to Counter</p>
                  <p className="text-xs text-emerald-800">
                    Staff can now see your UPI payment confirmation for Table #{tableNumber}.
                  </p>
                </div>
              </div>
            ) : effectiveUpiId ? (
              <div className="space-y-4">
                {/* Mobile Direct UPI App Deep Link */}
                {upiPaymentUri && (
                  <a
                    href={upiPaymentUri}
                    className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-sm shadow-sm transition-colors"
                  >
                    <Smartphone className="w-4 h-4" />
                    Pay ₹{activeOrderView.totalAmount.toFixed(2)} via UPI App (GPay / PhonePe / Paytm)
                  </a>
                )}

                {/* Dynamic Amount-Filled QR + UPI Copy Strip */}
                <div className="bg-[#F5F6F8] border border-[#E5E7EB] rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
                  <div className="bg-[#FFFFFF] p-2.5 rounded-xl border border-[#E5E7EB] shadow-xs shrink-0">
                    {upiQrDataUrl ? (
                      <img
                        src={upiQrDataUrl}
                        alt="UPI Payment QR"
                        className="w-32 h-32 object-contain"
                      />
                    ) : (
                      <div className="w-32 h-32 flex items-center justify-center text-xs text-[#6B7280]">
                        Generating QR...
                      </div>
                    )}
                  </div>
                  <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#047857] text-[11px] font-bold">
                      <Check className="w-3 h-3" />
                      Amount ₹{activeOrderView.totalAmount.toFixed(2)} pre-filled on scan
                    </div>
                    <p className="text-xs text-[#4B5563]">
                      Scan with any UPI app to auto-fill exact bill amount, or pay via cash/UPI at the counter after your meal.
                    </p>
                    <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                      <code className="text-xs bg-[#FFFFFF] border border-[#E5E7EB] px-2.5 py-1.5 rounded-lg text-[#1F2937] font-mono truncate max-w-[200px]">
                        {effectiveUpiId}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7EB]/50 border border-[#E5E7EB] text-xs font-semibold text-[#1D2530] flex items-center gap-1 shrink-0"
                      >
                        {copiedUpi ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedUpi ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Notify Counter Button after paying */}
                <button
                  type="button"
                  onClick={handleNotifyCounterPaid}
                  disabled={markingPaid}
                  className="w-full py-3 px-4 rounded-xl bg-[#1D2530] hover:bg-[#0C1620] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Bell className="w-4 h-4" />
                  {markingPaid ? 'Notifying Counter...' : 'I Have Paid via UPI (Notify Counter)'}
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] flex items-center gap-3 text-sm text-[#4B5563]">
                <Store className="w-5 h-5 text-[#C52031] shrink-0" />
                <span>
                  Please pay <strong className="text-[#1F2937]">₹{activeOrderView.totalAmount.toFixed(2)}</strong> at the counter via Cash, Card, or UPI.
                </span>
              </div>
            )}
          </section>

          {/* Order Items Summary Card */}
          <section className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-5 shadow-xs">
            <h3 className="font-heading font-bold text-sm text-[#1F2937] uppercase tracking-wider mb-3">
              Ordered Items ({activeOrderView.items.reduce((s, i) => s + Number(i.quantity || 1), 0)})
            </h3>
            <div className="divide-y divide-[#E5E7EB]">
              {activeOrderView.items.map((item, idx) => (
                <div key={`${item.id || item.name}-${idx}`} className="py-2.5 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-[#F5F6F8] border border-[#E5E7EB] font-bold text-xs text-[#1D2530]">
                      {item.quantity}x
                    </span>
                    <span className="font-medium text-[#1F2937] truncate">{item.name}</span>
                  </div>
                  <span className="font-heading font-semibold text-[#1F2937] shrink-0">
                    ₹{(Number(item.price || 0) * Number(item.quantity || 1)).toFixed(2)}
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

          {/* Bottom Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setJustSubmitted(false);
                setShowTrackerScreen(false);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#F5F6F8] border border-[#E5E7EB] text-[#1D2530] font-heading font-semibold text-sm flex items-center justify-center gap-2 shadow-xs"
            >
              <Plus className="w-4 h-4 text-[#C52031]" />
              Order More Items
            </button>
            {isBilled && (
              <button
                type="button"
                onClick={handleClearTrackerAndBrowse}
                className="flex-1 py-3 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-semibold text-sm flex items-center justify-center gap-2 shadow-xs"
              >
                Start Fresh Order
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // CUSTOMER DIGITAL MENU VIEW (CLEAN LIGHT POS THEME)
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1F2937] pb-28 selection:bg-[#FDF5F6] selection:text-[#C52031]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E5E7EB] shadow-xs">
        <div className="max-w-5xl mx-auto px-4 pt-3 pb-3 space-y-3">
          {/* Brand Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#C52031] text-white flex items-center justify-center shadow-xs shrink-0">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-lg text-[#1F2937] leading-tight truncate">
                  {cafeName}
                </h1>
                <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#C52031]">
                    Table #{tableNumber}
                  </span>
                  <span>•</span>
                  <span>Dine-In Digital Menu</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* View Toggle */}
              <div className="hidden sm:flex items-center bg-[#F5F6F8] border border-[#E5E7EB] rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#FFFFFF] text-[#C52031] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#FFFFFF] text-[#C52031] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#1F2937]'
                  }`}
                  title="List View"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>

              {onSwitchToAdmin && (
                <button
                  type="button"
                  onClick={onSwitchToAdmin}
                  className="px-2.5 py-1.5 rounded-xl bg-[#F5F6F8] hover:bg-[#E5E7EB]/60 border border-[#E5E7EB] text-xs font-semibold text-[#4B5563]"
                >
                  Staff POS
                </button>
              )}
            </div>
          </div>

          {/* Search + Veg Filter Row */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, drinks, combos..."
                className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm text-[#1F2937] placeholder:text-[#9CA3AF] transition-colors"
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
              className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                vegOnly
                  ? 'bg-emerald-50 border-[#047857] text-[#047857]'
                  : 'bg-[#FFFFFF] border-[#E5E7EB] text-[#4B5563] hover:border-[#047857]/50'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-[3px] border border-[#047857] flex items-center justify-center bg-white">
                <span className="w-1.5 h-1.5 rounded-full bg-[#047857]" />
              </span>
              Pure Veg
            </button>
          </div>

          {/* Horizontal Scrollable Categories Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                    isActive
                      ? 'bg-[#C52031] text-white shadow-xs'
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

      <main className="max-w-5xl mx-auto px-4 pt-4 space-y-4">
        {/* Live Active Order Pill Banner (when user already placed an order on this table) */}
        {activeOrderView && (
          <div
            onClick={() => setShowTrackerScreen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setShowTrackerScreen(true);
            }}
            className="w-full bg-[#1D2530] hover:bg-[#0C1620] text-white rounded-2xl p-3.5 px-4 flex items-center justify-between gap-3 shadow-sm cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#C52031] flex items-center justify-center shrink-0">
                <ChefHat className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <p className="font-heading font-bold text-sm truncate">
                    Live Order: {currentStepInfo.label}
                  </p>
                </div>
                <p className="text-xs text-slate-300 truncate">
                  ₹{activeOrderView.totalAmount.toFixed(2)} • Tap to track kitchen progress or pay via UPI
                </p>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-[#C52031] text-white text-xs font-bold flex items-center gap-1 shrink-0">
              Track / Pay
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        )}

        {/* Menu Grid / List */}
        {filteredItems.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-2">
            <UtensilsCrossed className="w-10 h-10 text-[#9CA3AF] mx-auto" />
            <p className="font-heading font-semibold text-[#1F2937]">No items match your filter</p>
            <p className="text-xs text-[#6B7280]">Try clearing the search bar or switching categories.</p>
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                : 'flex flex-col gap-3'
            }
          >
            {filteredItems.map((item) => {
              const isVeg = isItemVeg(item);
              const stockInfo = checkItemStock ? checkItemStock(item, inventoryItems) : { inStock: true };
              const inStock = stockInfo?.inStock !== false && item.available !== false;
              const qty = cart[item.id]?.quantity || 0;
              const imageUrl = getItemImageUrl(item);

              return (
                <article
                  key={item.id}
                  className={`bg-[#FFFFFF] border border-[#E5E7EB] border-l-[3.5px] ${
                    isVeg ? 'border-l-[#047857]' : 'border-l-[#C52031]'
                  } rounded-2xl p-3.5 shadow-xs hover:shadow-sm transition-shadow flex gap-3.5 items-center ${
                    !inStock ? 'opacity-60' : ''
                  }`}
                >
                  {/* Item Image */}
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="w-22 h-22 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#F5F6F8] border border-[#E5E7EB] shrink-0 focus:outline-none"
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

                  {/* Item Details */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between h-full">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        {/* Veg / Non-Veg Symbol */}
                        <span
                          className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 ${
                            isVeg ? 'border-[#047857]' : 'border-[#C52031]'
                          }`}
                          title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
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

                    <div className="flex items-center justify-between gap-2 mt-2.5">
                      <span className="font-heading font-bold text-base text-[#1F2937]">
                        ₹{Number(item.price || 0).toFixed(0)}
                      </span>

                      {!inStock ? (
                        <span className="text-[11px] font-bold text-[#6B7280] bg-[#F5F6F8] border border-[#E5E7EB] px-2.5 py-1 rounded-lg">
                          Sold Out
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="px-4 py-1.5 rounded-xl bg-[#FDF5F6] hover:bg-[#C52031] text-[#C52031] hover:text-white border border-[#F5C6CB] hover:border-[#C52031] font-heading font-bold text-xs transition-colors"
                        >
                          ADD +
                        </button>
                      ) : (
                        <div className="flex items-center bg-[#C52031] text-white rounded-xl overflow-hidden shadow-xs">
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
        <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
          <div className="max-w-2xl mx-auto bg-[#1D2530] text-white rounded-2xl p-3 px-4 shadow-xl border border-[#374151] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#C52031] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-slate-300 font-medium">
                  {cartCount} {cartCount === 1 ? 'Item' : 'Items'} in Cart • Table #{tableNumber}
                </p>
                <p className="font-heading font-bold text-base text-white">
                  ₹{cartTotal.toFixed(2)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCartModal(true)}
              className="px-4 py-2.5 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-sm flex items-center gap-1.5 shrink-0 transition-colors"
            >
              Review & Order
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cart Review & Checkout Modal */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FFFFFF] w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h2 className="font-heading font-bold text-lg text-[#1F2937]">
                  Review Your Order
                </h2>
                <p className="text-xs text-[#6B7280]">
                  {cafeName} • Table #{tableNumber}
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

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Items */}
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-2xl px-3.5 bg-[#FFFFFF]">
                {cartEntries.map(({ item, quantity }) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-heading font-semibold text-sm text-[#1F2937] truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-[#6B7280]">
                        ₹{Number(item.price || 0).toFixed(2)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center bg-[#FDF5F6] border border-[#F5C6CB] text-[#C52031] rounded-xl overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, -1)}
                          className="px-2 py-1 hover:bg-[#C52031] hover:text-white transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-heading font-bold text-xs">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="px-2 py-1 hover:bg-[#C52031] hover:text-white transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="font-heading font-bold text-sm text-[#1F2937] w-16 text-right">
                        ₹{(Number(item.price || 0) * quantity).toFixed(0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Customer Name & Cooking Notes */}
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Your Name (optional)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm"
                />
                <textarea
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Cooking instructions? e.g. Less spicy, extra ketchup, no onion..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] border border-[#E5E7EB] focus:border-[#C52031] focus:bg-[#FFFFFF] focus:outline-none text-sm resize-none"
                />
              </div>

              {/* Payment Preference */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">
                  Choose Payment Option
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentPreference('Pay at Counter')}
                    className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                      paymentPreference === 'Pay at Counter'
                        ? 'bg-[#FDF5F6] border-[#C52031] text-[#C52031] shadow-xs'
                        : 'bg-[#F5F6F8] border-[#E5E7EB] text-[#4B5563]'
                    }`}
                  >
                    <Store className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-heading font-bold text-xs">Pay at Counter</p>
                      <p className="text-[11px] opacity-80">Cash / UPI after meal</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentPreference('Pay Now via UPI')}
                    className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                      paymentPreference === 'Pay Now via UPI'
                        ? 'bg-[#FDF5F6] border-[#C52031] text-[#C52031] shadow-xs'
                        : 'bg-[#F5F6F8] border-[#E5E7EB] text-[#4B5563]'
                    }`}
                  >
                    <QrCode className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-heading font-bold text-xs">Pay Now via UPI</p>
                      <p className="text-[11px] opacity-80">Auto-filled QR / App</p>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-5 border-t border-[#E5E7EB] bg-[#F8FAFC] space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#6B7280] font-medium">Order Total</span>
                <span className="font-heading font-bold text-xl text-[#1F2937]">
                  ₹{cartTotal.toFixed(2)}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePlaceOrder}
                disabled={isSubmitting || cartEntries.length === 0}
                className="w-full py-3.5 px-4 rounded-xl bg-[#C52031] hover:bg-[#A91B2A] text-white font-heading font-bold text-sm shadow-sm transition-colors disabled:opacity-60"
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
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-[#FFFFFF] rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-[#E5E7EB]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-60 bg-[#F5F6F8]">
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
                <span className="font-heading font-bold text-base text-[#C52031]">
                  ₹{Number(previewItem.price || 0).toFixed(0)}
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
