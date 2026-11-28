import React, { useState, useMemo } from 'react';
import {
  X,
  Moon,
  CheckCircle2,
  Printer,
  History,
  Coins,
  Calculator,
  Check,
  Copy,
  Calendar,
  ArrowDownRight,
  ArrowUpRight,
  ShoppingBag,
  Trash2,
  Receipt,
  ChevronDown,
  ChevronUp,
  Smartphone,
  BookOpen
} from 'lucide-react';
import { getTodayDateString, classifySalePaymentMethod, getUniqueOrderCount } from '../utils/storage';

const round2 = (val) => Math.round((Number(val) || 0) * 100) / 100;

const isOnlinePaymentMode = (mode) => {
  const m = String(mode || '').trim().toLowerCase();
  return m === 'online' || m === 'upi' || m === 'bank' || m === 'card' || m.includes('upi') || m.includes('paytm') || m.includes('gpay') || m.includes('phonepe');
};

export default function DayClosingModal({
  isOpen,
  onClose,
  salesLogs = [],
  expenses = [],
  procurementLogs = [],
  wastageLogs = [],
  khataLedger = [],
  closingHistory = [],
  onSaveDayClosing,
  currentCafe,
  showToast
}) {
  const [selectedDate, setSelectedDate] = useState(getTodayDateString(0));
  const [activeTab, setActiveTab] = useState('closing'); // 'closing' | 'history'
  const [closedBy, setClosedBy] = useState(currentCafe?.ownerName || 'Manager');
  const [openingFloat, setOpeningFloat] = useState(1000);
  const [closingNotes, setClosingNotes] = useState('');
  const [copied, setCopied] = useState(false);

  // Expandable detail drawers for Purchases / Wastage / Expenses
  const [expandedDetail, setExpandedDetail] = useState('all'); // 'none' | 'purchases' | 'wastage' | 'expenses' | 'all'

  // Denominations Breakdown Counter
  const [denominations, setDenominations] = useState({
    500: '',
    200: '',
    100: '',
    50: '',
    20: '',
    10: '',
    coins: ''
  });
  const [showDenominationDetail, setShowDenominationDetail] = useState(false);
  const [manualActualCash, setManualActualCash] = useState('');

  // 1. Day Sales Breakdown (Cash, UPI, Khata, Swiggy, Zomato)
  const daySalesMetrics = useMemo(() => {
    const logs = salesLogs.filter(s => s.date === selectedDate);
    const channelTotals = { cash: 0, upi: 0, swiggy: 0, zomato: 0, khata: 0 };
    const channelOrders = { cash: new Set(), upi: new Set(), swiggy: new Set(), zomato: new Set(), khata: new Set() };
    let totalRevenue = 0;
    let totalUnitsSold = 0;

    logs.forEach((s, idx) => {
      const rev = Number(s.totalRevenue) || 0;
      totalRevenue += rev;
      totalUnitsSold += (Number(s.quantitySold) || 1);
      const method = classifySalePaymentMethod(s);
      const bucket = channelTotals[method] !== undefined ? method : 'cash';
      channelTotals[bucket] += rev;
      const orderKey = s.orderId || s.platformOrderId || s.token || s.id || idx;
      channelOrders[bucket].add(orderKey);
    });

    return {
      totalRevenue: round2(totalRevenue),
      cashSales: round2(channelTotals.cash),
      upiSales: round2(channelTotals.upi),
      swiggySales: round2(channelTotals.swiggy),
      zomatoSales: round2(channelTotals.zomato),
      khataSales: round2(channelTotals.khata),
      channelOrderCounts: {
        cash: channelOrders.cash.size,
        upi: channelOrders.upi.size,
        swiggy: channelOrders.swiggy.size,
        zomato: channelOrders.zomato.size,
        khata: channelOrders.khata.size
      },
      orderCount: getUniqueOrderCount(logs),
      totalUnitsSold: round2(totalUnitsSold)
    };
  }, [salesLogs, selectedDate]);

  // 2. Day Purchases (Stock / Raw Materials bought today)
  const dayPurchases = useMemo(() => {
    const items = procurementLogs.filter(p => p.date === selectedDate);
    let cashTotal = 0;
    let upiTotal = 0;
    items.forEach(p => {
      const cost = Number(p.totalCost) || ((Number(p.quantityReceived) || 0) * (Number(p.ratePerUnit) || 0)) || 0;
      if (isOnlinePaymentMode(p.paymentMode)) {
        upiTotal += cost;
      } else {
        cashTotal += cost;
      }
    });
    return {
      items,
      cashTotal: round2(cashTotal),
      upiTotal: round2(upiTotal),
      total: round2(cashTotal + upiTotal)
    };
  }, [procurementLogs, selectedDate]);

  // 3. Day Expenses (Bills, Gas, Dairy, Staff, etc.)
  const dayExpenses = useMemo(() => {
    const items = expenses.filter(e => e.date === selectedDate);
    let cashTotal = 0;
    let upiTotal = 0;
    items.forEach(e => {
      const amt = Number(e.amount) || 0;
      if (isOnlinePaymentMode(e.paymentMode)) {
        upiTotal += amt;
      } else {
        cashTotal += amt;
      }
    });
    return {
      items,
      cashTotal: round2(cashTotal),
      upiTotal: round2(upiTotal),
      total: round2(cashTotal + upiTotal)
    };
  }, [expenses, selectedDate]);

  // 4. Day Wastage / Spoilage ("Kya kharab hua")
  const dayWastage = useMemo(() => {
    const items = wastageLogs.filter(w => w.date === selectedDate);
    const totalLoss = items.reduce((sum, w) => sum + (Number(w.costValue) || 0), 0);
    return {
      items,
      totalLoss: round2(totalLoss)
    };
  }, [wastageLogs, selectedDate]);

  // 5. Khata (Udhar) & Vasooli Summary
  const dayKhataMetrics = useMemo(() => {
    let cashCollected = 0;
    let upiCollected = 0;
    const customerBalances = {};

    khataLedger.forEach(k => {
      const amt = Number(k.amount) || 0;
      const key = (k.customerPhone && k.customerPhone.trim()) || (k.customerName || '').trim().toLowerCase();
      if (key) {
        if (!customerBalances[key]) customerBalances[key] = 0;
        if (k.type === 'debit') customerBalances[key] += amt;
        else if (k.type === 'credit') customerBalances[key] -= amt;
      }
      if (k.date === selectedDate && k.type === 'credit') {
        if (isOnlinePaymentMode(k.paymentMode)) {
          upiCollected += amt;
        } else {
          cashCollected += amt;
        }
      }
    });

    const totalOutstanding = Object.values(customerBalances).reduce((sum, bal) => sum + Math.max(0, bal), 0);
    return {
      khataGiven: daySalesMetrics.khataSales,
      cashCollected: round2(cashCollected),
      upiCollected: round2(upiCollected),
      totalCollected: round2(cashCollected + upiCollected),
      totalOutstanding: round2(totalOutstanding)
    };
  }, [khataLedger, selectedDate, daySalesMetrics.khataSales]);

  // 6. Cash Till & Net UPI Calculations
  const expectedCashInTill = useMemo(() => {
    const float = Number(openingFloat) || 0;
    return round2(
      float +
      daySalesMetrics.cashSales +
      dayKhataMetrics.cashCollected -
      dayExpenses.cashTotal -
      dayPurchases.cashTotal
    );
  }, [openingFloat, daySalesMetrics.cashSales, dayKhataMetrics.cashCollected, dayExpenses.cashTotal, dayPurchases.cashTotal]);

  const netUpiBankFlow = useMemo(() => {
    return round2(
      daySalesMetrics.upiSales +
      dayKhataMetrics.upiCollected -
      dayExpenses.upiTotal -
      dayPurchases.upiTotal
    );
  }, [daySalesMetrics.upiSales, dayKhataMetrics.upiCollected, dayExpenses.upiTotal, dayPurchases.upiTotal]);

  // 7. Denominations Total
  const calculatedDenominationsTotal = useMemo(() => {
    const d500 = (Number(denominations[500]) || 0) * 500;
    const d200 = (Number(denominations[200]) || 0) * 200;
    const d100 = (Number(denominations[100]) || 0) * 100;
    const d50 = (Number(denominations[50]) || 0) * 50;
    const d20 = (Number(denominations[20]) || 0) * 20;
    const d10 = (Number(denominations[10]) || 0) * 10;
    const coins = Number(denominations.coins) || 0;
    return round2(d500 + d200 + d100 + d50 + d20 + d10 + coins);
  }, [denominations]);

  const effectiveActualCash = useMemo(() => {
    if (showDenominationDetail && calculatedDenominationsTotal > 0) {
      return calculatedDenominationsTotal;
    }
    return manualActualCash !== '' ? round2(Number(manualActualCash)) : expectedCashInTill;
  }, [showDenominationDetail, calculatedDenominationsTotal, manualActualCash, expectedCashInTill]);

  const discrepancy = round2(effectiveActualCash - expectedCashInTill);

  if (!isOpen) return null;

  const handleSaveClosing = () => {
    const closingRecord = {
      id: `close-${Date.now()}`,
      date: selectedDate,
      timestamp: new Date().toISOString(),
      closedBy: closedBy.trim() || 'Owner',
      openingFloat: round2(Number(openingFloat) || 0),
      cashSales: daySalesMetrics.cashSales,
      cashExpenses: dayExpenses.cashTotal,
      upiExpenses: dayExpenses.upiTotal,
      totalExpenses: dayExpenses.total,
      cashPurchases: dayPurchases.cashTotal,
      upiPurchases: dayPurchases.upiTotal,
      totalPurchases: dayPurchases.total,
      wastageLoss: dayWastage.totalLoss,
      wastageCount: dayWastage.items.length,
      cashKhataCollected: dayKhataMetrics.cashCollected,
      upiKhataCollected: dayKhataMetrics.upiCollected,
      netUpiFlow: netUpiBankFlow,
      expectedCash: expectedCashInTill,
      actualCash: effectiveActualCash,
      difference: discrepancy,
      status: discrepancy === 0 ? 'matched' : discrepancy > 0 ? 'surplus' : 'shortage',
      notes: closingNotes.trim() || undefined,
      denominations: showDenominationDetail ? denominations : undefined,
      totalDaySales: daySalesMetrics.totalRevenue,
      salesBreakdown: {
        cash: daySalesMetrics.cashSales,
        upi: daySalesMetrics.upiSales,
        swiggy: daySalesMetrics.swiggySales,
        zomato: daySalesMetrics.zomatoSales,
        khata: daySalesMetrics.khataSales
      },
      orderCount: daySalesMetrics.orderCount
    };

    if (onSaveDayClosing) {
      onSaveDayClosing(closingRecord);
    }

    if (showToast) {
      showToast('✅ Day-End Cash Closing Hisab Safaltapoorvak Save Ho Gaya!');
    }
  };

  const getSummaryShareText = () => {
    const cafeName = currentCafe?.cafeName || 'S&S Cafe';
    const purchaseLines = dayPurchases.items.length > 0
      ? dayPurchases.items.slice(0, 8).map(p => `  - ${p.materialName} (${p.quantityReceived} ${p.unit}): ₹${round2(p.totalCost)} [${isOnlinePaymentMode(p.paymentMode) ? 'UPI' : 'Cash'}]`).join('\n')
      : '  - Koi stock purchase nahi';
    const wastageLines = dayWastage.items.length > 0
      ? dayWastage.items.slice(0, 8).map(w => `  - ${w.ingredientName} (${w.quantity} ${w.unit} - ${w.reason || 'Kharab'}): ₹${round2(w.costValue)}`).join('\n')
      : '  - Koi wastage nahi';

    return `🌙 *${cafeName} - DAY CLOSING REPORT*\n` +
      `📅 *Date:* ${selectedDate} | 👤 *By:* ${closedBy}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `📊 *AAJ KI BIKRI (TOTAL):* ₹${daySalesMetrics.totalRevenue} (${daySalesMetrics.orderCount} orders)\n` +
      `• 💵 Cash: ₹${daySalesMetrics.cashSales}\n` +
      `• 📱 UPI: ₹${daySalesMetrics.upiSales}\n` +
      `• 📒 Khata (Udhar): ₹${daySalesMetrics.khataSales}\n` +
      `• 🟠 Swiggy: ₹${daySalesMetrics.swiggySales}\n` +
      `• 🔴 Zomato: ₹${daySalesMetrics.zomatoSales}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `📦 *AAJ KI KHARIDARI (Purchases):* ₹${dayPurchases.total} (Cash: ₹${dayPurchases.cashTotal} | UPI: ₹${dayPurchases.upiTotal})\n` +
      `${purchaseLines}\n` +
      `🗑️ *KHARAB MAAL (Wastage Loss):* ₹${dayWastage.totalLoss} (${dayWastage.items.length} items)\n` +
      `${wastageLines}\n` +
      `💸 *DAILY EXPENSES:* ₹${dayExpenses.total} (Cash: ₹${dayExpenses.cashTotal} | UPI: ₹${dayExpenses.upiTotal})\n` +
      `📒 *KHATA VASOOLI:* +₹${dayKhataMetrics.totalCollected} (Cash: ₹${dayKhataMetrics.cashCollected} | UPI: ₹${dayKhataMetrics.upiCollected})\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `💵 *GALLA (CASH DRAWER) HISAB:*\n` +
      `• Opening Float: ₹${openingFloat}\n` +
      `• + Cash Sales & Vasooli: +₹${round2(daySalesMetrics.cashSales + dayKhataMetrics.cashCollected)}\n` +
      `• - Cash Purchases & Exp: -₹${round2(dayPurchases.cashTotal + dayExpenses.cashTotal)}\n` +
      `🎯 *Expected Cash:* ₹${expectedCashInTill}\n` +
      `💰 *Actual Cash:* ₹${effectiveActualCash}\n` +
      `⚖️ *Farq:* ${discrepancy === 0 ? '₹0 (Matched ✅)' : discrepancy > 0 ? `+₹${discrepancy} (Surplus 🟢)` : `-₹${Math.abs(discrepancy)} (Shortage 🔴)`}\n` +
      `📱 *Net UPI/Bank Flow:* ₹${netUpiBankFlow}` +
      `${closingNotes ? `\n📝 *Notes:* ${closingNotes}` : ''}`;
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(getSummaryShareText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    if (showToast) showToast('📋 Poora Day Closing Summary copy ho gaya!');
  };

  const handlePrintSlip = () => {
    const purchaseRowsHtml = dayPurchases.items.map(p =>
      `<div class="row"><span>${p.materialName} (${p.quantityReceived}${p.unit})</span><span>₹${round2(p.totalCost)}</span></div>`
    ).join('');
    const wastageRowsHtml = dayWastage.items.map(w =>
      `<div class="row"><span>${w.ingredientName} (${w.quantity}${w.unit})</span><span>₹${round2(w.costValue)}</span></div>`
    ).join('');

    const slipHtml = `
      <html>
        <head>
          <title>Day End Z-Report - ${selectedDate}</title>
          <style>
            body { font-family: 'Courier New', monospace; font-size: 12px; width: 290px; margin: 0 auto; padding: 10px; }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .line { border-top: 1px dashed #000; margin: 7px 0; }
            .row { display: flex; justify-content: space-between; margin: 2.5px 0; gap: 8px; }
          </style>
        </head>
        <body>
          <div class="center bold" style="font-size: 15px;">${currentCafe?.cafeName || 'S&S CAFE'}</div>
          <div class="center">DAY-END CLOSING (Z-REPORT)</div>
          <div class="line"></div>
          <div class="row"><span>Date:</span><span>${selectedDate}</span></div>
          <div class="row"><span>Closed By:</span><span>${closedBy}</span></div>
          <div class="line"></div>
          <div class="bold center">SALES CHANNELS</div>
          <div class="row"><span>Cash Sales:</span><span>₹${daySalesMetrics.cashSales}</span></div>
          <div class="row"><span>UPI / Online:</span><span>₹${daySalesMetrics.upiSales}</span></div>
          <div class="row"><span>Khata (Udhar):</span><span>₹${daySalesMetrics.khataSales}</span></div>
          <div class="row"><span>Swiggy:</span><span>₹${daySalesMetrics.swiggySales}</span></div>
          <div class="row"><span>Zomato:</span><span>₹${daySalesMetrics.zomatoSales}</span></div>
          <div class="row bold"><span>TOTAL SALES (${daySalesMetrics.orderCount} ord):</span><span>₹${daySalesMetrics.totalRevenue}</span></div>
          <div class="line"></div>
          <div class="bold center">PURCHASES & WASTAGE</div>
          <div class="row"><span>Purchases (Cash/UPI):</span><span>₹${dayPurchases.cashTotal}/${dayPurchases.upiTotal}</span></div>
          ${purchaseRowsHtml}
          <div class="row"><span>Expenses (Cash/UPI):</span><span>₹${dayExpenses.cashTotal}/${dayExpenses.upiTotal}</span></div>
          <div class="row"><span>Kharab Maal (Wastage):</span><span>₹${dayWastage.totalLoss}</span></div>
          ${wastageRowsHtml}
          <div class="line"></div>
          <div class="bold center">GALLA (CASH DRAWER)</div>
          <div class="row"><span>Opening Float:</span><span>₹${openingFloat}</span></div>
          <div class="row"><span>+ Cash Sales:</span><span>+₹${daySalesMetrics.cashSales}</span></div>
          <div class="row"><span>+ Khata Cash Recv:</span><span>+₹${dayKhataMetrics.cashCollected}</span></div>
          <div class="row"><span>- Cash Expenses:</span><span>-₹${dayExpenses.cashTotal}</span></div>
          <div class="row"><span>- Cash Purchases:</span><span>-₹${dayPurchases.cashTotal}</span></div>
          <div class="row bold"><span>EXPECTED CASH:</span><span>₹${expectedCashInTill}</span></div>
          <div class="row bold"><span>ACTUAL CASH:</span><span>₹${effectiveActualCash}</span></div>
          <div class="row bold"><span>FARQ (DIFF):</span><span>${discrepancy >= 0 ? '+' : ''}₹${discrepancy}</span></div>
          <div class="row"><span>NET UPI FLOW:</span><span>₹${netUpiBankFlow}</span></div>
          <div class="line"></div>
          <div class="center" style="margin-top: 12px; font-size: 11px;">Verified & Closed by ${closedBy}</div>
        </body>
      </html>
    `;
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(slipHtml);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 300);
    }
  };

  const toggleDetailSection = (key) => {
    setExpandedDetail(prev => (prev === key ? 'none' : key));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-3xl w-full overflow-hidden text-white flex flex-col my-auto max-h-[93vh]">

        {/* Top Header */}
        <div className="p-4 sm:p-5 pb-3 flex items-center justify-between border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shadow-lg shadow-amber-500/10">
              <Moon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold font-serif-title text-slate-100">
                  Day-End Closing (Poora Hisab)
                </h3>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Z-Report
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Cash, UPI, Khata, Swiggy, Zomato + Kharidari + Kharab Maal ek jagah
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-800 bg-slate-950/40 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('closing')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'closing'
                ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Aaj Ka Day Closing</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'history'
                ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Past Closings History ({closingHistory.length})</span>
          </button>
        </div>

        {activeTab === 'closing' ? (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">

            {/* Date and Closed By Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-850/70 p-3 rounded-2xl border border-slate-800">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                  Closing Date
                </label>
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="bg-transparent focus:outline-none w-full text-white cursor-pointer font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                  Closed By (Manager / Owner)
                </label>
                <input
                  type="text"
                  value={closedBy}
                  onChange={(e) => setClosedBy(e.target.value)}
                  placeholder="Manager Name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50"
                />
              </div>
            </div>

            {/* 1. CHANNEL-WISE SALES SUMMARY (Cash, UPI, Khata, Swiggy, Zomato) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                  <span>Aaj Ki Bikri — Channel Breakdown</span>
                </h4>
                <div className="text-xs font-black text-amber-400">
                  Total: ₹{daySalesMetrics.totalRevenue.toLocaleString()} <span className="text-[10px] font-semibold text-slate-400">({daySalesMetrics.orderCount} orders • {daySalesMetrics.totalUnitsSold} items)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30">
                  <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300 uppercase">
                    <span>💵 Cash</span>
                    <span className="opacity-75">{daySalesMetrics.channelOrderCounts.cash} ord</span>
                  </div>
                  <div className="mt-1 font-mono text-sm sm:text-base font-black text-white">
                    ₹{daySalesMetrics.cashSales.toLocaleString()}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/30">
                  <div className="flex items-center justify-between text-[10px] font-bold text-sky-300 uppercase">
                    <span>📱 UPI</span>
                    <span className="opacity-75">{daySalesMetrics.channelOrderCounts.upi} ord</span>
                  </div>
                  <div className="mt-1 font-mono text-sm sm:text-base font-black text-white">
                    ₹{daySalesMetrics.upiSales.toLocaleString()}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30">
                  <div className="flex items-center justify-between text-[10px] font-bold text-amber-300 uppercase">
                    <span>📒 Khata</span>
                    <span className="opacity-75">{daySalesMetrics.channelOrderCounts.khata} ord</span>
                  </div>
                  <div className="mt-1 font-mono text-sm sm:text-base font-black text-white">
                    ₹{daySalesMetrics.khataSales.toLocaleString()}
                  </div>
                  {dayKhataMetrics.totalCollected > 0 && (
                    <div className="text-[9px] font-bold text-teal-300 mt-0.5">
                      Vasooli: +₹{dayKhataMetrics.totalCollected}
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-orange-950/40 border border-orange-500/30">
                  <div className="flex items-center justify-between text-[10px] font-bold text-orange-300 uppercase">
                    <span>🟠 Swiggy</span>
                    <span className="opacity-75">{daySalesMetrics.channelOrderCounts.swiggy} ord</span>
                  </div>
                  <div className="mt-1 font-mono text-sm sm:text-base font-black text-white">
                    ₹{daySalesMetrics.swiggySales.toLocaleString()}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 col-span-2 sm:col-span-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-rose-300 uppercase">
                    <span>🔴 Zomato</span>
                    <span className="opacity-75">{daySalesMetrics.channelOrderCounts.zomato} ord</span>
                  </div>
                  <div className="mt-1 font-mono text-sm sm:text-base font-black text-white">
                    ₹{daySalesMetrics.zomatoSales.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. PURCHASES + WASTAGE + EXPENSES TODAY */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Purchases Card */}
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleDetailSection('purchases')}
                  className="p-3 text-left flex items-start justify-between gap-2 hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Aaj Kya Kharida</span>
                    </div>
                    <div className="font-mono text-base font-black text-white mt-0.5">
                      ₹{dayPurchases.total.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Cash: ₹{dayPurchases.cashTotal} • UPI: ₹{dayPurchases.upiTotal}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span>{dayPurchases.items.length}</span>
                    {expandedDetail === 'purchases' || expandedDetail === 'all' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </div>
                </button>
                {(expandedDetail === 'purchases' || expandedDetail === 'all') && (
                  <div className="border-t border-slate-800/80 px-3 py-2 max-h-32 overflow-y-auto space-y-1.5 text-[11px]">
                    {dayPurchases.items.length === 0 ? (
                      <p className="text-slate-500 italic">Aaj koi stock purchase nahi</p>
                    ) : (
                      dayPurchases.items.map(p => (
                        <div key={p.id} className="flex items-center justify-between gap-2">
                          <div className="truncate">
                            <span className="font-bold text-slate-200">{p.materialName}</span>
                            <span className="text-slate-400 ml-1">({p.quantityReceived} {p.unit})</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`px-1 rounded text-[9px] font-bold ${isOnlinePaymentMode(p.paymentMode) ? 'bg-sky-500/20 text-sky-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                              {isOnlinePaymentMode(p.paymentMode) ? 'UPI' : 'Cash'}
                            </span>
                            <span className="font-mono font-bold text-amber-300">₹{round2(p.totalCost)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Wastage Card */}
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleDetailSection('wastage')}
                  className="p-3 text-left flex items-start justify-between gap-2 hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Kya Kharab Hua</span>
                    </div>
                    <div className="font-mono text-base font-black text-rose-300 mt-0.5">
                      ₹{dayWastage.totalLoss.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {dayWastage.items.length} wastage {dayWastage.items.length === 1 ? 'entry' : 'entries'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span>{dayWastage.items.length}</span>
                    {expandedDetail === 'wastage' || expandedDetail === 'all' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </div>
                </button>
                {(expandedDetail === 'wastage' || expandedDetail === 'all') && (
                  <div className="border-t border-slate-800/80 px-3 py-2 max-h-32 overflow-y-auto space-y-1.5 text-[11px]">
                    {dayWastage.items.length === 0 ? (
                      <p className="text-slate-500 italic">Aaj koi maal kharab nahi hua</p>
                    ) : (
                      dayWastage.items.map(w => (
                        <div key={w.id} className="flex items-center justify-between gap-2">
                          <div className="truncate">
                            <span className="font-bold text-slate-200">{w.ingredientName}</span>
                            <span className="text-slate-400 ml-1">({w.quantity} {w.unit})</span>
                            {w.reason && <span className="block text-[9px] text-rose-400/90 truncate">{w.reason}</span>}
                          </div>
                          <span className="font-mono font-bold text-rose-300 shrink-0">-₹{round2(w.costValue)}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Daily Expenses Card */}
              <div className="rounded-2xl bg-slate-950/70 border border-slate-800 overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleDetailSection('expenses')}
                  className="p-3 text-left flex items-start justify-between gap-2 hover:bg-slate-800/40 transition cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-purple-300">
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Daily Expenses</span>
                    </div>
                    <div className="font-mono text-base font-black text-white mt-0.5">
                      ₹{dayExpenses.total.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Cash: ₹{dayExpenses.cashTotal} • UPI: ₹{dayExpenses.upiTotal}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span>{dayExpenses.items.length}</span>
                    {expandedDetail === 'expenses' || expandedDetail === 'all' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </div>
                </button>
                {(expandedDetail === 'expenses' || expandedDetail === 'all') && (
                  <div className="border-t border-slate-800/80 px-3 py-2 max-h-32 overflow-y-auto space-y-1.5 text-[11px]">
                    {dayExpenses.items.length === 0 ? (
                      <p className="text-slate-500 italic">Aaj koi expense bill nahi</p>
                    ) : (
                      dayExpenses.items.map(exp => (
                        <div key={exp.id} className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-200 truncate">{exp.title || exp.category}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`px-1 rounded text-[9px] font-bold ${isOnlinePaymentMode(exp.paymentMode) ? 'bg-sky-500/20 text-sky-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                              {isOnlinePaymentMode(exp.paymentMode) ? 'UPI' : 'Cash'}
                            </span>
                            <span className="font-mono font-bold text-purple-300">₹{round2(exp.amount)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 3. GALLA HISAB (CASH DRAWER) + UPI & KHATA NET SUMMARY */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span>Cash Flow Breakdown (Galla Hisab)</span>
                </h4>
                <span className="text-[10px] font-bold text-sky-300 bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 rounded-full">
                  Net UPI/Bank Flow: ₹{netUpiBankFlow.toLocaleString()}
                </span>
              </div>

              <div className="bg-slate-950/60 rounded-2xl border border-slate-800/90 divide-y divide-slate-800/80 text-xs">
                {/* 1. Opening Cash Float */}
                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center text-xs">
                      1
                    </span>
                    <div>
                      <span className="font-bold text-slate-200">Opening Cash Float</span>
                      <p className="text-[10px] text-slate-500">Subah shift start par galle me cash</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 px-2 py-1 rounded-xl">
                    <span className="text-slate-400 text-xs font-bold">₹</span>
                    <input
                      type="number"
                      value={openingFloat}
                      onChange={(e) => setOpeningFloat(e.target.value)}
                      className="w-20 text-right bg-transparent text-white font-mono font-bold focus:outline-none"
                    />
                  </div>
                </div>

                {/* 2. Today's Cash Sales */}
                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      +
                    </span>
                    <div>
                      <span className="font-bold text-slate-200">Today's Cash Sales</span>
                      <p className="text-[10px] text-emerald-400 font-medium">Counter cash collected ({daySalesMetrics.channelOrderCounts.cash} orders)</p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    +₹{daySalesMetrics.cashSales}
                  </span>
                </div>

                {/* 3. Khata Cash Recovered */}
                {dayKhataMetrics.cashCollected > 0 && (
                  <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-400 font-bold flex items-center justify-center text-xs">
                        +
                      </span>
                      <div>
                        <span className="font-bold text-slate-200">Khata (Udhar) Cash Vasooli</span>
                        <p className="text-[10px] text-teal-400 font-medium">Purana udhar aaj cash me aaya</p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-teal-400 text-sm">
                      +₹{dayKhataMetrics.cashCollected}
                    </span>
                  </div>
                )}

                {/* 4. Cash Expenses */}
                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-400 font-bold flex items-center justify-center text-xs">
                      -
                    </span>
                    <div>
                      <span className="font-bold text-slate-200">Cash Expenses Paid</span>
                      <p className="text-[10px] text-rose-400 font-medium">Galle se daily kharche (Gas/Staff/Bills)</p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-rose-400 text-sm">
                    -₹{dayExpenses.cashTotal}
                  </span>
                </div>

                {/* 5. Cash Raw Material Purchases */}
                <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center text-xs">
                      -
                    </span>
                    <div>
                      <span className="font-bold text-slate-200">Cash Stock Purchases (Kharidari)</span>
                      <p className="text-[10px] text-amber-400 font-medium">Sabzi, doodh, packaging cash kharidari</p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-amber-400 text-sm">
                    -₹{dayPurchases.cashTotal}
                  </span>
                </div>

                {/* Expected Cash in Drawer */}
                <div className="p-3 bg-slate-900/90 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                      Expected Cash in Drawer (Galla)
                    </span>
                    <p className="text-[10px] text-slate-400">Galle me itna cash hona chahiye</p>
                  </div>
                  <span className="font-mono text-base font-black text-amber-400">
                    ₹{expectedCashInTill}
                  </span>
                </div>
              </div>

              {/* Quick Non-Cash / Khata Ledger Strip */}
              <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-950/50 border border-slate-800 rounded-xl p-2.5">
                <div>
                  <span className="text-slate-400 block text-[10px]">📱 UPI Net (Sales + Khata - Exp/Buy)</span>
                  <span className={`font-mono font-black ${netUpiBankFlow >= 0 ? 'text-sky-300' : 'text-rose-300'}`}>
                    ₹{netUpiBankFlow.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">🛵 Swiggy + Zomato</span>
                  <span className="font-mono font-black text-orange-300">
                    ₹{round2(daySalesMetrics.swiggySales + daySalesMetrics.zomatoSales).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 flex items-center gap-1 text-[10px]">
                    <BookOpen className="w-3 h-3 text-amber-400" /> Total Khata Baki
                  </span>
                  <span className="font-mono font-black text-amber-300">
                    ₹{dayKhataMetrics.totalOutstanding.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* 4. Actual Physical Cash Counted */}
            <div className="bg-slate-850/80 rounded-2xl p-3.5 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-200">Actual Cash Counted in Drawer</h4>
                  <p className="text-[11px] text-slate-400">Physical count kitna nikla?</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDenominationDetail(!showDenominationDetail)}
                  className="text-[11px] font-bold text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                >
                  {showDenominationDetail ? 'Hide Note Count' : 'Count by Notes (₹500, ₹200...)'}
                </button>
              </div>

              {!showDenominationDetail ? (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-mono text-lg font-bold">₹</span>
                  <input
                    type="number"
                    value={manualActualCash}
                    onChange={(e) => setManualActualCash(e.target.value)}
                    placeholder={String(expectedCashInTill)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2 text-base font-mono font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {[500, 200, 100, 50, 20, 10].map(note => (
                    <div key={note} className="bg-slate-900/80 p-2 rounded-xl border border-slate-800 flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-300">₹{note} ×</span>
                      <input
                        type="number"
                        min="0"
                        value={denominations[note]}
                        onChange={(e) => setDenominations(prev => ({ ...prev, [note]: e.target.value }))}
                        placeholder="0"
                        className="w-14 bg-slate-800 rounded-lg px-1.5 py-1 text-center font-mono text-xs font-bold text-white focus:outline-none"
                      />
                    </div>
                  ))}
                  <div className="col-span-2 sm:col-span-2 bg-slate-900/80 p-2 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-300">Coins / Sikka:</span>
                    <input
                      type="number"
                      min="0"
                      value={denominations.coins}
                      onChange={(e) => setDenominations(prev => ({ ...prev, coins: e.target.value }))}
                      placeholder="₹ Coins Total"
                      className="w-24 bg-slate-800 rounded-lg px-2 py-1 text-right font-mono text-xs font-bold text-white focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-4 text-right text-xs font-mono font-bold text-amber-400">
                    Denominations Total: ₹{calculatedDenominationsTotal}
                  </div>
                </div>
              )}
            </div>

            {/* Discrepancy Status Card */}
            <div className={`p-3.5 rounded-2xl border text-left transition-all ${
              discrepancy === 0
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : discrepancy > 0
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {discrepancy === 0 ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : discrepancy > 0 ? (
                    <ArrowUpRight className="w-5 h-5 text-amber-400 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-5 h-5 text-rose-400 shrink-0" />
                  )}
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wide">
                      {discrepancy === 0
                        ? 'Hisab Exact Match! (100% Barabar)'
                        : discrepancy > 0
                        ? `Surplus Cash (+₹${discrepancy} Extra)`
                        : `Shortage (Cash Kam) (-₹${Math.abs(discrepancy)} Missing)`}
                    </h4>
                    <p className="text-[11px] opacity-80">
                      Expected: ₹{expectedCashInTill} • Actual Count: ₹{effectiveActualCash}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-mono text-lg font-black">
                    {discrepancy >= 0 ? '+' : ''}₹{discrepancy}
                  </span>
                </div>
              </div>
            </div>

            {/* Closing Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">
                Closing Remarks / Notes (Optional)
              </label>
              <textarea
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Raat ka hisab complete, galla band..."
                rows={2}
                className="w-full bg-slate-850 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50 resize-none"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleSaveClosing}
                className="flex-1 min-w-[140px] py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-600/20 cursor-pointer transition-all flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>Save Day Closing</span>
              </button>

              <button
                type="button"
                onClick={handlePrintSlip}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs rounded-xl border border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
                title="Print Thermal Shift Receipt"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Print Z-Report</span>
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs rounded-xl border border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
                title="Copy formatted text to send on WhatsApp"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-400" />}
                <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
              </button>
            </div>

          </div>
        ) : (
          /* Tab 2: Past Closings History */
          <div className="p-4 sm:p-6 overflow-y-auto space-y-3">
            {closingHistory.length === 0 ? (
              <div className="text-center py-12 text-slate-500 space-y-2">
                <History className="w-10 h-10 mx-auto opacity-40" />
                <p className="text-sm font-semibold">Abhi koi day-end closing record nahi hai.</p>
                <p className="text-xs">Aaj ka hisab save karte hi yahan history dikhegi.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {closingHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-slate-850/80 border border-slate-800 space-y-2 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-white">{item.date}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            item.status === 'matched'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : item.status === 'surplus'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}>
                            {item.status === 'matched' ? 'Matched' : item.status === 'surplus' ? `+₹${item.difference} Surplus` : `-₹${Math.abs(item.difference)} Shortage`}
                          </span>
                        </div>
                        <p className="text-slate-400 mt-1">
                          By {item.closedBy || 'Owner'} • Expected Cash: <span className="font-mono text-slate-200">₹{item.expectedCash}</span> • Actual: <span className="font-mono text-slate-200">₹{item.actualCash}</span>
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0 bg-slate-900/60 px-3 py-2 rounded-xl border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">Total Sales</div>
                        <div className="font-mono text-sm font-bold text-amber-400">
                          ₹{item.totalDaySales || 0} <span className="text-[10px] text-slate-400 font-normal">({item.orderCount || 0} ord)</span>
                        </div>
                      </div>
                    </div>

                    {item.salesBreakdown && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80 text-[10px] font-bold">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Cash: ₹{item.salesBreakdown.cash || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">UPI: ₹{item.salesBreakdown.upi || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">Khata: ₹{item.salesBreakdown.khata || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-300">Swiggy: ₹{item.salesBreakdown.swiggy || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">Zomato: ₹{item.salesBreakdown.zomato || 0}</span>
                        {(item.totalPurchases > 0 || item.cashPurchases > 0) && (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-200">Kharidari: ₹{item.totalPurchases ?? item.cashPurchases}</span>
                        )}
                        {item.wastageLoss > 0 && (
                          <span className="px-2 py-0.5 rounded bg-rose-900/50 text-rose-200">Kharab: ₹{item.wastageLoss}</span>
                        )}
                      </div>
                    )}

                    {item.notes && (
                      <p className="text-[11px] text-slate-500 italic">"{item.notes}"</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
