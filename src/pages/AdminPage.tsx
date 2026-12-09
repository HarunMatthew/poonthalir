import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Boxes,
  CalendarClock,
  ClipboardList,
  CreditCard,
  Database,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  RefreshCw,
  Settings,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchAdminDashboard } from '../lib/dataService';
import type { AdminDashboardPayload } from '../types';
import { BrandMark } from '../components/BrandMark';
import { AdminLogin } from '../components/admin/AdminLogin';
import { AdminOverview } from '../components/admin/AdminOverview';
import { AdminOrders } from '../components/admin/AdminOrders';
import { AdminPayments } from '../components/admin/AdminPayments';
import { AdminProducts } from '../components/admin/AdminProducts';
import { AdminInventory } from '../components/admin/AdminInventory';
import { AdminPromotions } from '../components/admin/AdminPromotions';
import { AdminLoyaltyAndCare } from '../components/admin/AdminLoyaltyAndCare';
import { AdminPickupSchedule } from '../components/admin/AdminPickupSchedule';
import { AdminCampaigns } from '../components/admin/AdminCampaigns';
import { AdminCategories } from '../components/admin/AdminCategories';
import { AdminReports } from '../components/admin/AdminReports';
import { AdminSettings } from '../components/admin/AdminSettings';
import { AdminWhatsApp } from '../components/admin/AdminWhatsApp';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'payments'
  | 'products'
  | 'inventory'
  | 'promotions'
  | 'loyalty'
  | 'pickup'
  | 'reports'
  | 'campaigns'
  | 'categories'
  | 'whatsapp'
  | 'settings';

const NAV_ITEMS: { key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'orders', label: 'Pickup Orders', icon: ClipboardList },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'products', label: 'Products & Variants', icon: Package },
  { key: 'inventory', label: 'Inventory & Purchases', icon: Boxes },
  { key: 'promotions', label: 'Promotions & Coupons', icon: Tag },
  { key: 'loyalty', label: 'Loyalty & Customer Care', icon: Award },
  { key: 'pickup', label: 'Pickup Slots & Holidays', icon: CalendarClock },
  { key: 'reports', label: 'Analytics & CSV', icon: BarChart3 },
  { key: 'campaigns', label: 'Monthly Campaigns', icon: Sparkles },
  { key: 'categories', label: 'Categories', icon: FolderKanban },
  { key: 'whatsapp', label: 'WhatsApp Business', icon: MessageSquare },
  { key: 'settings', label: 'Website, Loyalty & WA', icon: Settings },
];

