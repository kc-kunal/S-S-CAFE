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
  BookOpen,
  Wallet
} from 'lucide-react';
import {
  getTodayDateString,
  classifySalePaymentMethod,
  getUniqueOrderCount,
  calculateAggregatorLedger
} from '../utils/storage';

const round2 = (val) => Math.round((Number(val) || 0) * 100) / 100;

const isOnlinePaymentMode = (mode) => {
  const m = String(mode || '').trim().toLowerCase();
  return (
    m === 'online' ||
    m === 'upi' ||
    m === 'bank' ||
    m === 'card' ||
    m.includes('upi') ||
    m.includes('paytm') ||
    m.includes('gpay') ||
    m.includes('phonepe')
  );
};

export default function DayClosingModal({
  isOpen,
  onClose,
  salesLogs = [],
  expenses = [],
  procurementLogs = [],
  wastageLogs = [],
  khataLedger = [],
  settlements = [],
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

  // Collapsible details & optional drawer check
  const [expandedDetail, setExpandedDetail] = useState('none'); // 'none' | 'purchases' | 'wastage' | 'expenses'
  const [showDrawerCheck, setShowDrawerCheck] = useState(false);
  const [showDenominationDetail, setShowDenominationDetail] = useState(false);
  const [manualActualCash, setManualActualCash] = useState('');
  const [denominations, setDenominations] = useState({
    500: '',
    200: '',
    100: '',
    50: '',
    20: '',
    10: '',
    coins: ''
  });

  // 1. Aaj Kitna Sell Kaha Hua (Cash, UPI, Khata, Swiggy, Zomato)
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

  // 2. Aaj Ki Kharidari (Purchases)
  const dayPurchases = useMemo(() => {
    const items = procurementLogs.filter(p => p.date === selectedDate);
    let cashTotal = 0;
    let upiTotal = 0;
    items.forEach(p => {
      const cost = Number(p.totalCost) || ((Number(p.quantityReceived) || 0) * (Number(p.ratePerUnit) || 0)) || 0;
      if (isOnlinePaymentMode(p.paymentMode)) upiTotal += cost;
      else cashTotal += cost;
    });
    return {
      items,
      cashTotal: round2(cashTotal),
      upiTotal: round2(upiTotal),
      total: round2(cashTotal + upiTotal)
    };
  }, [procurementLogs, selectedDate]);

  // 3. Aaj Ke Daily Expenses
  const dayExpenses = useMemo(() => {
    const items = expenses.filter(e => e.date === selectedDate);
    let cashTotal = 0;
    let upiTotal = 0;
    items.forEach(e => {
      const amt = Number(e.amount) || 0;
      if (isOnlinePaymentMode(e.paymentMode)) upiTotal += amt;
      else cashTotal += amt;
    });
    return {
      items,
      cashTotal: round2(cashTotal),
      upiTotal: round2(upiTotal),
      total: round2(cashTotal + upiTotal)
    };
  }, [expenses, selectedDate]);

  // 4. Aaj Kya Kharab Hua (Wastage Loss)
  const dayWastage = useMemo(() => {
    const items = wastageLogs.filter(w => w.date === selectedDate);
    const totalLoss = items.reduce((sum, w) => sum + (Number(w.costValue) || 0), 0);
    return {
      items,
      totalLoss: round2(totalLoss)
    };
  }, [wastageLogs, selectedDate]);

  // 5. Abhi Swiggy aur Zomato me Kitna Baki Hai (Live Unsettled Ledger)
  const aggregatorPending = useMemo(() => {
    const ledger = calculateAggregatorLedger(salesLogs, settlements);
    const swiggy = ledger.Swiggy || {};
    const zomato = ledger.Zomato || {};
    const swiggyPending = round2(swiggy.pendingUnsettled);
    const zomatoPending = round2(zomato.pendingUnsettled);
    return {
      swiggyPending,
      swiggyOrders: swiggy.pendingOrdersCount || 0,
      zomatoPending,
      zomatoOrders: zomato.pendingOrdersCount || 0,
      totalPending: round2(swiggyPending + zomatoPending)
    };
  }, [salesLogs, settlements]);

  // 6. Abhi Udhari (Khata) Kitni Hai + Aaj Vasooli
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
        if (isOnlinePaymentMode(k.paymentMode)) upiCollected += amt;
        else cashCollected += amt;
      }
    });

    const totalOutstanding = Object.values(customerBalances).reduce((sum, bal) => sum + Math.max(0, bal), 0);
    return {
      khataGivenToday: daySalesMetrics.khataSales,
      cashCollected: round2(cashCollected),
      upiCollected: round2(upiCollected),
      totalCollected: round2(cashCollected + upiCollected),
      totalOutstanding: round2(totalOutstanding)
    };
  }, [khataLedger, selectedDate, daySalesMetrics.khataSales]);

  // 7. Sab Mila Ke Calculations
  const summaryTotals = useMemo(() => {
    const todayCashOut = round2(dayPurchases.cashTotal + dayExpenses.cashTotal);
    const todayUpiOut = round2(dayPurchases.upiTotal + dayExpenses.upiTotal);
    const todayTotalSpend = round2(dayPurchases.total + dayExpenses.total); // Kharidari + Expenses
    const todaySpendWithWastage = round2(todayTotalSpend + dayWastage.totalLoss);

    const netCashToday = round2(daySalesMetrics.cashSales + dayKhataMetrics.cashCollected - todayCashOut);
    const netUpiToday = round2(daySalesMetrics.upiSales + dayKhataMetrics.upiCollected - todayUpiOut);
    const netInHandAndBankToday = round2(netCashToday + netUpiToday);

    const todayNetProfit = round2(daySalesMetrics.totalRevenue - todaySpendWithWastage);
    const totalPendingReceivable = round2(aggregatorPending.totalPending + dayKhataMetrics.totalOutstanding);
    const sabMilaKeTotal = round2(netInHandAndBankToday + totalPendingReceivable);

    return {
      todayCashOut,
      todayUpiOut,
      todayTotalSpend,
      todaySpendWithWastage,
      netCashToday,
      netUpiToday,
      netInHandAndBankToday,
      todayNetProfit,
      totalPendingReceivable,
      sabMilaKeTotal
    };
  }, [daySalesMetrics, dayPurchases, dayExpenses, dayWastage, dayKhataMetrics, aggregatorPending]);

  // Optional Physical Galla Cash Match
  const expectedCashInTill = useMemo(() => {
    return round2((Number(openingFloat) || 0) + summaryTotals.netCashToday);
  }, [openingFloat, summaryTotals.netCashToday]);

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
      netCashToday: summaryTotals.netCashToday,
      netUpiFlow: summaryTotals.netUpiToday,
      swiggyPending: aggregatorPending.swiggyPending,
      zomatoPending: aggregatorPending.zomatoPending,
      khataOutstanding: dayKhataMetrics.totalOutstanding,
      sabMilaKeTotal: summaryTotals.sabMilaKeTotal,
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
      showToast('✅ Day Closing Hisab Save Ho Gaya!');
    }
  };

  const getSummaryShareText = () => {
    const cafeName = currentCafe?.cafeName || 'S&S Cafe';
    return `🌙 *${cafeName} - DAY CLOSING*\n` +
      `📅 *Date:* ${selectedDate} | 👤 *By:* ${closedBy}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `📊 *AAJ KA TOTAL SELL:* ₹${daySalesMetrics.totalRevenue} (${daySalesMetrics.orderCount} orders)\n` +
      `• 💵 Cash: ₹${daySalesMetrics.cashSales}\n` +
      `• 📱 UPI: ₹${daySalesMetrics.upiSales}\n` +
      `• 📒 Khata (Udhar): ₹${daySalesMetrics.khataSales}\n` +
      `• 🟠 Swiggy: ₹${daySalesMetrics.swiggySales}\n` +
      `• 🔴 Zomato: ₹${daySalesMetrics.zomatoSales}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `💸 *AAJ KA KHARACH:* ₹${summaryTotals.todayTotalSpend}\n` +
      `• Maal Kharida: ₹${dayPurchases.total} (Cash ₹${dayPurchases.cashTotal} | UPI ₹${dayPurchases.upiTotal})\n` +
      `• Daily Expenses: ₹${dayExpenses.total} (Cash ₹${dayExpenses.cashTotal} | UPI ₹${dayExpenses.upiTotal})\n` +
      `• Kharab Maal (Wastage): ₹${dayWastage.totalLoss}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `⏳ *ABHI KAHAN KITNA BAKI HAI:*\n` +
      `• 🟠 Swiggy me: ₹${aggregatorPending.swiggyPending} (${aggregatorPending.swiggyOrders} ord)\n` +
      `• 🔴 Zomato me: ₹${aggregatorPending.zomatoPending} (${aggregatorPending.zomatoOrders} ord)\n` +
      `• 📒 Udhari (Khata Baki): ₹${dayKhataMetrics.totalOutstanding}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `✅ *SAB MILA KE HISAB:*\n` +
      `• Hath + Bank (Aaj Net): ₹${summaryTotals.netInHandAndBankToday} (Cash ₹${summaryTotals.netCashToday} | UPI ₹${summaryTotals.netUpiToday})\n` +
      `• Bahar Baki (Swiggy+Zomato+Udhar): ₹${summaryTotals.totalPendingReceivable}\n` +
      `• 🏆 *Sab Mila Ke Total:* ₹${summaryTotals.sabMilaKeTotal}` +
      `${closingNotes ? `\n📝 *Notes:* ${closingNotes}` : ''}`;
  };

  const handleCopySummary = () => {
    navigator.clipboard.writeText(getSummaryShareText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    if (showToast) showToast('📋 Day Closing Summary copy ho gaya!');
  };

  const handlePrintSlip = () => {
    const slipHtml = `
      <html>
        <head>
          <title>Day Closing - ${selectedDate}</title>
          <style>
            body { font-family: 'Courier New', monospace; font-size: 12px; width: 290px; margin: 0 auto; padding: 10px; }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .line { border-top: 1px dashed #000; margin: 7px 0; }
            .row { display: flex; justify-content: space-between; margin: 3px 0; gap: 8px; }
          </style>
        </head>
        <body>
          <div class="center bold" style="font-size: 15px;">${currentCafe?.cafeName || 'S&S CAFE'}</div>
          <div class="center">DAY CLOSING REPORT</div>
          <div class="line"></div>
          <div class="row"><span>Date:</span><span>${selectedDate}</span></div>
          <div class="row"><span>Closed By:</span><span>${closedBy}</span></div>
          <div class="line"></div>
          <div class="bold center">AAJ KA SELL (${daySalesMetrics.orderCount} ORD)</div>
          <div class="row"><span>Cash:</span><span>₹${daySalesMetrics.cashSales}</span></div>
          <div class="row"><span>UPI:</span><span>₹${daySalesMetrics.upiSales}</span></div>
          <div class="row"><span>Khata (Udhar):</span><span>₹${daySalesMetrics.khataSales}</span></div>
          <div class="row"><span>Swiggy:</span><span>₹${daySalesMetrics.swiggySales}</span></div>
          <div class="row"><span>Zomato:</span><span>₹${daySalesMetrics.zomatoSales}</span></div>
          <div class="row bold"><span>TOTAL SELL:</span><span>₹${daySalesMetrics.totalRevenue}</span></div>
          <div class="line"></div>
          <div class="bold center">AAJ KA KHARACH</div>
          <div class="row"><span>Maal Kharida:</span><span>₹${dayPurchases.total}</span></div>
          <div class="row"><span>Daily Expenses:</span><span>₹${dayExpenses.total}</span></div>
          <div class="row"><span>Kharab Maal Loss:</span><span>₹${dayWastage.totalLoss}</span></div>
          <div class="row bold"><span>TOTAL KHARACH:</span><span>₹${summaryTotals.todayTotalSpend}</span></div>
          <div class="line"></div>
          <div class="bold center">BAHAR BAKI (RECEIVABLE)</div>
          <div class="row"><span>Swiggy me:</span><span>₹${aggregatorPending.swiggyPending}</span></div>
          <div class="row"><span>Zomato me:</span><span>₹${aggregatorPending.zomatoPending}</span></div>
          <div class="row"><span>Udhari (Khata):</span><span>₹${dayKhataMetrics.totalOutstanding}</span></div>
          <div class="line"></div>
          <div class="row bold"><span>Aaj Hath/Bank Net:</span><span>₹${summaryTotals.netInHandAndBankToday}</span></div>
          <div class="row bold"><span>Bahar Baki Total:</span><span>₹${summaryTotals.totalPendingReceivable}</span></div>
          <div class="row bold" style="font-size: 14px;"><span>SAB MILA KE:</span><span>₹${summaryTotals.sabMilaKeTotal}</span></div>
          <div class="line"></div>
          <div class="center" style="margin-top: 10px; font-size: 11px;">Closed by ${closedBy}</div>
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

  const toggleDetail = (key) => {
    setExpandedDetail(prev => (prev === key ? 'none' : key));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden text-white flex flex-col my-auto max-h-[93vh]">

        {/* Header */}
        <div className="p-4 sm:p-5 pb-3 flex items-center justify-between border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
              <Moon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold font-serif-title text-slate-100">
                Day Closing — Aaj Ka Simple Hisab
              </h3>
              <p className="text-[11px] text-slate-400">
                Kitna sell, kitna kharach, Swiggy/Zomato me kitna &amp; udhari sab mila ke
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

        {/* Tabs */}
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
            <span>Aaj Ka Hisab</span>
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
            <span>Past History ({closingHistory.length})</span>
          </button>
        </div>

        {activeTab === 'closing' ? (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">

            {/* Date & Closed By */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs">
                <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent focus:outline-none w-full text-white cursor-pointer font-bold"
                />
              </div>
              <input
                type="text"
                value={closedBy}
                onChange={(e) => setClosedBy(e.target.value)}
                placeholder="Closed By (Owner)"
                className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50"
              />
            </div>

            {/* 1. AAJ KITNA SELL KAHA HUA */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                  1. Aaj Kitna Sell Kaha Hua
                </span>
                <span className="text-sm font-black text-amber-400">
                  Total: ₹{daySalesMetrics.totalRevenue.toLocaleString()}
                  <span className="text-[10px] font-medium text-slate-400 ml-1">({daySalesMetrics.orderCount} ord)</span>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30">
                  <div className="text-[10px] font-bold text-emerald-300">💵 Cash</div>
                  <div className="font-mono text-sm font-black text-white mt-0.5">₹{daySalesMetrics.cashSales.toLocaleString()}</div>
                  <div className="text-[9px] text-emerald-400/80">{daySalesMetrics.channelOrderCounts.cash} orders</div>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/30">
                  <div className="text-[10px] font-bold text-sky-300">📱 UPI</div>
                  <div className="font-mono text-sm font-black text-white mt-0.5">₹{daySalesMetrics.upiSales.toLocaleString()}</div>
                  <div className="text-[9px] text-sky-400/80">{daySalesMetrics.channelOrderCounts.upi} orders</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/30">
                  <div className="text-[10px] font-bold text-amber-300">📒 Khata</div>
                  <div className="font-mono text-sm font-black text-white mt-0.5">₹{daySalesMetrics.khataSales.toLocaleString()}</div>
                  <div className="text-[9px] text-amber-400/80">{daySalesMetrics.channelOrderCounts.khata} orders</div>
                </div>
                <div className="p-2.5 rounded-xl bg-orange-950/40 border border-orange-500/30">
                  <div className="text-[10px] font-bold text-orange-300">🟠 Swiggy</div>
                  <div className="font-mono text-sm font-black text-white mt-0.5">₹{daySalesMetrics.swiggySales.toLocaleString()}</div>
                  <div className="text-[9px] text-orange-400/80">{daySalesMetrics.channelOrderCounts.swiggy} orders</div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 col-span-2 sm:col-span-1">
                  <div className="text-[10px] font-bold text-rose-300">🔴 Zomato</div>
                  <div className="font-mono text-sm font-black text-white mt-0.5">₹{daySalesMetrics.zomatoSales.toLocaleString()}</div>
                  <div className="text-[9px] text-rose-400/80">{daySalesMetrics.channelOrderCounts.zomato} orders</div>
                </div>
              </div>
            </div>

            {/* 2. AAJ KITNA KHARACH HUA */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-rose-400" />
                  2. Aaj Kitna Kharach Hua
                </span>
                <span className="text-sm font-black text-rose-300">
                  Total Kharach: ₹{summaryTotals.todayTotalSpend.toLocaleString()}
                  {dayWastage.totalLoss > 0 && (
                    <span className="text-[10px] font-semibold text-rose-400/90 ml-1">(+ ₹{dayWastage.totalLoss} Kharab)</span>
                  )}
                </span>
              </div>

              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl bg-slate-900/50 text-xs">
                {/* Purchases Row */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleDetail('purchases')}
                    className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                      <span className="font-bold text-slate-200">Maal Kharida (Purchases)</span>
                      <span className="text-[10px] text-slate-400">Cash ₹{dayPurchases.cashTotal} • UPI ₹{dayPurchases.upiTotal}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-amber-300">₹{dayPurchases.total.toLocaleString()}</span>
                      {expandedDetail === 'purchases' ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                    </div>
                  </button>
                  {expandedDetail === 'purchases' && (
                    <div className="px-3 pb-2.5 space-y-1 text-[11px] border-t border-slate-800/60 pt-1.5 max-h-28 overflow-y-auto">
                      {dayPurchases.items.length === 0 ? (
                        <p className="text-slate-500 italic">Aaj koi purchase nahi hai</p>
                      ) : dayPurchases.items.map(p => (
                        <div key={p.id} className="flex justify-between text-slate-300">
                          <span>{p.materialName} ({p.quantityReceived} {p.unit})</span>
                          <span className="font-mono">₹{round2(p.totalCost)} [{isOnlinePaymentMode(p.paymentMode) ? 'UPI' : 'Cash'}]</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expenses Row */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleDetail('expenses')}
                    className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Receipt className="w-3.5 h-3.5 text-purple-400" />
                      <span className="font-bold text-slate-200">Daily Expenses (Gas/Staff/Bills)</span>
                      <span className="text-[10px] text-slate-400">Cash ₹{dayExpenses.cashTotal} • UPI ₹{dayExpenses.upiTotal}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-purple-300">₹{dayExpenses.total.toLocaleString()}</span>
                      {expandedDetail === 'expenses' ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                    </div>
                  </button>
                  {expandedDetail === 'expenses' && (
                    <div className="px-3 pb-2.5 space-y-1 text-[11px] border-t border-slate-800/60 pt-1.5 max-h-28 overflow-y-auto">
                      {dayExpenses.items.length === 0 ? (
                        <p className="text-slate-500 italic">Aaj koi expense bill nahi hai</p>
                      ) : dayExpenses.items.map(exp => (
                        <div key={exp.id} className="flex justify-between text-slate-300">
                          <span>{exp.title || exp.category}</span>
                          <span className="font-mono">₹{round2(exp.amount)} [{isOnlinePaymentMode(exp.paymentMode) ? 'UPI' : 'Cash'}]</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Wastage Row */}
                <div>
                  <button
                    type="button"
                    onClick={() => toggleDetail('wastage')}
                    className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span className="font-bold text-slate-200">Kharab Maal (Wastage Loss)</span>
                      <span className="text-[10px] text-slate-400">{dayWastage.items.length} items</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-rose-300">₹{dayWastage.totalLoss.toLocaleString()}</span>
                      {expandedDetail === 'wastage' ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                    </div>
                  </button>
                  {expandedDetail === 'wastage' && (
                    <div className="px-3 pb-2.5 space-y-1 text-[11px] border-t border-slate-800/60 pt-1.5 max-h-28 overflow-y-auto">
                      {dayWastage.items.length === 0 ? (
                        <p className="text-slate-500 italic">Aaj koi maal kharab nahi hua</p>
                      ) : dayWastage.items.map(w => (
                        <div key={w.id} className="flex justify-between text-slate-300">
                          <span>{w.ingredientName} ({w.quantity} {w.unit}){w.reason ? ` — ${w.reason}` : ''}</span>
                          <span className="font-mono text-rose-300">-₹{round2(w.costValue)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. ABHI SWIGGY / ZOMATO ME KITNA HAI & KITNI UDHARI BAKI HAI */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                  3. Abhi Bahar Kitna Hai (Swiggy / Zomato / Udhari)
                </span>
                <span className="text-xs font-black text-orange-300">
                  Total Baki: ₹{summaryTotals.totalPendingReceivable.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-orange-950/35 border border-orange-500/30">
                  <div className="text-[10px] font-bold text-orange-300 uppercase">🟠 Abhi Swiggy me hai</div>
                  <div className="font-mono text-base font-black text-white mt-0.5">
                    ₹{aggregatorPending.swiggyPending.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-orange-300/80">
                    {aggregatorPending.swiggyOrders} pending orders (Unsettled)
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-rose-950/35 border border-rose-500/30">
                  <div className="text-[10px] font-bold text-rose-300 uppercase">🔴 Abhi Zomato me hai</div>
                  <div className="font-mono text-base font-black text-white mt-0.5">
                    ₹{aggregatorPending.zomatoPending.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-rose-300/80">
                    {aggregatorPending.zomatoOrders} pending orders (Unsettled)
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/30">
                  <div className="text-[10px] font-bold text-amber-300 uppercase">📒 Total Udhari Baki</div>
                  <div className="font-mono text-base font-black text-white mt-0.5">
                    ₹{dayKhataMetrics.totalOutstanding.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-amber-300/80">
                    Aaj Udhar: ₹{dayKhataMetrics.khataGivenToday} • Vasooli: ₹{dayKhataMetrics.totalCollected}
                  </div>
                </div>
              </div>
            </div>

            {/* 4. SAB MILA KE KITNA HUA (FINAL GRAND SUMMARY) */}
            <div className="bg-gradient-to-br from-emerald-950/50 via-slate-900 to-amber-950/40 border border-amber-500/40 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-amber-400" />
                  4. Sab Mila Ke Kitna Hua
                </span>
                <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
                  Aaj Net Bachat: ₹{summaryTotals.todayNetProfit.toLocaleString()}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-300">
                  <span>💵 + 📱 Aaj Hath &amp; Bank me Net Aaya <span className="text-[10px] text-slate-400">(Cash ₹{summaryTotals.netCashToday} + UPI ₹{summaryTotals.netUpiToday})</span></span>
                  <span className="font-mono font-bold text-emerald-300">₹{summaryTotals.netInHandAndBankToday.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>🛵 + 📒 Swiggy (₹{aggregatorPending.swiggyPending}) + Zomato (₹{aggregatorPending.zomatoPending}) + Udhari (₹{dayKhataMetrics.totalOutstanding})</span>
                  <span className="font-mono font-bold text-orange-300">₹{summaryTotals.totalPendingReceivable.toLocaleString()}</span>
                </div>
                <div className="border-t border-slate-700/80 pt-2 flex items-center justify-between">
                  <span className="text-sm font-black text-amber-300">🏆 SAB MILA KE TOTAL</span>
                  <span className="font-mono text-lg font-black text-amber-400">
                    ₹{summaryTotals.sabMilaKeTotal.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* OPTIONAL: Galla Physical Cash Drawer Check */}
            <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-950/40">
              <button
                type="button"
                onClick={() => setShowDrawerCheck(!showDrawerCheck)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-300 hover:bg-slate-800/40 cursor-pointer transition"
              >
                <span className="flex items-center gap-2">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  Galla (Cash Drawer) Physical Note Check (Optional)
                </span>
                <span className="text-[11px] font-mono text-amber-300">
                  Expected: ₹{expectedCashInTill} {showDrawerCheck ? '▲' : '▼'}
                </span>
              </button>

              {showDrawerCheck && (
                <div className="p-3.5 border-t border-slate-800 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">Subah Opening Cash (₹)</label>
                      <input
                        type="number"
                        value={openingFloat}
                        onChange={(e) => setOpeningFloat(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">Actual Galle me Cash (₹)</label>
                      <input
                        type="number"
                        value={manualActualCash}
                        onChange={(e) => setManualActualCash(e.target.value)}
                        placeholder={String(expectedCashInTill)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono font-bold"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Expected in Galla: <strong className="text-amber-300">₹{expectedCashInTill}</strong> (Float ₹{openingFloat} + Cash Net ₹{summaryTotals.netCashToday})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDenominationDetail(!showDenominationDetail)}
                      className="text-[11px] font-bold text-indigo-400 underline cursor-pointer"
                    >
                      {showDenominationDetail ? 'Hide Notes' : 'Note Ginti (₹500, ₹200...)'}
                    </button>
                  </div>

                  {showDenominationDetail && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[500, 200, 100, 50, 20, 10].map(note => (
                        <div key={note} className="bg-slate-900 p-1.5 rounded-lg border border-slate-800 flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-300">₹{note}×</span>
                          <input
                            type="number"
                            min="0"
                            value={denominations[note]}
                            onChange={(e) => setDenominations(prev => ({ ...prev, [note]: e.target.value }))}
                            placeholder="0"
                            className="w-12 bg-slate-800 rounded px-1.5 py-0.5 text-center font-mono text-xs text-white"
                          />
                        </div>
                      ))}
                      <div className="col-span-2 bg-slate-900 p-1.5 rounded-lg border border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-300">Coins:</span>
                        <input
                          type="number"
                          min="0"
                          value={denominations.coins}
                          onChange={(e) => setDenominations(prev => ({ ...prev, coins: e.target.value }))}
                          placeholder="₹"
                          className="w-20 bg-slate-800 rounded px-2 py-0.5 text-right font-mono text-xs text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div className={`p-2.5 rounded-xl border flex items-center justify-between ${
                    discrepancy === 0
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : discrepancy > 0
                      ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}>
                    <span className="flex items-center gap-1.5 font-bold text-[11px]">
                      {discrepancy === 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : discrepancy > 0 ? <ArrowUpRight className="w-4 h-4 text-amber-400" /> : <ArrowDownRight className="w-4 h-4 text-rose-400" />}
                      {discrepancy === 0 ? 'Galla Exact Match!' : discrepancy > 0 ? 'Surplus Cash' : 'Shortage (Kam Hai)'}
                    </span>
                    <span className="font-mono font-black">{discrepancy >= 0 ? '+' : ''}₹{discrepancy}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Closing Notes */}
            <input
              type="text"
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="Note / Remarks (Optional): e.g. Raat ka hisab complete..."
              className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50"
            />

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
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
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Print</span>
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-xs rounded-xl border border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-400" />}
                <span>{copied ? 'Copied!' : 'WhatsApp Copy'}</span>
              </button>
            </div>

          </div>
        ) : (
          /* Past Closings History */
          <div className="p-4 sm:p-6 overflow-y-auto space-y-3">
            {closingHistory.length === 0 ? (
              <div className="text-center py-12 text-slate-500 space-y-2">
                <History className="w-10 h-10 mx-auto opacity-40" />
                <p className="text-sm font-semibold">Abhi koi day closing save nahi hua hai.</p>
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
                          <span className="text-[10px] text-slate-400">by {item.closedBy || 'Owner'}</span>
                        </div>
                        <p className="text-slate-400 mt-0.5">
                          Sell: <strong className="text-amber-300 font-mono">₹{item.totalDaySales || 0}</strong> • Kharach: <strong className="text-rose-300 font-mono">₹{round2((item.totalPurchases ?? item.cashPurchases ?? 0) + (item.totalExpenses ?? item.cashExpenses ?? 0))}</strong>
                          {item.wastageLoss > 0 && <> • Kharab: <strong className="text-rose-400 font-mono">₹{item.wastageLoss}</strong></>}
                        </p>
                      </div>

                      {item.sabMilaKeTotal !== undefined ? (
                        <div className="text-left sm:text-right shrink-0 bg-slate-900/70 px-3 py-1.5 rounded-xl border border-amber-500/30">
                          <div className="text-[10px] text-amber-300 uppercase font-bold">Sab Mila Ke</div>
                          <div className="font-mono text-sm font-black text-amber-400">₹{item.sabMilaKeTotal}</div>
                        </div>
                      ) : (
                        <div className="text-left sm:text-right shrink-0 bg-slate-900/60 px-3 py-1.5 rounded-xl border border-slate-800">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Total Sales</div>
                          <div className="font-mono text-sm font-bold text-amber-400">₹{item.totalDaySales || 0}</div>
                        </div>
                      )}
                    </div>

                    {item.salesBreakdown && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80 text-[10px] font-bold">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Cash: ₹{item.salesBreakdown.cash || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">UPI: ₹{item.salesBreakdown.upi || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">Khata: ₹{item.salesBreakdown.khata || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-orange-500/15 text-orange-300">Swiggy: ₹{item.salesBreakdown.swiggy || 0}</span>
                        <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">Zomato: ₹{item.salesBreakdown.zomato || 0}</span>
                        {(item.swiggyPending > 0 || item.zomatoPending > 0 || item.khataOutstanding > 0) && (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-orange-200">
                            Baki: Swg ₹{item.swiggyPending || 0} • Zom ₹{item.zomatoPending || 0} • Udhar ₹{item.khataOutstanding || 0}
                          </span>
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
