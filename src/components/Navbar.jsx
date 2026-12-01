import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Store,
  LogIn,
  ChevronDown,
  LogOut,
  Eye,
  ShieldCheck,
  Bot,
  Lock,
  Unlock,
  User,
  Menu,
  X,
  UtensilsCrossed
} from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function Navbar({
  currentCafe,
  currentUser,
  isDemoMode = false,
  isSidebarOpen = false,
  onToggleSidebar,
  pendingDiningCount = 0,
  onOpenDiningTab,
  onOpenAuthModal,
  onOpenCafeProfileModal,
  onOpenProfilePage,
  onOpenAlertSettings,
  onExitDemo,
  onLogout,
  isStaffMode = false,
  onLockToStaffMode,
  onPromptUnlockStaffMode
}) {
  const cafeName = currentCafe?.cafeName || 'S&S Cafe';
  const ownerName = currentCafe?.ownerName || currentUser?.displayName || 'Owner';
  const ownerEmail = currentUser?.email || currentCafe?.ownerEmail || 'owner@cafepulse.in';

  // State for Profile Dropdown (opens on hover and click)
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleProfileClick = () => {
    setDropdownOpen(false);
    if (onOpenProfilePage) {
      onOpenProfilePage();
    } else if (onOpenCafeProfileModal) {
      onOpenCafeProfileModal();
    }
  };

  const handleTelegramClick = () => {
    setDropdownOpen(false);
    if (onOpenAlertSettings) {
      onOpenAlertSettings();
    }
  };

  const handleLogoutClick = () => {
    setDropdownOpen(false);
    if (currentUser) {
      if (onLogout) onLogout();
    } else if (isDemoMode) {
      if (onExitDemo) onExitDemo();
    }
  };

  return (
    <header className="bg-white text-[#1F2937] sticky top-0 z-30 shadow-md border-b border-[#E5E7EB] w-full">

      {/* ⚠️ Demo Mode Notice Banner */}
      {isDemoMode && (
        <div className="bg-[#FDF5F6] text-[#1F2937] border-b border-[#F5C6CB] px-3 py-1 text-center text-xs font-bold">
          <div className="max-w-[1920px] mx-auto flex items-center justify-center gap-2 flex-wrap">
            <Eye className="w-3.5 h-3.5 text-[#C52031]" />
            <span>Interactive Live Demo Mode — Exploring with sample cafe data.</span>
            <button
              type="button"
              onClick={() => onOpenAuthModal && onOpenAuthModal('signup')}
              className="ml-2 underline font-bold text-[#C52031] hover:text-[#A91B2A] cursor-pointer"
            >
              Create Real Cafe Account
            </button>
            <span className="opacity-40">•</span>
            <button
              type="button"
              onClick={onExitDemo}
              className="text-[11px] bg-[#1D2530] text-white px-2 py-0.5 rounded hover:bg-[#141D26] cursor-pointer"
            >
              Exit Demo
            </button>
          </div>
        </div>
      )}

      <div className="w-full max-w-[1920px] mx-auto px-3 sm:px-6 lg:px-10 py-2.5 sm:py-3 flex items-center justify-between gap-2">

        {/* Brand Logo & Active Cafe Name */}
        <div className="flex items-center space-x-2.5 sm:space-x-4 min-w-0">

          {/* Software Logo */}
          <div className="shrink-0">
            <BrandLogo size="sm" showText={false} textLight={false} />
          </div>

          <div className="h-6 w-px bg-[#E5E7EB] hidden xs:block" />

          {/* Active Cafe Brand */}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h1 className="font-heading text-base sm:text-xl font-semibold tracking-tight text-[#1F2937] truncate">
                {cafeName}
              </h1>

              {/* Outlet / Branch Switcher Badge */}
              <button
                type="button"
                onClick={handleProfileClick}
                className="flex items-center gap-1 text-[9px] sm:text-[10px] font-sans font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#FDF5F6] text-[#C52031] border border-[#F5C6CB] hover:bg-[#FCE8EA] transition-colors shrink-0 cursor-pointer"
                title="Switch Outlet / View Cafe Profile"
              >
                <span>{currentCafe?.city || 'Main'}</span>
                <ChevronDown className="w-2.5 h-2.5 opacity-80" />
              </button>
            </div>
            <p className="text-[11px] text-[#6B7280] hidden sm:flex items-center gap-1 mt-0.5">
              <Sparkles className="w-3 h-3 text-[#C52031] inline" />
              <span>
                {ownerName}'s {(currentCafe?.businessType === 'restaurant' || (currentCafe?.ownerEmail || '').toLowerCase() === 'kc@gmail.com') ? 'Hotel & Restaurant POS' : 'Cafe POS'}
              </span>
              <span className="text-[#E5E7EB]">•</span>
              <span className="text-[10px] text-[#047857] font-medium flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[#047857]" />
                {isDemoMode ? 'Demo Active' : 'Live Sync'}
              </span>
            </p>
          </div>
        </div>

        {/* Clean Header Right: Live Dine-In Alert + Staff Toggle + Profile Dropdown + Menu */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">

          {pendingDiningCount > 0 && onOpenDiningTab && (
            <button
              type="button"
              onClick={onOpenDiningTab}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-[4px] text-xs font-bold bg-[#C52031] hover:bg-[#A91B2A] text-white shadow-xs cursor-pointer animate-pulse"
              title="Naya QR Dine-In Order aaya hai — click karein"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>{pendingDiningCount} Table Order</span>
            </button>
          )}

          {/* 🔒 Staff Mode / Owner Mode Toggle */}
          <button
            type="button"
            onClick={isStaffMode ? onPromptUnlockStaffMode : onLockToStaffMode}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-[4px] text-xs font-medium transition-all cursor-pointer border ${isStaffMode
                ? 'bg-[#FDF5F6] text-[#C52031] border-[#F5C6CB] hover:bg-[#FCE8EA]'
                : 'bg-emerald-50 text-[#047857] border-emerald-200 hover:bg-emerald-100'
              }`}
            title={isStaffMode ? 'Staff Mode Active (Profit & Owner Data Locked). Click to unlock with PIN.' : 'Owner Mode Active. Click to lock counter boy to Staff Mode.'}
          >
            {isStaffMode ? <Lock className="w-3.5 h-3.5 text-[#C52031]" /> : <Unlock className="w-3.5 h-3.5 text-[#047857]" />}
            <span className="hidden sm:inline">{isStaffMode ? 'Staff Mode' : 'Owner'}</span>
          </button>

          {/* 👤 Profile Badge with Hover / Click Dropdown */}
          {(currentUser || isDemoMode) ? (
            <div
              ref={dropdownRef}
              className="relative"
              onMouseEnter={() => setDropdownOpen(true)}
              onMouseLeave={() => setDropdownOpen(false)}
            >
              {/* Trigger Button */}
              <button
                type="button"
                onClick={() => setDropdownOpen(prev => !prev)}
                className="flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 bg-[#F8FAFC] hover:bg-[#FDF5F6] text-[#1F2937] border border-[#E5E7EB] hover:border-[#C52031]/40 rounded-[4px] text-xs font-medium transition-all cursor-pointer group"
                title="Account, Profile, Telegram Alerts & Logout"
              >
                <div className="w-6 h-6 rounded bg-[#C52031] text-white font-bold flex items-center justify-center text-[11px] shrink-0">
                  {(cafeName || 'C').charAt(0).toUpperCase()}
                </div>

                <div className="hidden sm:flex flex-col text-left -space-y-0.5">
                  <span className="max-w-[110px] truncate text-[11px] font-bold text-[#1F2937] transition-colors">
                    {ownerName}
                  </span>
                  <span className="text-[9px] text-[#C52031] font-bold tracking-wide">
                    {isDemoMode ? 'Demo User' : 'Pro Plan'}
                  </span>
                </div>

                <ChevronDown className={`w-3.5 h-3.5 text-[#6B7280] group-hover:text-[#C52031] transition-transform duration-200 ${dropdownOpen ? 'rotate-180 text-[#C52031]' : ''}`} />
              </button>

              {/* Clean Enterprise Dropdown Menu */}
              {dropdownOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-64 bg-white border border-[#E5E7EB] rounded-xl shadow-xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">

                  {/* Dropdown Header Info */}
                  <div className="px-3 py-2.5 border-b border-[#E5E7EB] mb-1 bg-[#F8FAFC] rounded-lg">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1F2937] truncate">{cafeName}</span>
                      <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-[#FDF5F6] text-[#C52031] border border-[#F5C6CB] shrink-0">
                        {isDemoMode ? 'Demo' : 'Pro Plan'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#6B7280] truncate mt-0.5 font-mono">
                      {ownerEmail}
                    </div>
                  </div>

                  {/* Dropdown Actions */}
                  <div className="space-y-0.5">

                    {/* 1. Profile Page Button */}
                    <button
                      type="button"
                      onClick={handleProfileClick}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#1F2937] hover:bg-[#FDF5F6] hover:text-[#C52031] transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-7 h-7 rounded-md bg-[#FDF5F6] text-[#C52031] flex items-center justify-center shrink-0 border border-[#F5C6CB]">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#1F2937] group-hover:text-[#C52031] transition-colors">
                          Profile
                        </div>
                        <div className="text-[10px] text-[#6B7280] truncate">
                          Edit Cafe profile & settings
                        </div>
                      </div>
                    </button>

                    {/* 2. Telegram Setting Button */}
                    <button
                      type="button"
                      onClick={handleTelegramClick}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#1F2937] hover:bg-[#F5F6F8] transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-7 h-7 rounded-md bg-[#F5F6F8] text-[#1D2530] flex items-center justify-center shrink-0 border border-[#E5E7EB]">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#1F2937]">
                          Telegram Setting
                        </div>
                        <div className="text-[10px] text-[#6B7280] truncate">
                          Automated alerts & bot setup
                        </div>
                      </div>
                    </button>

                    <div className="h-px bg-[#E5E7EB] my-1" />

                    {/* 3. Logout Button */}
                    <button
                      type="button"
                      onClick={handleLogoutClick}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-[#C52031] hover:bg-[#FDF5F6] transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-7 h-7 rounded-md bg-[#FDF5F6] text-[#C52031] flex items-center justify-center shrink-0 border border-[#F5C6CB]">
                        <LogOut className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#C52031]">
                          Logout
                        </div>
                        <div className="text-[10px] text-[#6B7280] truncate">
                          {isDemoMode ? 'Exit Demo Session' : 'Sign out of this session'}
                        </div>
                      </div>
                    </button>

                  </div>

                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal && onOpenAuthModal('login')}
              className="flex items-center gap-1.5 px-3 py-1.5 sm:py-2 bg-[#C52031] hover:bg-[#A91B2A] text-white rounded-[4px] text-xs font-medium cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
          )}

          {/* Outlined Secondary Menu Toggle Button (.btn__outline_secondary style) */}
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-expanded={isSidebarOpen}
              aria-label={isSidebarOpen ? 'Hide Navigation Menu' : 'Show Navigation Menu'}
              className={`flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-[4px] border text-xs font-medium transition-all duration-200 cursor-pointer shrink-0 active:scale-95 ${
                isSidebarOpen
                  ? 'bg-[#C52031] text-white border-[#C52031] shadow-xs'
                  : 'bg-transparent hover:bg-[#F5F6F8] text-[#1F2937] border-[#374151]'
              }`}
              title={isSidebarOpen ? 'Menu Sidebar Chhupayein' : 'Menu Sidebar Kholein'}
            >
              {isSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span className="hidden sm:inline">{isSidebarOpen ? 'Close' : 'Menu'}</span>
            </button>
          )}

        </div>

      </div>
    </header>
  );
}
