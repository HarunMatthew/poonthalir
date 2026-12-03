import { useCallback, useEffect, useState } from 'react';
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
import { createCashfreeOrder, trackGuestOrder, verifyCashfreeOrder } from '../lib/dataService';
import { loadCashfreeSdk } from '../lib/cashfreeSdk';
import { cleanMobileDigits, formatCurrency, isValidIndianMobile } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { useStorefront } from '../context/StorefrontContext';
import type { CashfreePaymentRecord } from '../types';

export function CashfreeReturnPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const { cashfreeMode } = useStorefront();

  const orderNumber = (searchParams.get('order_number') || '').trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [guestMobile, setGuestMobile] = useState('');
  const [verifyingGuest, setVerifyingGuest] = useState(false);
  const [settled, setSettled] = useState(false);
  const [payment, setPayment] = useState<CashfreePaymentRecord | null>(null);
  const [orderTotal, setOrderTotal] = useState<number>(0);

  const checkStatus = useCallback(async () => {
    if (!orderNumber) {
      setError(t('cashfree.missingOrder'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setNeedsAuth(false);
    try {
      const res = await verifyCashfreeOrder(orderNumber);
      const isPaid = Boolean(res.settled) && res.order_payment_status === 'paid_cashfree';
      setSettled(isPaid);
      setPayment(res.payment);
      setOrderTotal(Number(res.order_total || res.payment?.amount || 0));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('cashfree.verifyError');
      if (/unauthoriz|401|token/i.test(msg)) {
        setNeedsAuth(true);
        setError(t('cashfree.authRequired'));
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [orderNumber, t]);

  const handleGuestVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cleanMobileDigits(guestMobile);
    if (!isValidIndianMobile(digits)) {
      showToast(t('checkout.invalidMobile'), 'error');
      return;
    }
    setVerifyingGuest(true);
    try {
      await trackGuestOrder(orderNumber, digits);
      await checkStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('cashfree.verifyError'), 'error');
    } finally {
      setVerifyingGuest(false);
    }
  };

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const handleRetryCashfree = async () => {
    if (!orderNumber) return;
    setRetrying(true);
    setError(null);
    try {
      const res = await createCashfreeOrder(orderNumber, { retry: true });
      const cashfree = await loadCashfreeSdk(res.cashfree_mode || cashfreeMode);
      const checkoutResult = await cashfree.checkout({
        paymentSessionId: res.payment_session_id,
        redirectTarget: '_self',
      });
      if (checkoutResult?.error) {
        showToast(checkoutResult.error.message || t('cashfree.checkoutCancelled'), 'info');
        await checkStatus();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('cashfree.retryError');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <div className="luxury-card rounded-2xl p-6 border border-[#D4AF37]/30 space-y-5 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#F5D76E]">
            <CreditCard className="h-3.5 w-3.5" />
            {cashfreeMode === 'production' ? t('cashfree.liveBadge') : t('cashfree.sandboxBadge')}
          </div>

          {loading ? (
            <div className="py-8 flex flex-col items-center gap-3">
              <div className="h-9 w-9 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin" />
              <p className="text-sm text-[#BDBDBD]">{t('cashfree.verifying')}</p>
            </div>
          ) : settled ? (
            <div className="space-y-4">
              <div className="mx-auto h-14 w-14 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">{t('cashfree.paidTitle')}</h1>
                <p className="mt-1 text-xs text-[#BDBDBD]">{t('cashfree.paidDesc')}</p>
              </div>
              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#999]">{t('cashfree.orderIdLabel')}</span>
                  <span className="font-mono font-bold text-white">{orderNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#999]">{t('cashfree.amountLabel')}</span>
                  <span className="font-bold text-[#F5D76E]">{formatCurrency(orderTotal)}</span>
                </div>
                {payment?.cf_payment_id && (
                  <div className="flex justify-between">
                    <span className="text-[#999]">{t('cashfree.paymentIdLabel')}</span>
                    <span className="font-mono text-white">{payment.cf_payment_id}</span>
                  </div>
                )}
                {payment?.bank_reference && (
                  <div className="flex justify-between">
                    <span className="text-[#999]">{t('cashfree.bankRefLabel')}</span>
                    <span className="font-mono text-white">{payment.bank_reference}</span>
                  </div>
                )}
              </div>
              <Link
                to={`/order-confirmation/${encodeURIComponent(orderNumber)}`}
                state={{
                  verifiedPaymentStatus: 'paid_cashfree',
                  verifiedTotal: orderTotal,
                  verifiedPaymentRef: payment?.cf_payment_id || null,
                  verifiedBankRef: payment?.bank_reference || null,
                  verifiedPaymentMethod: payment?.payment_group || 'Cashfree',
                }}
                className="block w-full rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
              >
                {t('cashfree.viewOrderBtn')}
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="mx-auto h-14 w-14 rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                {error || payment?.status === 'FAILED' ? (
                  <AlertCircle className="h-8 w-8 text-amber-400" />
                ) : (
                  <Clock className="h-8 w-8 text-amber-400" />
                )}
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">
                  {payment?.status === 'FAILED' ? t('cashfree.failedTitle') : t('cashfree.pendingTitle')}
                </h1>
                <p className="mt-1 text-xs text-[#BDBDBD]">
                  {error || payment?.payment_message || t('cashfree.pendingDesc')}
                </p>
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#999]">{t('cashfree.orderIdLabel')}</span>
                  <span className="font-mono font-bold text-white">{orderNumber || '-'}</span>
                </div>
                {orderTotal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#999]">{t('cashfree.amountLabel')}</span>
                    <span className="font-bold text-[#F5D76E]">{formatCurrency(orderTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#999]">{t('cashfree.paymentStatusLabel')}</span>
                  <span className="font-bold text-amber-300">{payment?.status || 'PENDING'}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                {needsAuth && orderNumber && (
                  <form onSubmit={handleGuestVerify} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-3 space-y-2 text-left">
                    <label className="block text-[11px] font-semibold text-[#D4AF37]">
                      {t('cashfree.verifyMobileLabel')}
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
                        {verifyingGuest ? '...' : t('cashfree.verifyMobileBtn')}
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
                  {t('cashfree.checkStatusBtn')}
                </button>

                {orderNumber && (
                  <button
                    type="button"
                    disabled={retrying}
                    onClick={() => void handleRetryCashfree()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    {retrying ? t('cashfree.launching') : t('cashfree.retryBtn')}
                  </button>
                )}

              </div>
            </div>
          )}
        </div>
      </div>
    </CustomerLayout>
  );
}
