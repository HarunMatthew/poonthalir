import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Cake,
  History,
  MessageSquare,
  Printer,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import {
  fetchCustomerHub,
  getCustomerToken,
  submitCustomerFeedback,
  updateCustomerBirthday,
} from '../lib/dataService';
import {
  buildWhatsAppShareUrl,
  cleanMobileDigits,
  formatCurrency,
  formatDateShort,
  getLocalizedProductName,
  isValidIndianMobile,
} from '../lib/utils';
import type { CustomerHubPayload, CustomerOrder } from '../types';

export function RewardsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { products, settings } = useStorefront();
  const { addToCart } = useCart();
  const { showToast } = useToast();

  const [orderNumber, setOrderNumber] = useState('');
  const [mobile, setMobile] = useState('');
  const [hub, setHub] = useState<CustomerHubPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'orders' | 'frequent' | 'points' | 'feedback'>('orders');
  const [birthdayInput, setBirthdayInput] = useState('');
  const [printOrder, setPrintOrder] = useState<CustomerOrder | null>(null);

  // Feedback state
  const [fbType, setFbType] = useState<'feedback' | 'complaint' | 'suggestion'>('feedback');
  const [fbMessage, setFbMessage] = useState('');
  const [fbOrderNum, setFbOrderNum] = useState('');
  const [fbSending, setFbSending] = useState(false);

  useEffect(() => {
    if (getCustomerToken()) {
      setLoading(true);
      fetchCustomerHub()
        .then((res) => {
          setHub(res);
          if (res.loyalty?.birthday_mmdd) setBirthdayInput(res.loyalty.birthday_mmdd);
        })
        .catch(() => {
          // Require manual verify if expired
        })
        .finally(() => setLoading(false));
    }
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!orderNumber.trim() || !isValidIndianMobile(mobile)) {
      setError(t('tracking.errMobile'));
      return;
    }
    setLoading(true);
    try {
      const res = await fetchCustomerHub({
        order_number: orderNumber.trim(),
        customer_mobile: cleanMobileDigits(mobile),
      });
      setHub(res);
      if (res.loyalty?.birthday_mmdd) setBirthdayInput(res.loyalty.birthday_mmdd);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify order');
    } finally {
      setLoading(false);
    }
  };

  const handleReorder = (order: CustomerOrder) => {
    if (!order.items?.length) return;
    let added = 0;
    for (const item of order.items) {
      const prod = products.find((p) => p.id === item.product_id && p.is_published);
      if (!prod) continue;
      if (item.variant_id) {
        const v = (prod.variants || []).find((x) => x.id === item.variant_id && x.is_active && x.stock_quantity > 0);
        if (v) {
          addToCart(prod, item.quantity, v, true);
          added++;
        }
      } else if (prod.stock_quantity > 0) {
        addToCart(prod, item.quantity, null, true);
        added++;
      }
    }
    if (added > 0) {
      showToast(t('tracking.reorderSuccess'), 'success');
      navigate('/cart');
    } else {
      showToast(t('toasts.outOfStock'), 'info');
    }
  };

  const handleSaveBirthday = async () => {
    if (!/^\d{2}-\d{2}$/.test(birthdayInput)) {
      showToast('Format MM-DD required', 'error');
      return;
    }
    try {
      const updated = await updateCustomerBirthday(birthdayInput);
      setHub((prev) => (prev ? { ...prev, loyalty: updated } : prev));
      showToast('Birthday saved!', 'success');
    } catch (err) {
      showToast('Error', 'error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hub || fbMessage.trim().length < 5) return;
    setFbSending(true);
    try {
      await submitCustomerFeedback({
        customer_name: hub.customer_name,
        customer_mobile: hub.loyalty?.customer_mobile || cleanMobileDigits(mobile) || '9876543210',
        order_number: fbOrderNum.trim() || undefined,
        feedback_type: fbType,
        message: fbMessage.trim(),
      });
      setFbMessage('');
      showToast(t('rewards.feedbackSuccess'), 'success');
      const refreshed = await fetchCustomerHub();
      setHub(refreshed);
    } catch (err) {
      showToast('Failed', 'error', err instanceof Error ? err.message : 'Error submitting feedback');
    } finally {
      setFbSending(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('rewards.subtitle')}
          </p>
          <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('rewards.title')}
          </h1>
          <p className="mt-1.5 text-sm text-[#BDBDBD]">{t('rewards.verifyDesc')}</p>
        </div>

        {!hub ? (
          <form onSubmit={handleVerify} className="luxury-card rounded-2xl p-6 space-y-4 max-w-2xl no-print">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                  {t('tracking.orderIdLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                  placeholder="PTL-20261127-XXXXX"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-4 py-3 text-sm text-white uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                  {t('tracking.mobileLabel')}
                </label>
                <input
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
            {error && <p className="text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? t('tracking.checking') : t('rewards.verifyBtn')}
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            {/* Loyalty Overview Cards */}
            <div className="grid sm:grid-cols-3 gap-4 no-print">
              <div className="luxury-card rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-[#BDBDBD]">
                    {t('rewards.pointsBalance')}
                  </span>
                  <Award className="h-5 w-5 text-[#D4AF37]" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#F5D76E]">
                  {hub.loyalty?.points_balance ?? 0}
                </p>
                <p className="text-xs text-[#BDBDBD] mt-1">
                  {t('rewards.lifetimePoints', { pts: hub.loyalty?.lifetime_points ?? 0 })}
                </p>
              </div>

              <div className="luxury-card rounded-2xl p-5">
                <p className="text-xs uppercase tracking-wider text-[#BDBDBD]">{t('rewards.tierLabel')}</p>
                <p className="mt-2 font-display text-3xl font-bold uppercase text-white">
                  {hub.loyalty?.tier || 'BRONZE'}
                </p>
                <p className="text-xs text-[#D4AF37] mt-1">
                  {hub.customer_name} ({hub.customer_mobile_masked})
                </p>
              </div>

              <div className="luxury-card rounded-2xl p-5 space-y-2">
                <p className="text-xs uppercase tracking-wider text-[#BDBDBD]">{t('rewards.referralTitle')}</p>
                <p className="font-mono text-lg font-bold text-[#F5D76E]">
                  {hub.loyalty?.referral_code || 'PTL-MEMBER'}
                </p>
                {hub.loyalty?.referral_code && (
                  <a
                    href={buildWhatsAppShareUrl(
                      `Shop at ${settings.store_name}! Use my referral code ${hub.loyalty.referral_code} on your first Store Pickup order for bonus loyalty points: ${window.location.origin}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {t('rewards.shareReferral')}
                  </a>
                )}
              </div>
            </div>

            {hub.loyalty && (
              <div className="luxury-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
                <div className="flex items-center gap-2 text-xs text-[#BDBDBD]">
                  <Cake className="h-4 w-4 text-[#D4AF37]" />
                  <span>{t('rewards.birthdayTitle')}:</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={birthdayInput}
                    onChange={(e) => setBirthdayInput(e.target.value)}
                    placeholder="MM-DD (e.g. 08-15)"
                    maxLength={5}
                    className="w-36 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveBirthday()}
                    className="rounded-xl bg-[#D4AF37] px-4 py-1.5 text-xs font-bold text-[#0B0B0B]"
                  >
                    {t('rewards.saveBirthday')}
                  </button>
                </div>
              </div>
            )}

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 no-print">
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border ${
                  tab === 'orders' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'
                }`}
              >
                {t('rewards.historyTab', { count: hub.orders.length })}
              </button>
              <button
                type="button"
                onClick={() => setTab('frequent')}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border ${
                  tab === 'frequent' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'
                }`}
              >
                {t('rewards.buyAgainTab', { count: hub.frequently_purchased.length })}
              </button>
              <button
                type="button"
                onClick={() => setTab('points')}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border ${
                  tab === 'points' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'
                }`}
              >
                {t('rewards.pointsTab', { count: hub.loyalty_transactions.length })}
              </button>
              <button
                type="button"
                onClick={() => setTab('feedback')}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border ${
                  tab === 'feedback' ? 'bg-[#D4AF37] text-[#0B0B0B] border-[#F5D76E]' : 'bg-[#151515] text-[#BDBDBD] border-[#D4AF37]/25'
                }`}
              >
                {t('rewards.feedbackTab')}
              </button>
            </div>

            {tab === 'orders' && (
              <div className="space-y-4 no-print">
                {hub.orders.map((order) => (
                  <div key={order.id} className="luxury-card rounded-2xl p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div>
                        <span className="font-bold text-[#F5D76E]">{order.order_number}</span>
                        <span className="ml-2 text-xs text-[#BDBDBD]">
                          {formatDateShort(order.pickup_date)} • {order.pickup_slot_label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-0.5 text-[11px] font-bold text-[#F5D76E]">
                          {t(`tracking.statuses.${order.order_status}`)}
                        </span>
                        <span className="text-sm font-bold text-white">
                          {formatCurrency(order.total_amount)}
                        </span>
                      </div>
                    </div>
                    <div className="text-xs text-[#BDBDBD]">
                      {(order.items || [])
                        .map((i) => `${i.product_name} (${i.variant_name || i.unit_label}) × ${i.quantity}`)
                        .join(' • ')}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#BDBDBD]">
                      <span>
                        {t(`tracking.paymentStatuses.${order.payment_status}`)}
                        {order.latest_payu_mode
                          ? ` (${order.latest_payu_mode.toUpperCase()})`
                          : order.latest_cashfree_payment_group
                            ? ` (${order.latest_cashfree_payment_group.toUpperCase()})`
                            : ''}
                      </span>
                      {(order.latest_payu_mihpayid || order.latest_payu_txnid) && (
                        <span className="font-mono text-[#E5E5E5]">
                          {t('payu.paymentIdLabel', 'PayU ID')}: {order.latest_payu_mihpayid || order.latest_payu_txnid}
                        </span>
                      )}
                      {order.latest_cashfree_payment_id && (
                        <span className="font-mono text-[#E5E5E5]">
                          {t('cashfree.paymentIdLabel', 'Txn ID')}: {order.latest_cashfree_payment_id}
                        </span>
                      )}
                      {order.payment_method === 'payu_online' &&
                        order.payment_status === 'pending_payment' &&
                        order.order_status !== 'cancelled' &&
                        !order.stock_released && (
                          <Link
                            to={`/pay/payu/return?order_number=${encodeURIComponent(order.order_number)}`}
                            className="font-bold text-[#F5D76E] hover:underline"
                          >
                            {t('payu.retryBtn')} →
                          </Link>
                        )}
                      {order.payment_method === 'cashfree_upi' &&
                        order.payment_status === 'pending_payment' &&
                        order.order_status !== 'cancelled' && (
                          <Link
                            to={`/pay/cashfree/return?order_number=${encodeURIComponent(order.order_number)}`}
                            className="font-bold text-[#BDBDBD] hover:text-[#F5D76E] hover:underline"
                          >
                            {t('cashfree.viewStatusLink')} →
                          </Link>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0B0B]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t('tracking.reorderBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintOrder(order);
                          window.setTimeout(() => window.print(), 150);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/35 px-3.5 py-2 text-xs font-semibold text-[#F5D76E]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {t('tracking.printReceiptBtn')}
                      </button>
                      <Link
                        to={`/track-order?order=${encodeURIComponent(order.order_number)}`}
                        className="inline-flex items-center rounded-xl border border-white/15 px-3.5 py-2 text-xs text-white"
                      >
                        {t('nav.trackOrder')}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'frequent' && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 no-print">
                {hub.frequently_purchased.map((fp, i) => {
                  const prod = products.find((p) => p.id === fp.product_id);
                  if (!prod) return null;
                  const variant = fp.variant_id
                    ? (prod.variants || []).find((v) => v.id === fp.variant_id) || null
                    : null;
                  return (
                    <div key={i} className="luxury-card rounded-2xl p-4 flex items-center gap-3">
                      <img
                        src={variant?.image_url || prod.image_url || '/images/products/rice.jpg'}
                        alt={prod.name}
                        className="h-14 w-14 rounded-xl object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {getLocalizedProductName(prod, i18n.language)}
                        </p>
                        <p className="text-xs text-[#BDBDBD]">
                          {fp.variant_name || prod.quantity_label} • {t('common.boughtTimes', { count: fp.times_ordered })}
                        </p>
                        <button
                          type="button"
                          onClick={() => addToCart(prod, 1, variant)}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-3 py-1 text-[11px] font-bold text-[#0B0B0B]"
                        >
                          <ShoppingBag className="h-3 w-3" />
                          {t('product.addToCart')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'points' && (
              <div className="luxury-card rounded-2xl divide-y divide-white/10 no-print">
                {hub.loyalty_transactions.length === 0 ? (
                  <p className="p-6 text-xs text-[#BDBDBD]">{t('common.noPointsTx')}</p>
                ) : (
                  hub.loyalty_transactions.map((tx) => (
                    <div key={tx.id} className="p-4 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <History className="h-4 w-4 text-[#D4AF37]" />
                        <div>
                          <p className="font-semibold text-white">{tx.description}</p>
                          <p className="text-[#BDBDBD]">{tx.created_at}</p>
                        </div>
                      </div>
                      <span className={`font-bold text-sm ${tx.points_delta >= 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta} pts
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'feedback' && (
              <div className="grid lg:grid-cols-2 gap-6 no-print">
                <form onSubmit={handleSubmitFeedback} className="luxury-card rounded-2xl p-5 space-y-4">
                  <h3 className="flex items-center gap-2 font-bold text-white">
                    <MessageSquare className="h-4 w-4 text-[#D4AF37]" />
                    {t('rewards.feedbackTitle')}
                  </h3>
                  <div>
                    <label className="block text-xs text-[#D4AF37] mb-1">{t('rewards.feedbackType')}</label>
                    <select
                      value={fbType}
                      onChange={(e) => setFbType(e.target.value as 'feedback' | 'complaint' | 'suggestion')}
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                    >
                      <option value="feedback">{t('rewards.feedbackTypes.feedback')}</option>
                      <option value="complaint">{t('rewards.feedbackTypes.complaint')}</option>
                      <option value="suggestion">{t('rewards.feedbackTypes.suggestion')}</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={fbOrderNum}
                    onChange={(e) => setFbOrderNum(e.target.value.toUpperCase())}
                    placeholder={t('product.reviewOrderPlaceholder')}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                  <textarea
                    rows={3}
                    required
                    value={fbMessage}
                    onChange={(e) => setFbMessage(e.target.value)}
                    placeholder={t('rewards.feedbackMsgPlaceholder')}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={fbSending}
                    className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase text-[#0B0B0B]"
                  >
                    {t('rewards.feedbackSubmit')}
                  </button>
                </form>

                <div className="luxury-card rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-white">{t('common.recentSubmissions')}</h3>
                  {hub.feedback.length === 0 ? (
                    <p className="text-xs text-[#BDBDBD]">{t('common.noFeedbackYet')}</p>
                  ) : (
                    hub.feedback.map((f) => (
                      <div key={f.id} className="rounded-xl bg-[#0B0B0B] border border-white/10 p-3 text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="uppercase font-bold text-[#D4AF37]">{f.feedback_type}</span>
                          <span className="uppercase text-emerald-400">{f.status}</span>
                        </div>
                        <p className="text-white">{f.message}</p>
                        {f.admin_reply && (
                          <p className="text-[#F5D76E] pt-1 border-t border-white/10">{t('common.storeReply', { reply: f.admin_reply })}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Customer Printable Receipt Modal */}
        {printOrder && (
          <div id="printable-receipt" className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4" onClick={() => setPrintOrder(null)}>
            <div className="w-full max-w-md bg-white text-black rounded-2xl p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="text-center border-b border-gray-300 pb-2">
                <h2 className="text-lg font-bold">{settings.store_name}</h2>
                <p className="text-xs text-gray-600">{settings.address}</p>
                <p className="text-xs font-bold mt-1">{t('common.storePickupReceipt')}</p>
              </div>
              <div className="text-xs space-y-1 border-b border-gray-300 pb-2">
                <p><strong>{t('common.orderLabel')}</strong> {printOrder.order_number}</p>
                <p><strong>{t('common.customerLabel')}</strong> {printOrder.customer_name}</p>
                <p><strong>{t('common.pickupLabel')}</strong> {formatDateShort(printOrder.pickup_date, i18n.language)} ({printOrder.pickup_slot_label})</p>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {(printOrder.items || []).map((i) => (
                    <tr key={i.id}>
                      <td className="py-1">{i.product_name} ({i.variant_name || i.unit_label}) × {i.quantity}</td>
                      <td className="py-1 text-right">₹{i.line_total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(printOrder.promo_discount || 0) > 0 && (
                <div className="flex justify-between text-xs text-emerald-700">
                  <span>{t('common.promoSavings')}</span>
                  <span>-₹{printOrder.promo_discount}</span>
                </div>
              )}
              {(printOrder.loyalty_discount || 0) > 0 && (
                <div className="flex justify-between text-xs text-emerald-700">
                  <span>{t('common.loyaltySavings')}</span>
                  <span>-₹{printOrder.loyalty_discount}</span>
                </div>
              )}
              <div className="border-t border-black pt-2 flex justify-between font-bold">
                <span>{t('common.totalPayableAtStore')}</span>
                <span>{formatCurrency(printOrder.total_amount)}</span>
              </div>
              <div className="flex gap-2 pt-2 no-print">
                <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-black text-white py-2 text-xs font-bold">
                  {t('common.print')}
                </button>
                <button type="button" onClick={() => setPrintOrder(null)} className="rounded-xl border border-gray-400 px-4 py-2 text-xs">
                  {t('common.close')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}

