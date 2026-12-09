import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  PackageSearch,
  Printer,
  RotateCcw,
  Wallet,
  XCircle,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { requestOrderCancellation, trackGuestOrder } from '../lib/dataService';
import {
  cleanMobileDigits,
  formatCurrency,
  formatDateShort,
  formatWeightLabel,
  getLocalizedProductName,
  isValidIndianMobile,
  ORDER_STATUS_FLOW,
} from '../lib/utils';
import type { CustomerOrder } from '../types';

export function TrackOrderPage() {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, products } = useStorefront();
  const { addToCart } = useCart();
  const { showToast } = useToast();

  const [orderNumber, setOrderNumber] = useState(searchParams.get('order') || '');
  const [mobile, setMobile] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!orderNumber.trim()) {
      setError(t('tracking.errOrderId'));
      return;
    }
    if (!isValidIndianMobile(mobile)) {
      setError(t('tracking.errMobile'));
      return;
    }
    setLoading(true);
    try {
      const result = await trackGuestOrder(orderNumber.trim(), cleanMobileDigits(mobile));
      setOrder(result);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : t('toasts.checkoutError'));
    } finally {
      setLoading(false);
    }
  };

  const handleReorder = () => {
    if (!order?.items?.length) return;
    let addedCount = 0;
    for (const item of order.items) {
      const product = products.find((p) => p.id === item.product_id && p.is_published);
      if (!product) continue;
      if (item.variant_id) {
        const variant = (product.variants || []).find(
          (v) => v.id === item.variant_id && v.is_active && v.stock_quantity > 0
        );
        if (variant) {
          addToCart(product, item.quantity, variant, true);
          addedCount++;
        }
      } else if (product.stock_quantity > 0) {
        addToCart(product, item.quantity, null, true);
        addedCount++;
      }
    }
    if (addedCount > 0) {
      showToast(t('tracking.reorderSuccess'), 'success');
      navigate('/cart');
    } else {
      showToast(t('toasts.outOfStock'), 'info');
    }
  };

  const handleCancelRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || cancelReason.trim().length < 3) return;
    setCancelling(true);
    try {
      const updated = await requestOrderCancellation({
        order_number: order.order_number,
        customer_mobile: cleanMobileDigits(mobile),
        reason: cancelReason.trim(),
      });
      setOrder(updated);
      setCancelOpen(false);
      setCancelReason('');
      showToast(t('tracking.cancelSuccess'), 'success');
    } catch (err) {
      showToast('Failed', 'error', err instanceof Error ? err.message : 'Unable to request cancellation');
    } finally {
      setCancelling(false);
    }
  };

  const currentStepIdx = order ? ORDER_STATUS_FLOW.indexOf(order.order_status) : -1;

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="text-center mb-8 no-print">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">{t('tracking.subtitle')}</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">{t('tracking.title')}</h1>
          <p className="mt-2 text-sm text-[#BDBDBD]">{t('tracking.desc')}</p>
        </div>

        <form onSubmit={handleTrack} className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4 no-print">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="track-order-id" className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                {t('tracking.orderIdLabel')}
              </label>
              <input
                id="track-order-id"
                type="text"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                placeholder="PTL-20261127-XXXXX"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-4 py-3 text-sm text-white uppercase"
              />
            </div>
            <div>
              <label htmlFor="track-mobile" className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                {t('tracking.mobileLabel')}
              </label>
              <input
                id="track-mobile"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={mobile}
                onChange={(e) => setMobile(cleanMobileDigits(e.target.value))}
                placeholder="9876543210"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-4 py-3 text-sm text-white"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/40 p-3.5 flex items-center gap-2 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-60">
            <PackageSearch className="h-4 w-4" />
            {loading ? t('tracking.checking') : t('tracking.trackBtn')}
          </button>
        </form>

        {order && (
          <div className="mt-8 luxury-card rounded-2xl p-6 space-y-6 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#BDBDBD]">{t('confirmation.orderId')}</p>
                <h2 className="text-2xl font-bold text-[#F5D76E]">{order.order_number}</h2>
                <p className="text-xs text-[#BDBDBD] mt-1">{t('tracking.customer', { name: order.customer_name })}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3.5 py-1 text-xs font-bold text-[#F5D76E]">
                  {t(`tracking.statuses.${order.order_status}`)}
                </span>
                <span className="rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-white">
                  {t(`tracking.paymentStatuses.${order.payment_status}`)}
                </span>
              </div>
            </div>

            {order.cancellation_requested && order.order_status !== 'cancelled' && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-4 text-xs text-amber-200">
                {t('tracking.cancelRequestedBanner', { reason: order.cancel_request_reason || '-' })}
              </div>
            )}

            {order.order_status === 'cancelled' ? (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 flex items-center gap-3 text-sm text-red-300">
                <XCircle className="h-5 w-5 shrink-0" />
                <span>{t('tracking.cancelledBanner')}</span>
              </div>
            ) : (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-3">{t('tracking.pickupProgress')}</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {ORDER_STATUS_FLOW.map((step, idx) => {
                    const completed = idx <= currentStepIdx;
                    return (
                      <div key={step} className={`rounded-xl p-3 border text-center ${completed ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F5D76E]' : 'bg-[#0B0B0B] border-white/10 text-[#BDBDBD]/50'}`}>
                        <CheckCircle2 className={`h-4 w-4 mx-auto mb-1 ${completed ? 'text-[#F5D76E]' : 'text-white/20'}`} />
                        <span className="block text-[11px] font-semibold leading-tight">{t(`tracking.statuses.${step}`)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-4 space-y-1.5 text-sm">
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('tracking.pickupSchedule')}</p>
                <p className="flex items-center gap-2 text-white"><Calendar className="h-4 w-4 text-[#D4AF37]" />{formatDateShort(order.pickup_date, i18n.language)}</p>
                <p className="flex items-center gap-2 text-[#F5D76E]"><Clock className="h-4 w-4 text-[#D4AF37]" />{order.pickup_slot_label}</p>
              </div>
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-4 space-y-1.5 text-sm">
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('tracking.paymentCounter')}</p>
                {(() => {
                  const amount = formatCurrency(order.total_amount);
                  let label: string;
                  let toneClass = 'text-white';
                  if (order.payment_status === 'paid_payu') {
                    label = t('tracking.paymentSummary.paidPayu', { amount });
                    toneClass = 'text-emerald-300';
                  } else if (order.payment_status === 'paid_cashfree') {
                    label = t('tracking.paymentSummary.paidCashfree', { amount });
                    toneClass = 'text-emerald-300';
                  } else if (order.payment_status === 'paid_upi') {
                    label = t('tracking.paymentSummary.paidUpi', { amount });
                    toneClass = 'text-emerald-300';
                  } else if (order.payment_status === 'paid_at_store') {
                    label = t('tracking.paymentSummary.paidAtStore', { amount });
                    toneClass = 'text-emerald-300';
                  } else if (order.payment_status === 'refunded') {
                    label = t('tracking.paymentSummary.refunded', { amount });
                    toneClass = 'text-amber-300';
                  } else if (order.payment_method === 'payu_online') {
                    const puStatus = order.latest_payu_status;
                    if (puStatus === 'FAILED' || puStatus === 'CANCELLED' || puStatus === 'EXPIRED' || order.order_status === 'cancelled') {
                      label = t('tracking.paymentSummary.payuFailed', { amount });
                      toneClass = 'text-red-300';
                    } else {
                      label = t('tracking.paymentSummary.payuPending', { amount });
                      toneClass = 'text-amber-300';
                    }
                  } else if (order.payment_method === 'cashfree_upi') {
                    const cfStatus = order.latest_cashfree_status;
                    if (cfStatus === 'FAILED' || cfStatus === 'CANCELLED' || cfStatus === 'EXPIRED') {
                      label = t('tracking.paymentSummary.cashfreeFailed', { amount });
                      toneClass = 'text-red-300';
                    } else {
                      label = t('tracking.paymentSummary.cashfreePending', { amount });
                      toneClass = 'text-amber-300';
                    }
                  } else {
                    label = t('tracking.payAtStore', { amount });
                  }
                  const canRetryPayu =
                    order.payment_method === 'payu_online' &&
                    order.payment_status === 'pending_payment' &&
                    order.order_status !== 'cancelled' &&
                    !order.stock_released;
                  return (
                    <>
                      <p className={`flex items-center gap-2 font-medium ${toneClass}`}>
                        <Wallet className="h-4 w-4 text-[#D4AF37]" />
                        {label}
                      </p>
                      {(order.latest_payu_mihpayid || order.latest_payu_txnid) && (
                        <p className="text-xs text-[#BDBDBD] font-mono">
                          {t('payu.paymentIdLabel', 'PayU Payment ID')}: {order.latest_payu_mihpayid || order.latest_payu_txnid}
                          {order.latest_payu_mode ? ` (${order.latest_payu_mode.toUpperCase()})` : ''}
                        </p>
                      )}
                      {order.latest_cashfree_payment_id && (
                        <p className="text-xs text-[#BDBDBD] font-mono">
                          {t('cashfree.paymentIdLabel', 'Transaction ID')}: {order.latest_cashfree_payment_id}
                          {order.latest_cashfree_payment_group ? ` (${order.latest_cashfree_payment_group.toUpperCase()})` : ''}
                        </p>
                      )}
                      {canRetryPayu && (
                        <Link
                          to={`/pay/payu/return?order_number=${encodeURIComponent(order.order_number)}`}
                          className="inline-block text-xs font-bold text-[#F5D76E] hover:underline"
                        >
                          {t('payu.retryBtn')} →
                        </Link>
                      )}
                      {order.payment_method === 'cashfree_upi' && order.payment_status === 'pending_payment' && order.order_status !== 'cancelled' && (
                        <Link
                          to={`/pay/cashfree/return?order_number=${encodeURIComponent(order.order_number)}`}
                          className="inline-block text-xs font-bold text-[#BDBDBD] hover:text-[#F5D76E] hover:underline"
                        >
                          {t('cashfree.viewStatusLink')} →
                        </Link>
                      )}
                    </>
                  );
                })()}
                <p className="flex items-start gap-2 text-xs text-[#BDBDBD]"><MapPin className="h-3.5 w-3.5 text-[#D4AF37] shrink-0 mt-0.5" />{settings.address}</p>
              </div>
            </div>

            {order.status_history && order.status_history.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('tracking.statusHistoryTitle')}</p>
                {order.status_history.map((h) => (
                  <div key={h.id} className="text-xs flex items-center justify-between gap-2 text-[#BDBDBD]">
                    <span><strong className="text-white">{t(`tracking.statuses.${h.to_status}`, { defaultValue: h.to_status })}</strong> — {h.note}</span>
                    <span className="shrink-0">{h.created_at}</span>
                  </div>
                ))}
              </div>
            )}

            {order.items && order.items.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('tracking.orderedSnapshot')}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleReorder} className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0B0B]">
                      <RotateCcw className="h-3.5 w-3.5" />
                      {t('tracking.reorderBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowReceipt(true);
                        window.setTimeout(() => window.print(), 150);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#F5D76E]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {t('tracking.printReceiptBtn')}
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-white/10">
                  {order.items.map((item) => {
                    const matched = products.find((p) => p.id === item.product_id);
                    const displayName = matched ? getLocalizedProductName(matched, i18n.language) : item.product_name;
                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between text-sm">
                        <div>
                          <p className="font-medium text-white">
                            {displayName} <span className="text-[#F5D76E] font-semibold">— {formatWeightLabel(item.variant_name || item.unit_label, i18n.language)}</span>
                          </p>
                          <p className="text-xs text-[#BDBDBD]">{item.product_brand} • {t('confirmation.qty', { count: item.quantity })} @ {formatCurrency(item.unit_price)}</p>
                        </div>
                        <span className="font-semibold text-[#F5D76E]">{formatCurrency(item.line_total)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {!['collected', 'cancelled'].includes(order.order_status) && !order.cancellation_requested && (
                <button
                  type="button"
                  onClick={() => setCancelOpen((p) => !p)}
                  className="text-xs font-semibold text-red-300 underline"
                >
                  {t('tracking.requestCancelBtn')}
                </button>
              )}
              <Link to="/rewards" className="ml-auto text-xs font-bold text-[#F5D76E] hover:underline">
                {t('tracking.viewAllHistory')} →
              </Link>
            </div>

            {cancelOpen && (
              <form onSubmit={handleCancelRequest} className="rounded-xl bg-[#0B0B0B] border border-red-500/35 p-4 space-y-3">
                <label className="block text-xs font-semibold text-red-300">{t('tracking.cancelReasonLabel')}</label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={t('common.cancelPlaceholder')}
                  className="w-full rounded-xl bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white"
                />
                <button type="submit" disabled={cancelling} className="rounded-xl bg-red-500 px-4 py-2 text-xs font-bold text-white">
                  {t('tracking.cancelReasonSubmit')}
                </button>
              </form>
            )}
          </div>
        )}

        {showReceipt && order && (
          <div id="printable-receipt" className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4" onClick={() => setShowReceipt(false)}>
            <div className="w-full max-w-md bg-white text-black rounded-2xl p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="text-center border-b border-gray-300 pb-2">
                <h2 className="text-lg font-bold">{settings.store_name}</h2>
                <p className="text-xs text-gray-600">{settings.address}</p>
                <p className="text-xs font-bold mt-1">{t('common.storePickupReceipt')}</p>
              </div>
              <div className="text-xs space-y-1 border-b border-gray-300 pb-2">
                <p><strong>{t('common.orderLabel')}</strong> {order.order_number}</p>
                <p><strong>{t('common.customerLabel')}</strong> {order.customer_name}</p>
                <p><strong>{t('common.pickupLabel')}</strong> {formatDateShort(order.pickup_date, i18n.language)} ({order.pickup_slot_label})</p>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {(order.items || []).map((i) => (
                    <tr key={i.id}>
                      <td className="py-1">{i.product_name} ({i.variant_name || i.unit_label}) × {i.quantity}</td>
                      <td className="py-1 text-right">₹{i.line_total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-black pt-2 flex justify-between font-bold">
                <span>{t('common.totalPayableAtStore')}</span>
                <span>{formatCurrency(order.total_amount)}</span>
              </div>
              <div className="flex gap-2 pt-2 no-print">
                <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-black text-white py-2 text-xs font-bold">{t('common.print')}</button>
                <button type="button" onClick={() => setShowReceipt(false)} className="rounded-xl border border-gray-400 px-4 py-2 text-xs">{t('common.close')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
