import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  PackageSearch,
  Printer,
  Store,
  Wallet,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import { formatCurrency, formatDateShort, formatWeightLabel, PAYMENT_STATUS_LABELS } from '../lib/utils';
import type { PaymentMethod, PaymentStatus } from '../types';

interface ConfirmationSnapshot {
  order_id: string;
  order_number: string;
  subtotal?: number;
  promo_discount?: number;
  loyalty_discount?: number;
  loyalty_points_earned?: number;
  total_amount: number;
  pickup_date: string;
  pickup_slot_label: string;
  customer_name?: string;
  customer_mobile?: string;
  payment_method?: PaymentMethod;
  payment_status?: PaymentStatus;
  whatsapp_notification?: {
    status: string;
    error_message?: string | null;
    message_preview?: string;
  };
  items?: {
    product_name: string;
    product_brand: string;
    unit_label: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
}

export function OrderConfirmationPage() {
  const { t, i18n } = useTranslation();
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const location = useLocation();
  const { settings } = useStorefront();
  const locState = location.state as {
    orderSnapshot?: ConfirmationSnapshot & { payment_method?: PaymentMethod; payment_status?: PaymentStatus };
    verifiedPaymentStatus?: PaymentStatus;
    verifiedTotal?: number;
    verifiedPaymentRef?: string | null;
    verifiedBankRef?: string | null;
    verifiedPaymentMethod?: string | null;
  } | null;
  const stateSnapshot = locState?.orderSnapshot;
  const snapshot = (() => {
    if (stateSnapshot) return stateSnapshot;
    if (!orderNumber) return undefined;
    try {
      const raw = window.sessionStorage.getItem(`poonthalir_order_confirm_${orderNumber}`);
      return raw ? (JSON.parse(raw) as ConfirmationSnapshot) : undefined;
    } catch {
      return undefined;
    }
  })();
  const [showPrint, setShowPrint] = useState(false);

  const mapsUrl = settings.maps_url || `https://maps.google.com/?q=${encodeURIComponent(settings.address)}`;

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
        <div className="luxury-card rounded-3xl p-6 sm:p-10 text-center no-print">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 mx-auto">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('confirmation.badge')}
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('confirmation.thankYou', { name: snapshot?.customer_name ? `, ${snapshot.customer_name}` : '' })}
          </h1>
          <p className="mt-2 text-sm text-[#BDBDBD]">
            {t('confirmation.subtitle', { storeName: settings.store_name })}
          </p>

          <div className="mt-6 inline-flex flex-col items-center rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/50 px-8 py-4">
            <span className="text-[11px] uppercase tracking-[0.2em] text-[#BDBDBD]">{t('confirmation.orderId')}</span>
            <span className="mt-1 text-2xl sm:text-3xl font-bold tracking-wider text-[#F5D76E]">
              {snapshot?.order_number || orderNumber}
            </span>
          </div>

