import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Award,
  ChevronDown,
  Clock,
  Heart,
  MapPin,
  Menu,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { LanguageSelector } from './LanguageSelector';
import type { StoreSettings } from '../types';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useStorefront } from '../context/StorefrontContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import {
  formatCurrency,
  formatWeightLabel,
  getLocalizedCategoryName,
  getLocalizedProductName,
  isProductAvailableForSale,
  searchProductScore,
} from '../lib/utils';

const RECENT_SEARCHES_KEY = 'poonthalir_recent_searches_v1';

interface HeaderProps {
  settings: StoreSettings;
}

export function Header({ settings }: HeaderProps) {
  const { t, i18n } = useTranslation();
  const { totalItems } = useCart();
  const { wishlistIds, compareIds } = useWishlist();
  const { products, categories } = useStorefront();
  const { customer, addresses, selectedLocation, setSelectedLocation } = useCustomerAuth();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [customAreaInput, setCustomAreaInput] = useState('');

  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...recentSearches.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    setRecentSearches(next);
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const clearSearchHistory = () => {
    setRecentSearches([]);
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // Ignore
    }
  };

  const navLinks = [
    { label: t('nav.home'), to: '/' },
    { label: t('nav.offers'), to: '/offers' },
    { label: t('nav.products'), to: '/products' },
    { label: t('nav.categories'), to: '/categories' },
    { label: t('nav.rewards'), to: '/rewards' },
    { label: t('nav.trackOrder'), to: '/track-order' },
  ];

  // Debounced typo-tolerant ranked suggestions
  const suggestions = useMemo(() => {
    const q = debouncedQuery;
    if (!q) return [];
    return products
      .filter((p) => isProductAvailableForSale(p))
      .map((p) => ({ p, score: searchProductScore(p, q, i18n.language) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((entry) => entry.p);
  }, [products, debouncedQuery, i18n.language]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) saveRecentSearch(trimmed);
    setSearchOpen(false);
    setShowSuggestions(false);
    setMobileMenuOpen(false);
    navigate(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products');
  };

  const handleSelectRecent = (term: string) => {
    setQuery(term);
    saveRecentSearch(term);
    setSearchOpen(false);
    setShowSuggestions(false);
    navigate(`/products?q=${encodeURIComponent(term)}`);
  };

  const displayLocation = selectedLocation || settings.address.split(',').slice(0, 2).join(', ');

  return (
    <header className="sticky top-0 z-50 bg-[#0B0B0B]/95 backdrop-blur-xl border-b border-[#D4AF37]/25 no-print">
      {/* Store Pickup / Location Strip + Mobile Language Switcher */}
      <div className="bg-[#151515] border-b border-[#D4AF37]/15 py-1.5 px-3 sm:px-6">
        <div className="mx-auto max-w-7xl flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setLocationModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#F5D76E] hover:text-white transition-colors truncate min-w-0 text-left"
          >
            <MapPin className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
            <span className="truncate">{displayLocation}</span>
            <ChevronDown className="h-3 w-3 text-[#D4AF37] shrink-0" />
          </button>
          <div className="shrink-0 lg:hidden">
            <LanguageSelector compact />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 sm:h-20 items-center justify-between gap-2 sm:gap-4">
          <Link to="/" className="focus:outline-none min-w-0 shrink" onClick={() => setMobileMenuOpen(false)}>
            <BrandMark logoUrl={settings.logo_url} storeName={settings.store_name} />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-3 xl:gap-5 min-w-0" aria-label="Primary Navigation">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `text-xs xl:text-sm font-medium tracking-wide transition-colors whitespace-nowrap ${
                    isActive ? 'text-[#F5D76E]' : 'text-[#BDBDBD] hover:text-[#F5D76E]'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="hidden lg:block xl:hidden">
              <LanguageSelector compact />
            </div>
            <div className="hidden xl:block">
              <LanguageSelector />
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen((prev) => !prev)}
              aria-label={t('nav.searchBtn')}
              className="hidden lg:inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#151515] text-[#F5D76E] hover:border-[#F5D76E] transition-colors"
            >
              <Search className="h-4 w-4" />
            </button>

            <Link
              to="/compare"
              aria-label={t('nav.compare')}
              className="hidden sm:inline-flex relative h-10 w-10 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#151515] text-[#F5D76E] hover:border-[#F5D76E] transition-colors"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {compareIds.length > 0 && (
                <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4AF37] px-1 text-[10px] font-extrabold text-[#0B0B0B]">
                  {compareIds.length}
                </span>
              )}
            </Link>

            <Link
              to="/wishlist"
              aria-label={t('nav.wishlist')}
              className="hidden sm:inline-flex relative h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#151515] text-[#F5D76E] hover:border-[#F5D76E] transition-colors"
            >
              <Heart className="h-4 w-4" />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4AF37] px-1 text-[10px] font-extrabold text-[#0B0B0B]">
                  {wishlistIds.length}
                </span>
              )}
            </Link>

            <Link
              to="/account"
              aria-label={t('nav.account')}
              className="hidden lg:inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#151515] text-[#F5D76E] hover:border-[#F5D76E] transition-colors"
              title={customer ? customer.name : t('nav.account')}
            >
              <User className="h-4 w-4" />
            </Link>

            <Link
              to="/cart"
              aria-label={`${t('nav.cart')} (${totalItems})`}
              className="relative inline-flex h-9 sm:h-10 items-center gap-1.5 sm:gap-2 rounded-full border border-[#D4AF37]/45 bg-[#151515] px-2.5 sm:px-3.5 text-sm font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">{t('nav.cart')}</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#D4AF37] px-1.5 text-[11px] font-extrabold text-[#0B0B0B]">
                {totalItems}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#151515] text-white hover:border-[#D4AF37]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Always-Visible Mobile Search Bar + Expandable Desktop Smart Search */}
        <div className={`${searchOpen ? 'block' : 'lg:hidden'} pb-3 pt-1 lg:border-t lg:border-[#D4AF37]/10 relative`}>
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4AF37]" />
              <input
                type="search"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 200)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder={t('nav.searchPlaceholder')}
                className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/35 pl-9 pr-8 py-2 text-xs sm:text-sm text-white placeholder-[#BDBDBD]/60 focus:outline-none focus:border-[#F5D76E]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="rounded-xl bg-[#D4AF37] px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] shrink-0 min-h-[36px]"
            >
              {t('nav.searchBtn')}
            </button>
          </form>

          {showSuggestions && (
            <div className="absolute left-0 right-0 z-50 mt-2 rounded-xl bg-[#151515] border border-[#D4AF37]/35 shadow-2xl overflow-hidden divide-y divide-white/5 max-h-[70vh] overflow-y-auto">
              {!debouncedQuery && recentSearches.length > 0 && (
                <div className="p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]">
                      {t('search.recentSearches')}
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={clearSearchHistory}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#BDBDBD] hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t('search.clearHistory')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelectRecent(term)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0B0B0B] border border-[#D4AF37]/25 px-2.5 py-1.5 text-xs text-white hover:border-[#F5D76E]"
                      >
                        <Clock className="h-3 w-3 text-[#D4AF37]" />
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {debouncedQuery && suggestions.length > 0 && (
                <>
                  <p className="px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]">
                    {t('nav.suggestions')}
                  </p>
                  {suggestions.map((p) => (
                    <Link
                      key={p.id}
                      to={`/products/${p.id}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        saveRecentSearch(debouncedQuery);
                        setSearchOpen(false);
                        setShowSuggestions(false);
                        setQuery('');
                      }}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.image_url || '/images/products/rice.jpg'}
                          alt={p.name}
                          className="h-9 w-9 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {getLocalizedProductName(p, i18n.language)}
                          </p>
                          <p className="text-xs text-[#BDBDBD] truncate">
                            {p.brand} • {formatWeightLabel(p.quantity_label, i18n.language)}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-[#F5D76E] shrink-0">
                        {formatCurrency(p.offer_price)}
                      </span>
                    </Link>
                  ))}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleSearchSubmit}
                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#F5D76E] hover:bg-[#D4AF37]/10"
                  >
                    {t('nav.viewAllResults', { query: debouncedQuery })}
                  </button>
                </>
              )}

              {debouncedQuery && suggestions.length === 0 && (
                <div className="p-4 space-y-2.5">
                  <p className="text-xs text-[#BDBDBD]">
                    {t('search.noResultsHint', { query: debouncedQuery })}
                  </p>
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.slice(0, 5).map((cat) => (
                        <Link
                          key={cat.id}
                          to={`/products?category=${encodeURIComponent(cat.slug)}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSearchOpen(false);
                            setShowSuggestions(false);
                          }}
                          className="rounded-lg bg-[#0B0B0B] border border-[#D4AF37]/25 px-2.5 py-1 text-[11px] font-medium text-[#F5D76E] hover:border-[#F5D76E]"
                        >
                          {getLocalizedCategoryName(cat, i18n.language)}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#D4AF37]/20 bg-[#0B0B0B]/98 px-4 py-4 space-y-2 max-h-[75vh] overflow-y-auto">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <span className="text-xs font-semibold text-[#BDBDBD]">{t('nav.languageLabel')}</span>
            <LanguageSelector />
          </div>
          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block rounded-xl px-4 py-3 text-base font-medium transition-colors ${
                  isActive
                    ? 'bg-[#D4AF37]/15 text-[#F5D76E] border border-[#D4AF37]/30'
                    : 'text-[#BDBDBD] hover:bg-[#151515] hover:text-[#F5D76E]'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <NavLink
              to="/wishlist"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/25 bg-[#151515] px-3 py-3 text-xs font-semibold text-[#F5D76E]"
            >
              <Heart className="h-4 w-4" />
              {t('nav.wishlist')} ({wishlistIds.length})
            </NavLink>
            <NavLink
              to="/compare"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/25 bg-[#151515] px-3 py-3 text-xs font-semibold text-[#F5D76E]"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {t('nav.compare')} ({compareIds.length})
            </NavLink>
          </div>
          <NavLink
            to="/account"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-4 py-3 text-sm font-semibold text-[#F5D76E]"
          >
            <User className="h-4 w-4" />
            {customer ? customer.name : t('nav.account')}
          </NavLink>
          <NavLink
            to="/rewards"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-4 py-3 text-sm font-semibold text-[#F5D76E]"
          >
            <Award className="h-4 w-4" />
            {t('nav.rewards')}
          </NavLink>
        </div>
      )}

      {/* Location / Store Pickup Selector Modal */}
      {locationModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('location.title')}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#151515] border border-[#D4AF37]/35 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#D4AF37]" />
                {t('location.title')}
              </h2>
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#0B0B0B] text-[#BDBDBD] hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedLocation('');
                setLocationModalOpen(false);
              }}
              className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                !selectedLocation ? 'border-[#D4AF37] bg-[#D4AF37]/10' : 'border-white/10 bg-[#0B0B0B]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#F5D76E]">
                <Store className="h-4 w-4" />
                {t('location.storePickupDefault')}
              </div>
              <p className="mt-1 text-xs text-[#BDBDBD]">{settings.address}</p>
            </button>

            {addresses.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  {t('location.savedAddresses')}
                </p>
                {addresses.map((addr) => {
                  const label = `${addr.area || addr.addressLine}, ${addr.city}`;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => {
                        setSelectedLocation(label);
                        setLocationModalOpen(false);
                      }}
                      className={`w-full text-left rounded-xl border p-3 transition-colors ${
                        selectedLocation === label
                          ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                          : 'border-white/10 bg-[#0B0B0B]'
                      }`}
                    >
                      <p className="text-xs font-bold text-white">{addr.label}</p>
                      <p className="text-xs text-[#BDBDBD] truncate">
                        {addr.addressLine}, {addr.area}, {addr.city} - {addr.pincode}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customAreaInput.trim()) {
                  setSelectedLocation(customAreaInput.trim());
                  setCustomAreaInput('');
                  setLocationModalOpen(false);
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={customAreaInput}
                onChange={(e) => setCustomAreaInput(e.target.value)}
                placeholder={t('location.enterAreaPlaceholder')}
                className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2.5 text-xs text-white placeholder-[#BDBDBD]/60 focus:outline-none focus:border-[#F5D76E]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#0B0B0B] hover:bg-[#F5D76E]"
              >
                {t('location.apply')}
              </button>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
