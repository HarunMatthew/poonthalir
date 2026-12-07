import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, MessageCircle, Phone, Store } from 'lucide-react';
import { BrandMark } from './BrandMark';
import type { StoreSettings } from '../types';
import { buildWhatsAppUrl } from '../lib/utils';

export function Footer({ settings }: { settings: StoreSettings }) {
  const { t, i18n } = useTranslation();
  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#0B0B0B] pt-14 pb-24 lg:pb-12 border-t border-[#D4AF37]/20 no-print">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[#D4AF37]/15">
          <div className="md:col-span-5">
            <BrandMark logoUrl={settings.logo_url} storeName={settings.store_name} size="lg" />
            <p className="mt-4 text-sm text-[#BDBDBD] max-w-sm leading-relaxed">
              {t('brand.tagline')}
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-xs text-[#F5D76E]">
              <Store className="h-4 w-4 text-[#D4AF37]" />
              {t('hero.pickupTag')}
            </div>
            <div className="mt-5 flex items-center gap-3">
              {settings.instagram_url && (
                <a
                  href={settings.instagram_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#151515] border border-[#D4AF37]/30 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                </a>
              )}
              {settings.facebook_url && (
                <a
                  href={settings.facebook_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#151515] border border-[#D4AF37]/30 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                  </svg>
                </a>
              )}
              <a
                href={buildWhatsAppUrl(settings.whatsapp_number, undefined, undefined, i18n.language)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#151515] border border-[#D4AF37]/30 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div className="md:col-span-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
              {t('footer.customerLinks')}
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-[#BDBDBD]">
              <li><Link to="/" className="hover:text-[#F5D76E] transition-colors">{t('nav.home')}</Link></li>
              <li><Link to="/offers" className="hover:text-[#F5D76E] transition-colors">{t('nav.offers')}</Link></li>
              <li><Link to="/products" className="hover:text-[#F5D76E] transition-colors">{t('nav.products')}</Link></li>
              <li><Link to="/categories" className="hover:text-[#F5D76E] transition-colors">{t('nav.categories')}</Link></li>
              <li><Link to="/wishlist" className="hover:text-[#F5D76E] transition-colors">{t('nav.wishlist')}</Link></li>
              <li><Link to="/compare" className="hover:text-[#F5D76E] transition-colors">{t('nav.compare')}</Link></li>
              <li><Link to="/rewards" className="hover:text-[#F5D76E] transition-colors">{t('nav.rewards')}</Link></li>
              <li><Link to="/track-order" className="hover:text-[#F5D76E] transition-colors">{t('nav.trackOrder')}</Link></li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
              {t('footer.pickupCounter')}
            </h4>
            <div className="mt-4 space-y-2.5 text-sm text-[#BDBDBD]">
              <p className="flex items-start gap-2 leading-relaxed">
                <MapPin className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>{settings.address}</span>
              </p>
              <p className="flex items-center gap-2 text-white">
                <Phone className="h-4 w-4 text-[#D4AF37]" />
                {settings.phone}
              </p>
              <p className="text-xs text-[#BDBDBD]">{settings.opening_hours}</p>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#BDBDBD]">
          <div className="text-center sm:text-left space-y-0.5">
            <p>{t('footer.rights', { year, storeName: settings.store_name })}</p>
            {(settings.legal_name || settings.gstin) && (
              <p className="text-[11px] text-[#9E9E9E]">
                {settings.legal_name ? `Registered Business: ${settings.legal_name}` : ''}
                {settings.legal_name && settings.gstin ? ' · ' : ''}
                {settings.gstin ? `GSTIN: ${settings.gstin}` : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link to="/about" className="hover:text-[#F5D76E] transition-colors">About Us</Link>
            <Link to="/contact" className="hover:text-[#F5D76E] transition-colors">Contact Us</Link>
            <Link to="/terms" className="hover:text-[#F5D76E] transition-colors">Terms &amp; Conditions</Link>
            <Link to="/shipping-policy" className="hover:text-[#F5D76E] transition-colors">Shipping &amp; Delivery</Link>
            <Link to="/refund-policy" className="hover:text-[#F5D76E] transition-colors">Refunds &amp; Cancellations</Link>
            <Link to="/privacy-policy" className="hover:text-[#F5D76E] transition-colors">Privacy Policy</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
