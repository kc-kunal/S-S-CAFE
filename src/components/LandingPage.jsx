import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Zap,
  ShoppingBag,
  TrendingUp,
  Boxes,
  Receipt,
  UtensilsCrossed,
  Bike,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Eye,
  LogIn,
  Store,
  Coffee,
  Pizza,
  Cloud,
  Check,
  Clock,
  ChevronRight,
  Star,
  Bell,
  Flame,
  Camera,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Target,
  Building2,
  ChefHat,
  CupSoda,
  IceCream,
  Layers
} from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function LandingPage({
  onOpenLogin,
  onOpenSignup,
  onLaunchDemo
}) {
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'yearly'
  const [activeFeatureTab, setActiveFeatureTab] = useState('counter');
  const [dailyOrders, setDailyOrders] = useState(60); // for ROI calculator slider
  const [heroChannel, setHeroChannel] = useState('Dine-in');

  // 🎥 Interactive Video Walkthrough State for "Daily Target / Aaj Itna Kamana Padega"
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [activeVideoScene, setActiveVideoScene] = useState(0);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [videoProgress, setVideoProgress] = useState(25);

  // Auto-advance scenes when video is playing
  useEffect(() => {
    let timer;
    if (isPlayingVideo) {
      timer = setInterval(() => {
        setVideoProgress(prev => {
          if (prev >= 100) {
            setActiveVideoScene(s => (s + 1) % 4);
            return 0;
          }
          return prev + 5;
        });
      }, 350);
    }
    return () => clearInterval(timer);
  }, [isPlayingVideo]);

  const videoScenes = [
    {
      id: 0,
      title: '1. Bill Entry: 5 Tarikh Ko ₹25,000 Ka Rent & Light Bill',
      subtitle: 'Real Cafe Problem: Mahine ke achanak kharche budget hila dete hain',
      duration: '0:35',
      badge: 'Step 1: Real-life Bill Entry',
      badgeColor: 'bg-[#C52031]/20 text-rose-200 border-[#C52031]/40',
      description: 'Owner jab 5 ya 6 tarikh ko dukan ka ₹20,000 rent aur ₹5,000 electricity bill enter karta hai, pura system dynamic update ho jata hai.',
    },
    {
      id: 1,
      title: '2. Smart Breakeven Engine: Target Spreading Formula',
      subtitle: 'Bache hue 25 dino me barabar divide — Zero month-end shock',
      duration: '0:45',
      badge: 'Step 2: Smart Target Formula',
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
      description: '₹25,000 ÷ 25 din = ₹1,000/din fixed share + ₹1,470 food cost (35%) + packaging + minimum ₹1,000 profit = Subah ka clear target: ₹4,200!',
    },
    {
      id: 2,
      title: '3. Live Rush-Hour Meter: Dine-in, Swiggy & Zomato',
      subtitle: 'Har ek order par dial ghumta hai: Red se Yellow fir Green',
      duration: '0:50',
      badge: 'Step 3: Real-Time Meter Movement',
      badgeColor: 'bg-sky-500/20 text-sky-200 border-sky-500/30',
      description: 'POS me order bante hi packaging cost automatically kat jati hai. Owner aur staff ko screen par live dikhta hai ki breakeven tak pahunchne me kitne orders bache hain.',
    },
    {
      id: 3,
      title: '4. Target Crushed! Profit Locked & Pure Mental Peace',
      subtitle: 'Sham 8 baje screen Green — ₹5,400 sale par ₹2,550 pure profit pocket me',
      duration: '0:30',
      badge: 'Step 4: Goal Achieved & Profit Locked',
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      description: 'Target cross hote hi system confirm karta hai: Rent ka daily hissa safe, staff salary safe, aur ₹2,550 pure in-hand net cash profit! Month-end ka tension hamesha ke liye khatam.',
    }
  ];

  // Calculations for interactive ROI slider
  const monthlyOrders = dailyOrders * 30;
  const hoursSaved = Math.round((dailyOrders * 1.5 * 30) / 60);
  const aggregatorRecovered = Math.round(monthlyOrders * 0.4 * 18);
  const wastageSaved = Math.round(monthlyOrders * 4.5);
  const totalSavings = aggregatorRecovered + wastageSaved;

  const marketplaceTabs = [
    {
      id: 'counter',
      title: 'Fast POS Billing',
      desc: 'Counter rush hour me 3-click me multi-item orders punch karein, Active Orders edit karein aur 58mm/80mm thermal bill print karein.',
    },
    {
      id: 'aggregator',
      title: 'Swiggy & Zomato Ledger',
      desc: 'Har online order ka commission, promo discount aur packaging charge minus karke exact Net Bank Settlement track karein.',
    },
    {
      id: 'inventory',
      title: 'Recipe BOM Inventory',
      desc: 'Pizza ya Coffee sell hote hi cheese, milk aur buns gram-level par auto-deduct honge. Low stock par Telegram alert milega.',
    },
    {
      id: 'qr',
      title: 'QR Table Ordering',
      desc: 'Customer table par baith kar QR scan karega aur order seedha kitchen chime ke saath live terminal par aa jayega.',
    },
    {
      id: 'pnl',
      title: 'Real Net P&L & Target',
      desc: 'Rent, bijli, staff salary aur spoilage wastage deduct karke aaj ka real in-hand profit aur daily breakeven target dekhein.',
    }
  ];

  const outletTypes = [
    { label: 'Cafe & Coffee Shop', icon: Coffee },
    { label: 'QSR & Fast Food', icon: Zap },
    { label: 'Pizza & Burger', icon: Pizza },
    { label: 'Cloud Kitchen', icon: Cloud },
    { label: 'Fine Dine Restaurant', icon: UtensilsCrossed },
    { label: 'Bakery & Desserts', icon: ChefHat },
    { label: 'Ice Cream & Shakes', icon: IceCream },
    { label: 'Beverage Kiosk', icon: CupSoda },
    { label: 'Food Court Counter', icon: Store },
    { label: 'Multi-Outlet Chains', icon: Building2 }
  ];

  return (
    <div className="min-h-screen bg-white text-[#1F2937] font-sans selection:bg-[#FDF5F6] selection:text-[#C52031] overflow-x-hidden">

      {/* 🌟 1. STICKY WHITE NAVBAR (Clean /poss Header Style) */}
      <header className="sticky top-0 z-50 bg-white border-b border-[#E5E7EB] shadow-md transition-all">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-16 h-[74px] flex items-center justify-between gap-4">

          {/* Brand Logo */}
          <a href="#" className="cursor-pointer shrink-0">
            <BrandLogo size="md" showText={true} textLight={false} />
          </a>

          {/* Desktop Nav Links */}
          <nav className="hidden lg:flex items-center space-x-2 text-[15px] font-medium text-[#1F2937]">
            <a href="#features" className="px-4 py-1.5 rounded-[4px] bg-[#FDF5F6] text-[#C52031] font-semibold transition-colors">
              POS Features
            </a>
            <a href="#daily-target-video" className="px-4 py-1.5 rounded-[4px] hover:bg-[#F8FAFC] hover:text-[#C52031] transition-colors flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 fill-[#C52031] text-[#C52031]" />
              <span>Target Tour</span>
            </a>
            <a href="#calculator" className="px-4 py-1.5 rounded-[4px] hover:bg-[#F8FAFC] hover:text-[#C52031] transition-colors">
              ROI Calculator
            </a>
            <a href="#pricing" className="px-4 py-1.5 rounded-[4px] hover:bg-[#F8FAFC] hover:text-[#C52031] transition-colors">
              Pricing
            </a>
            <a href="#faq" className="px-4 py-1.5 rounded-[4px] hover:bg-[#F8FAFC] hover:text-[#C52031] transition-colors">
              FAQs
            </a>
          </nav>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
            <button
              type="button"
              onClick={onLaunchDemo}
              className="flex items-center gap-1.5 px-3 sm:px-5 h-[42px] bg-transparent hover:bg-[#F8FAFC] text-[#1F2937] border border-[#374151] rounded-[4px] text-xs sm:text-[15px] font-medium transition-all cursor-pointer"
              title="Test the complete POS live with sample data"
            >
              <Eye className="w-4 h-4 text-[#C52031]" />
              <span className="hidden xs:inline sm:inline">Live Demo</span>
              <span className="xs:hidden sm:hidden">Demo</span>
            </button>

            <button
              type="button"
              onClick={onOpenLogin}
              className="hidden sm:flex items-center gap-1.5 px-4 h-[42px] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#1F2937] border border-[#E5E7EB] rounded-[4px] text-[15px] font-medium transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#6B7280]" />
              <span>Login</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSignup()}
              className="flex items-center gap-1.5 px-4 sm:px-6 h-[42px] bg-[#C52031] hover:bg-[#A91B2A] text-white font-medium text-xs sm:text-[15px] rounded-[4px] shadow-xs transition-all cursor-pointer"
            >
              <span>Start Free Trial</span>
            </button>
          </div>

        </div>
      </header>

      {/* 🚀 2. HERO SECTION (2-Column Asymmetric Split + Signature #C52031 POS Preview Frame) */}
      <section className="relative py-12 sm:py-16 lg:py-20 bg-white overflow-hidden">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">

          {/* Left Column: Clean Left-Aligned Headline + CTA */}
          <div className="lg:col-span-6 text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#FDF5F6] border border-[#F5C6CB] text-[#C52031] text-xs font-semibold uppercase tracking-wider mb-5">
              <span className="w-2 h-2 rounded-full bg-[#C52031] animate-pulse" />
              <span>Smart Cafe &amp; Restaurant Cloud POS</span>
            </div>

            <h1 className="font-heading text-3xl sm:text-5xl lg:text-[52px] font-semibold tracking-tight text-[#1F2937] leading-[1.2] mb-5">
              Restaurant &amp; Cafe POS That Bills{' '}
              <span className="text-[#C52031]">10x Faster</span>
            </h1>

            <p className="text-base sm:text-[18px] text-[#6B7280] leading-[28px] max-w-xl">
              Counter Billing, Active Order Editing, Swiggy &amp; Zomato Commission Reconciliation, aur Gram-Level Recipe Inventory — sab kuch ek clean, lightning-fast terminal par.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <button
                type="button"
                onClick={() => onOpenSignup()}
                className="px-6 h-12 bg-[#C52031] hover:bg-[#A91B2A] text-white font-medium text-base rounded-[4px] shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>Start Free 14-Day Trial</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onLaunchDemo}
                className="px-6 h-12 bg-transparent hover:bg-[#F8FAFC] text-[#1F2937] border border-[#374151] font-medium text-base rounded-[4px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Eye className="w-4 h-4 text-[#C52031]" />
                <span>Explore Live Demo</span>
              </button>
            </div>

            {/* Clean Social Proof Strip */}
            <div className="mt-7 pt-6 border-t border-[#E5E7EB] flex flex-wrap items-center gap-5 text-xs font-medium text-[#6B7280]">
              <span className="flex items-center gap-1.5 text-[#1F2937]">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <strong className="font-bold">4.9/5</strong> Rating by Cafe Owners
              </span>
              <span className="flex items-center gap-1.5 text-[#047857]">
                <ShieldCheck className="w-4 h-4 text-[#047857]" />
                No Credit Card Required
              </span>
              <span className="flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#C52031]" />
                1-Minute Setup
              </span>
            </div>
          </div>

          {/* Right Column: Crimson #C52031 Rounded POS Preview Frame */}
          <div id="demo-preview" className="lg:col-span-6 relative">
            <div className="hidden sm:block absolute -top-8 -right-8 w-72 h-72 rounded-full bg-[#FDF5F6] -z-0 pointer-events-none" />

            <div className="relative z-10 bg-[#C52031] rounded-3xl p-4 sm:p-5 shadow-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">

                {/* Inner Left: Search + Menu Tiles with 3.5px Veg/Non-Veg Stripes */}
                <div className="sm:col-span-6 bg-white/95 rounded-2xl p-3 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg px-2.5 py-1.5 text-[11px] text-[#6B7280]">
                      <span>🔍</span>
                      <span>Search item...</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-left">
                      <div className="bg-white p-2 rounded-[6px] border border-[#E5E7EB] border-l-[3.5px] border-l-[#047857] shadow-2xs">
                        <p className="text-[11px] font-semibold text-[#1F2937] leading-tight">Veg Cheese Pizza</p>
                        <p className="text-[11px] font-bold text-[#1F2937] mt-1">₹199</p>
                      </div>
                      <div className="bg-[#FDF5F6] p-2 rounded-[6px] border border-[#C52031] border-l-[3.5px] border-l-[#047857] shadow-2xs">
                        <p className="text-[11px] font-semibold text-[#C52031] leading-tight">Cold Coffee</p>
                        <p className="text-[11px] font-bold text-[#1F2937] mt-1">₹120</p>
                      </div>
                      <div className="bg-white p-2 rounded-[6px] border border-[#E5E7EB] border-l-[3.5px] border-l-[#047857] shadow-2xs">
                        <p className="text-[11px] font-semibold text-[#1F2937] leading-tight">Paneer Burger</p>
                        <p className="text-[11px] font-bold text-[#1F2937] mt-1">₹99</p>
                      </div>
                      <div className="bg-white p-2 rounded-[6px] border border-[#E5E7EB] border-l-[3.5px] border-l-[#C52031] shadow-2xs">
                        <p className="text-[11px] font-semibold text-[#1F2937] leading-tight">Peri Peri Fries</p>
                        <p className="text-[11px] font-bold text-[#1F2937] mt-1">₹89</p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg px-2.5 py-2 flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-[#1F2937]">BOM Stock Auto-Deduct</span>
                    <span className="text-[#047857] font-bold">✓ Synced</span>
                  </div>
                </div>

                {/* Inner Right: Floating White Bill & Payment Pad */}
                <div className="sm:col-span-6 bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col justify-between text-left">
                  {/* Channel Underline Tabs */}
                  <div className="grid grid-cols-3 border-b border-[#E5E7EB] bg-[#F5F6F8]/60 text-[10px] font-semibold">
                    {['Dine-in', 'Delivery', 'Take away'].map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setHeroChannel(ch)}
                        className={`py-2 text-center border-b-2 transition-colors cursor-pointer ${
                          heroChannel === ch
                            ? 'border-[#C52031] text-[#C52031] bg-[#FDF5F6] font-bold'
                            : 'border-transparent text-[#6B7280]'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>

                  <div className="p-3 space-y-2.5 flex-1">
                    <div className="flex items-center justify-between text-[11px] border-b border-[#E5E7EB] pb-1.5">
                      <span className="font-bold text-[#1F2937]">Bill for</span>
                      <span className="text-[#6B7280] font-medium">Token #C-104</span>
                    </div>

                    <div className="space-y-2 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#1F2937] font-medium">1 × Veg Pizza</span>
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 border border-[#E5E7EB] rounded text-[10px] bg-[#F5F6F8]">- 1 +</span>
                          <strong className="text-[#1F2937]">₹199</strong>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#1F2937] font-medium">2 × Cold Coffee</span>
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 border border-[#E5E7EB] rounded text-[10px] bg-[#F5F6F8]">- 2 +</span>
                          <strong className="text-[#1F2937]">₹240</strong>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-[#E5E7EB] pt-2 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#1F2937]">Total Payable:</span>
                      <span className="font-heading text-sm font-bold text-[#C52031]">₹439.00</span>
                    </div>
                  </div>

                  <div className="px-3 pb-3 space-y-2">
                    <div className="grid grid-cols-3 gap-1 bg-[#F5F6F8] p-1 rounded text-[10px] text-center font-medium text-[#6B7280]">
                      <span className="bg-white text-[#C52031] font-bold rounded py-0.5 border border-[#F5C6CB]">● Cash</span>
                      <span className="py-0.5">○ UPI</span>
                      <span className="py-0.5">○ Khata</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="py-2 bg-[#1D2530] hover:bg-[#141D26] text-white text-[11px] font-bold rounded-[4px] cursor-pointer"
                      >
                        Save Active
                      </button>
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="py-2 bg-[#C52031] hover:bg-[#A91B2A] text-white text-[11px] font-bold rounded-[4px] cursor-pointer"
                      >
                        Bill &amp; Print
                      </button>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          </div>

        </div>
      </section>

      {/* 🌟 3. QUICK HIGHLIGHTS STRIP */}
      <section className="py-10 bg-white border-y border-[#E5E7EB]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { icon: Zap, title: '10-Sec POS Billing', sub: 'Cash, UPI & Tokens' },
            { icon: Camera, title: 'AI Menu Scanner', sub: 'Photo to Live Menu' },
            { icon: Bike, title: 'Swiggy & Zomato', sub: 'Commission Ledger' },
            { icon: Boxes, title: 'Recipe Inventory', sub: 'Gram-Level Auto-Deduct' },
            { icon: Cloud, title: 'Multi-Device Sync', sub: 'Mobile, Tablet & PC' }
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="bg-[#F8FAFC] border border-[#E5E7EB] p-4 rounded-xl flex items-center gap-3 hover:border-[#C52031]/50 transition-colors">
                <div className="w-10 h-10 rounded-lg bg-[#FDF5F6] border border-[#F5C6CB] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[#C52031]" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-[#1F2937]">{item.title}</h4>
                  <p className="text-[11px] text-[#6B7280]">{item.sub}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 📦 4. SMART POS MARKETPLACE SHOWCASE (Soft Blush #FDF5F6 Band + Left Border Tabs) */}
      <section id="features" className="py-20 bg-[#FDF5F6] border-b border-[#E5E7EB]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-3xl mx-auto mb-14">
            <span className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-[#C52031]">
              SMART POS FEATURES
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-semibold text-[#1F2937] mt-2 tracking-tight leading-tight">
              Ek Single Dashboard Jo Har Kaam Aasan Banaye
            </h2>
            <p className="text-sm sm:text-lg text-[#6B7280] mt-3">
              Tab select karke dekhein CafePulse aapke billing counter se leke kitchen aur bank settlement tak kaise kaam karta hai.
            </p>
          </div>

          {/* 2-Column Interactive Marketplace Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">

            {/* Left Column: Vertical Left-Bordered Tabs */}
            <div className="lg:col-span-5 space-y-1">
              {marketplaceTabs.map((tab) => {
                const isActive = activeFeatureTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFeatureTab(tab.id)}
                    className={`w-full text-left pl-5 pr-4 py-4 border-l-[3px] transition-all cursor-pointer ${
                      isActive
                        ? 'border-l-[#C52031] bg-white/80 rounded-r-xl shadow-2xs'
                        : 'border-l-[#E5E7EB] hover:border-l-[#C52031]/50 hover:bg-white/40'
                    }`}
                  >
                    <h4 className={`text-lg sm:text-xl transition-colors ${
                      isActive ? 'font-bold text-[#C52031]' : 'font-normal text-[#1F2937]'
                    }`}>
                      {tab.title}
                    </h4>
                    {isActive && (
                      <div className="mt-2 space-y-2 animate-in fade-in">
                        <p className="text-sm text-[#6B7280] leading-relaxed">
                          {tab.desc}
                        </p>
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchDemo();
                          }}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2937] hover:text-[#C52031]"
                        >
                          <span>Try in Live Demo</span>
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Column: Clean White Preview Card */}
            <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-sm">
              {activeFeatureTab === 'counter' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                    <div>
                      <span className="text-xs font-bold text-[#C52031] bg-[#FDF5F6] px-2.5 py-1 rounded border border-[#F5C6CB]">
                        ⚡ 3-Click Counter POS
                      </span>
                      <h3 className="font-heading text-xl sm:text-2xl font-semibold text-[#1F2937] mt-2">
                        Active Order Edit &amp; Instant Thermal Print
                      </h3>
                    </div>
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    Customer pehle Pizza mangaye aur baad me Burger add kare toh alag token nahi banana padega — Active Orders me Edit click karke usi token ID me update karein aur complete hone par print bill karein.
                  </p>
                  <div className="bg-[#F8FAFC] border border-[#E5E7EB] p-4 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold border-b border-[#E5E7EB] pb-2">
                      <span className="text-[#1F2937]">Token #C-108 • Active Running Order</span>
                      <span className="bg-emerald-50 text-[#047857] border border-emerald-200 px-2 py-0.5 rounded">Active</span>
                    </div>
                    <div className="text-xs space-y-1.5 text-[#6B7280]">
                      <div className="flex justify-between"><span>2 × Paneer Cheese Pizza</span><strong className="text-[#1F2937]">₹360</strong></div>
                      <div className="flex justify-between"><span>1 × Classic Veg Burger (Added later)</span><strong className="text-[#1F2937]">₹69</strong></div>
                    </div>
                    <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between font-bold text-sm">
                      <span className="text-[#1F2937]">Total Payable:</span>
                      <span className="text-[#C52031]">₹429.00</span>
                    </div>
                  </div>
                </div>
              )}

              {activeFeatureTab === 'aggregator' && (
                <div className="space-y-5">
                  <div>
                    <span className="text-xs font-bold text-[#C52031] bg-[#FDF5F6] px-2.5 py-1 rounded border border-[#F5C6CB]">
                      🛵 Online Payout Ledger
                    </span>
                    <h3 className="font-heading text-xl sm:text-2xl font-semibold text-[#1F2937] mt-2">
                      Swiggy &amp; Zomato Commission Reconciliation
                    </h3>
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    Customer bill ₹200 tha, lekin bank me kitna aayega? Platform commission aur promo discount deduct karke exact Net Bank Settlement tracks karein.
                  </p>
                  <div className="bg-[#F8FAFC] border border-[#E5E7EB] p-4 rounded-xl space-y-2 text-xs">
                    <div className="flex justify-between font-bold pb-2 border-b border-[#E5E7EB]">
                      <span className="text-[#1F2937]">Zomato Order #8491</span>
                      <span className="text-[#C52031]">Gross: ₹200</span>
                    </div>
                    <div className="flex justify-between text-[#6B7280]"><span>Offer Discount (20%)</span><span className="text-[#C52031]">-₹40</span></div>
                    <div className="flex justify-between text-[#6B7280]"><span>Platform Commission (15%)</span><span className="text-[#C52031]">-₹24</span></div>
                    <div className="pt-2 border-t border-[#E5E7EB] flex justify-between font-bold text-sm text-[#047857]">
                      <span>Net Bank Settlement Due:</span>
                      <span>₹136.00</span>
                    </div>
                  </div>
                </div>
              )}

              {activeFeatureTab === 'inventory' && (
                <div className="space-y-5">
                  <div>
                    <span className="text-xs font-bold text-[#047857] bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                      📦 Recipe BOM Auto-Deduct
                    </span>
                    <h3 className="font-heading text-xl sm:text-2xl font-semibold text-[#1F2937] mt-2">
                      Item Sell Hote Hi Raw Material Auto-Deduct
                    </h3>
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    Har menu item ke sath raw materials link karein. Pizza bikte hi 50g Mozzarella Cheese aur 25g Sauce inventory se automatically minus ho jata hai.
                  </p>
                  <div className="bg-[#F8FAFC] border border-[#E5E7EB] p-4 rounded-xl space-y-2.5 text-xs">
                    <div className="flex justify-between font-bold text-[#1F2937]">
                      <span>Mozzarella Cheese</span>
                      <span className="text-[#047857]">2.4 kg left</span>
                    </div>
                    <div className="w-full bg-[#E5E7EB] rounded-full h-2">
                      <div className="bg-[#047857] h-2 rounded-full w-3/4" />
                    </div>
                    <div className="flex justify-between text-[#6B7280]">
                      <span>Full Cream Milk</span>
                      <span className="text-[#C52031] font-bold">4.2 L (Reorder Alert)</span>
                    </div>
                  </div>
                </div>
              )}

              {activeFeatureTab === 'qr' && (
                <div className="space-y-5">
                  <div>
                    <span className="text-xs font-bold text-[#C52031] bg-[#FDF5F6] px-2.5 py-1 rounded border border-[#F5C6CB]">
                      🛎️ Contactless Dining
                    </span>
                    <h3 className="font-heading text-xl sm:text-2xl font-semibold text-[#1F2937] mt-2">
                      Table QR Ordering With Instant Kitchen Chime
                    </h3>
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    Customer bina kisi app download ke table QR scan karke order de sakta hai. Order punch hote hi counter par chime aur live KOT aa jata hai.
                  </p>
                  <div className="bg-[#F8FAFC] border border-[#E5E7EB] p-5 rounded-xl text-center space-y-2">
                    <div className="w-12 h-12 mx-auto rounded-xl bg-[#FDF5F6] border border-[#F5C6CB] flex items-center justify-center text-[#C52031]">
                      <Bell className="w-6 h-6 animate-bounce" />
                    </div>
                    <h5 className="font-bold text-sm text-[#1F2937]">Table #3 QR Order Received!</h5>
                    <p className="text-xs text-[#6B7280]">2× Cold Coffee, 1× Veg Sandwich • ₹450</p>
                  </div>
                </div>
              )}

              {activeFeatureTab === 'pnl' && (
                <div className="space-y-5">
                  <div>
                    <span className="text-xs font-bold text-[#C52031] bg-[#FDF5F6] px-2.5 py-1 rounded border border-[#F5C6CB]">
                      📊 Accurate P&amp;L Analytics
                    </span>
                    <h3 className="font-heading text-xl sm:text-2xl font-semibold text-[#1F2937] mt-2">
                      Daily Rent, Bijli, Staff &amp; Spoilage Deducted Profit
                    </h3>
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    Sirf gross sales nahi — daily overhead expenses aur spoilage wastage ko minus karke apna exact Net Profit aur Excel report dekhein.
                  </p>
                  <div className="bg-[#F8FAFC] border border-[#E5E7EB] p-4 rounded-xl space-y-2 text-xs">
                    <div className="flex justify-between text-[#6B7280]"><span>Daily Gross Sales:</span><strong className="text-[#1F2937]">₹14,500</strong></div>
                    <div className="flex justify-between text-[#6B7280]"><span>Raw Material &amp; Stock:</span><span className="text-[#C52031]">-₹5,200</span></div>
                    <div className="flex justify-between text-[#6B7280]"><span>Staff &amp; Electricity:</span><span className="text-[#C52031]">-₹1,800</span></div>
                    <div className="pt-2 border-t border-[#E5E7EB] flex justify-between font-bold text-sm text-[#047857]">
                      <span>Net In-Hand Profit:</span>
                      <span>+₹7,500</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>
      </section>

      {/* 🏪 5. OUTLET TYPES — FULL-BLEED BRAND CRIMSON (#C52031 / #B30B1C BENTO GRID) */}
      <section className="py-20 bg-[#C52031] text-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-rose-100">
              OUTLET TYPES
            </span>
            <h2 className="font-heading text-3xl sm:text-4xl font-semibold text-white mt-2">
              Har Food Business Ke Liye Designed
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-white/15">
            {outletTypes.map((outlet, i) => {
              const Icon = outlet.icon;
              return (
                <div
                  key={i}
                  className="p-8 flex flex-col items-center justify-center text-center gap-3.5 border border-white/15 hover:bg-[#9E1422] transition-colors"
                  style={{
                    background: 'linear-gradient(311.01deg, rgba(0, 0, 0, 0.2) -48.64%, transparent 69.86%), #B30B1C'
                  }}
                >
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center">
                    <Icon className="w-6 h-6 text-white" />
                  </div>
                  <span className="text-sm font-medium text-white">{outlet.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 🎬 6. DAILY TARGET VIDEO WALKTHROUGH ("Aaj Itna Kamana Padega") */}
      <section id="daily-target-video" className="py-20 bg-[#0C1620] text-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">

          <div className="text-center max-w-3xl mx-auto mb-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#213C53] border border-white/10 text-rose-200 text-xs font-semibold uppercase tracking-wider mb-4">
              <Flame className="w-3.5 h-3.5 text-[#C52031]" />
              <span>Daily Cafe Breakeven Walkthrough</span>
            </div>

            <h2 className="font-heading text-3xl sm:text-5xl font-semibold text-white tracking-tight leading-tight">
              "Aaj Itna Kamana Padega" <br className="hidden sm:inline" />
              <span className="text-rose-300">Daily Target Kaise Kaam Karta Hai?</span>
            </h2>

            <p className="mt-4 text-sm sm:text-base text-[#9EAAB4] max-w-2xl mx-auto leading-relaxed">
              Dukan kholte hi screen batayegi ki aaj kitna kamana hai taaki mahine ke aakhri hafte me Rent, Light Bill aur Staff Salary ka tension zero rahe.
            </p>

            {/* Interactive Chapter Quick Pills */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {videoScenes.map((scene, idx) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    setActiveVideoScene(idx);
                    setVideoProgress(0);
                    setIsPlayingVideo(true);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeVideoScene === idx
                      ? 'bg-[#C52031] text-white shadow-md'
                      : 'bg-[#122333] border border-white/10 text-[#9EAAB4] hover:text-white'
                  }`}
                >
                  {idx + 1}. {idx === 0 ? '5 Tarikh Ka Bill' : idx === 1 ? 'Smart Formula' : idx === 2 ? 'Rush Hour Meter' : 'Profit Locked'}
                </button>
              ))}
            </div>
          </div>

          {/* Video Player Frame */}
          <div className="max-w-5xl mx-auto bg-[#122333] border border-white/10 rounded-2xl shadow-2xl overflow-hidden relative">
            <div className="px-4 py-3 bg-[#0C1620] border-b border-white/10 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#C52031]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                </div>
                <span className="hidden sm:inline text-[#9EAAB4] font-mono text-[11px] ml-2">
                  DailyTarget_Engine_Tour.mp4
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${videoScenes[activeVideoScene].badgeColor}`}>
                  {videoScenes[activeVideoScene].badge}
                </span>

                <button
                  type="button"
                  onClick={() => setIsAudioMuted(!isAudioMuted)}
                  className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#122333] text-[#9EAAB4] hover:text-white transition-colors cursor-pointer"
                >
                  {isAudioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                  <span className="text-[10px] hidden sm:inline">{isAudioMuted ? 'Muted' : 'Audio On'}</span>
                </button>
              </div>
            </div>

            <div className="relative aspect-video w-full bg-[#0C1620] overflow-hidden flex items-center justify-center">
              {!isPlayingVideo ? (
                <div className="relative w-full h-full group cursor-pointer" onClick={() => setIsPlayingVideo(true)}>
                  <img
                    src="/daily_target_video_thumb.jpg"
                    alt="Daily Target Kaise Kaam Karta Hai Video Tour"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0C1620] via-[#0C1620]/50 to-transparent" />

                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
                    <div className="w-20 h-20 rounded-full bg-[#C52031] hover:bg-[#A91B2A] flex items-center justify-center shadow-2xl transform transition-all group-hover:scale-110">
                      <Play className="w-8 h-8 text-white fill-white ml-1" />
                    </div>
                    <div className="text-center px-4">
                      <p className="font-heading text-base sm:text-xl font-semibold text-white">
                        Dekhein Video Demo: Daily Target Engine
                      </p>
                      <p className="text-xs text-rose-200 font-medium mt-1">
                        Click karein aur dekhein kaise month-end loss 0% hota hai
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full relative p-5 sm:p-8 flex flex-col justify-between bg-[#0C1620]">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold text-rose-300 uppercase tracking-wider">
                        Scene {activeVideoScene + 1} of 4: {videoScenes[activeVideoScene].badge}
                      </span>
                      <h3 className="font-heading text-lg sm:text-2xl font-semibold text-white mt-1">
                        {videoScenes[activeVideoScene].title}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#9EAAB4] mt-1 max-w-2xl">
                        {videoScenes[activeVideoScene].description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPlayingVideo(false)}
                      className="p-2 rounded-lg bg-[#122333] hover:bg-[#213C53] text-white cursor-pointer shrink-0"
                      title="Pause Video"
                    >
                      <Pause className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="my-auto py-2">
                    {activeVideoScene === 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-3xl mx-auto">
                        <div className="bg-[#122333] border border-white/10 rounded-xl p-4">
                          <p className="text-xs font-bold text-rose-300 mb-2">5th of Month: Fixed Overheads</p>
                          <div className="space-y-1.5 text-xs">
                            <div className="flex justify-between"><span>Shop Rent:</span><span className="font-bold">₹20,000</span></div>
                            <div className="flex justify-between"><span>Electricity Bill:</span><span className="font-bold">₹5,000</span></div>
                            <div className="flex justify-between pt-2 border-t border-white/10 font-bold text-rose-300">
                              <span>Total Burden:</span><span>₹25,000</span>
                            </div>
                          </div>
                        </div>
                        <div className="bg-[#122333] border border-white/10 rounded-xl p-4 flex flex-col justify-center text-xs text-[#9EAAB4]">
                          <p className="font-bold text-white mb-1">Smart Spreading Engine</p>
                          <p>Hamara engine ₹25,000 ko turant next 25 dino me divide karke roz ka target set karta hai.</p>
                        </div>
                      </div>
                    )}

                    {activeVideoScene === 1 && (
                      <div className="max-w-3xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                        <div className="bg-[#122333] border border-white/10 p-3 rounded-xl">
                          <span className="text-[10px] text-[#9EAAB4] uppercase">Rent Share</span>
                          <p className="text-lg font-bold text-amber-300 mt-0.5">₹1,000</p>
                        </div>
                        <div className="bg-[#122333] border border-white/10 p-3 rounded-xl">
                          <span className="text-[10px] text-[#9EAAB4] uppercase">Food Cost</span>
                          <p className="text-lg font-bold text-rose-300 mt-0.5">₹1,470</p>
                        </div>
                        <div className="bg-[#122333] border border-white/10 p-3 rounded-xl">
                          <span className="text-[10px] text-[#9EAAB4] uppercase">Packaging</span>
                          <p className="text-lg font-bold text-sky-300 mt-0.5">₹350</p>
                        </div>
                        <div className="bg-[#122333] border border-emerald-500/30 p-3 rounded-xl">
                          <span className="text-[10px] text-emerald-300 uppercase">Target Profit</span>
                          <p className="text-lg font-bold text-emerald-400 mt-0.5">₹1,380</p>
                        </div>
                      </div>
                    )}

                    {activeVideoScene === 2 && (
                      <div className="max-w-2xl mx-auto bg-[#122333] border border-white/10 rounded-xl p-5 text-center space-y-2">
                        <Target className="w-8 h-8 text-[#C52031] mx-auto" />
                        <p className="text-2xl font-bold text-white">75% Daily Target Done (₹3,150 / ₹4,200)</p>
                        <p className="text-xs text-[#9EAAB4]">Har Counter, Swiggy &amp; Zomato order par live dial update hota hai.</p>
                      </div>
                    )}

                    {activeVideoScene === 3 && (
                      <div className="max-w-2xl mx-auto bg-[#122333] border border-emerald-500/40 rounded-xl p-5 text-center">
                        <span className="text-xs font-bold text-emerald-400">TARGET CRUSHED: 128% ACHIEVED</span>
                        <h4 className="text-2xl font-bold text-white mt-1">Aaj Ki Sale: ₹5,400 • In-Hand Cash Profit: +₹2,550</h4>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveVideoScene(s => (s === 0 ? 3 : s - 1));
                        setVideoProgress(0);
                      }}
                      className="px-3 py-1 rounded bg-[#122333] hover:bg-[#213C53] text-white cursor-pointer"
                    >
                      ← Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveVideoScene(s => (s + 1) % 4);
                        setVideoProgress(0);
                      }}
                      className="px-3 py-1 rounded bg-[#C52031] hover:bg-[#A91B2A] text-white font-bold cursor-pointer"
                    >
                      Next Step →
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-[#0C1620] border-t border-white/10 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 flex-1">
                <button
                  type="button"
                  onClick={() => setIsPlayingVideo(!isPlayingVideo)}
                  className="w-8 h-8 rounded-full bg-[#C52031] hover:bg-[#A91B2A] text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  {isPlayingVideo ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveVideoScene(0);
                    setVideoProgress(0);
                    setIsPlayingVideo(true);
                  }}
                  className="w-8 h-8 rounded-full bg-[#122333] text-[#9EAAB4] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <div className="flex-1 bg-[#122333] h-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#C52031] transition-all duration-300"
                    style={{ width: `${((activeVideoScene * 25) + (videoProgress * 0.25))}%` }}
                  />
                </div>
              </div>
              <span className="text-[11px] font-mono text-[#9EAAB4]">Step {activeVideoScene + 1}/4</span>
            </div>
          </div>

        </div>
      </section>

      {/* 📊 7. COUNTERS + INTERACTIVE ROI CALCULATOR (White #FFFFFF Surface) */}
      <section id="calculator" className="py-20 bg-white border-b border-[#E5E7EB]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">

          {/* 3-Column Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-center pb-14 border-b border-[#E5E7EB]">
            <div>
              <p className="font-heading text-3xl sm:text-4xl font-semibold text-[#C52031]">10 Sec</p>
              <p className="text-sm text-[#6B7280] mt-1">Average Multi-Item Bill Punch Time</p>
            </div>
            <div>
              <p className="font-heading text-3xl sm:text-4xl font-semibold text-[#C52031]">100%</p>
              <p className="text-sm text-[#6B7280] mt-1">Swiggy &amp; Zomato Payout Transparency</p>
            </div>
            <div>
              <p className="font-heading text-3xl sm:text-4xl font-semibold text-[#C52031]">0% Loss</p>
              <p className="text-sm text-[#6B7280] mt-1">Gram-Level Recipe Stock Auto-Deduction</p>
            </div>
          </div>

          <div className="max-w-4xl mx-auto text-center pt-14">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#C52031]">
              SMART SAVINGS CALCULATOR
            </span>
            <h2 className="font-heading text-2xl sm:text-4xl font-semibold text-[#1F2937] mt-2 tracking-tight">
              Apne Cafe Ki Monthly Bachat Calculate Karein
            </h2>

            <div className="mt-8 bg-[#F8FAFC] border border-[#E5E7EB] rounded-2xl p-6 sm:p-10 text-left">
              <div>
                <div className="flex items-center justify-between text-sm font-bold text-[#1F2937] mb-2">
                  <span>Aapke Cafe Me Daily Kitne Orders Aate Hain?</span>
                  <span className="text-[#C52031] text-lg">{dailyOrders} Orders / Day</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="250"
                  step="5"
                  value={dailyOrders}
                  onChange={(e) => setDailyOrders(Number(e.target.value))}
                  className="w-full h-2.5 bg-[#E5E7EB] rounded-lg appearance-none cursor-pointer accent-[#C52031]"
                />
                <div className="flex justify-between text-[11px] text-[#6B7280] mt-1.5 font-mono">
                  <span>10 Orders (Kiosk)</span>
                  <span>100 Orders (Medium Cafe)</span>
                  <span>250 Orders (High Traffic)</span>
                </div>
              </div>

              <div className="mt-8 pt-8 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <div className="bg-white border border-[#E5E7EB] p-4 rounded-xl">
                  <Clock className="w-5 h-5 text-[#C52031] mx-auto mb-1" />
                  <p className="font-heading text-2xl font-semibold text-[#1F2937]">~{hoursSaved} Hours</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">Billing Time Saved / Month</p>
                </div>

                <div className="bg-[#FDF5F6] border border-[#F5C6CB] p-4 rounded-xl">
                  <Bike className="w-5 h-5 text-[#C52031] mx-auto mb-1" />
                  <p className="font-heading text-2xl font-semibold text-[#C52031]">₹{aggregatorRecovered.toLocaleString()}</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">Online Payout Errors Reconciled</p>
                </div>

                <div className="bg-white border border-[#E5E7EB] p-4 rounded-xl">
                  <Boxes className="w-5 h-5 text-[#047857] mx-auto mb-1" />
                  <p className="font-heading text-2xl font-semibold text-[#047857]">₹{totalSavings.toLocaleString()}+</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">Estimated Monthly Profit Boost</p>
                </div>
              </div>

              <div className="mt-7 text-center">
                <button
                  type="button"
                  onClick={() => onOpenSignup('Pro Growth')}
                  className="px-7 h-12 bg-[#C52031] hover:bg-[#A91B2A] text-white font-medium text-sm rounded-[4px] shadow-sm cursor-pointer transition-colors"
                >
                  Start 14-Day Free Trial
                </button>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* 💳 8. SUBSCRIPTION PLANS & PRICING (Clean Neutral #F8FAFC Surface) */}
      <section id="pricing" className="py-20 bg-[#F8FAFC] border-b border-[#E5E7EB]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#C52031]">
              TRANSPARENT PRICING
            </span>
            <h2 className="font-heading text-2xl sm:text-4xl font-semibold text-[#1F2937] mt-2 tracking-tight">
              Chhote Se Lekar Bade Cafe Tak — Sahi Plan Chunein
            </h2>
            <p className="text-sm text-[#6B7280] mt-2">
              Har plan me 14-Day Free Trial shaamil hai. Jab pasand aaye tabhi continue karein.
            </p>

            <div className="mt-6 inline-flex items-center p-1 bg-white border border-[#E5E7EB] rounded-lg">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-1.5 rounded text-xs font-bold cursor-pointer transition-all ${billingCycle === 'monthly' ? 'bg-[#C52031] text-white' : 'text-[#6B7280] hover:text-[#1F2937]'}`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-4 py-1.5 rounded text-xs font-bold cursor-pointer transition-all flex items-center gap-1.5 ${billingCycle === 'yearly' ? 'bg-[#C52031] text-white' : 'text-[#6B7280] hover:text-[#1F2937]'}`}
              >
                <span>Annual Billing</span>
                <span className="text-[10px] bg-emerald-50 text-[#047857] px-1.5 py-0.2 rounded font-bold">
                  Save 20%
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7 max-w-6xl mx-auto items-stretch">

            {/* Plan 1: Starter */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-7 flex flex-col justify-between shadow-xs">
              <div>
                <h3 className="font-heading text-lg font-semibold text-[#1F2937]">Starter Kiosk Plan</h3>
                <p className="text-xs text-[#6B7280] mt-1">Single counter chai/coffee outlets aur stalls ke liye.</p>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-heading text-3xl font-bold text-[#1F2937]">
                    {billingCycle === 'monthly' ? '₹499' : '₹399'}
                  </span>
                  <span className="text-xs text-[#6B7280]">/ month</span>
                </div>

                <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-3 text-xs text-[#1F2937]">
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Fast Counter POS Punching</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Cash &amp; UPI Payment Modes</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Menu Catalog &amp; Recipes</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Basic Inventory Tracker</div>
                  <div className="flex items-center gap-2.5 text-[#6B7280]"><XCircleIcon /> Swiggy/Zomato Ledger</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenSignup('Starter Kiosk')}
                className="mt-8 w-full py-2.5 bg-transparent hover:bg-[#F8FAFC] text-[#1F2937] border border-[#374151] font-medium text-xs rounded-[4px] transition-all cursor-pointer"
              >
                Start Starter Trial
              </button>
            </div>

            {/* Plan 2: Pro Growth */}
            <div className="relative bg-white rounded-2xl p-7 flex flex-col justify-between shadow-lg border-2 border-[#C52031]">
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-[#C52031] text-white font-bold text-[11px] uppercase tracking-wider px-4 py-1 rounded-full">
                Most Popular Choice
              </div>

              <div>
                <h3 className="font-heading text-xl font-semibold text-[#1F2937]">Pro Cafe Growth Plan</h3>
                <p className="text-xs text-[#6B7280] mt-1">Busy cafes, restaurants aur cloud kitchens ke liye best.</p>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-heading text-4xl font-bold text-[#C52031]">
                    {billingCycle === 'monthly' ? '₹999' : '₹799'}
                  </span>
                  <span className="text-xs text-[#6B7280]">/ month</span>
                </div>

                <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-3 text-xs text-[#1F2937]">
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Swiggy &amp; Zomato Payout Dashboard</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Recipe BOM Real-Time Stock Deduction</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Contactless Table QR Ordering</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Unlimited Devices Live Cloud Sync</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Weekly &amp; Monthly Excel Reports</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenSignup('Pro Growth')}
                className="mt-8 w-full py-3 bg-[#C52031] hover:bg-[#A91B2A] text-white font-medium text-xs sm:text-sm rounded-[4px] shadow-sm transition-colors cursor-pointer"
              >
                Start 14-Day Free Pro Trial
              </button>
            </div>

            {/* Plan 3: Enterprise Multi-Outlet */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-7 flex flex-col justify-between shadow-xs">
              <div>
                <h3 className="font-heading text-lg font-semibold text-[#1F2937]">Enterprise Multi-Outlet</h3>
                <p className="text-xs text-[#6B7280] mt-1">Multi-branch cafe chains aur franchises ke liye.</p>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-heading text-3xl font-bold text-[#1F2937]">
                    {billingCycle === 'monthly' ? '₹1,999' : '₹1,599'}
                  </span>
                  <span className="text-xs text-[#6B7280]">/ month</span>
                </div>

                <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-3 text-xs text-[#1F2937]">
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Unlimited Branch / Outlets Switcher</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Central Procurement &amp; Raw Stock</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Consolidated Multi-Branch P&amp;L</div>
                  <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" /> Priority 24x7 Helpdesk Support</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenSignup('Enterprise')}
                className="mt-8 w-full py-2.5 bg-[#1D2530] hover:bg-[#141D26] text-white font-medium text-xs rounded-[4px] transition-colors cursor-pointer"
              >
                Choose Enterprise
              </button>
            </div>

          </div>

        </div>
      </section>

      {/* 💬 9. TESTIMONIALS & FAQS (Clean White #FFFFFF) */}
      <section className="py-20 bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-20">

          <div>
            <div className="text-center max-w-3xl mx-auto mb-12">
              <span className="text-xs font-semibold uppercase tracking-widest text-[#C52031]">
                CUSTOMER STORIES
              </span>
              <h2 className="font-heading text-2xl sm:text-4xl font-semibold text-[#1F2937] mt-2">
                Dekhein Cafe Owners Kya Keh Rahe Hain
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  quote: '"Pehle Swiggy aur Zomato ka commission kitna cut ho raha tha, andaza hi nahi lagta tha. Ab har order ka exact net settlement pata chalta hai!"',
                  initials: 'VS',
                  name: 'Vikram Sharma',
                  cafe: 'The Chai Lab, Indore'
                },
                {
                  quote: '"Table QR ordering feature best hai! Customer table par baith ke direct order punch kar deta hai aur rush hour me waiter ka wait nahi karna padta."',
                  initials: 'PP',
                  name: 'Pooja Patil',
                  cafe: 'Bean & Brew Cafe, Pune'
                },
                {
                  quote: '"Recipe BOM stock deduction kamaal ka hai. Pizza bika toh cheese apne aap minus ho jati hai. Wastage aur chori ka tension khatam!"',
                  initials: 'AK',
                  name: 'Ankit Khandelwal',
                  cafe: 'Crust & Crumbs, Jaipur'
                }
              ].map((t, i) => (
                <div key={i} className="bg-[#F8FAFC] border border-[#E5E7EB] p-6 rounded-xl">
                  <div className="flex items-center gap-1 text-amber-400 mb-3">
                    <Star className="w-4 h-4 fill-amber-400" /><Star className="w-4 h-4 fill-amber-400" /><Star className="w-4 h-4 fill-amber-400" /><Star className="w-4 h-4 fill-amber-400" /><Star className="w-4 h-4 fill-amber-400" />
                  </div>
                  <p className="text-sm text-[#6B7280] leading-relaxed">{t.quote}</p>
                  <div className="mt-4 pt-4 border-t border-[#E5E7EB] flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#C52031] text-white font-bold text-xs flex items-center justify-center">
                      {t.initials}
                    </div>
                    <div>
                      <h5 className="font-bold text-xs text-[#1F2937]">{t.name}</h5>
                      <p className="text-[11px] text-[#6B7280]">{t.cafe}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* FAQs */}
          <div id="faq" className="max-w-4xl mx-auto">
            <h2 className="font-heading text-2xl sm:text-3xl font-semibold text-center text-[#1F2937] mb-8">
              Frequently Asked Questions
            </h2>

            <div className="space-y-3.5">
              {[
                {
                  q: 'Kya mujhe apna poora menu manually ek ek karke type karna padega?',
                  a: 'Bilkul nahi! Built-in AI Menu Card Scanner se aap photo upload karke 5 second me categories, item names aur prices extract kar sakte hain.'
                },
                {
                  q: 'Kya yeh software phone, tablet aur counter PC par chalega?',
                  a: 'Haan! Yeh 100% cloud-based aur responsive hai — counter laptop, billing tablet ya mobile par bina app install kiye chalega.'
                },
                {
                  q: 'Agar counter par internet chala jaye toh?',
                  a: 'Built-in offline cache ki wajah se internet jaane par bhi billing nahi rukti, aur network aate hi automatic cloud sync ho jata hai.'
                },
                {
                  q: 'Mere paas 2 cafe branches hain, kya main dono manage kar sakta hoon?',
                  a: 'Bilkul! Multi-Outlet Switcher se aap ek hi login se har branch ka alag stock, menu aur P&L manage kar sakte hain.'
                }
              ].map((item, idx) => (
                <div key={idx} className="bg-white border border-[#E5E7EB] p-5 rounded-xl">
                  <h4 className="text-sm font-bold text-[#1F2937]">{item.q}</h4>
                  <p className="text-xs sm:text-sm text-[#6B7280] mt-1.5 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>

        </div>
      </section>

      {/* 🏁 10. LIGHT PROFESSIONAL FOOTER (Clean /poss Footer Style) */}
      <footer className="bg-[#F9FAFB] text-[#6B7280] py-12 border-t border-[#E5E7EB] text-xs">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" showText={true} textLight={false} />
            <span className="text-[#E5E7EB] hidden sm:inline">|</span>
            <span className="text-[11px] text-[#6B7280]">
              Smart Cafe &amp; Restaurant Operating System
            </span>
          </div>

          <div className="flex items-center space-x-5 text-xs font-medium">
            <button type="button" onClick={onLaunchDemo} className="hover:text-[#C52031] cursor-pointer">Live Demo</button>
            <button type="button" onClick={onOpenLogin} className="hover:text-[#C52031] cursor-pointer">Sign In</button>
            <button
              type="button"
              onClick={() => onOpenSignup()}
              className="px-5 py-2.5 bg-[#1F2937] hover:bg-[#141D26] text-white font-semibold rounded-[6px] cursor-pointer transition-colors"
            >
              Register Cafe
            </button>
          </div>

          <p className="text-[#6B7280] text-[11px]">
            © {new Date().getFullYear()} CafePulse Cloud POS. All rights reserved.
          </p>
        </div>
      </footer>

    </div>
  );
}

function XCircleIcon() {
  return (
    <span className="w-4 h-4 rounded-full bg-[#E5E7EB] flex items-center justify-center text-[10px] text-[#6B7280] font-bold shrink-0">
      ✕
    </span>
  );
}