export function AdminPage({ initialTab = 'overview' }: { initialTab?: AdminTab }) {
  const { admin, loading: authLoading, logout } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!admin) return;
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchAdminDashboard();
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin dashboard');
    } finally {
      setLoading(false);
    }
  }, [admin]);

  useEffect(() => {
    if (admin) void loadDashboard();
  }, [admin, loadDashboard]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="h-10 w-10 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs uppercase tracking-[0.2em] text-[#F5D76E]">Verifying Admin Session</p>
        </div>
      </div>
    );
  }

  if (!admin) return <AdminLogin />;

  const handleLogout = async () => {
    await logout();
    showToast('Signed out', 'info');
  };

  const newOrdersCount = data?.orders.filter((o) => o.order_status === 'new_order').length || 0;

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-[#111111] border-r border-[#D4AF37]/20 no-print">
        <div className="p-6 border-b border-[#D4AF37]/15">
          <BrandMark logoUrl={data?.settings.logo_url} storeName={data?.settings.store_name || 'POONTHALIR'} />
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto" aria-label="Admin Sidebar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-medium transition-colors ${
                  active ? 'bg-[#D4AF37] text-[#0B0B0B] font-bold' : 'text-[#BDBDBD] hover:bg-[#151515] hover:text-[#F5D76E]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.key === 'orders' && newOrdersCount > 0 && (
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? 'bg-[#0B0B0B] text-[#F5D76E]' : 'bg-[#D4AF37] text-[#0B0B0B]'}`}>
                    {newOrdersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#D4AF37]/15 space-y-3">
          <div className="rounded-xl bg-[#151515] border border-[#D4AF37]/20 p-3 text-xs">
            <p className="font-semibold text-white truncate">{admin.full_name}</p>
            <p className="text-[#BDBDBD] truncate">{admin.email}</p>
            <span className="mt-1.5 inline-block rounded-full bg-[#D4AF37]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F5D76E]">
              {admin.role}
            </span>
          </div>
          <button type="button" onClick={() => void handleLogout()} className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/30 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/15">
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-40 bg-[#111111]/95 backdrop-blur-lg border-b border-[#D4AF37]/20 px-3 sm:px-4 pt-3 pb-2 no-print space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <BrandMark size="sm" logoUrl={data?.settings.logo_url} storeName="POONTHALIR ADMIN" />
          <button type="button" onClick={() => setMobileNavOpen((prev) => !prev)} aria-label="Toggle admin menu" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#151515] text-white shrink-0">
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileNavOpen(false);
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B] font-bold'
                    : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {mobileNavOpen && (
          <div className="mt-3 pt-3 border-t border-[#D4AF37]/15 space-y-1 max-h-[70vh] overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${active ? 'bg-[#D4AF37] text-[#0B0B0B] font-bold' : 'text-[#BDBDBD]'}`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
            <button type="button" onClick={() => void handleLogout()} className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-300">
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 lg:pl-72">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
          {data && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-4 py-3 text-xs no-print">
              <div className="flex items-center gap-2.5 text-[#BDBDBD]">
                <Database className="h-4 w-4 text-[#D4AF37] shrink-0" />
                {data.mode === 'supabase' ? (
                  <span>Connected to <strong className="text-emerald-400">Supabase PostgreSQL &amp; Storage</strong> with Row Level Security.</span>
                ) : (
                  <span>Running on <strong className="text-[#F5D76E]">Local SQLite Companion API</strong> (<code className="text-white">server/poonthalir.db</code>).</span>
                )}
              </div>
              <button type="button" onClick={() => void loadDashboard()} className="self-start sm:self-auto inline-flex items-center gap-1.5 text-[#F5D76E] hover:underline">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Data
              </button>
            </div>
          )}

          {loading && !data ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 rounded-2xl bg-[#151515] animate-pulse border border-[#D4AF37]/15" />)}
            </div>
          ) : error ? (
            <div className="luxury-card rounded-2xl p-8 text-center">
              <p className="text-red-300 text-sm">{error}</p>
              <button type="button" onClick={() => void loadDashboard()} className="mt-4 rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold text-[#0B0B0B]">Retry</button>
            </div>
          ) : data ? (
            <>
              {activeTab === 'overview' && (
                <AdminOverview
                  products={data.products}
                  categories={data.categories}
                  campaigns={data.campaigns}
                  orders={data.orders}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}
              {activeTab === 'orders' && (
                <AdminOrders
                  orders={data.orders}
                  pickupSlots={data.pickupSlots}
                  settings={data.settings}
                  whatsappConfigured={data.whatsappConfigured}
                  upiAttempts={data.upiAttempts}
                  cashfreePayments={data.cashfreePayments}
                  payuPayments={data.payuPayments}
                  onRefresh={loadDashboard}
                />
              )}
              {activeTab === 'payments' && (
                <AdminPayments
                  payuPayments={data.payuPayments || []}
                  cashfreePayments={data.cashfreePayments || []}
                  orders={data.orders}
                  upiAttempts={data.upiAttempts || []}
                  payuConfigured={Boolean(data.payuConfigured)}
                  payuMode={data.payuMode || 'test'}
                  onRefresh={loadDashboard}
                  onNavigateOrders={() => setActiveTab('orders')}
                />
              )}
              {activeTab === 'products' && (
                <AdminProducts products={data.products} categories={data.categories} onRefresh={loadDashboard} />
              )}
              {activeTab === 'inventory' && (
                <AdminInventory
                  products={data.products}
                  suppliers={data.suppliers}
                  purchaseEntries={data.purchaseEntries}
                  stockMovements={data.stockMovements}
                  productActivityLogs={data.productActivityLogs}
                  onRefresh={loadDashboard}
                />
              )}
              {activeTab === 'promotions' && (
                <AdminPromotions
                  promotions={data.promotions}
                  categories={data.categories}
                  products={data.products}
                  onRefresh={loadDashboard}
                />
              )}
              {activeTab === 'loyalty' && (
                <AdminLoyaltyAndCare
                  loyaltyAccounts={data.loyaltyAccounts}
                  reviews={data.reviews}
                  feedback={data.feedback}
                  stockAlerts={data.stockAlerts}
                  broadcastNotifications={data.broadcastNotifications}
                  products={data.products}
                  whatsappConfigured={data.whatsappConfigured}
                  onRefresh={loadDashboard}
                />
              )}
              {activeTab === 'pickup' && (
                <AdminPickupSchedule slots={data.pickupSlots} holidays={data.holidays} onRefresh={loadDashboard} />
              )}
              {activeTab === 'reports' && (
                <AdminReports
                  orders={data.orders}
                  products={data.products}
                  pickupSlots={data.pickupSlots}
                  promotions={data.promotions}
                />
              )}
              {activeTab === 'campaigns' && <AdminCampaigns campaigns={data.campaigns} onRefresh={loadDashboard} />}
              {activeTab === 'categories' && <AdminCategories categories={data.categories} onRefresh={loadDashboard} />}
              {activeTab === 'whatsapp' && <AdminWhatsApp currentAdmin={admin} />}
              {activeTab === 'settings' && (
                <AdminSettings
                  settings={data.settings}
                  whatsappConfigured={data.whatsappConfigured}
                  payuConfigured={data.payuConfigured}
                  payuMode={data.payuMode}
                  onRefresh={loadDashboard}
                />
              )}
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