          {(snapshot?.loyalty_points_earned || 0) > 0 && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-4 py-1.5 text-xs font-bold text-emerald-300">
              <Award className="h-4 w-4" />
              {t('confirmation.loyaltyEarnedBadge', { pts: snapshot!.loyalty_points_earned })}
            </div>
          )}

          <div className="mt-8 grid sm:grid-cols-2 gap-4 text-left">
            <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('confirmation.schedule')}</p>
              {snapshot ? (
                <>
                  <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Calendar className="h-4 w-4 text-[#D4AF37]" />
                    {formatDateShort(snapshot.pickup_date)}
                  </p>
                  <p className="flex items-center gap-2 text-sm text-[#F5D76E]">
                    <Clock className="h-4 w-4 text-[#D4AF37]" />
                    {snapshot.pickup_slot_label}
                  </p>
                </>
              ) : (
                <p className="text-xs text-[#BDBDBD]">{t('confirmation.trackPrompt')}</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">{t('confirmation.paymentInstruction')}</p>
              {(() => {
                const effectiveStatus = locState?.verifiedPaymentStatus || snapshot?.payment_status;
                const displayTotal = locState?.verifiedTotal || snapshot?.total_amount;
                if (
                  effectiveStatus === 'paid_payu' ||
                  effectiveStatus === 'paid_cashfree' ||
                  effectiveStatus === 'paid_upi' ||
                  effectiveStatus === 'paid_at_store'
                ) {
                  return (
                    <>
                      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        {PAYMENT_STATUS_LABELS[effectiveStatus]}
                        {displayTotal ? ` (${formatCurrency(displayTotal)})` : ''}
                      </p>
                      {locState?.verifiedPaymentMethod && (
                        <p className="text-xs text-[#E5E5E5]">
                          {t('cashfree.methodLabel', 'Method')}: <span className="uppercase font-semibold">{locState.verifiedPaymentMethod}</span>
                        </p>
                      )}
                      {locState?.verifiedPaymentRef && (
                        <p className="text-xs text-[#BDBDBD] font-mono">
                          {effectiveStatus === 'paid_payu'
                            ? t('payu.paymentIdLabel', 'PayU Payment ID')
                            : t('cashfree.paymentIdLabel', 'Transaction ID')}
                          : {locState.verifiedPaymentRef}
                        </p>
                      )}
                      {locState?.verifiedBankRef && (
                        <p className="text-xs text-[#BDBDBD] font-mono">
                          {effectiveStatus === 'paid_payu'
                            ? t('payu.bankRefLabel', 'Bank Reference')
                            : t('cashfree.bankRefLabel', 'Bank Ref')}
                          : {locState.verifiedBankRef}
                        </p>
                      )}
                      <p className="text-xs text-[#BDBDBD]">{t('confirmation.paymentVerifiedDesc')}</p>
                    </>
                  );
                }
                return (
                  <>
                    <p className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Wallet className="h-4 w-4 text-[#D4AF37]" />
                      {t('confirmation.payAtStoreAmount', {
                        amount: displayTotal ? formatCurrency(displayTotal) : t('confirmation.atCounter'),
                      })}
                    </p>
                    <p className="text-xs text-[#BDBDBD]">{t('brand.payAtStoreShort')}</p>
                  </>
                );
              })()}
            </div>
          </div>

          {snapshot?.whatsapp_notification && snapshot.whatsapp_notification.status !== 'skipped' && (
            <div className="mt-6 rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 text-left text-xs">
              <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-[#D4AF37]">
                <MessageCircle className="h-4 w-4" />
                {t('confirmation.whatsappStatus')}:{' '}
                <span className={snapshot.whatsapp_notification.status === 'sent' ? 'text-emerald-400' : 'text-amber-300'}>
                  {snapshot.whatsapp_notification.status.toUpperCase()}
                </span>
              </p>
              {snapshot.whatsapp_notification.error_message && (
                <p className="mt-1 text-[#BDBDBD]">{snapshot.whatsapp_notification.error_message}</p>
              )}
            </div>
          )}

          {snapshot?.items && snapshot.items.length > 0 && (
            <div className="mt-6 rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-5 text-left">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-3">{t('confirmation.orderedItems')}</p>
              <div className="divide-y divide-white/10">
                {snapshot.items.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-white">
                        {item.product_name}{' '}
                        <span className="text-[#F5D76E] font-semibold">— {formatWeightLabel(item.unit_label, i18n.language)}</span>
                      </p>
                      <p className="text-xs text-[#BDBDBD]">{item.product_brand} • {t('confirmation.qty', { count: item.quantity })}</p>
                    </div>
                    <span className="font-semibold text-[#F5D76E]">{formatCurrency(item.line_total)}</span>
                  </div>
                ))}
              </div>
              {(snapshot.promo_discount || 0) > 0 && (
                <div className="pt-2 flex justify-between text-xs text-emerald-400">
                  <span>{t('checkout.promoDiscountRow')}</span>
                  <span>-{formatCurrency(snapshot.promo_discount!)}</span>
                </div>
              )}
              {(snapshot.loyalty_discount || 0) > 0 && (
                <div className="pt-1 flex justify-between text-xs text-emerald-400">
                  <span>{t('checkout.loyaltyDiscountRow')}</span>
                  <span>-{formatCurrency(snapshot.loyalty_discount!)}</span>
                </div>
              )}
              <div className="mt-3 pt-3 border-t border-[#D4AF37]/25 flex justify-between font-bold text-base">
                <span className="text-white">{t('confirmation.totalPayable')}</span>
                <span className="text-[#F5D76E]">{formatCurrency(snapshot.total_amount)}</span>
              </div>
            </div>
          )}

          <div className="mt-6 rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                <Store className="h-3.5 w-3.5" />
                {t('confirmation.collectionCounter')}
              </p>
              <p className="mt-1 flex items-start gap-1.5 text-sm text-white">
                <MapPin className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                {settings.address}
              </p>
            </div>
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/45 px-4 py-2.5 text-xs font-bold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]">
              {t('confirmation.directions')}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link to={`/track-order?order=${encodeURIComponent(snapshot?.order_number || orderNumber || '')}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]">
              <PackageSearch className="h-4 w-4" />
              {t('confirmation.trackOrderBtn')}
            </Link>
            {snapshot && (
              <button
                type="button"
                onClick={() => {
                  setShowPrint(true);
                  window.setTimeout(() => window.print(), 150);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/45 px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E]"
              >
                <Printer className="h-4 w-4" />
                {t('confirmation.printReceiptBtn')}
              </button>
            )}
            <Link to="/products" className="inline-flex items-center justify-center rounded-xl border border-[#D4AF37]/40 px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-white hover:border-[#F5D76E]">
              {t('confirmation.continueShopping')}
            </Link>
          </div>
        </div>

        {showPrint && snapshot && (
          <div id="printable-receipt" className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4" onClick={() => setShowPrint(false)}>
            <div className="w-full max-w-md bg-white text-black rounded-2xl p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="text-center border-b border-gray-300 pb-2">
                <h2 className="text-lg font-bold">{settings.store_name}</h2>
                <p className="text-xs text-gray-600">{settings.address}</p>
                <p className="text-xs font-bold mt-1">{t('common.storePickupReceipt')}</p>
              </div>
              <div className="text-xs space-y-1 border-b border-gray-300 pb-2">
                <p><strong>{t('common.orderLabel')}</strong> {snapshot.order_number}</p>
                <p><strong>{t('common.customerLabel')}</strong> {snapshot.customer_name}</p>
                <p><strong>{t('common.pickupLabel')}</strong> {formatDateShort(snapshot.pickup_date, i18n.language)} ({snapshot.pickup_slot_label})</p>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {(snapshot.items || []).map((i, idx) => (
                    <tr key={idx}>
                      <td className="py-1">{i.product_name} ({i.unit_label}) × {i.quantity}</td>
                      <td className="py-1 text-right">₹{i.line_total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-black pt-2 flex justify-between font-bold">
                <span>{t('common.totalPayableAtStore')}</span>
                <span>{formatCurrency(snapshot.total_amount)}</span>
              </div>
              <div className="flex gap-2 pt-2 no-print">
                <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-black text-white py-2 text-xs font-bold">{t('common.print')}</button>
                <button type="button" onClick={() => setShowPrint(false)} className="rounded-xl border border-gray-400 px-4 py-2 text-xs">{t('common.close')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
