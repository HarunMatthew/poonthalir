import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Eye,
  MessageCircle,
  Printer,
  RefreshCw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CashfreePaymentRecord,
  CustomerOrder,
  NotificationEvent,
  OrderStatus,
  PaymentStatus,
  PayuPaymentRecord,
  PickupSlot,
  StoreSettings,
  UpiPaymentAttempt,
} from '../../types';
import {
  formatCurrency,
  formatDateShort,
  getIstDateIso,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/utils';
import {
  retryOrderWhatsAppNotification,
  updateAdminOrder,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminOrdersProps {
  orders: CustomerOrder[];
  pickupSlots: PickupSlot[];
  settings: StoreSettings;
  whatsappConfigured?: boolean;
  upiAttempts?: UpiPaymentAttempt[];
  cashfreePayments?: CashfreePaymentRecord[];
  payuPayments?: PayuPaymentRecord[];
  onRefresh: () => Promise<void>;
}

const STATUS_BADGE: Record<OrderStatus, string> = {
  new_order: 'bg-sky-500/15 border-sky-400/40 text-sky-300',
  accepted: 'bg-indigo-500/15 border-indigo-400/40 text-indigo-300',
  preparing: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
  ready_for_pickup: 'bg-[#D4AF37]/20 border-[#F5D76E]/60 text-[#F5D76E]',
  collected: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
  cancelled: 'bg-red-500/15 border-red-400/40 text-red-300',
};

export function AdminOrders({ orders, pickupSlots, settings, whatsappConfigured, upiAttempts = [], cashfreePayments = [], payuPayments = [], onRefresh }: AdminOrdersProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'schedule'>('table');
  const [scheduleDate, setScheduleDate] = useState(getIstDateIso(0));
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<CustomerOrder | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [retryingEvent, setRetryingEvent] = useState<string | null>(null);

  // Admin notes / cancel / refund form inside modal
  const [adminNotes, setAdminNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('0');
  const [refundNotes, setRefundNotes] = useState('');

  const openOrderModal = (o: CustomerOrder) => {
    setSelectedOrder(o);
    setAdminNotes(o.admin_notes || '');
    setCancelReason(o.cancel_reason || o.cancel_request_reason || '');
    setRefundAmount(String(o.refund_amount || 0));
    setRefundNotes(o.refund_notes || '');
  };

  const selectedOrderUpiAttempts = useMemo(() => {
    if (!selectedOrder) return [];
    return upiAttempts.filter((a) => a.order_id === selectedOrder.id);
  }, [selectedOrder, upiAttempts]);

  const selectedOrderCashfreePayments = useMemo(() => {
    if (!selectedOrder) return [];
    return cashfreePayments.filter((p) => p.order_id === selectedOrder.id);
  }, [selectedOrder, cashfreePayments]);

  const selectedOrderPayuPayments = useMemo(() => {
    if (!selectedOrder) return [];
    return payuPayments.filter((p) => p.order_id === selectedOrder.id);
  }, [selectedOrder, payuPayments]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesQuery =
        !q ||
        o.order_number.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_mobile.includes(q);
      const matchesStatus = statusFilter === 'all' || o.order_status === statusFilter;
      const matchesDate = !dateFilter || o.pickup_date === dateFilter;
      return matchesQuery && matchesStatus && matchesDate;
    });
  }, [orders, search, statusFilter, dateFilter]);

  const dailyScheduleBySlot = useMemo(() => {
    const dayOrders = orders.filter((o) => o.pickup_date === scheduleDate && o.order_status !== 'cancelled');
    return pickupSlots.map((slot) => ({
      slot,
      orders: dayOrders.filter((o) => o.pickup_slot_id === slot.id),
    }));
  }, [orders, pickupSlots, scheduleDate]);

  const handleOrderUpdate = async (
    order: CustomerOrder,
    updates: Parameters<typeof updateAdminOrder>[1],
    confirmMsg?: string
  ) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setUpdatingId(order.id);
    try {
      const updated = await updateAdminOrder(order.id, updates);
      if (selectedOrder?.id === order.id) setSelectedOrder(updated);
      showToast('Order updated', 'success', `${order.order_number}`);
      await onRefresh();
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : 'Unable to update order');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDispatchWhatsApp = async (orderId: string, eventType: NotificationEvent) => {
    setRetryingEvent(`${orderId}-${eventType}`);
    try {
      const log = await retryOrderWhatsAppNotification(orderId, eventType);
      if (log.status === 'sent' || log.status === 'delivered') {
        showToast('WhatsApp notification sent', 'success');
      } else {
        showToast('WhatsApp dispatch logged (failed)', 'info', log.error_message || 'Check server credentials');
      }
      await onRefresh();
    } catch (err) {
      showToast('Dispatch failed', 'error', err instanceof Error ? err.message : 'Error');
    } finally {
      setRetryingEvent(null);
    }
  };

  const handlePrintReceipt = (order: CustomerOrder) => {
    setPrintOrder(order);
    window.setTimeout(() => window.print(), 150);
  };

  const cancelRequestCount = orders.filter((o) => o.cancellation_requested && o.order_status !== 'cancelled').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Store Pickup Orders</h2>
          <p className="text-sm text-[#BDBDBD]">
            Manage orders, daily pickup schedule, admin notes, refunds, reminders, receipts &amp; WhatsApp logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold border ${viewMode === 'table' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'}`}
          >
            All Orders
          </button>
          <button
            type="button"
            onClick={() => setViewMode('schedule')}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold border ${viewMode === 'schedule' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'}`}
          >
            Daily Pickup Schedule
          </button>
          {whatsappConfigured === false && (
            <span className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-xs text-amber-200">
              WA Env Unset
            </span>
          )}
        </div>
      </div>

      {cancelRequestCount > 0 && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-4 py-3 text-xs text-amber-200 flex items-center gap-2 no-print">
          <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
          <strong>{cancelRequestCount}</strong> order(s) have pending customer cancellation requests.
        </div>
      )}

      {viewMode === 'schedule' ? (
        <div className="space-y-4 no-print">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-[#D4AF37]">Schedule Date:</label>
            <input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className="rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white" />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {dailyScheduleBySlot.map(({ slot, orders: slotOrders }) => (
              <div key={slot.id} className="luxury-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-[#F5D76E]">
                    <Clock className="h-4 w-4" />
                    {slot.label}
                  </span>
                  <span className="text-xs text-[#BDBDBD]">{slotOrders.length} / {slot.max_capacity} booked</span>
                </div>
                {slotOrders.length === 0 ? (
                  <p className="text-xs text-[#BDBDBD]">No pickups in this slot.</p>
                ) : (
                  <div className="space-y-2">
                    {slotOrders.map((o) => (
                      <div key={o.id} className="rounded-xl bg-[#0B0B0B] border border-white/10 p-3 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-bold text-white">{o.order_number} — {o.customer_name}</p>
                          <p className="text-[#BDBDBD]">{o.items?.length || 0} items • {formatCurrency(o.total_amount)}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[o.order_status]}`}>
                            {ORDER_STATUS_LABELS[o.order_status]}
                          </span>
                          <button type="button" onClick={() => openOrderModal(o)} className="rounded-lg border border-[#D4AF37]/30 p-1.5 text-[#F5D76E]">
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 no-print">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4AF37]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Order #, customer name, or mobile..."
                className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/25 pl-10 pr-4 py-2.5 text-sm text-white"
              />
            </div>
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by pickup date" className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3.5 py-2.5 text-sm text-white" />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)} aria-label="Filter by order status" className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3.5 py-2.5 text-sm text-white">
              <option value="all">All Statuses</option>
              {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            {(search || dateFilter || statusFilter !== 'all') && (
              <button type="button" onClick={() => { setSearch(''); setDateFilter(''); setStatusFilter('all'); }} className="rounded-xl border border-[#D4AF37]/30 px-4 py-2.5 text-xs font-semibold text-[#F5D76E]">
                Reset
              </button>
            )}
          </div>

          {/* Mobile Order Cards */}
          <div className="md:hidden space-y-3 no-print">
            {filteredOrders.length === 0 ? (
              <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[#BDBDBD]">
                No pickup orders match your filters.
              </div>
            ) : (
              filteredOrders.map((order) => {
                const latestNotif = order.notifications?.[0];
                return (
                  <div key={order.id} className="luxury-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#F5D76E] block">{order.order_number}</span>
                        <span className="text-[11px] text-[#BDBDBD]">
                          {order.items?.length || 0} item(s) • {(order.preferred_language || 'en').toUpperCase()}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[order.order_status]}`}>
                          {ORDER_STATUS_LABELS[order.order_status]}
                        </span>
                        {latestNotif && (
                          <span className={`block mt-1 text-[10px] font-semibold ${latestNotif.status === 'sent' ? 'text-emerald-400' : 'text-red-300'}`}>
                            WA: {latestNotif.status.toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-3 text-xs space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-white">{order.customer_name}</span>
                        <span className="font-bold text-[#F5D76E]">{formatCurrency(order.total_amount)}</span>
                      </div>
                      <div className="flex justify-between gap-2 text-[#BDBDBD]">
                        <span>+91 {order.customer_mobile}</span>
                        <span className={order.payment_status === 'paid_at_store' ? 'text-emerald-400 font-semibold' : ''}>
                          {PAYMENT_STATUS_LABELS[order.payment_status]}
                        </span>
                      </div>
                      <p className="text-[#BDBDBD] pt-1 border-t border-white/5">
                        {formatDateShort(order.pickup_date)} • {order.pickup_slot_label}
                      </p>
                      {order.cancellation_requested && order.order_status !== 'cancelled' && (
                        <p className="text-[11px] font-bold text-amber-300">Cancel Requested</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {order.order_status === 'new_order' && (
                        <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'accepted' })} className="flex-1 rounded-xl bg-[#D4AF37] px-3 py-2.5 text-xs font-bold text-[#0B0B0B]">Accept</button>
                      )}
                      {order.order_status === 'accepted' && (
                        <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'preparing' })} className="flex-1 rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-bold text-[#0B0B0B]">Prepare</button>
                      )}
                      {order.order_status === 'preparing' && (
                        <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'ready_for_pickup' })} className="flex-1 rounded-xl bg-[#D4AF37] px-3 py-2.5 text-xs font-bold text-[#0B0B0B]">Ready</button>
                      )}
                      {order.order_status === 'ready_for_pickup' && (
                        <button
                          type="button"
                          disabled={updatingId === order.id}
                          onClick={() => void handleOrderUpdate(order, { order_status: 'collected', payment_status: 'paid_at_store' }, `Mark ${order.order_number} as Collected & Paid at Store?`)}
                          className="flex-1 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-[#0B0B0B]"
                        >
                          Collected
                        </button>
                      )}
                      <button type="button" onClick={() => handlePrintReceipt(order)} title="Print Receipt" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4AF37]/30 bg-[#0B0B0B] text-white shrink-0">
                        <Printer className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => openOrderModal(order)} title="Details" className="inline-flex h-10 px-3 items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/30 bg-[#0B0B0B] text-xs font-semibold text-[#F5D76E] shrink-0">
                        <Eye className="h-4 w-4" />
                        Details
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block luxury-card rounded-2xl overflow-hidden no-print">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0B0B0B]/70 border-b border-[#D4AF37]/20 text-xs uppercase tracking-wider text-[#BDBDBD]">
                  <tr>
                    <th className="py-3.5 px-4">Order ID</th>
                    <th className="py-3.5 px-4">Customer</th>
                    <th className="py-3.5 px-4">Pickup Schedule</th>
                    <th className="py-3.5 px-4">Amount &amp; Payment</th>
                    <th className="py-3.5 px-4">Status &amp; WA</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredOrders.map((order) => {
                    const latestNotif = order.notifications?.[0];
                    return (
                      <tr key={order.id} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-[#F5D76E] block">{order.order_number}</span>
                          <span className="text-[11px] text-[#BDBDBD]">
                            {order.items?.length || 0} item(s) • {(order.preferred_language || 'en').toUpperCase()}
                          </span>
                          {order.cancellation_requested && order.order_status !== 'cancelled' && (
                            <span className="block text-[10px] font-bold text-amber-300">Cancel Requested</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-white block">{order.customer_name}</span>
                          <span className="text-xs text-[#BDBDBD]">+91 {order.customer_mobile}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span className="font-semibold text-white block">{formatDateShort(order.pickup_date)}</span>
                          <span className="text-[#BDBDBD]">{order.pickup_slot_label}</span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-white block">{formatCurrency(order.total_amount)}</span>
                          <span className={`text-[11px] font-semibold ${order.payment_status === 'paid_at_store' ? 'text-emerald-400' : order.payment_status === 'refunded' ? 'text-amber-300' : 'text-[#BDBDBD]'}`}>
                            {PAYMENT_STATUS_LABELS[order.payment_status]}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[order.order_status]}`}>
                            {ORDER_STATUS_LABELS[order.order_status]}
                          </span>
                          {latestNotif && (
                            <span className={`block text-[10px] font-semibold ${latestNotif.status === 'sent' ? 'text-emerald-400' : 'text-red-300'}`}>
                              WA: {latestNotif.status.toUpperCase()}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {order.order_status === 'new_order' && (
                              <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'accepted' })} className="rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-[11px] font-bold text-[#0B0B0B]">Accept</button>
                            )}
                            {order.order_status === 'accepted' && (
                              <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'preparing' })} className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-[#0B0B0B]">Prepare</button>
                            )}
                            {order.order_status === 'preparing' && (
                              <button type="button" disabled={updatingId === order.id} onClick={() => void handleOrderUpdate(order, { order_status: 'ready_for_pickup' })} className="rounded-lg bg-[#D4AF37] px-2.5 py-1.5 text-[11px] font-bold text-[#0B0B0B]">Ready</button>
                            )}
                            {order.order_status === 'ready_for_pickup' && (
                              <button
                                type="button"
                                disabled={updatingId === order.id}
                                onClick={() => void handleOrderUpdate(order, { order_status: 'collected', payment_status: 'paid_at_store' }, `Mark ${order.order_number} as Collected & Paid at Store?`)}
                                className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-[#0B0B0B]"
                              >
                                Collected
                              </button>
                            )}
                            <button type="button" onClick={() => handlePrintReceipt(order)} title="Print Receipt" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-white">
                              <Printer className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => openOrderModal(order)} title="Details" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E]">
                              <Eye className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredOrders.length === 0 && (
                    <tr><td colSpan={6} className="py-10 text-center text-[#BDBDBD]">No pickup orders match your filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Order Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto no-print" onClick={() => setSelectedOrder(null)}>
          <div className="w-full max-w-2xl rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl my-8 space-y-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-[#D4AF37]/20 pb-4">
              <div>
                <span className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">Order Details</span>
                <h3 className="text-2xl font-bold text-[#F5D76E]">{selectedOrder.order_number}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={retryingEvent === `${selectedOrder.id}-pickup_reminder`}
                  onClick={() => void handleDispatchWhatsApp(selectedOrder.id, 'pickup_reminder')}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-300"
                >
                  <Bell className="h-3.5 w-3.5" /> Pickup Reminder
                </button>
                <button type="button" onClick={() => handlePrintReceipt(selectedOrder)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#F5D76E]">
                  <Printer className="h-3.5 w-3.5" /> Receipt
                </button>
                <button type="button" onClick={() => setSelectedOrder(null)} className="text-[#BDBDBD] hover:text-white"><X className="h-5 w-5" /></button>
              </div>
            </div>

            {selectedOrder.cancellation_requested && selectedOrder.order_status !== 'cancelled' && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-200">Customer requested cancellation: <strong>{selectedOrder.cancel_request_reason}</strong></span>
                <button
                  type="button"
                  onClick={() =>
                    void handleOrderUpdate(
                      selectedOrder,
                      { order_status: 'cancelled', cancel_reason: selectedOrder.cancel_request_reason || 'Customer request approved' },
                      `Approve cancellation and restore stock for ${selectedOrder.order_number}?`
                    )
                  }
                  className="rounded-lg bg-red-500 px-3 py-1 font-bold text-white"
                >
                  Approve &amp; Cancel Order
                </button>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Customer</p>
                <p className="font-semibold text-white">{selectedOrder.customer_name}</p>
                <p className="text-[#BDBDBD]">+91 {selectedOrder.customer_mobile}</p>
                <p className="text-xs text-[#BDBDBD]">
                  Language: {(selectedOrder.preferred_language || 'en').toUpperCase()} • WA Consent: {selectedOrder.whatsapp_consent !== false ? 'Yes' : 'No'}
                </p>
                {selectedOrder.order_notes && <p className="text-xs text-amber-200 pt-1">Customer Note: {selectedOrder.order_notes}</p>}
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Pickup Schedule</p>
                <p className="flex items-center gap-1.5 font-semibold text-white"><Calendar className="h-4 w-4 text-[#D4AF37]" />{formatDateShort(selectedOrder.pickup_date)}</p>
                <p className="text-xs text-[#F5D76E]">{selectedOrder.pickup_slot_label}</p>
                {selectedOrder.promo_code && <p className="text-xs text-emerald-400">Promo: {selectedOrder.promo_code} (-₹{selectedOrder.promo_discount})</p>}
                {(selectedOrder.loyalty_discount || 0) > 0 && <p className="text-xs text-emerald-400">Loyalty Discount: -₹{selectedOrder.loyalty_discount} ({selectedOrder.loyalty_points_used} pts)</p>}
              </div>
            </div>

            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-3">Ordered Items</p>
              <div className="divide-y divide-white/10">
                {(selectedOrder.items || []).map((item) => (
                  <div key={item.id} className="py-2 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-white">{item.product_name} — <span className="text-[#F5D76E] font-bold">{item.variant_name || item.unit_label}</span> × {item.quantity}</p>
                      <p className="text-xs text-[#BDBDBD]">{item.product_brand} • MRP {formatCurrency(item.unit_mrp)} • Offer {formatCurrency(item.unit_price)}</p>
                    </div>
                    <span className="font-semibold text-[#F5D76E]">{formatCurrency(item.line_total)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-[#D4AF37]/20 flex justify-between font-bold">
                <span className="text-white">Total Payable at Store</span>
                <span className="text-lg text-[#F5D76E]">{formatCurrency(selectedOrder.total_amount)}</span>
              </div>
            </div>

            {/* Admin Notes, Cancel Reason & Refund Request Record (Manual Note Only — Does Not Auto-Refund Gateway) */}
            <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-3 text-xs">
              <div>
                <p className="font-bold uppercase tracking-wider text-[#D4AF37]">Admin Notes, Cancellation Reason &amp; Refund Request Log</p>
                <p className="mt-0.5 text-[11px] text-[#BDBDBD]">
                  Records internal refund request notes only. Gateway refunds for online PayU/Cashfree orders are processed separately in the merchant portal.
                </p>
              </div>
              <textarea rows={2} value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} placeholder="Internal staff packing / billing notes..." className="w-full rounded-xl bg-[#151515] border border-white/15 px-3 py-2 text-white" />
              <div className="grid sm:grid-cols-3 gap-2">
                <input type="text" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason" className="rounded-xl bg-[#151515] border border-white/15 px-3 py-2 text-white" />
                <input type="number" min="0" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} placeholder="Requested refund ₹" className="rounded-xl bg-[#151515] border border-white/15 px-3 py-2 text-white" />
                <input type="text" value={refundNotes} onChange={(e) => setRefundNotes(e.target.value)} placeholder="Refund request reference / note" className="rounded-xl bg-[#151515] border border-white/15 px-3 py-2 text-white" />
              </div>
              <button
                type="button"
                disabled={updatingId === selectedOrder.id}
                onClick={() =>
                  void handleOrderUpdate(selectedOrder, {
                    admin_notes: adminNotes,
                    cancel_reason: cancelReason,
                    refund_amount: Number(refundAmount || 0),
                    refund_notes: refundNotes,
                  })
                }
                className="rounded-xl border border-[#D4AF37]/40 px-4 py-1.5 font-semibold text-[#F5D76E]"
              >
                Save Notes &amp; Refund Record
              </button>
            </div>

            {/* Status History */}
            {selectedOrder.status_history && selectedOrder.status_history.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-1.5 text-xs">
                <p className="font-bold uppercase tracking-wider text-[#D4AF37]">Status Change History</p>
                {selectedOrder.status_history.map((h) => (
                  <div key={h.id} className="flex justify-between text-[#BDBDBD]">
                    <span><strong className="text-white">{h.to_status}</strong> ({h.changed_by}) — {h.note}</span>
                    <span>{h.created_at}</span>
                  </div>
                ))}
              </div>
            )}

            {/* WhatsApp Audit & Retry */}
            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                  <MessageCircle className="h-4 w-4" /> WhatsApp Notification History
                </p>
                <button
                  type="button"
                  onClick={() => void handleDispatchWhatsApp(selectedOrder.id, selectedOrder.order_status === 'new_order' ? 'order_created' : (selectedOrder.order_status as NotificationEvent))}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5D76E] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Send / Retry Latest
                </button>
              </div>
              {(selectedOrder.notifications || []).map((n) => (
                <div key={n.id} className="rounded-lg bg-[#151515] border border-white/10 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white uppercase">{n.event_type} ({n.language.toUpperCase()})</span>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${n.status === 'sent' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                        {n.status} (tries: {n.attempts})
                      </span>
                      {n.status === 'failed' && (
                        <button type="button" onClick={() => void handleDispatchWhatsApp(selectedOrder.id, n.event_type)} className="rounded-md bg-[#D4AF37] px-2 py-0.5 text-[10px] font-bold text-[#0B0B0B]">
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                  {n.error_message && <p className="text-red-300">{n.error_message}</p>}
                  <pre className="whitespace-pre-wrap text-[11px] text-[#BDBDBD] bg-[#0B0B0B] p-2 rounded">{n.message_preview}</pre>
                </div>
              ))}
            </div>

            {selectedOrderPayuPayments.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/35 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
                    <CreditCard className="h-4 w-4 text-[#D4AF37]" /> PayU Payment Details (Read-Only)
                  </p>
                  <span className="text-[11px] text-[#BDBDBD]">
                    {PAYMENT_STATUS_LABELS[selectedOrder.payment_status]}
                  </span>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {selectedOrderPayuPayments.map((pu) => (
                    <div key={pu.id} className="rounded-lg bg-[#151515] border border-white/10 p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#F5D76E]">{pu.txnid}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                          {pu.status}
                        </span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[#BDBDBD]">
                        <span>Order Number: <strong className="text-white">{pu.order_number}</strong></span>
                        <span>Amount: <strong className="text-white">{formatCurrency(pu.amount)} {pu.currency}</strong></span>
                        <span>PayU txnid: <span className="font-mono text-white">{pu.txnid}</span></span>
                        <span>PayU mihpayid: <span className="font-mono text-white">{pu.mihpayid || '—'}</span></span>
                        <span>Bank Reference: <span className="font-mono text-white">{pu.bank_ref_num || '—'}</span></span>
                        <span>Payment Mode: <span className="text-white uppercase">{pu.payment_mode || '—'}</span></span>
                        <span>Verified Via: <span className="text-white uppercase">{pu.verified_via || '—'}</span></span>
                        <span>Payment Date: <span className="text-white">{pu.paid_at ? new Date(pu.paid_at).toLocaleString() : '—'}</span></span>
                        {pu.payment_message && <span className="sm:col-span-2">Message: <span className="text-white">{pu.payment_message}</span></span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOrderCashfreePayments.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/35 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
                    <CreditCard className="h-4 w-4 text-[#D4AF37]" /> Historical Cashfree Payment Details (Read-Only)
                  </p>
                  <span className="text-[11px] text-[#BDBDBD]">
                    {PAYMENT_STATUS_LABELS[selectedOrder.payment_status]}
                  </span>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {selectedOrderCashfreePayments.map((cf) => (
                    <div key={cf.id} className="rounded-lg bg-[#151515] border border-white/10 p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#F5D76E]">{cf.merchant_order_id}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                          {cf.status}
                        </span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[#BDBDBD]">
                        <span>Order Number: <strong className="text-white">{cf.order_number}</strong></span>
                        <span>Amount: <strong className="text-white">{formatCurrency(cf.amount)} {cf.currency}</strong></span>
                        <span>Cashfree Order ID: <span className="font-mono text-white">{cf.cf_order_id || '—'}</span></span>
                        <span>Cashfree Payment ID: <span className="font-mono text-white">{cf.cf_payment_id || '—'}</span></span>
                        <span>Bank Reference: <span className="font-mono text-white">{cf.bank_reference || '—'}</span></span>
                        <span>Payment Group: <span className="text-white uppercase">{cf.payment_group || '—'}</span></span>
                        <span>Verified Via: <span className="text-white uppercase">{cf.verified_via || '—'}</span></span>
                        <span>Payment Date: <span className="text-white">{cf.paid_at ? new Date(cf.paid_at).toLocaleString() : '—'}</span></span>
                        <span>Created: <span className="text-white">{new Date(cf.created_at).toLocaleString()}</span></span>
                        {cf.payment_message && <span className="sm:col-span-2">Message: <span className="text-white">{cf.payment_message}</span></span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOrderUpiAttempts.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-white/15 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#BDBDBD]">
                    <Clock className="h-4 w-4 text-[#D4AF37]" /> Historical UPI QR Attempts (Read-Only)
                  </p>
                  <span className="text-[11px] text-[#BDBDBD]">
                    {PAYMENT_STATUS_LABELS[selectedOrder.payment_status]}
                  </span>
                </div>

                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {selectedOrderUpiAttempts.map((att) => (
                    <div key={att.id} className="rounded-lg bg-[#151515] border border-white/10 p-2.5 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[#F5D76E]">{att.receiving_upi_id}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                          {att.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#BDBDBD]">
                        <span>Amount: {formatCurrency(att.amount)}</span>
                        <span>UTR: {att.utr_reference || 'Not submitted'}</span>
                        <span>Created: {new Date(att.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">Order Status</label>
                <select
                  value={selectedOrder.order_status}
                  disabled={updatingId === selectedOrder.id}
                  onChange={(e) => {
                    const next = e.target.value as OrderStatus;
                    const confirmText = next === 'cancelled' ? `Cancel ${selectedOrder.order_number}? Stock & slot will restore.` : undefined;
                    void handleOrderUpdate(selectedOrder, { order_status: next, cancel_reason: cancelReason || undefined }, confirmText);
                  }}
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                >
                  {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">Payment Status</label>
                <select
                  value={selectedOrder.payment_status}
                  disabled={
                    updatingId === selectedOrder.id ||
                    selectedOrder.payment_method === 'payu_online' ||
                    selectedOrder.payment_method === 'cashfree_upi' ||
                    selectedOrder.payment_status === 'paid_payu' ||
                    selectedOrder.payment_status === 'paid_cashfree' ||
                    selectedOrder.payment_status === 'paid_upi'
                  }
                  onChange={(e) => void handleOrderUpdate(selectedOrder, { payment_status: e.target.value as PaymentStatus })}
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white disabled:opacity-60"
                >
                  {(Object.entries(PAYMENT_STATUS_LABELS) as [PaymentStatus, string][]).map(([k, label]) => (
                    <option
                      key={k}
                      value={k}
                      disabled={k === 'paid_payu' || k === 'paid_cashfree' || k === 'paid_upi'}
                    >
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-3 pt-3 border-t border-white/10">
              {selectedOrder.payment_method !== 'payu_online' &&
                selectedOrder.payment_method !== 'cashfree_upi' &&
                selectedOrder.payment_status !== 'paid_at_store' &&
                selectedOrder.payment_status !== 'paid_payu' &&
                selectedOrder.payment_status !== 'paid_cashfree' &&
                selectedOrder.payment_status !== 'paid_upi' && (
                  <button type="button" onClick={() => void handleOrderUpdate(selectedOrder, { payment_status: 'paid_at_store' })} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#0B0B0B]">
                    <Wallet className="h-4 w-4" /> Mark Paid at Store
                  </button>
                )}
              <button type="button" onClick={() => setSelectedOrder(null)} className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold text-[#0B0B0B]">
                <Check className="h-4 w-4" /> Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt */}
      {printOrder && (
        <div id="printable-receipt" className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setPrintOrder(null)}>
          <div className="w-full max-w-md bg-white text-black rounded-2xl p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-center border-b border-gray-300 pb-3">
              <h2 className="text-xl font-bold tracking-wider">{settings.store_name}</h2>
              <p className="text-xs text-gray-600">{settings.address}</p>
              <p className="text-xs text-gray-600">Tel: {settings.phone}</p>
              <p className="mt-2 text-xs font-bold uppercase tracking-widest border border-black inline-block px-3 py-0.5">Store Pickup Receipt</p>
            </div>
            <div className="text-xs space-y-1 border-b border-gray-300 pb-3">
              <p><strong>Order ID:</strong> {printOrder.order_number}</p>
              <p><strong>Customer:</strong> {printOrder.customer_name} (+91 {printOrder.customer_mobile})</p>
              <p><strong>Pickup:</strong> {formatDateShort(printOrder.pickup_date)} ({printOrder.pickup_slot_label})</p>
              <p><strong>Status:</strong> {ORDER_STATUS_LABELS[printOrder.order_status]} • {PAYMENT_STATUS_LABELS[printOrder.payment_status]}</p>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-1.5">Item &amp; Variant</th><th className="py-1.5 text-center">Qty</th><th className="py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {(printOrder.items || []).map((item) => (
                  <tr key={item.id}>
                    <td className="py-1.5 pr-2"><span className="font-semibold block">{item.product_name}</span><span className="text-[11px] text-gray-600">{item.variant_name || item.unit_label}</span></td>
                    <td className="py-1.5 text-center">{item.quantity}</td>
                    <td className="py-1.5 text-right font-semibold">₹{item.line_total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-black pt-3 flex justify-between text-base font-bold">
              <span>TOTAL PAYABLE</span>
              <span>{formatCurrency(printOrder.total_amount)}</span>
            </div>
            <div className="flex gap-2 pt-2 no-print">
              <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-black text-white py-2.5 text-xs font-bold uppercase">Print Now</button>
              <button type="button" onClick={() => setPrintOrder(null)} className="rounded-xl border border-gray-400 px-4 py-2.5 text-xs">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
