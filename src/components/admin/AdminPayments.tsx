import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { formatCurrency } from '../../lib/utils';
import type { CashfreePaymentRecord, CustomerOrder, PayuPaymentRecord, UpiPaymentAttempt } from '../../types';

interface AdminPaymentsProps {
  payuPayments: PayuPaymentRecord[];
  cashfreePayments: CashfreePaymentRecord[];
  orders: CustomerOrder[];
  upiAttempts: UpiPaymentAttempt[];
  payuConfigured: boolean;
  payuMode: 'test' | 'production';
  onRefresh: () => Promise<void> | void;
  onNavigateOrders?: () => void;
}

const GATEWAY_STATUS_BADGE: Record<string, string> = {
  PAID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  CREATED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  FAILED: 'bg-red-500/15 text-red-300 border-red-500/30',
  CANCELLED: 'bg-red-500/15 text-red-300 border-red-500/30',
  EXPIRED: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/30',
};

export const AdminPayments: React.FC<AdminPaymentsProps> = ({
  payuPayments,
  cashfreePayments,
  orders,
  upiAttempts,
  payuConfigured,
  payuMode,
  onRefresh,
  onNavigateOrders,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewSource, setViewSource] = useState<'payu' | 'cashfree' | 'historical_upi'>('payu');
  const [selectedPayuId, setSelectedPayuId] = useState<string | null>(null);
  const [selectedCfId, setSelectedCfId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const orderById = useMemo(() => {
    const map = new Map<string, CustomerOrder>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const orderByNumber = useMemo(() => {
    const map = new Map<string, CustomerOrder>();
    for (const o of orders) map.set(o.order_number, o);
    return map;
  }, [orders]);

  const enrichedPayuPayments = useMemo(() => {
    return payuPayments.map((p) => {
      const order = orderById.get(p.order_id) || orderByNumber.get(p.order_number) || null;
      return { payment: p, order };
    });
  }, [payuPayments, orderById, orderByNumber]);

  const enrichedCfPayments = useMemo(() => {
    return cashfreePayments.map((p) => {
      const order = orderById.get(p.order_id) || orderByNumber.get(p.order_number) || null;
      return { payment: p, order };
    });
  }, [cashfreePayments, orderById, orderByNumber]);

  const stats = useMemo(() => {
    let paidTotal = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    for (const p of payuPayments) {
      if (p.status === 'PAID') {
        paidTotal += Number(p.amount || 0);
        paidCount += 1;
      } else if (p.status === 'PENDING' || p.status === 'CREATED') {
        pendingCount += 1;
      } else if (p.status === 'FAILED' || p.status === 'CANCELLED' || p.status === 'EXPIRED') {
        failedCount += 1;
      }
    }
    return { paidTotal, paidCount, pendingCount, failedCount };
  }, [payuPayments]);

  const filteredPayu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedPayuPayments.filter(({ payment, order }) => {
      if (statusFilter !== 'ALL' && payment.status !== statusFilter) return false;
      if (!q) return true;
      return (
        payment.order_number.toLowerCase().includes(q) ||
        payment.txnid.toLowerCase().includes(q) ||
        (payment.mihpayid || '').toLowerCase().includes(q) ||
        (payment.bank_ref_num || '').toLowerCase().includes(q) ||
        (payment.payment_mode || '').toLowerCase().includes(q) ||
        (order?.customer_name || '').toLowerCase().includes(q) ||
        (order?.customer_mobile || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedPayuPayments, search, statusFilter]);

  const filteredCf = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedCfPayments.filter(({ payment, order }) => {
      if (statusFilter !== 'ALL' && payment.status !== statusFilter) return false;
      if (!q) return true;
      return (
        payment.order_number.toLowerCase().includes(q) ||
        (payment.cf_order_id || '').toLowerCase().includes(q) ||
        payment.merchant_order_id.toLowerCase().includes(q) ||
        (payment.cf_payment_id || '').toLowerCase().includes(q) ||
        (payment.bank_reference || '').toLowerCase().includes(q) ||
        (order?.customer_name || '').toLowerCase().includes(q) ||
        (order?.customer_mobile || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedCfPayments, search, statusFilter]);

  const filteredLegacyUpi = useMemo(() => {
    const q = search.trim().toLowerCase();
    return upiAttempts.filter((u) => {
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (!q) return true;
      const order = orderById.get(u.order_id) || orderByNumber.get(u.order_number);
      return (
        u.order_number.toLowerCase().includes(q) ||
        (u.utr_reference || '').toLowerCase().includes(q) ||
        (order?.customer_name || '').toLowerCase().includes(q) ||
        (order?.customer_mobile || '').toLowerCase().includes(q)
      );
    });
  }, [upiAttempts, search, statusFilter, orderById, orderByNumber]);

  const selectedPayuEntry = useMemo(
    () => enrichedPayuPayments.find((item) => item.payment.id === selectedPayuId) || null,
    [enrichedPayuPayments, selectedPayuId]
  );

  const selectedEntry = useMemo(
    () => enrichedCfPayments.find((item) => item.payment.id === selectedCfId) || null,
    [enrichedCfPayments, selectedCfId]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#F5D76E]" />
            Payments & PayU Transactions
          </h2>
          <p className="text-sm text-neutral-400 mt-0.5">
            Track verified PayU Hosted Checkout transactions alongside historical Cashfree and manual UPI records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold uppercase ${
              payuConfigured
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            PayU {payuMode} {payuConfigured ? 'Active' : 'Not Configured'}
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4AF37]/30 bg-[#151515] text-neutral-200 text-xs font-semibold hover:bg-[#1E1E1E]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs text-neutral-400">PayU Collected</p>
          <p className="mt-1 text-xl font-bold text-[#F5D76E]">{formatCurrency(stats.paidTotal)}</p>
        </div>
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs text-neutral-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Paid Transactions
          </p>
          <p className="mt-1 text-xl font-bold text-white">{stats.paidCount}</p>
        </div>
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs text-neutral-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" /> Pending / Created
          </p>
          <p className="mt-1 text-xl font-bold text-white">{stats.pendingCount}</p>
        </div>
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs text-neutral-400 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-red-400" /> Failed / Expired
          </p>
          <p className="mt-1 text-xl font-bold text-white">{stats.failedCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="luxury-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewSource('payu')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
              viewSource === 'payu'
                ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#D4AF37]'
                : 'bg-[#0B0B0B] text-neutral-300 border-white/10 hover:border-[#D4AF37]/40'
            }`}
          >
            PayU Transactions ({payuPayments.length})
          </button>
          <button
            type="button"
            onClick={() => setViewSource('cashfree')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
              viewSource === 'cashfree'
                ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#D4AF37]'
                : 'bg-[#0B0B0B] text-neutral-300 border-white/10 hover:border-[#D4AF37]/40'
            }`}
          >
            Historical Cashfree ({cashfreePayments.length})
          </button>
          {upiAttempts.length > 0 && (
            <button
              type="button"
              onClick={() => setViewSource('historical_upi')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                viewSource === 'historical_upi'
                  ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#D4AF37]'
                  : 'bg-[#0B0B0B] text-neutral-300 border-white/10 hover:border-[#D4AF37]/40'
              }`}
            >
              Historical Manual UPI ({upiAttempts.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, mobile, txnid, mihpayid..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-white/15 bg-[#0B0B0B] text-white placeholder-neutral-500 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-white/15 bg-[#0B0B0B] text-white text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="PAID">PAID</option>
            <option value="PENDING">PENDING</option>
            <option value="CREATED">CREATED</option>
            <option value="FAILED">FAILED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="luxury-card rounded-2xl p-4 overflow-x-auto">
        {viewSource === 'payu' ? (
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-xs text-neutral-400">
                <th className="py-2.5 pr-3">Order #</th>
                <th className="py-2.5 pr-3">Customer & Mobile</th>
                <th className="py-2.5 pr-3">PayU txnid</th>
                <th className="py-2.5 pr-3">mihpayid</th>
                <th className="py-2.5 pr-3">Amount</th>
                <th className="py-2.5 pr-3">Mode</th>
                <th className="py-2.5 pr-3">Bank Ref</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Verified Via</th>
                <th className="py-2.5 pr-3">Date & Time</th>
                <th className="py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filteredPayu.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-neutral-400">
                    No PayU transactions match your filters.
                  </td>
                </tr>
              ) : (
                filteredPayu.map(({ payment, order }) => (
                  <tr key={payment.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-mono font-semibold text-white">{payment.order_number}</td>
                    <td className="py-3 pr-3">
                      <div className="text-white font-medium">{order?.customer_name || 'Customer'}</div>
                      <div className="text-xs text-neutral-400 font-mono">{order?.customer_mobile || '—'}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">{payment.txnid}</td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">{payment.mihpayid || '—'}</td>
                    <td className="py-3 pr-3 font-bold text-[#F5D76E]">{formatCurrency(payment.amount)}</td>
                    <td className="py-3 pr-3 text-xs text-neutral-300 uppercase">{payment.payment_mode || 'PayU'}</td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">{payment.bank_ref_num || '—'}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          GATEWAY_STATUS_BADGE[payment.status] || GATEWAY_STATUS_BADGE.CREATED
                        }`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-neutral-300 uppercase">{payment.verified_via || '—'}</td>
                    <td className="py-3 pr-3 text-xs text-neutral-400 whitespace-nowrap">
                      {new Date(payment.paid_at || payment.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedPayuId(payment.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E] text-xs font-semibold hover:bg-[#1A1A1A]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : viewSource === 'cashfree' ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#0B0B0B] border border-white/10 px-3.5 py-2.5 text-xs text-neutral-300">
              <strong className="text-[#F5D76E]">Historical / Retired Gateway (Read-Only):</strong> Cashfree is disabled for new checkouts. Existing transaction records remain preserved for audit and order history.
            </div>
            <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-xs text-neutral-400">
                <th className="py-2.5 pr-3">Order #</th>
                <th className="py-2.5 pr-3">Customer & Mobile</th>
                <th className="py-2.5 pr-3">Cashfree Order ID</th>
                <th className="py-2.5 pr-3">Transaction ID</th>
                <th className="py-2.5 pr-3">Amount</th>
                <th className="py-2.5 pr-3">Method</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Date & Time</th>
                <th className="py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filteredCf.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-neutral-400">
                    No Cashfree transactions match your filters.
                  </td>
                </tr>
              ) : (
                filteredCf.map(({ payment, order }) => (
                  <tr key={payment.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-mono font-semibold text-white">{payment.order_number}</td>
                    <td className="py-3 pr-3">
                      <div className="text-white font-medium">{order?.customer_name || 'Customer'}</div>
                      <div className="text-xs text-neutral-400 font-mono">{order?.customer_mobile || '—'}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">
                      <div>{payment.cf_order_id || '—'}</div>
                      <div className="text-[11px] text-neutral-500">{payment.merchant_order_id}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">
                      {payment.cf_payment_id || '—'}
                    </td>
                    <td className="py-3 pr-3 font-bold text-[#F5D76E]">
                      {formatCurrency(payment.amount)}
                    </td>
                    <td className="py-3 pr-3 text-xs text-neutral-300 uppercase">
                      {payment.payment_group || 'Cashfree'}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          GATEWAY_STATUS_BADGE[payment.status] || GATEWAY_STATUS_BADGE.CREATED
                        }`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-neutral-400 whitespace-nowrap">
                      {new Date(payment.paid_at || payment.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedCfId(payment.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E] text-xs font-semibold hover:bg-[#1A1A1A]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        ) : (
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-xs text-neutral-400">
                <th className="py-2.5 pr-3">Order #</th>
                <th className="py-2.5 pr-3">Customer & Mobile</th>
                <th className="py-2.5 pr-3">Historical UTR</th>
                <th className="py-2.5 pr-3">Amount</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Date & Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filteredLegacyUpi.map((u) => {
                const order = orderById.get(u.order_id) || orderByNumber.get(u.order_number);
                return (
                  <tr key={u.id}>
                    <td className="py-3 pr-3 font-mono font-semibold text-white">{u.order_number}</td>
                    <td className="py-3 pr-3">
                      <div className="text-white">{order?.customer_name || 'Customer'}</div>
                      <div className="text-xs text-neutral-400 font-mono">{order?.customer_mobile || '—'}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-neutral-300">{u.utr_reference || '—'}</td>
                    <td className="py-3 pr-3 font-bold text-[#F5D76E]">{formatCurrency(u.amount)}</td>
                    <td className="py-3 pr-3">
                      <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border border-white/15 bg-white/5 text-neutral-200">
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-neutral-400">
                      {new Date(u.verified_at || u.created_at).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* PayU Transaction Details Modal */}
      {selectedPayuEntry && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="luxury-card rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-[#D4AF37]/40 p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">PayU Transaction Details</h3>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">
                  Order {selectedPayuEntry.payment.order_number} · {selectedPayuEntry.payment.txnid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayuId(null)}
                className="p-1.5 rounded-lg border border-white/10 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-2">
                <p className="font-bold uppercase tracking-wider text-[#F5D76E]">Customer Details</p>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Name</span>
                  <span className="text-white font-medium">{selectedPayuEntry.order?.customer_name || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Mobile</span>
                  <span className="text-white font-mono">{selectedPayuEntry.order?.customer_mobile || '—'}</span>
                </div>
                {selectedPayuEntry.order?.customer_email && (
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-400">Email</span>
                    <span className="text-white font-mono truncate max-w-[180px]">{selectedPayuEntry.order.customer_email}</span>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-2">
                <p className="font-bold uppercase tracking-wider text-[#F5D76E]">PayU Gateway Record</p>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Status</span>
                  <span className="font-bold text-white">{selectedPayuEntry.payment.status}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">PayU txnid</span>
                  <span className="text-white font-mono">{selectedPayuEntry.payment.txnid}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">mihpayid</span>
                  <span className="text-white font-mono">{selectedPayuEntry.payment.mihpayid || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Payment Mode</span>
                  <span className="text-white uppercase">{selectedPayuEntry.payment.payment_mode || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Bank Reference</span>
                  <span className="text-white font-mono">{selectedPayuEntry.payment.bank_ref_num || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Verified Via</span>
                  <span className="text-white uppercase">{selectedPayuEntry.payment.verified_via || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Amount</span>
                  <span className="font-bold text-[#F5D76E]">{formatCurrency(selectedPayuEntry.payment.amount)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Timestamp</span>
                  <span className="text-neutral-200">
                    {new Date(selectedPayuEntry.payment.paid_at || selectedPayuEntry.payment.created_at).toLocaleString()}
                  </span>
                </div>
                {selectedPayuEntry.payment.payment_message && (
                  <div className="pt-1 border-t border-white/10 text-neutral-300">
                    Message: {selectedPayuEntry.payment.payment_message}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              {onNavigateOrders && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPayuId(null);
                    onNavigateOrders();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D4AF37]/40 text-[#F5D76E] text-xs font-bold hover:bg-[#D4AF37]/10"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Orders Tab
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPayuId(null)}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0B0B] text-xs font-bold hover:bg-[#F5D76E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Historical Cashfree Transaction Details Modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="luxury-card rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-[#D4AF37]/40 p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">Transaction Details</h3>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">
                  Order {selectedEntry.payment.order_number} · {selectedEntry.payment.merchant_order_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCfId(null)}
                className="p-1.5 rounded-lg border border-white/10 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-2">
                <p className="font-bold uppercase tracking-wider text-[#F5D76E]">Customer Details</p>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Name</span>
                  <span className="text-white font-medium">{selectedEntry.order?.customer_name || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Mobile</span>
                  <span className="text-white font-mono">{selectedEntry.order?.customer_mobile || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Customer Type</span>
                  <span className="text-white">
                    {selectedEntry.order?.customer_user_id ? 'Registered Account' : 'Guest Checkout'}
                  </span>
                </div>
                {selectedEntry.order?.customer_user_id && (
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-400">Customer ID</span>
                    <span className="text-neutral-300 font-mono truncate max-w-[160px]">
                      {selectedEntry.order.customer_user_id}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-2">
                <p className="font-bold uppercase tracking-wider text-[#F5D76E]">Historical Cashfree Transaction</p>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Status</span>
                  <span className="font-bold text-white">{selectedEntry.payment.status}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Cashfree Order ID</span>
                  <span className="text-white font-mono">{selectedEntry.payment.cf_order_id || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Transaction ID</span>
                  <span className="text-white font-mono">{selectedEntry.payment.cf_payment_id || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Bank Reference</span>
                  <span className="text-white font-mono">{selectedEntry.payment.bank_reference || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Payment Method</span>
                  <span className="text-white uppercase">{selectedEntry.payment.payment_group || 'Cashfree'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Verified Via</span>
                  <span className="text-white uppercase">{selectedEntry.payment.verified_via || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-400">Timestamp</span>
                  <span className="text-neutral-200">
                    {new Date(selectedEntry.payment.paid_at || selectedEntry.payment.created_at).toLocaleString()}
                  </span>
                </div>
                {selectedEntry.payment.payment_message && (
                  <div className="pt-1 border-t border-white/10 text-neutral-300">
                    Message: {selectedEntry.payment.payment_message}
                  </div>
                )}
              </div>
            </div>

            {selectedEntry.order && (
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold uppercase tracking-wider text-[#F5D76E]">
                    Linked Order Summary ({selectedEntry.order.order_number})
                  </p>
                  <span className="text-neutral-400">
                    Placed {new Date(selectedEntry.order.created_at).toLocaleString()}
                  </span>
                </div>
                {selectedEntry.order.items && selectedEntry.order.items.length > 0 && (
                  <div className="divide-y divide-white/5 border-y border-white/10 py-1">
                    {selectedEntry.order.items.map((item) => (
                      <div key={item.id} className="py-1.5 flex justify-between gap-2">
                        <span className="text-neutral-200">
                          {item.product_name} ({item.variant_name || item.unit_label}) × {item.quantity}
                        </span>
                        <span className="font-semibold text-white">{formatCurrency(item.line_total)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-neutral-400">Subtotal</span>
                    <span className="text-white">{formatCurrency(selectedEntry.order.subtotal)}</span>
                  </div>
                  {Number(selectedEntry.order.promo_discount || 0) > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Promo Discount</span>
                      <span>-{formatCurrency(Number(selectedEntry.order.promo_discount))}</span>
                    </div>
                  )}
                  {Number(selectedEntry.order.loyalty_discount || 0) > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Loyalty Discount</span>
                      <span>-{formatCurrency(Number(selectedEntry.order.loyalty_discount))}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 border-t border-white/10 font-bold text-sm">
                    <span className="text-white">Final Payable Amount</span>
                    <span className="text-[#F5D76E]">{formatCurrency(selectedEntry.order.total_amount)}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              {onNavigateOrders && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCfId(null);
                    onNavigateOrders();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D4AF37]/40 text-[#F5D76E] text-xs font-bold hover:bg-[#D4AF37]/10"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Orders Tab
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCfId(null)}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0B0B] text-xs font-bold hover:bg-[#F5D76E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
