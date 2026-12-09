import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CustomerAuthProvider } from './context/CustomerAuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { StorefrontProvider } from './context/StorefrontContext';
import { IntroScreen } from './components/IntroScreen';
import { StorefrontPage } from './pages/StorefrontPage';
import { OffersPage } from './pages/OffersPage';
import { ProductsPage } from './pages/ProductsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { CashfreeReturnPage } from './pages/CashfreeReturnPage';
import { PayuReturnPage } from './pages/PayuReturnPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { AccountPage } from './pages/AccountPage';
import {
  AboutUsPage,
  ContactUsPage,
  PrivacyPolicyPage,
  RefundPolicyPage,
  ShippingDeliveryPage,
  TermsPage,
} from './pages/PolicyPages';

const WishlistPage = lazy(() => import('./pages/WishlistPage').then((m) => ({ default: m.WishlistPage })));
const ComparePage = lazy(() => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const RewardsPage = lazy(() => import('./pages/RewardsPage').then((m) => ({ default: m.RewardsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

function PageLoader() {
  return (
    <div className="min-h-screen bg-[#0B0B0B] flex items-center justify-center">
      <div className="h-8 w-8 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin" />
    </div>
  );
}

// In-memory per-page-load guard: resets on every browser open/refresh,
// but prevents duplicate or replayed animations during internal SPA navigation.
let introStartedThisPageLoad = false;

function shouldPlayIntroOnLoad(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (introStartedThisPageLoad) return false;
    if (window.location.pathname.startsWith('/pay/')) return false;
    if (
      window.location.pathname === '/about' ||
      window.location.pathname === '/about-us' ||
      window.location.pathname === '/contact' ||
      window.location.pathname === '/terms' ||
      window.location.pathname === '/shipping-policy' ||
      window.location.pathname === '/shipping-and-delivery' ||
      window.location.pathname === '/delivery-policy' ||
      window.location.pathname === '/refund-policy' ||
      window.location.pathname === '/refunds-and-cancellations' ||
      window.location.pathname === '/privacy-policy'
    ) {
      return false;
    }
    if (navigator.webdriver) return false;
    if (/bot|crawl|spider|headless|lighthouse|cashfree|payu|slurp|bingpreview/i.test(navigator.userAgent || '')) {
      return false;
    }
    introStartedThisPageLoad = true;
    return true;
  } catch {
    return false;
  }
}

function CustomerRoutes() {
  const [showIntro, setShowIntro] = useState<boolean>(() => shouldPlayIntroOnLoad());

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  useEffect(() => {
    if (!showIntro) return;
    // Fail-safe guard so the homepage is never blocked
    const failSafeTimer = window.setTimeout(() => {
      setShowIntro(false);
    }, 4500);
    return () => window.clearTimeout(failSafeTimer);
  }, [showIntro]);

  return (
    <StorefrontProvider>
      <CustomerAuthProvider>
        {showIntro && <IntroScreen onComplete={handleIntroComplete} />}
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<StorefrontPage />} />
            <Route path="/offers" element={<OffersPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/rewards" element={<RewardsPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/pay/upi/:orderNumber" element={<Navigate to="/track-order" replace />} />
            <Route path="/pay/payu/return" element={<PayuReturnPage />} />
            <Route path="/pay/cashfree/return" element={<CashfreeReturnPage />} />
            <Route path="/order-confirmation/:orderNumber" element={<OrderConfirmationPage />} />
            <Route path="/track-order" element={<TrackOrderPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/about" element={<AboutUsPage />} />
            <Route path="/about-us" element={<AboutUsPage />} />
            <Route path="/contact" element={<ContactUsPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/shipping-policy" element={<ShippingDeliveryPage />} />
            <Route path="/shipping-and-delivery" element={<ShippingDeliveryPage />} />
            <Route path="/delivery-policy" element={<ShippingDeliveryPage />} />
            <Route path="/refund-policy" element={<RefundPolicyPage />} />
            <Route path="/refunds-and-cancellations" element={<RefundPolicyPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </CustomerAuthProvider>
    </StorefrontProvider>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <WishlistProvider>
          <CartProvider>
            <BrowserRouter>
              <ScrollToTop />
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="/admin/whatsapp" element={<AdminPage initialTab="whatsapp" />} />
                  <Route path="/*" element={<CustomerRoutes />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </CartProvider>
        </WishlistProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
