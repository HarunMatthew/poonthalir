import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, Home, LayoutGrid, PackageSearch, User } from 'lucide-react';
import { useWishlist } from '../context/WishlistContext';

export function MobileBottomBar() {
  const { wishlistIds } = useWishlist();
  const { t } = useTranslation();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold transition-all min-w-0 min-h-[44px] ${
      isActive
        ? 'text-[#F5D76E] bg-[#D4AF37]/15'
        : 'text-[#BDBDBD] hover:text-white active:scale-95'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-[#0B0B0B]/95 backdrop-blur-xl border-t border-[#D4AF37]/30 px-1.5 pt-1.5 pb-safe shadow-[0_-8px_24px_rgba(0,0,0,0.6)] no-print"
    >
      <div className="grid grid-cols-5 gap-0.5 max-w-md mx-auto">
        <NavLink to="/" end className={linkClass}>
          <Home className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate max-w-full leading-tight">{t('nav.home')}</span>
        </NavLink>
        <NavLink to="/categories" className={linkClass}>
          <LayoutGrid className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate max-w-full leading-tight">{t('nav.categories')}</span>
        </NavLink>
        <NavLink to="/wishlist" className={linkClass}>
          <div className="relative">
            <Heart className="h-[18px] w-[18px] shrink-0" />
            {wishlistIds.length > 0 && (
              <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4AF37] px-1 text-[9px] font-extrabold text-[#0B0B0B]">
                {wishlistIds.length}
              </span>
            )}
          </div>
          <span className="truncate max-w-full leading-tight">{t('nav.wishlistShort')}</span>
        </NavLink>
        <NavLink to="/track-order" className={linkClass}>
          <PackageSearch className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate max-w-full leading-tight">{t('nav.myOrders')}</span>
        </NavLink>
        <NavLink to="/account" className={linkClass}>
          <User className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate max-w-full leading-tight">{t('nav.account')}</span>
        </NavLink>
      </div>
    </nav>
  );
}
