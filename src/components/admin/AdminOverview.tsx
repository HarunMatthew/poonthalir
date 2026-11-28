import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Package,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import type { Category, CustomerOrder, MonthlyCampaign, Product } from '../../types';
import {
  formatCurrency,
  formatDateShort,
  getIstDateIso,
  isOfferCurrentlyActive,
  ORDER_STATUS_LABELS,
} from '../../lib/utils';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'promotions'
  | 'loyalty'
  | 'pickup'
  | 'reports'
  | 'campaigns'
  | 'categories'
  | 'settings';

interface AdminOverviewProps {
  products: Product[];
  categories: Category[];
  campaigns: MonthlyCampaign[];
  orders: CustomerOrder[];
  onNavigateTab: (tab: AdminTab) => void;
}

export function AdminOverview({
  products,
  categories,
  campaigns,
  orders,
  onNavigateTab,
}: AdminOverviewProps) {
  const todayIst = getIstDateIso(0);
  const activeOffers = products.filter((p) => isOfferCurrentlyActive(p));
  const newOrders = orders.filter((o) => o.order_status === 'new_order');
  const todaysPickup = orders.filter(
    (o) => o.pickup_date === todayIst && o.order_status !== 'cancelled'
  );
  const pendingOrders = orders.filter((o) =>
    ['new_order', 'accepted', 'preparing'].includes(o.order_status)
  );
  const readyForPickup = orders.filter((o) => o.order_status === 'ready_for_pickup');
  const collectedOrders = orders.filter((o) => o.order_status === 'collected');
  const lowStockAlerts = products.flatMap((p) => {
    if (p.has_variants && p.variants && p.variants.length > 0) {
      return p.variants
        .filter((v) => v.is_active && v.stock_quantity <= p.low_stock_threshold)
        .map((v) => ({
          id: `${p.id}-${v.id}`,
          name: p.name,
          label: v.variant_name,
          stock: v.stock_quantity,
        }));
    }
    if (p.stock_quantity <= p.low_stock_threshold) {
      return [{ id: p.id, name: p.name, label: p.quantity_label, stock: p.stock_quantity }];
    }
    return [];
  });
  const activeCampaign = campaigns.find((c) => c.is_active) || null;

  const stats = [
    {
      label: 'Total Products',
      value: products.length,
      sub: `${categories.length} categories`,
      icon: Package,
      tab: 'products' as AdminTab,
    },
    {
      label: 'Active Offers',
      value: activeOffers.length,
      sub: activeCampaign ? activeCampaign.title : 'No active campaign',
      icon: Tag,
      tab: 'campaigns' as AdminTab,
    },
    {
      label: 'New Orders',
      value: newOrders.length,
      sub: 'Awaiting acceptance',
      icon: ShoppingBag,
      tab: 'orders' as AdminTab,
    },
    {
      label: "Today's Pickup Orders",
      value: todaysPickup.length,
      sub: `IST date ${todayIst}`,
      icon: CalendarCheck,
      tab: 'orders' as AdminTab,
    },
    {
      label: 'Pending Orders',
      value: pendingOrders.length,
      sub: 'New / Accepted / Preparing',
      icon: Clock,
      tab: 'orders' as AdminTab,
    },
    {
      label: 'Ready for Pickup',
      value: readyForPickup.length,
      sub: 'At pickup counter',
      icon: ClipboardList,
      tab: 'orders' as AdminTab,
    },
    {
      label: 'Collected Orders',
      value: collectedOrders.length,
      sub: 'Completed pickups',
      icon: CheckCircle2,
      tab: 'orders' as AdminTab,
    },
    {
      label: 'Low Stock Alerts',
      value: lowStockAlerts.length,
      sub: 'At or below threshold',
      icon: AlertTriangle,
      tab: 'products' as AdminTab,
      alert: lowStockAlerts.length > 0,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <button
              key={stat.label}
              type="button"
              onClick={() => onNavigateTab(stat.tab)}
              className={`luxury-card gold-glow-hover rounded-2xl p-5 text-left ${
                stat.alert ? 'border-amber-400/50' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#BDBDBD]">
                  {stat.label}
                </span>
                <div
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B0B0B] border ${
                    stat.alert
                      ? 'border-amber-400/50 text-amber-300'
                      : 'border-[#D4AF37]/35 text-[#F5D76E]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p
                className={`mt-3 font-display text-3xl font-bold ${
                  stat.alert ? 'text-amber-300' : 'text-[#F5D76E]'
                }`}
              >
                {stat.value}
              </p>
              <p className="mt-1 text-xs text-[#BDBDBD] truncate">{stat.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Low Stock Alerts List */}
      {lowStockAlerts.length > 0 && (
        <div className="luxury-card rounded-2xl p-5 border-amber-400/40">
          <div className="flex items-center justify-between mb-3">
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Low Stock Alerts ({lowStockAlerts.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('products')}
              className="text-xs font-semibold text-[#F5D76E] hover:underline"
            >
              Restock in Products
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lowStockAlerts.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#0B0B0B] border border-amber-400/25 px-3.5 py-2.5 flex items-center justify-between text-xs"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-semibold text-white truncate">{item.name}</p>
                  <p className="text-[#BDBDBD]">{item.label}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 font-bold text-amber-300">
                  {item.stock} left
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Orders */}
      <div className="luxury-card rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-white">Recent Store Pickup Orders</h3>
          <button
            type="button"
            onClick={() => onNavigateTab('orders')}
            className="text-xs font-semibold text-[#F5D76E] hover:underline"
          >
            Manage All Orders
          </button>
        </div>

        {/* Mobile Recent Orders Cards */}
        <div className="md:hidden space-y-2.5">
          {orders.slice(0, 6).map((o) => (
            <div key={o.id} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-[#F5D76E]">{o.order_number}</span>
                <span className="inline-flex rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2.5 py-0.5 text-[10px] font-semibold text-[#F5D76E]">
                  {ORDER_STATUS_LABELS[o.order_status]}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-white font-medium">{o.customer_name} (+91 {o.customer_mobile})</span>
                <span className="font-bold text-[#F5D76E]">{formatCurrency(o.total_amount)}</span>
              </div>
              <p className="text-[11px] text-[#BDBDBD]">
                {formatDateShort(o.pickup_date)} • {o.pickup_slot_label}
              </p>
            </div>
          ))}
          {orders.length === 0 && (
            <p className="py-6 text-center text-xs text-[#BDBDBD]">No customer pickup orders placed yet.</p>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#D4AF37]/15 text-xs uppercase tracking-wider text-[#BDBDBD]">
                <th className="py-2.5 pr-4">Order ID</th>
                <th className="py-2.5 pr-4">Customer</th>
                <th className="py-2.5 pr-4">Pickup Slot</th>
                <th className="py-2.5 pr-4">Total</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {orders.slice(0, 6).map((o) => (
                <tr key={o.id}>
                  <td className="py-3 pr-4 font-bold text-[#F5D76E]">{o.order_number}</td>
                  <td className="py-3 pr-4">
                    <span className="font-medium text-white block">{o.customer_name}</span>
                    <span className="text-xs text-[#BDBDBD]">+91 {o.customer_mobile}</span>
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#BDBDBD]">
                    <span className="text-white block">{formatDateShort(o.pickup_date)}</span>
                    {o.pickup_slot_label}
                  </td>
                  <td className="py-3 pr-4 font-semibold text-white">
                    {formatCurrency(o.total_amount)}
                  </td>
                  <td className="py-3">
                    <span className="inline-flex rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[#F5D76E]">
                      {ORDER_STATUS_LABELS[o.order_status]}
                    </span>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#BDBDBD]">
                    No customer pickup orders placed yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
