import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  User,
  Wallet,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useCart } from '../context/CartContext';
import { useStorefront } from '../context/StorefrontContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { useToast } from '../context/ToastContext';
import {
  createPayuOrder,
  createPickupOrder,
  evaluatePromotionsAndLoyalty,
  fetchPickupSlotAvailability,
} from '../lib/dataService';
import { submitPayuHostedCheckout } from '../lib/payuCheckout';
import {
  cleanMobileDigits,
  formatCurrency,
  formatDateFriendly,
  formatWeightLabel,
  getEffectiveProductPricing,
  getIstDateIso,
  getLocalizedProductName,
  isValidIndianMobile,
} from '../lib/utils';
import type { AppLanguage, PaymentMethod, PickupSlotAvailability, PromotionEvalResponse } from '../types';

const COUPON_SESSION_KEY = 'poonthalir_active_coupon';

export function CheckoutPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { items, subtotal, totalItems, totalSavings, clearCart } = useCart();
  const { settings, holidays, onlinePaymentEnabled, payuEnabled } = useStorefront();
  const isPayuOnlineEnabled = payuEnabled || onlinePaymentEnabled;
  const { customer, addresses } = useCustomerAuth();
  const { showToast } = useToast();

  const currentLang = (['en', 'ta', 'hi'].includes(i18n.language) ? i18n.language : 'en') as AppLanguage;
  const advanceDays = Math.max(1, settings.advance_booking_days || 7);
  const minOrder = Number(settings.minimum_order_value || 0);
  const belowMinimum = minOrder > 0 && subtotal < minOrder;

  const idempotencyKeyRef = useRef(
    crypto.randomUUID ? crypto.randomUUID() : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const dateOptions = useMemo(() => {
    const holidayMap = new Map(holidays.filter((h) => h.is_closed).map((h) => [h.holiday_date, h.reason]));
    const list: { date: string; label: string; isHoliday: boolean; holidayReason?: string }[] = [];
    for (let i = 0; i <= advanceDays; i++) {
      const iso = getIstDateIso(i);
      const reason = holidayMap.get(iso);
      list.push({ date: iso, label: formatDateFriendly(iso, currentLang), isHoliday: Boolean(reason), holidayReason: reason });
    }
    return list;
  }, [advanceDays, holidays, currentLang]);

  const firstOpenDate = useMemo(
    () => dateOptions.find((d) => !d.isHoliday)?.date || dateOptions[0]?.date || getIstDateIso(0),
    [dateOptions]
  );

  const [pickupDate, setPickupDate] = useState(firstOpenDate);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [slots, setSlots] = useState<PickupSlotAvailability[]>([]);
  const [isHolidayDate, setIsHolidayDate] = useState(false);
  const [holidayReason, setHolidayReason] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [couponCode, setCouponCode] = useState(() => {
    try {
      return window.sessionStorage.getItem(COUPON_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [appliedCoupon, setAppliedCoupon] = useState(couponCode);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [referralCode, setReferralCode] = useState('');
  const [birthdayMmdd, setBirthdayMmdd] = useState('');
  const [evalRes, setEvalRes] = useState<PromotionEvalResponse | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pay_at_store');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
    if (!customerName) {
      const autoName = customer?.name || defaultAddr?.recipientName || '';
      if (autoName) setCustomerName(autoName);
    }
    if (!customerMobile) {
      const autoMob = customer?.mobile || defaultAddr?.mobile || '';
      if (autoMob) setCustomerMobile(autoMob);
    }
    if (!customerEmail && customer?.email) {
      setCustomerEmail(customer.email);
    }
  }, [customer, addresses, customerName, customerMobile, customerEmail]);

  useEffect(() => {
    if (!pickupDate) return;
    let cancelled = false;
    setSlotsLoading(true);
    setSlotsError(null);
    setSelectedSlotId('');

    fetchPickupSlotAvailability(pickupDate)
      .then((res) => {
        if (cancelled) return;
        setSlots(res.slots);
        setIsHolidayDate(res.is_holiday);
        setHolidayReason(res.holiday_reason);
        const firstAvailable = res.slots.find((s) => s.is_available);
        if (firstAvailable) setSelectedSlotId(firstAvailable.id);
      })
      .catch((err) => {
        if (!cancelled) setSlotsError(err instanceof Error ? err.message : t('toasts.checkoutError'));
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pickupDate, t]);

  const itemsSignature = useMemo(
    () => items.map((i) => `${i.product.id}:${i.variant?.id || ''}:${i.quantity}`).join('|'),
    [items]
  );
  const validPromoMobile = isValidIndianMobile(customerMobile) ? cleanMobileDigits(customerMobile) : '';
  const lastPromoEvalKeyRef = useRef('');

  useEffect(() => {
    if (items.length === 0) return;
    const evalKey = `${itemsSignature}::${appliedCoupon}::${validPromoMobile}::${redeemPoints}`;
    if (lastPromoEvalKeyRef.current === evalKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastPromoEvalKeyRef.current = evalKey;
      evaluatePromotionsAndLoyalty({
        items: items.map((i) => ({ product_id: i.product.id, variant_id: i.variant?.id || null, quantity: i.quantity })),
        coupon_code: appliedCoupon || undefined,
        customer_mobile: validPromoMobile || undefined,
        loyalty_points_to_redeem: redeemPoints,
      })
        .then((res) => {
          if (!cancelled) setEvalRes(res);
        })
        .catch(() => {
          if (!cancelled) {
            lastPromoEvalKeyRef.current = '';
            setEvalRes(null);
          }
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, itemsSignature, appliedCoupon, validPromoMobile, redeemPoints]);

  if (items.length === 0) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <ShoppingBag className="h-12 w-12 text-[#D4AF37] mx-auto" />
          <h1 className="mt-4 font-display text-3xl font-bold text-white">{t('cart.emptyTitle')}</h1>
          <p className="mt-2 text-sm text-[#BDBDBD]">{t('cart.emptyDesc')}</p>
          <Link to="/products" className="mt-6 inline-flex rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]">
            {t('cart.browseProducts')}
          </Link>
        </div>
      </CustomerLayout>
    );
  }

  const mobileValid = isValidIndianMobile(customerMobile);
  const trimmedEmail = customerEmail.trim().toLowerCase();
  const emailSyntaxValid = /^[^\s@]{1,64}@[^\s@]+\.[A-Za-z]{2,}$/.test(trimmedEmail);
  const promoDiscount = (evalRes?.auto_discount || 0) + (evalRes?.coupon_discount || 0);
  const loyaltyDiscount = evalRes?.loyalty?.loyalty_discount || 0;
  const finalTotal = evalRes ? evalRes.final_total : subtotal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    if (belowMinimum) {
      setSubmitError(t('checkout.errMinOrder', { amount: formatCurrency(minOrder) }));
      return;
    }
    if (customerName.trim().length < 2) {
      setSubmitError(t('checkout.errName'));
      return;
    }
    if (!mobileValid) {
      setSubmitError(t('checkout.errMobile'));
      return;
    }
    const resolvedMethod: PaymentMethod =
      paymentMethod === 'payu_online' && isPayuOnlineEnabled ? 'payu_online' : 'pay_at_store';
    if (resolvedMethod === 'payu_online' && !trimmedEmail) {
      setSubmitError(t('checkout.errEmailRequiredForPayu'));
      return;
    }
    if (trimmedEmail && !emailSyntaxValid) {
      setSubmitError(t('checkout.errEmailInvalid'));
      return;
    }
    if (!pickupDate || !selectedSlotId) {
      setSubmitError(t('checkout.errSlot'));
      return;
    }

    setSubmitting(true);
    try {
      const response = await createPickupOrder({
        customer_name: customerName.trim(),
        customer_mobile: cleanMobileDigits(customerMobile),
        customer_email: trimmedEmail || undefined,
        order_notes: orderNotes.trim() || undefined,
        pickup_date: pickupDate,
        pickup_slot_id: selectedSlotId,
        preferred_language: currentLang,
        whatsapp_consent: whatsappConsent,
        coupon_code: appliedCoupon || undefined,
        loyalty_points_to_redeem: redeemPoints,
        referral_code: referralCode.trim() || undefined,
        birthday_mmdd: /^\d{2}-\d{2}$/.test(birthdayMmdd.trim()) ? birthdayMmdd.trim() : undefined,
        payment_method: resolvedMethod,
        idempotency_key: idempotencyKeyRef.current,
        items: items.map((i) => ({
          product_id: i.product.id,
          variant_id: i.variant?.id || null,
          quantity: i.quantity,
        })),
      });

      try {
        window.sessionStorage.removeItem(COUPON_SESSION_KEY);
      } catch {
        // Ignore
      }

      const snapshot = {
        ...response,
        customer_name: customerName.trim(),
        customer_mobile: cleanMobileDigits(customerMobile),
        items: items.map((i) => {
          const unitOffer = getEffectiveProductPricing(i.product, i.variant).sellingPrice;
          const packLabel = i.variant ? i.variant.variant_name : i.product.quantity_label;
          return {
            product_name: getLocalizedProductName(i.product, currentLang),
            product_brand: i.product.brand,
            unit_label: packLabel,
            variant_name: i.variant?.variant_name || null,
            quantity: i.quantity,
            unit_price: unitOffer,
            line_total: Number((unitOffer * i.quantity).toFixed(2)),
          };
        }),
      };

      try {
        window.sessionStorage.setItem(`poonthalir_order_confirm_${response.order_number}`, JSON.stringify(snapshot));
      } catch {
        // Ignore
      }

      clearCart();
      if (resolvedMethod === 'payu_online') {
        try {
          const payuSession = await createPayuOrder(response.order_number, {
            customerEmail: trimmedEmail,
          });
          submitPayuHostedCheckout(payuSession.checkout_url, payuSession.form_params);
          return;
        } catch (payuErr) {
          showToast(payuErr instanceof Error ? payuErr.message : t('payu.launchError'), 'error');
          navigate(`/pay/payu/return?order_number=${encodeURIComponent(response.order_number)}`, { replace: true });
          return;
        }
      }
      showToast(t('toasts.orderConfirmed'), 'success', `#${response.order_number}`);
      navigate(`/order-confirmation/${encodeURIComponent(response.order_number)}`, {
        state: { orderSnapshot: snapshot },
        replace: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : t('toasts.checkoutError');
      setSubmitError(message);
      showToast(t('toasts.checkoutError'), 'error', message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-4 sm:py-12">
        <div className="mb-4 sm:mb-8">
          <span className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full bg-[#151515] border border-[#D4AF37]/35 px-3 sm:px-3.5 py-0.5 sm:py-1 text-[11px] sm:text-xs font-semibold text-[#F5D76E]">
            <Store className="h-3.5 w-3.5 text-[#D4AF37]" />
            {t('checkout.badge')}
          </span>
          <h1 className="mt-2 sm:mt-3 font-display text-2xl sm:text-4xl font-bold text-white">{t('checkout.title')}</h1>
          <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-[#BDBDBD]">{t('checkout.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 items-start">
          <div className="lg:col-span-7 space-y-3.5 sm:space-y-6 min-w-0 w-full">
            {/* Step 1: Pickup Date */}
            <section className="luxury-card rounded-2xl p-3.5 sm:p-6 min-w-0 w-full overflow-hidden">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
                <Calendar className="h-4 w-4 sm:h-5 sm:w-5 text-[#D4AF37]" />
                {t('checkout.step1')}
              </h2>
              <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-[#BDBDBD]">{t('checkout.step1Desc', { days: advanceDays })}</p>
              <div className="mt-2.5 sm:mt-4 grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
                {dateOptions.map((opt) => {
                  const active = pickupDate === opt.date;
                  return (
                    <button
                      key={opt.date}
                      type="button"
                      disabled={opt.isHoliday}
                      onClick={() => setPickupDate(opt.date)}
                      className={`min-w-0 rounded-xl p-2 sm:p-3 text-left border transition-all ${
                        opt.isHoliday
                          ? 'bg-red-500/5 border-red-500/20 text-red-300/60 cursor-not-allowed'
                          : active
                          ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B] font-bold'
                          : 'bg-[#0B0B0B] border-[#D4AF37]/25 text-white hover:border-[#F5D76E]'
                      }`}
                    >
                      <span className="block text-xs font-semibold leading-snug">{opt.label}</span>
                      <span className={`block text-[10px] mt-1 ${active ? 'text-[#0B0B0B]/80' : 'text-[#BDBDBD]'}`}>
                        {opt.isHoliday ? opt.holidayReason || t('checkout.closed') : opt.date}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2: Pickup Slot */}
            <section className="luxury-card rounded-2xl p-3.5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
                <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-[#D4AF37]" />
                {t('checkout.step2')}
              </h2>
              <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-[#BDBDBD]">{t('checkout.step2Desc')}</p>
              {slotsLoading ? (
                <div className="mt-2.5 sm:mt-4 grid sm:grid-cols-2 gap-2 sm:gap-3">
                  {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 sm:h-16 rounded-xl bg-white/5 animate-pulse" />)}
                </div>
              ) : slotsError ? (
                <div className="mt-2.5 sm:mt-4 rounded-xl bg-red-500/10 border border-red-500/30 p-3 sm:p-4 text-xs text-red-300">{slotsError}</div>
              ) : isHolidayDate ? (
                <div className="mt-2.5 sm:mt-4 rounded-xl bg-red-500/10 border border-red-500/30 p-3 sm:p-4 text-xs sm:text-sm text-red-300">
                  {t('checkout.storeClosedDate', { date: pickupDate, reason: holidayReason || t('checkout.closed') })}
                </div>
              ) : (
                <div className="mt-2.5 sm:mt-4 grid sm:grid-cols-2 gap-2 sm:gap-3">
                  {slots.map((slot) => {
                    const selected = selectedSlotId === slot.id;
                    const disabled = !slot.is_available;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setSelectedSlotId(slot.id)}
                        className={`rounded-xl p-2.5 sm:p-3.5 text-left border transition-all ${
                          disabled
                            ? 'bg-[#0B0B0B]/50 border-white/10 text-[#BDBDBD]/45 cursor-not-allowed'
                            : selected
                            ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                            : 'bg-[#0B0B0B] border-[#D4AF37]/25 text-white hover:border-[#F5D76E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold">{slot.label}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                        </div>
                        <span className={`block text-[11px] mt-1 ${disabled ? 'text-red-400/70' : selected ? 'text-[#0B0B0B]/80 font-semibold' : 'text-emerald-400'}`}>
                          {slot.is_expired ? t('checkout.slotClosedToday') : slot.remaining_capacity <= 0 ? t('checkout.slotFull') : t('checkout.slotsLeft', { remaining: slot.remaining_capacity, max: slot.max_capacity })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 3: Contact + Loyalty & Promo */}
            <section className="luxury-card rounded-2xl p-3.5 sm:p-6 space-y-3 sm:space-y-4">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
                <User className="h-4 w-4 sm:h-5 sm:w-5 text-[#D4AF37]" />
                {t('checkout.step3')}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#BDBDBD]">{t('checkout.step3Desc')}</p>

              <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label htmlFor="guest-name" className="block text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1 sm:mb-1.5">
                    {t('checkout.fullName')}
                  </label>
                  <input
                    id="guest-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={t('checkout.fullNamePlaceholder')}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 sm:px-4 py-2 sm:py-3 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="guest-mobile" className="block text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1 sm:mb-1.5">
                    {t('checkout.mobileNumber')}
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 sm:left-3.5 text-sm font-semibold text-[#D4AF37]">+91</span>
                    <input
                      id="guest-mobile"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={customerMobile}
                      onChange={(e) => setCustomerMobile(cleanMobileDigits(e.target.value))}
                      placeholder="9876543210"
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 pl-11 sm:pl-12 pr-3 sm:pr-4 py-2 sm:py-3 text-sm text-white"
                    />
                  </div>
                  {customerMobile.length > 0 && !mobileValid && (
                    <p className="mt-1 text-[11px] text-amber-300">{t('checkout.mobileHint')}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="guest-email" className="block text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1 sm:mb-1.5">
                  {t('checkout.emailLabel')}{' '}
                  <span className="normal-case font-normal text-[#BDBDBD]">
                    {paymentMethod === 'payu_online' && isPayuOnlineEnabled
                      ? t('checkout.emailRequiredTag')
                      : t('checkout.emailOptionalTag')}
                  </span>
                </label>
                <input
                  id="guest-email"
                  type="email"
                  required={paymentMethod === 'payu_online' && isPayuOnlineEnabled}
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="customer@example.com"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 sm:px-4 py-2 sm:py-3 text-sm text-white"
                />
                {trimmedEmail.length > 0 && !emailSyntaxValid && (
                  <p className="mt-1 text-[11px] text-amber-300">{t('checkout.errEmailInvalid')}</p>
                )}
              </div>

              {/* Coupon & Optional Loyalty Program */}
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#D4AF37]" />
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder={t('cart.couponPlaceholder')}
                      className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/25 pl-9 pr-3 py-2 text-xs text-white uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAppliedCoupon(couponCode.trim().toUpperCase())}
                    className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0B0B]"
                  >
                    {t('cart.applyCoupon')}
                  </button>
                </div>
                {evalRes?.coupon_error && <p className="text-xs text-red-300">{evalRes.coupon_error}</p>}

                {evalRes?.loyalty?.enabled && (
                  <div className="pt-2 border-t border-white/10 space-y-2.5 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-[#F5D76E]">
                      <Award className="h-4 w-4 text-[#D4AF37]" />
                      {t('checkout.loyaltyTitle')}
                    </p>
                    {mobileValid ? (
                      evalRes.loyalty.account_exists ? (
                        <div className="space-y-2">
                          <p className="text-emerald-300">
                            {t('checkout.loyaltyBalanceInfo', {
                              tier: evalRes.loyalty.tier.toUpperCase(),
                              points: evalRes.loyalty.points_balance,
                              worth: formatCurrency(evalRes.loyalty.points_balance * evalRes.loyalty.point_value_inr),
                            })}
                          </p>
                          {evalRes.loyalty.max_redeemable_points > 0 && (
                            <div className="flex items-center gap-3">
                              <label className="text-[#BDBDBD]">
                                {t('checkout.redeemPointsLabel', { max: evalRes.loyalty.max_redeemable_points })}:
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={evalRes.loyalty.max_redeemable_points}
                                value={redeemPoints}
                                onChange={(e) =>
                                  setRedeemPoints(Math.min(evalRes.loyalty!.max_redeemable_points, Math.max(0, Number(e.target.value) || 0)))
                                }
                                className="w-24 rounded-lg bg-[#151515] border border-[#D4AF37]/30 px-2.5 py-1 text-white"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-[#BDBDBD]">
                          {t('checkout.loyaltyNewMember', { mobile: cleanMobileDigits(customerMobile) })}
                        </p>
                      )
                    ) : null}

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        placeholder={t('checkout.referralPlaceholder')}
                        className="rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white uppercase"
                      />
                      <input
                        type="text"
                        maxLength={5}
                        value={birthdayMmdd}
                        onChange={(e) => setBirthdayMmdd(e.target.value)}
                        placeholder={t('checkout.birthdayLabel')}
                        className="rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 sm:gap-2.5 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-2.5 sm:p-3.5 text-xs text-white cursor-pointer">
                <input type="checkbox" checked={whatsappConsent} onChange={(e) => setWhatsappConsent(e.target.checked)} className="h-4 w-4 accent-[#D4AF37] mt-0.5 shrink-0" />
                <span className="flex items-center gap-1.5 leading-relaxed">
                  <MessageCircle className="h-4 w-4 text-[#D4AF37] shrink-0" />
                  {t('checkout.whatsappConsent')}
                </span>
              </label>

              <div>
                <label htmlFor="guest-notes" className="block text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1 sm:mb-1.5">
                  {t('checkout.orderNotes')}
                </label>
                <textarea id="guest-notes" rows={2} value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder={t('checkout.orderNotesPlaceholder')} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 sm:px-4 py-2 sm:py-2.5 text-sm text-white" />
              </div>
            </section>

            {/* Step 4: Payment */}
            <section className="luxury-card rounded-2xl p-3.5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-white">
                <Wallet className="h-4 w-4 sm:h-5 sm:w-5 text-[#D4AF37]" />
                {t('checkout.step4')}
              </h2>
              <div className="mt-2.5 sm:mt-3 space-y-2 sm:space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('pay_at_store');
                    setSubmitError(null);
                  }}
                  className={`w-full text-left rounded-xl p-3 sm:p-4 flex items-start gap-2.5 sm:gap-3 border transition ${
                    paymentMethod === 'pay_at_store' || !isPayuOnlineEnabled
                      ? 'bg-[#0B0B0B] border-[#D4AF37]'
                      : 'bg-[#0B0B0B]/60 border-white/15 hover:border-[#D4AF37]/40'
                  }`}
                >
                  <CheckCircle2
                    className={`h-5 w-5 shrink-0 mt-0.5 ${
                      paymentMethod === 'pay_at_store' || !isPayuOnlineEnabled ? 'text-[#F5D76E]' : 'text-[#777]'
                    }`}
                  />
                  <div>
                    <p className="text-sm font-bold text-[#F5D76E]">{t('checkout.payAtStore')}</p>
                    <p className="mt-0.5 text-xs sm:text-sm text-white">{t('checkout.payAtStoreDesc')}</p>
                    <p className="mt-1 text-xs text-[#BDBDBD]">{t('checkout.payAtStoreMethods')}</p>
                  </div>
                </button>

                {isPayuOnlineEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('payu_online');
                      setSubmitError(null);
                    }}
                    className={`w-full text-left rounded-xl p-3 sm:p-4 flex items-start gap-2.5 sm:gap-3 border transition ${
                      paymentMethod === 'payu_online'
                        ? 'bg-[#0B0B0B] border-[#D4AF37]'
                        : 'bg-[#0B0B0B]/60 border-white/15 hover:border-[#D4AF37]/40'
                    }`}
                  >
                    <CreditCard
                      className={`h-5 w-5 shrink-0 mt-0.5 ${
                        paymentMethod === 'payu_online' ? 'text-[#F5D76E]' : 'text-[#BDBDBD]'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold text-[#F5D76E]">{t('checkout.payViaPayu')}</p>
                      <p className="mt-0.5 text-xs sm:text-sm text-white">{t('checkout.payViaPayuDesc')}</p>
                      <p className="mt-1 text-xs text-[#BDBDBD]">{t('checkout.payViaPayuMethods')}</p>
                    </div>
                  </button>
                )}
              </div>
            </section>
          </div>

          <aside className="lg:col-span-5 luxury-card rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-5 lg:sticky lg:top-28 min-w-0 w-full">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">{t('checkout.reviewTitle')}</h2>

            <div className="max-h-56 sm:max-h-64 overflow-y-auto space-y-2.5 sm:space-y-3 pr-1">
              {items.map((item) => {
                const { cartKey, product, variant, quantity } = item;
                const unitOffer = getEffectiveProductPricing(product, variant).sellingPrice;
                const packLabel = formatWeightLabel(variant ? variant.variant_name : product.quantity_label, currentLang);
                const img = variant?.image_url || product.image_url || '/images/products/rice.jpg';
                return (
                  <div key={cartKey} className="flex items-center justify-between gap-2.5 sm:gap-3 text-xs sm:text-sm">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <img src={img} alt={getLocalizedProductName(product, currentLang)} className="h-9 w-9 sm:h-11 sm:w-11 rounded-lg object-cover border border-[#D4AF37]/20 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{getLocalizedProductName(product, currentLang)}</p>
                        <p className="text-xs text-[#BDBDBD]">
                          <span className="text-[#F5D76E] font-semibold">{packLabel}</span> × {quantity}
                        </p>
                      </div>
                    </div>
                    <span className="font-semibold text-[#F5D76E] shrink-0">{formatCurrency(unitOffer * quantity)}</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 sm:space-y-2 text-xs sm:text-sm border-y border-white/10 py-3 sm:py-4">
              <div className="flex justify-between text-[#BDBDBD]">
                <span>{t('checkout.subtotal', { count: totalItems })}</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-400 text-xs font-semibold">
                <span>{t('checkout.savingsApplied')}</span>
                <span>{t('checkout.savedAmount', { amount: formatCurrency(totalSavings) })}</span>
              </div>
              {promoDiscount > 0 && (
                <div className="flex justify-between text-emerald-400 text-xs font-semibold">
                  <span>{t('checkout.promoDiscountRow')}</span>
                  <span>-{formatCurrency(promoDiscount)}</span>
                </div>
              )}
              {loyaltyDiscount > 0 && (
                <div className="flex justify-between text-emerald-400 text-xs font-semibold">
                  <span>{t('checkout.loyaltyDiscountRow')}</span>
                  <span>-{formatCurrency(loyaltyDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#BDBDBD]">
                <span>{t('checkout.storePickup')}</span>
                <span className="text-emerald-400 font-semibold">{t('cart.free')}</span>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm sm:text-base font-semibold text-white">
                {paymentMethod === 'payu_online' && isPayuOnlineEnabled
                  ? t('checkout.payableOnline')
                  : t('checkout.payableAtStore')}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-[#F5D76E]">{formatCurrency(finalTotal)}</span>
            </div>

            {evalRes?.loyalty && evalRes.loyalty.estimated_points_earned > 0 && (
              <p className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-300">
                {t('checkout.pointsToEarn', { pts: evalRes.loyalty.estimated_points_earned })}
              </p>
            )}

            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-2.5 sm:p-3.5 text-xs text-[#BDBDBD] space-y-1">
              <p className="flex items-center gap-1.5 font-semibold text-white">
                <MapPin className="h-3.5 w-3.5 text-[#D4AF37]" />
                {t('checkout.pickupLocation')}
              </p>
              <p>{settings.address}</p>
            </div>

            {submitError && (
              <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/40 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedSlotId || isHolidayDate || belowMinimum}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting
                ? t('checkout.confirming')
                : paymentMethod === 'payu_online' && isPayuOnlineEnabled
                  ? t('checkout.payOnline')
                  : t('checkout.confirmOrder')}
            </button>
          </aside>
        </form>
      </div>
    </CustomerLayout>
  );
}
