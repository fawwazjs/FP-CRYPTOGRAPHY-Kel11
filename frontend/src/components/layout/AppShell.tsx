import React, { useState } from 'react';
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  Blocks,
  ShieldAlert,
  BarChart3,
  Settings,
  Menu,
  X,
  RefreshCw,
  Lock,
  Languages,
} from 'lucide-react';
import type { PageId } from '../../types';
import { StatusPill } from './StatusPill';
import { useLanguage } from '../../i18n/LanguageContext';

interface AppShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  chainStatus: string;
  chainLength: number;
  onRefresh: () => void;
  isRefreshing: boolean;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  onNavigate,
  chainStatus,
  chainLength,
  onRefresh,
  isRefreshing,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { lang, setLang, t } = useLanguage();

  const navItems: Array<{
    id: PageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'wallets', label: t.nav.wallets, icon: Wallet },
    { id: 'transactions', label: t.nav.transactions, icon: ArrowLeftRight },
    { id: 'explorer', label: t.nav.explorer, icon: Blocks },
    { id: 'playground', label: t.nav.playground, icon: ShieldAlert },
    { id: 'security', label: t.nav.security, icon: BarChart3 },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const currentNav = navItems.find((n) => n.id === activePage);

  const LanguageSwitcher = () => (
    <div
      className="inline-flex items-center rounded-full bg-[#131313] border border-white/10 p-0.5 text-[11px] font-mono"
      role="group"
      aria-label={t.brand.language}
    >
      <button
        type="button"
        onClick={() => setLang('id')}
        className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
          lang === 'id'
            ? 'bg-[#191919] text-white border border-[#479ffa]/60'
            : 'text-[#868f97] hover:text-white border border-transparent'
        }`}
        title="Bahasa Indonesia"
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
          lang === 'en'
            ? 'bg-[#191919] text-white border border-[#479ffa]/60'
            : 'text-[#868f97] hover:text-white border border-transparent'
        }`}
        title="English"
      >
        EN
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0b0b0b] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0b0b0b] border-r border-white/[0.07] z-30">
        <div className="flex items-center gap-3 px-6 h-16 border-b border-white/[0.07]">
          <div className="h-8 w-8 rounded-[8px] bg-[#191919] border border-white/15 flex items-center justify-center">
            <Lock className="h-4 w-4 text-[#ffa16c]" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">{t.brand.name}</div>
            <div className="text-[10px] font-mono text-[#868f97]">{t.brand.subtitle}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-[13px] font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-[#191919] text-white border border-[#479ffa]/60 shadow-[0_0_20px_rgba(71,159,250,0.12)]'
                    : 'text-[#868f97] hover:text-white hover:bg-[#131313] border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#479ffa]' : 'text-[#868f97]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/[0.07] space-y-3">
          <div className="fey-well p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#868f97]">
              <span>{t.brand.ledgerIntegrity}</span>
              <StatusPill status={chainStatus} />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#868f97]">{t.brand.curve}</span>
              <span className="font-mono text-[#cccccc]">NIST P-256</span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#868f97]">{t.brand.blocks}</span>
              <span className="font-mono text-white">{chainLength}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-xs bg-[#0b0b0b] border-r border-white/10 flex flex-col h-full z-10">
            <div className="flex items-center justify-between px-5 h-16 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <Lock className="h-4 w-4 text-[#ffa16c]" />
                <span className="font-semibold text-sm">{t.brand.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 text-[#868f97] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-[#191919] text-white border border-[#479ffa]/60'
                        : 'text-[#868f97] hover:text-white hover:bg-[#131313]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#479ffa]' : 'text-[#868f97]'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/[0.07] flex items-center justify-between">
              <span className="text-xs text-[#868f97] inline-flex items-center gap-1.5">
                <Languages className="h-3.5 w-3.5" /> {t.brand.language}
              </span>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[#0b0b0b]/90 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-full border border-white/10 text-[#cccccc] hover:text-white cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2.5 truncate">
              <span className="text-sm font-semibold text-white truncate">
                {currentNav?.label ?? t.nav.dashboard}
              </span>
              <span className="hidden sm:inline text-xs text-[#525252]">/</span>
              <span className="hidden sm:inline text-xs text-[#868f97] truncate">
                {t.brand.topSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-full bg-[#131313] border border-white/[0.07] text-[11px] font-mono text-[#cccccc]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4ebe96]" />
              ECDSA · SECP256R1
            </div>
            <LanguageSwitcher />
            <div className="hidden sm:block">
              <StatusPill status={chainStatus} />
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="fey-btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title={t.brand.sync}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.brand.sync}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-8">
          {children}
        </main>
      </div>
    </div>
  );
};
