import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  LogOut,
  MapPin,
  PackageSearch,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { cleanMobileDigits, isValidIndianMobile } from '../lib/utils';

export function AccountPage() {
  const { t } = useTranslation();
  const {
    customer,
    loading,
    addresses,
    loginCustomer,
    registerCustomer,
    logoutCustomer,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
  } = useCustomerAuth();
  const { wishlistIds } = useWishlist();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrMobile, setAddrMobile] = useState('');
  const [addrLine, setAddrLine] = useState('');
  const [addrArea, setAddrArea] = useState('');
  const [addrCity, setAddrCity] = useState('Coimbatore');
  const [addrPincode, setAddrPincode] = useState('');
  const [addrError, setAddrError] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (mode === 'register') {
      if (name.trim().length < 2) {
        setAuthError(t('account.nameRequired'));
        return;
      }
      const cleanMob = cleanMobileDigits(mobile);
      if (cleanMob && !isValidIndianMobile(cleanMob)) {
        setAuthError(t('checkout.mobileInvalid'));
        return;
      }
    }
    if (!email.trim() || password.length < 6) {
      setAuthError(t('account.emailPasswordRequired'));
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginCustomer(email.trim(), password);
        showToast(t('account.loginSuccess'), 'success');
      } else {
        await registerCustomer({
          name: name.trim(),
          email: email.trim(),
          password,
          mobile: cleanMobileDigits(mobile) || undefined,
        });
        showToast(t('account.registerSuccess'), 'success');
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : t('account.authFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAddress = (e: React.FormEvent) => {
    e.preventDefault();
    setAddrError(null);
    const cleanMob = cleanMobileDigits(addrMobile || customer?.mobile || '');
    if (!addrLine.trim() || !addrArea.trim() || !/^\d{6}$/.test(addrPincode.trim())) {
      setAddrError(t('account.addressValidation'));
      return;
    }
    if (cleanMob && !isValidIndianMobile(cleanMob)) {
      setAddrError(t('checkout.mobileInvalid'));
      return;
    }
    saveAddress({
      label: addrLabel.trim() || 'Home',
      recipientName: addrRecipient.trim() || customer?.name || '',
      mobile: cleanMob,
      addressLine: addrLine.trim(),
      area: addrArea.trim(),
      city: addrCity.trim() || 'Coimbatore',
      pincode: addrPincode.trim(),
      isDefault: addresses.length === 0,
    });
    setAddrLine('');
    setAddrArea('');
    setAddrPincode('');
    setShowAddressForm(false);
    showToast(t('account.addressSaved'), 'success');
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('account.subtitle')}
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('account.title')}
          </h1>
        </div>

        {loading ? (
          <div className="luxury-card rounded-2xl p-8 animate-pulse h-48" />
        ) : customer ? (
          <div className="space-y-6">
            {/* Profile Card */}
            <section className="luxury-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F5D76E]">
                  <User className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-white truncate">{customer.name}</h2>
                  <p className="text-xs text-[#BDBDBD] truncate">{customer.email}</p>
                  {customer.mobile && (
                    <p className="text-xs text-[#F5D76E] mt-0.5">+91 {customer.mobile}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await logoutCustomer();
                  showToast(t('account.loggedOut'), 'info');
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-200 hover:bg-red-500/20 min-h-[44px] shrink-0"
              >
                <LogOut className="h-4 w-4" />
                {t('account.logout')}
              </button>
            </section>

            {/* Quick Account Shortcuts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Link
                to="/track-order"
                className="luxury-card rounded-2xl p-4 flex items-center gap-3 hover:border-[#F5D76E] transition-colors"
              >
                <PackageSearch className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-sm font-bold text-white">{t('nav.myOrders')}</p>
                  <p className="text-xs text-[#BDBDBD]">{t('account.ordersHint')}</p>
                </div>
              </Link>
              <Link
                to="/wishlist"
                className="luxury-card rounded-2xl p-4 flex items-center gap-3 hover:border-[#F5D76E] transition-colors"
              >
                <Heart className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-sm font-bold text-white">
                    {t('nav.wishlist')} ({wishlistIds.length})
                  </p>
                  <p className="text-xs text-[#BDBDBD]">{t('account.wishlistHint')}</p>
                </div>
              </Link>
              <Link
                to="/rewards"
                className="luxury-card rounded-2xl p-4 flex items-center gap-3 hover:border-[#F5D76E] transition-colors"
              >
                <Award className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-sm font-bold text-white">{t('nav.rewards')}</p>
                  <p className="text-xs text-[#BDBDBD]">{t('account.rewardsHint')}</p>
                </div>
              </Link>
            </div>
          </div>
        ) : (
          /* Customer Login / Register Form */
          <section className="luxury-card rounded-2xl p-5 sm:p-7 max-w-lg">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0B0B] p-1 mb-5 border border-[#D4AF37]/20">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setAuthError(null);
                }}
                className={`rounded-lg py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                  mode === 'login' ? 'bg-[#D4AF37] text-[#0B0B0B]' : 'text-[#BDBDBD] hover:text-white'
                }`}
              >
                {t('account.loginTab')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setAuthError(null);
                }}
                className={`rounded-lg py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                  mode === 'register' ? 'bg-[#D4AF37] text-[#0B0B0B]' : 'text-[#BDBDBD] hover:text-white'
                }`}
              >
                {t('account.registerTab')}
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#BDBDBD] mb-1">
                      {t('checkout.fullName')} *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder={t('checkout.namePlaceholder')}
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#BDBDBD] mb-1">
                      {t('checkout.mobileNumber')}
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder={t('checkout.mobilePlaceholder')}
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#BDBDBD] mb-1">
                  {t('account.emailLabel')} *
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="name@example.com"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#BDBDBD] mb-1">
                  {t('account.passwordLabel')} *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="••••••"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 pl-3.5 pr-10 py-2.5 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <p role="alert" className="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs text-red-200">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-60 min-h-[44px]"
              >
                {submitting
                  ? t('account.pleaseWait')
                  : mode === 'login'
                  ? t('account.loginBtn')
                  : t('account.registerBtn')}
              </button>
            </form>
          </section>
        )}

        {/* Saved Addresses Section (Available for both logged-in & returning customers) */}
        <section className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#D4AF37]" />
              {t('location.savedAddresses')}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddressForm((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#0B0B0B] px-3 py-2 text-xs font-bold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('account.addAddress')}
            </button>
          </div>

          {showAddressForm && (
            <form onSubmit={handleSaveAddress} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder={t('account.addressLabelPlaceholder')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={addrRecipient}
                  onChange={(e) => setAddrRecipient(e.target.value)}
                  placeholder={t('checkout.fullName')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={addrMobile}
                  onChange={(e) => setAddrMobile(e.target.value)}
                  placeholder={t('checkout.mobileNumber')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={addrLine}
                onChange={(e) => setAddrLine(e.target.value)}
                required
                placeholder={t('account.streetPlaceholder')}
                className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={addrArea}
                  onChange={(e) => setAddrArea(e.target.value)}
                  required
                  placeholder={t('account.areaPlaceholder')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  required
                  placeholder={t('account.cityPlaceholder')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={addrPincode}
                  onChange={(e) => setAddrPincode(e.target.value)}
                  required
                  placeholder={t('account.pincodePlaceholder')}
                  className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                />
              </div>
              {addrError && <p className="text-xs text-red-300">{addrError}</p>}
              <button
                type="submit"
                className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0B0B] hover:bg-[#F5D76E]"
              >
                {t('account.saveAddressBtn')}
              </button>
            </form>
          )}

          {addresses.length === 0 ? (
            <p className="text-xs text-[#BDBDBD]">{t('account.noAddresses')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    addr.isDefault ? 'border-[#D4AF37] bg-[#D4AF37]/8' : 'border-white/10 bg-[#0B0B0B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F5D76E] flex items-center gap-1.5">
                      {addr.label}
                      {addr.isDefault && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                    </span>
                    <div className="flex items-center gap-2">
                      {!addr.isDefault && (
                        <button
                          type="button"
                          onClick={() => setDefaultAddress(addr.id)}
                          className="text-[11px] text-[#F5D76E] hover:underline"
                        >
                          {t('account.setDefault')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteAddress(addr.id)}
                        aria-label="Delete address"
                        className="text-[#BDBDBD] hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-white font-medium">{addr.recipientName}</p>
                  <p className="text-xs text-[#BDBDBD]">
                    {addr.addressLine}, {addr.area}, {addr.city} - {addr.pincode}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </CustomerLayout>
  );
}

