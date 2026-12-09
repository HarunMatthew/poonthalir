import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { createPayuOrder, trackGuestOrder, verifyPayuOrder } from '../lib/dataService';
import { submitPayuHostedCheckout } from '../lib/payuCheckout';
import { cleanMobileDigits, formatCurrency, isValidIndianMobile } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { useStorefront } from '../context/StorefrontContext';
import type { PayuPaymentRecord } from '../types';

export function PayuReturnPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const { payuMode } = useStorefront();

  const orderNumber = (searchParams.get('order_number') || '').trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [guestMobile, setGuestMobile] = useState('');
  const [verifyingGuest, setVerifyingGuest] = useState(false);
  const [settled, setSettled] = useState(false);
  const [lateAfterExpiry, setLateAfterExpiry] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [orderStatus, setOrderStatus] = useState<string | null>(null);
  const [payment, setPayment] = useState<PayuPaymentRecord | null>(null);
  const [orderTotal, setOrderTotal] = useState<number>(0);

  const inFlightVerifyRef = useRef<Promise<void> | null>(null);

  const checkStatus = useCallback(async () => {
    if (!orderNumber) {
      setError(t('payu.missingOrder'));
      setLoading(false);
      return;
    }
    if (inFlightVerifyRef.current) {
      return inFlightVerifyRef.current;
    }

    const run = async () => {
      setLoading(true);
      setError(null);
      setNeedsAuth(false);
      try {
        const res = await verifyPayuOrder(orderNumber);
        const isPaid = Boolean(res.settled) && res.order_payment_status === 'paid_payu';
        setSettled(isPaid);
        setLateAfterExpiry(Boolean(res.late_after_expiry));
        setCanRetry(Boolean(res.can_retry));
        setOrderStatus(res.order_status || null);
        setPayment(res.payment);
        setOrderTotal(Number(res.order_total || res.payment?.amount || 0));
      } catch (err) {
        const msg = err instanceof Error ? err.message : t('payu.verifyError');
        if (/unauthoriz|401|token/i.test(msg)) {
          setNeedsAuth(true);
          setError(t('payu.authRequired'));
        } else {
          setError(msg);
        }
      } finally {
        setLoading(false);
      }
    };

    inFlightVerifyRef.current = run().finally(() => {
      inFlightVerifyRef.current = null;
    });
    return inFlightVerifyRef.current;
  }, [orderNumber, t]);

  const handleGuestVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cleanMobileDigits(guestMobile);
    if (!isValidIndianMobile(digits)) {
      showToast(t('checkout.errMobile'), 'error');
      return;
    }
    setVerifyingGuest(true);
    try {
      await trackGuestOrder(orderNumber, digits);
      await checkStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('payu.verifyError'), 'error');
    } finally {
      setVerifyingGuest(false);
    }
  };

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const handleRetryPayu = async () => {
    if (!orderNumber || retrying || !canRetry) return;
    setRetrying(true);
    setError(null);
    try {
      const res = await createPayuOrder(orderNumber, { retry: true });
      submitPayuHostedCheckout(res.checkout_url, res.form_params);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('payu.retryError');
      setError(msg);
      showToast(msg, 'error');
      setRetrying(false);
      await checkStatus();
    }
  };

  const isCancelledOrFailed =
    payment?.status === 'FAILED' || payment?.status === 'CANCELLED' || payment?.status === 'EXPIRED' || orderStatus === 'cancelled';

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <div className="luxury-card rounded-2xl p-6 border border-[#D4AF37]/30 space-y-5 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#F5D76E]">
            <CreditCard className="h-3.5 w-3.5" />
            {payuMode === 'production' ? t('payu.liveBadge') : t('payu.testBadge')}
          </div>

          {loading ? (
            <div className="py-8 flex flex-col items-center gap-3">
              <div className="h-9 w-9 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin" />
              <p className="text-sm text-[#BDBDBD]">{t('payu.verifying')}</p>
            </div>
          ) : settled ? (
            <div className="space-y-4">
              <div className="mx-auto h-14 w-14 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">{t('payu.paidTitle')}</h1>
                <p className="mt-1 text-xs text-[#BDBDBD]">{t('payu.paidDesc')}</p>
              </div>
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-[#999]">{t('payu.orderIdLabel')}</span>
                  <span className="font-mono font-bold text-white">{orderNumber}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#999]">{t('payu.amountLabel')}</span>
                  <span className="font-bold text-[#F5D76E]">{formatCurrency(orderTotal)}</span>
                </div>
                {payment?.mihpayid && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.paymentIdLabel')}</span>
                    <span className="font-mono text-white">{payment.mihpayid}</span>
                  </div>
                )}
                {payment?.txnid && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.txnIdLabel')}</span>
                    <span className="font-mono text-white">{payment.txnid}</span>
                  </div>
                )}
                {payment?.bank_ref_num && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.bankRefLabel')}</span>
                    <span className="font-mono text-white">{payment.bank_ref_num}</span>
                  </div>
                )}
              </div>
              <Link
                to={`/order-confirmation/${encodeURIComponent(orderNumber)}`}
                state={{
                  verifiedPaymentStatus: 'paid_payu',
                  verifiedTotal: orderTotal,
                  verifiedPaymentRef: payment?.mihpayid || payment?.txnid || null,
                  verifiedBankRef: payment?.bank_ref_num || null,
                  verifiedPaymentMethod: payment?.payment_mode || 'PayU',
                }}
                className="block w-full rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
              >
                {t('payu.viewOrderBtn')}
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="mx-auto h-14 w-14 rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                {error || isCancelledOrFailed ? (
                  <AlertCircle className="h-8 w-8 text-amber-400" />
                ) : (
                  <Clock className="h-8 w-8 text-amber-400" />
                )}
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">
                  {lateAfterExpiry
                    ? t('payu.expiredTitle')
                    : isCancelledOrFailed
                      ? t('payu.failedTitle')
                      : t('payu.pendingTitle')}
                </h1>
                <p className="mt-1 text-xs text-[#BDBDBD]">
                  {lateAfterExpiry
                    ? t('payu.expiredLateDesc')
                    : error || payment?.payment_message || t('payu.pendingDesc')}
                </p>
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-[#999]">{t('payu.orderIdLabel')}</span>
                  <span className="font-mono font-bold text-white">{orderNumber || '-'}</span>
                </div>
                {orderTotal > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.amountLabel')}</span>
                    <span className="font-bold text-[#F5D76E]">{formatCurrency(orderTotal)}</span>
                  </div>
                )}
                {payment?.txnid && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.txnIdLabel')}</span>
                    <span className="font-mono text-white">{payment.txnid}</span>
                  </div>
                )}
                {payment?.mihpayid && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#999]">{t('payu.paymentIdLabel')}</span>
                    <span className="font-mono text-white">{payment.mihpayid}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-[#999]">{t('payu.paymentStatusLabel')}</span>
                  <span className="font-bold text-amber-300">
                    {orderStatus === 'cancelled' && payment?.status !== 'PAID'
                      ? 'EXPIRED'
                      : payment?.status || 'PENDING'}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {needsAuth && orderNumber && (
                  <form onSubmit={handleGuestVerify} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-3 space-y-2 text-left">
                    <label className="block text-[11px] font-semibold text-[#D4AF37]">
                      {t('payu.verifyMobileLabel')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={guestMobile}
                        onChange={(e) => setGuestMobile(e.target.value)}
                        placeholder="10-digit mobile"
                        className="flex-1 rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={verifyingGuest}
                        className="rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#0B0B0B] disabled:opacity-60"
                      >
                        {verifyingGuest ? '...' : t('payu.verifyMobileBtn')}
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => void checkStatus()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#0B0B0B] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#F5D76E]"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t('payu.checkStatusBtn')}
                </button>

                {orderNumber && canRetry && (
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={() => void handleRetryPayu()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    {retrying ? t('payu.launching') : t('payu.retryBtn')}
                  </button>
                )}

                {orderNumber && !canRetry && !needsAuth && (
                  <Link
                    to="/checkout"
                    className="block w-full rounded-xl border border-white/15 px-4 py-3 text-xs font-semibold text-white hover:border-[#D4AF37]/50"
                  >
                    {t('payu.placeNewOrderBtn')}
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </CustomerLayout>
  );
}
