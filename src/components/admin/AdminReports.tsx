import { useMemo, useState } from 'react';
import { BarChart3, Download, Package, Tag, TrendingUp } from 'lucide-react';
import type { CustomerOrder, PickupSlot, Product, Promotion } from '../../types';
import { daysUntilDate, formatCurrency, getIstDateIso, toCsvString } from '../../lib/utils';

interface AdminReportsProps {
  orders: CustomerOrder[];
  products: Product[];
  pickupSlots: PickupSlot[];
  promotions?: Promotion[];
}

export function AdminReports({ orders, products, pickupSlots, promotions = [] }: AdminReportsProps) {
  const todayIst = getIstDateIso(0);
  const weekAgoIst = getIstDateIso(-6);
  const monthAgoIst = getIstDateIso(-29);

  const [fromDate, setFromDate] = useState(monthAgoIst);
  const [toDate, setToDate] = useState(todayIst);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const createdDay = (o.created_at || '').slice(0, 10) || o.pickup_date;
      if (fromDate && createdDay < fromDate) return false;
      if (toDate && createdDay > toDate) return false;
      return true;
    });
  }, [orders, fromDate, toDate]);

  const metrics = useMemo(() => {
    const activeOrdersAll = orders.filter((o) => o.order_status !== 'cancelled');
    const todaysSales = activeOrdersAll
      .filter((o) => (o.created_at || '').slice(0, 10) === todayIst)
      .reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const weeklySales = activeOrdersAll
      .filter((o) => (o.created_at || '').slice(0, 10) >= weekAgoIst)
      .reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const monthlySales = activeOrdersAll
      .filter((o) => (o.created_at || '').slice(0, 10) >= monthAgoIst)
      .reduce((s, o) => s + Number(o.total_amount || 0), 0);

    const activeFiltered = filteredOrders.filter((o) => o.order_status !== 'cancelled');
    const totalOrderValue = activeFiltered.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
    const avgOrderValue = activeFiltered.length > 0 ? totalOrderValue / activeFiltered.length : 0;

    const collectedCount = filteredOrders.filter((o) => o.order_status === 'collected').length;
    const pendingCount = filteredOrders.filter((o) =>
      ['new_order', 'accepted', 'preparing', 'ready_for_pickup'].includes(o.order_status)
    ).length;
    const cancelledCount = filteredOrders.filter((o) => o.order_status === 'cancelled').length;

    // Honest Gross Profit Estimate (ONLY calculated across sold items that have valid cost_price >= 0)
    const prodMap = new Map(products.map((p) => [p.id, p]));
    let costedProfit = 0;
    let costedRevenue = 0;
    let costedItemCount = 0;
    let totalItemCount = 0;

    for (const o of activeFiltered) {
      for (const item of o.items || []) {
        totalItemCount++;
        const prod = item.product_id ? prodMap.get(item.product_id) : undefined;
        const variant = item.variant_id ? prod?.variants?.find((v) => v.id === item.variant_id) : undefined;
        const unitCost = variant?.cost_price ?? prod?.cost_price ?? null;
        if (unitCost !== null && unitCost !== undefined && Number(unitCost) >= 0) {
          costedItemCount++;
          const rev = Number(item.line_total);
          const cost = Number(unitCost) * Number(item.quantity);
          costedRevenue += rev;
          costedProfit += rev - cost;
        }
      }
    }

    return {
      todaysSales,
      weeklySales,
      monthlySales,
      totalOrderValue,
      avgOrderValue,
      collectedCount,
      pendingCount,
      cancelledCount,
      costedProfit,
      costedRevenue,
      costedItemCount,
      totalItemCount,
    };
  }, [orders, filteredOrders, products, todayIst, weekAgoIst, monthAgoIst]);

  const { bestSelling, slowMoving, popularCategories } = useMemo(() => {
    const prodSales = new Map<string, { name: string; variant: string; qty: number; revenue: number }>();
    const prodQtyAll = new Map<string, number>();
    const catStats = new Map<string, { category: string; qty: number; revenue: number }>();
    const prodMap = new Map(products.map((p) => [p.id, p]));

    for (const o of filteredOrders) {
      if (o.order_status === 'cancelled') continue;
      for (const item of o.items || []) {
        const variantLabel = item.variant_name || item.unit_label;
        const key = `${item.product_name}::${variantLabel}`;
        const existing = prodSales.get(key) || { name: item.product_name, variant: variantLabel, qty: 0, revenue: 0 };
        existing.qty += Number(item.quantity);
        existing.revenue += Number(item.line_total);
        prodSales.set(key, existing);

        if (item.product_id) {
          prodQtyAll.set(item.product_id, (prodQtyAll.get(item.product_id) || 0) + Number(item.quantity));
          const catName = prodMap.get(item.product_id)?.category_name || 'Uncategorized';
          const cRow = catStats.get(catName) || { category: catName, qty: 0, revenue: 0 };
          cRow.qty += Number(item.quantity);
          cRow.revenue += Number(item.line_total);
          catStats.set(catName, cRow);
        }
      }
    }

    const slow = [...products]
      .filter((p) => p.is_published)
      .map((p) => ({ id: p.id, name: p.name, qty: prodQtyAll.get(p.id) || 0, stock: p.stock_quantity }))
      .sort((a, b) => a.qty - b.qty)
      .slice(0, 6);

    return {
      bestSelling: [...prodSales.values()].sort((a, b) => b.qty - a.qty).slice(0, 8),
      slowMoving: slow,
      popularCategories: [...catStats.values()].sort((a, b) => b.qty - a.qty).slice(0, 6),
    };
  }, [filteredOrders, products]);

  const lowStock = useMemo(() => {
    return products.flatMap((p) => {
      if (p.has_variants && p.variants?.length) {
        return p.variants
          .filter((v) => v.is_active && v.stock_quantity <= p.low_stock_threshold)
          .map((v) => ({ id: `${p.id}-${v.id}`, name: p.name, variant: v.variant_name, stock: v.stock_quantity, threshold: p.low_stock_threshold }));
      }
      if (p.stock_quantity <= p.low_stock_threshold) {
        return [{ id: p.id, name: p.name, variant: p.quantity_label, stock: p.stock_quantity, threshold: p.low_stock_threshold }];
      }
      return [];
    });
  }, [products]);

  const expiringProducts = useMemo(() => {
    return products.filter((p) => {
      const d = daysUntilDate(p.expiry_date);
      return d !== null && d <= 30;
    });
  }, [products]);

  const couponPerformance = useMemo(() => {
    const map = new Map<string, { code: string; uses: number; discount: number; revenue: number }>();
    for (const o of filteredOrders) {
      if (o.order_status === 'cancelled' || (!o.promo_code && !(o.promo_discount && o.promo_discount > 0))) continue;
      const code = o.promo_code || 'AUTO-PROMO';
      const cur = map.get(code) || { code, uses: 0, discount: 0, revenue: 0 };
      cur.uses += 1;
      cur.discount += Number(o.promo_discount || 0);
      cur.revenue += Number(o.total_amount || 0);
      map.set(code, cur);
    }
    return [...map.values()].sort((a, b) => b.uses - a.uses);
  }, [filteredOrders]);

  const slotUtilization = useMemo(() => {
    return pickupSlots.map((slot) => ({
      id: slot.id,
      label: slot.label,
      capacity: slot.max_capacity,
      bookings: filteredOrders.filter((o) => o.pickup_slot_id === slot.id && o.order_status !== 'cancelled').length,
    }));
  }, [pickupSlots, filteredOrders]);

  const handleExportCsv = () => {
    const headers = [
      'Order Number', 'Created At', 'Customer Name', 'Mobile', 'Pickup Date',
      'Pickup Slot', 'Order Status', 'Payment Status', 'Subtotal', 'Promo Discount',
      'Loyalty Discount', 'Total Amount', 'Coupon Code', 'Items',
    ];
    const rows = filteredOrders.map((o) => [
      o.order_number,
      o.created_at,
      o.customer_name,
      `+91${o.customer_mobile}`,
      o.pickup_date,
      o.pickup_slot_label,
      o.order_status,
      o.payment_status,
      o.subtotal,
      o.promo_discount || 0,
      o.loyalty_discount || 0,
      o.total_amount,
      o.promo_code || '',
      (o.items || []).map((i) => `${i.product_name} (${i.variant_name || i.unit_label}) x${i.quantity}`).join(' | '),
    ]);
    const csv = toCsvString(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `poonthalir-analytics-${fromDate}-to-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Advanced Analytics &amp; Sales Reports</h2>
          <p className="text-sm text-[#BDBDBD]">
            Revenue, costed gross profit estimates, coupon performance, slow movers, expiry alerts &amp; CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" className="rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white" />
          <span className="text-xs text-[#BDBDBD]">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" className="rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white" />
          <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Sales Windows & Order Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#BDBDBD]">Today / Week / Month Sales</p>
          <p className="mt-2 font-display text-xl font-bold text-[#F5D76E]">{formatCurrency(metrics.todaysSales)}</p>
          <p className="text-xs text-[#BDBDBD] mt-1">
            7d: {formatCurrency(metrics.weeklySales)} • 30d: {formatCurrency(metrics.monthlySales)}
          </p>
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#BDBDBD]">Filtered Revenue &amp; AOV</p>
          <p className="mt-2 font-display text-xl font-bold text-white">{formatCurrency(metrics.totalOrderValue)}</p>
          <p className="text-xs text-[#BDBDBD] mt-1">Avg Order Value: {formatCurrency(metrics.avgOrderValue)}</p>
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#BDBDBD]">Gross Profit (Costed Items Only)</p>
          <p className="mt-2 font-display text-xl font-bold text-emerald-400">
            {metrics.costedItemCount > 0 ? formatCurrency(metrics.costedProfit) : 'No Cost Data'}
          </p>
          <p className="text-xs text-[#BDBDBD] mt-1">
            Calculated on {metrics.costedItemCount}/{metrics.totalItemCount} sold items with valid cost_price
          </p>
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#BDBDBD]">Total / Coll / Pend / Canc</p>
          <p className="mt-2 font-display text-xl font-bold text-[#F5D76E]">
            {filteredOrders.length} <span className="text-xs text-emerald-400">({metrics.collectedCount}C</span>{' '}
            <span className="text-xs text-amber-300">{metrics.pendingCount}P</span>{' '}
            <span className="text-xs text-red-400">{metrics.cancelledCount}X)</span>
          </p>
          <p className="text-xs text-[#BDBDBD] mt-1">
            Products: {products.length} • Expiring ≤30d: {expiringProducts.length}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="luxury-card rounded-2xl p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <TrendingUp className="h-4 w-4 text-[#D4AF37]" /> Best-Selling Products
          </h3>
          {bestSelling.length === 0 ? (
            <p className="text-xs text-[#BDBDBD]">No sales in range.</p>
          ) : (
            <div className="divide-y divide-white/10 text-xs">
              {bestSelling.map((r, i) => (
                <div key={i} className="py-2 flex justify-between">
                  <div>
                    <p className="font-semibold text-white">{r.name}</p>
                    <p className="text-[#D4AF37]">{r.variant}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-[#F5D76E]">{r.qty} sold</p>
                    <p className="text-[#BDBDBD]">{formatCurrency(r.revenue)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="luxury-card rounded-2xl p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Package className="h-4 w-4 text-[#D4AF37]" /> Slow-Moving Products &amp; Popular Categories
          </h3>
          <p className="text-[11px] uppercase tracking-wider text-[#D4AF37]">Lowest Demand Items</p>
          <div className="divide-y divide-white/10 text-xs">
            {slowMoving.map((s) => (
              <div key={s.id} className="py-1.5 flex justify-between">
                <span className="text-white truncate pr-2">{s.name}</span>
                <span className="text-amber-300 shrink-0">{s.qty} sold (Stock {s.stock})</span>
              </div>
            ))}
          </div>
          {popularCategories.length > 0 && (
            <>
              <p className="text-[11px] uppercase tracking-wider text-[#D4AF37] pt-2">Top Categories</p>
              <div className="divide-y divide-white/10 text-xs">
                {popularCategories.map((c) => (
                  <div key={c.category} className="py-1.5 flex justify-between">
                    <span className="text-white">{c.category}</span>
                    <span className="text-emerald-400 font-bold">{c.qty} items ({formatCurrency(c.revenue)})</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="luxury-card rounded-2xl p-5 space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Tag className="h-4 w-4 text-[#D4AF37]" /> Coupon Performance ({promotions.length} active/saved)
          </h3>
          {couponPerformance.length === 0 ? (
            <p className="text-xs text-[#BDBDBD]">No coupons/promotions redeemed in this date range.</p>
          ) : (
            <div className="divide-y divide-white/10 text-xs">
              {couponPerformance.map((cp) => (
                <div key={cp.code} className="py-2 flex justify-between">
                  <div>
                    <p className="font-mono font-bold text-[#F5D76E]">{cp.code}</p>
                    <p className="text-[#BDBDBD]">{cp.uses} redemption(s)</p>
                  </div>
                  <div className="text-right">
                    <p className="text-red-300">-{formatCurrency(cp.discount)} disc</p>
                    <p className="text-white">{formatCurrency(cp.revenue)} rev</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <h4 className="flex items-center gap-2 text-xs font-bold text-white pt-2 border-t border-white/10">
            <BarChart3 className="h-3.5 w-3.5 text-[#D4AF37]" /> Slot Utilization
          </h4>
          <div className="space-y-2">
            {slotUtilization.map((s) => (
              <div key={s.id} className="text-xs">
                <div className="flex justify-between mb-1">
                  <span className="text-[#BDBDBD] truncate pr-2">{s.label}</span>
                  <span className="text-[#F5D76E] font-bold">{s.bookings}/{s.capacity}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#D4AF37]" style={{ width: `${Math.min(100, Math.round((s.bookings / Math.max(1, s.capacity)) * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Low Stock */}
      <div className="luxury-card rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-amber-300">Low-Stock Products &amp; Variants ({lowStock.length})</h3>
        {lowStock.length === 0 ? (
          <p className="text-xs text-emerald-400">All products well stocked.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lowStock.map((item) => (
              <div key={item.id} className="rounded-xl bg-[#0B0B0B] border border-amber-400/25 px-3.5 py-2.5 flex justify-between text-xs">
                <div>
                  <p className="font-semibold text-white">{item.name}</p>
                  <p className="text-[#BDBDBD]">{item.variant}</p>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-bold text-amber-300">{item.stock} / {item.threshold}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
