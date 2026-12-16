import { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  KeyRound,
  Activity,
  Wallet,
  Cpu,
  BookOpen,
  Shield,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  Server,
  Receipt,
  Settings,
  Calculator,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { DocsView } from './DocsView.tsx';
import { ModelCatalog } from './ModelCatalog.tsx';
import { ProvidersPanel } from './ProvidersPanel.tsx';
import { AdminModelsPanel } from './AdminModelsPanel.tsx';
import { AdminPricingPanel } from './AdminPricingPanel.tsx';
import { AdminVpsPanel } from './AdminVpsPanel.tsx';
import { TokenCalculatorPanel } from './TokenCalculatorPanel.tsx';
import { VpsMarketplacePanel } from './VpsMarketplacePanel.tsx';
import { MyVpsPanel } from './MyVpsPanel.tsx';
import { ApiKeysPanel } from './ApiKeysPanel.tsx';
import { BillingPanel } from './BillingPanel.tsx';
import { AccountSecurityPanel } from './AccountSecurityPanel.tsx';
import type {
  ConfigStatus,
  DashboardTab,
  ModelsApiResponse,
} from '../types/marketplace.ts';

interface DashboardProps {
  configStatus: ConfigStatus | null;
  modelsData: ModelsApiResponse | null;
  modelsLoading: boolean;
  onRefreshModels: () => void;
  onBackHome: () => void;
}

interface TransactionItem {
  id: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reference: string;
  description: string;
  createdAt: string;
}

interface UsageLogItem {
  id: string;
  requestId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costIdr: number;
  createdAt: string;
}

interface OverviewData {
  balanceIdr: number;
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalSpendingIdr: number;
  activeKeys: number;
  recentTransactions: TransactionItem[];
  recentRequests: UsageLogItem[];
}

function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function Dashboard({
  configStatus,
  modelsData,
  modelsLoading,
  onRefreshModels,
  onBackHome,
}: DashboardProps) {
  const { user, isAdmin, logout, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [adminSubTab, setAdminSubTab] = useState<'models' | 'pricing' | 'vps'>('models');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLogItem[]>([]);

  const loadDashboardData = useCallback(async () => {
    try {
      const [ovRes, txRes, usRes] = await Promise.all([
        fetch('/api/dashboard/overview', { credentials: 'include' }),
        fetch('/api/dashboard/transactions', { credentials: 'include' }),
        fetch('/api/dashboard/usage', { credentials: 'include' }),
      ]);
      if (ovRes.ok) setOverview((await ovRes.json()) as OverviewData);
      if (txRes.ok) setTransactions(((await txRes.json()) as { transactions: TransactionItem[] }).transactions || []);
      if (usRes.ok) setUsageLogs(((await usRes.json()) as { usageLogs: UsageLogItem[] }).usageLogs || []);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const navItems: { id: DashboardTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'api-keys', label: 'API Keys', icon: KeyRound },
    { id: 'calculator', label: 'Calculator', icon: Calculator },
    { id: 'vps', label: 'VPS Marketplace', icon: Server },
    { id: 'my-vps', label: 'My VPS', icon: HardDrive },
    { id: 'models', label: 'Models', icon: Cpu },
    { id: 'providers', label: 'Providers', icon: Server },
    { id: 'usage', label: 'Usage', icon: Activity },
    { id: 'billing', label: 'Billing', icon: Wallet },
    { id: 'transactions', label: 'Transactions', icon: Receipt },
    { id: 'docs', label: 'Documentation', icon: BookOpen },
    { id: 'security', label: 'Account Settings', icon: Settings },
    ...(isAdmin ? [{ id: 'admin' as DashboardTab, label: 'Admin', icon: Shield }] : []),
  ];

  const handleSelectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    onBackHome();
  };

  const activeTitle = navItems.find((item) => item.id === activeTab)?.label || 'Overview';
  const currentBalance = overview?.balanceIdr ?? user?.balanceIdr ?? 0;

  return (
    <div className="min-h-screen bg-[#070709] text-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-white/[0.07] bg-[#0B0B0F]">
        <div className="h-16 px-5 flex items-center border-b border-white/[0.07]">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-[#F8FAFC] cursor-pointer whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-[#8B5CF6] shadow-[0_0_10px_rgba(139,92,246,0.9)]" aria-hidden="true" />
            <span>NEXORA AI</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`relative w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#8B5CF6]/15 text-[#F8FAFC] font-medium border border-[#8B5CF6]/25'
                    : 'text-[#9CA3AF] hover:text-[#F8FAFC] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#8B5CF6]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/[0.07] space-y-2">
          <div className="px-3 py-2 rounded-lg bg-white/[0.02] border border-white/[0.05] space-y-0.5">
            <p className="text-xs font-medium text-[#F8FAFC] truncate">{user?.displayName}</p>
            <p className="text-xs text-[#9CA3AF] truncate">{user?.email}</p>
            <p className="text-[11px] text-[#06B6D4]">Role: {user?.role}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-3 px-3 py-2 text-sm text-[#9CA3AF] hover:text-[#F8FAFC] hover:bg-white/[0.04] rounded-lg cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[#070709]/80 backdrop-blur-xl border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 text-[#F8FAFC] border border-white/[0.08] bg-white/[0.03] rounded-lg"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#9CA3AF] hidden sm:inline">Dashboard</span>
              <span className="text-white/20 hidden sm:inline">/</span>
              <span className="font-medium text-[#F8FAFC] truncate">{activeTitle}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#FAFAFA] border border-[#27272A] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
            <div className="relative w-64 max-w-[80vw] bg-[#0B0B0E] border-r border-[#27272A] flex flex-col z-10">
              <div className="h-16 px-5 flex items-center justify-between border-b border-[#27272A]">
                <span className="font-display text-base font-bold text-[#FAFAFA]">NEXORA AI</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-2 text-[#A1A1AA]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg ${
                        active ? 'bg-[#8B5CF6]/15 text-[#FAFAFA] font-medium' : 'text-[#A1A1AA]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-[#27272A]">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-[#A1A1AA]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">
                  Welcome back, {user?.displayName}
                </h1>
                <p className="text-sm text-[#A1A1AA]">
                  All figures reflect real persisted server records.
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="pro-card rounded-xl p-5 space-y-1.5">
                  <p className="text-xs text-[#9CA3AF]">Current Balance</p>
                  <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#F8FAFC]">
                    {formatIdr(currentBalance)}
                  </p>
                </div>
                <div className="pro-card rounded-xl p-5 space-y-1.5">
                  <p className="text-xs text-[#9CA3AF]">Total API Requests</p>
                  <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#F8FAFC]">
                    {overview?.totalRequests ?? 0}
                  </p>
                </div>
                <div className="pro-card rounded-xl p-5 space-y-1.5">
                  <p className="text-xs text-[#9CA3AF]">Total Tokens</p>
                  <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#F8FAFC]">
                    {((overview?.totalInputTokens ?? 0) + (overview?.totalOutputTokens ?? 0)).toLocaleString('en-US')}
                  </p>
                </div>
                <div className="pro-card rounded-xl p-5 space-y-1.5">
                  <p className="text-xs text-[#9CA3AF]">Active API Keys</p>
                  <p className="font-mono text-xl sm:text-2xl font-semibold tabular-nums text-[#F8FAFC]">
                    {overview?.activeKeys ?? 0}
                  </p>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-[#FAFAFA]">Recent Transactions</h2>
                  {transactions.length === 0 ? (
                    <p className="text-sm text-[#A1A1AA]">No transactions yet.</p>
                  ) : (
                    <div className="divide-y divide-[#27272A] text-xs">
                      {transactions.slice(0, 6).map((tx) => (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                          <span className="text-[#FAFAFA] truncate">{tx.description}</span>
                          <span className="font-mono tabular-nums text-[#06B6D4] whitespace-nowrap">
                            {formatIdr(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-semibold text-[#FAFAFA]">Recent API Requests</h2>
                  {usageLogs.length === 0 ? (
                    <p className="text-sm text-[#A1A1AA]">No API requests recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[#27272A] text-xs">
                      {usageLogs.slice(0, 6).map((log) => (
                        <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                          <span className="font-mono text-[#FAFAFA] truncate">{log.modelId}</span>
                          <span className="font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                            {log.inputTokens + log.outputTokens} tok
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'api-keys' && <ApiKeysPanel />}

          {activeTab === 'calculator' && (
            <TokenCalculatorPanel
              modelsData={modelsData}
              modelsLoading={modelsLoading}
              onRefreshModels={onRefreshModels}
              currentBalanceIdr={currentBalance}
            />
          )}

          {activeTab === 'vps' && (
            <VpsMarketplacePanel onOrderCreated={() => setActiveTab('my-vps')} />
          )}

          {activeTab === 'my-vps' && <MyVpsPanel />}

          {activeTab === 'models' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Model Catalog</h1>
                <p className="text-sm text-[#A1A1AA]">
                  Live models from your 9Router gateway with local SVG provider and category icons.
                </p>
              </div>
              <ModelCatalog
                modelsData={modelsData}
                loading={modelsLoading}
                onRefresh={onRefreshModels}
              />
            </div>
          )}

          {activeTab === 'providers' && <ProvidersPanel />}

          {activeTab === 'usage' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Usage &amp; Tokens</h1>
              {usageLogs.length === 0 ? (
                <div className="bg-[#141418] border border-[#27272A] rounded-xl p-8 text-sm text-[#A1A1AA]">
                  No API request logs recorded yet. Send a request via <code className="font-mono text-[#FAFAFA]">POST /v1/chat/completions</code> using your API key.
                </div>
              ) : (
                <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                        <th className="py-3 px-4 font-medium">Request ID</th>
                        <th className="py-3 px-4 font-medium">Model</th>
                        <th className="py-3 px-4 font-medium text-right">In</th>
                        <th className="py-3 px-4 font-medium text-right">Out</th>
                        <th className="py-3 px-4 font-medium text-right">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#27272A] text-xs">
                      {usageLogs.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 px-4 font-mono text-[#A1A1AA]">{u.requestId}</td>
                          <td className="py-3 px-4 font-mono text-[#FAFAFA]">{u.modelId}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA]">{u.inputTokens}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#A1A1AA]">{u.outputTokens}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA]">{formatIdr(u.costIdr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'billing' && (
            <BillingPanel
              balanceIdr={currentBalance}
              onBalanceChanged={() => {
                void loadDashboardData();
                void refreshUser();
              }}
            />
          )}

          {activeTab === 'transactions' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Transactions</h1>
              <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
                {transactions.length === 0 ? (
                  <div className="p-8 text-sm text-[#A1A1AA]">No transactions recorded yet.</div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                        <th className="py-3 px-4 font-medium">Description</th>
                        <th className="py-3 px-4 font-medium">Type</th>
                        <th className="py-3 px-4 font-medium text-right">Amount</th>
                        <th className="py-3 px-4 font-medium text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#27272A] text-xs">
                      {transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 px-4 text-[#FAFAFA]">{tx.description}</td>
                          <td className="py-3 px-4 font-mono text-[#A1A1AA]">{tx.type}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#06B6D4]">{formatIdr(tx.amount)}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-[#FAFAFA]">{formatIdr(tx.balanceAfter)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeTab === 'docs' && <DocsView embedded />}

          {activeTab === 'security' && <AccountSecurityPanel />}

          {activeTab === 'admin' && isAdmin && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2 border-b border-[#27272A] pb-3">
                <button
                  type="button"
                  onClick={() => setAdminSubTab('models')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    adminSubTab === 'models'
                      ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                      : 'bg-[#141418] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Models &amp; Sync
                </button>
                <button
                  type="button"
                  onClick={() => setAdminSubTab('pricing')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    adminSubTab === 'pricing'
                      ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                      : 'bg-[#141418] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Pricing &amp; Tariff
                </button>
                <button
                  type="button"
                  onClick={() => setAdminSubTab('vps')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    adminSubTab === 'vps'
                      ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#FAFAFA]'
                      : 'bg-[#141418] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  VPS Orders &amp; Mgmt
                </button>
              </div>
              {adminSubTab === 'models' ? (
                <AdminModelsPanel
                  configStatus={configStatus}
                  onCatalogUpdated={onRefreshModels}
                />
              ) : adminSubTab === 'pricing' ? (
                <AdminPricingPanel onPricingUpdated={onRefreshModels} />
              ) : (
                <AdminVpsPanel />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#0B0B0E]/95 backdrop-blur-md border-t border-[#27272A] grid grid-cols-5">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] ${
                active ? 'text-[#8B5CF6]' : 'text-[#A1A1AA]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
