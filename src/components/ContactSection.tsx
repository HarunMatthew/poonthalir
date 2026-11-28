import { useTranslation } from 'react-i18next';
import { Clock, ExternalLink, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { StoreSettings } from '../types';
import { buildWhatsAppUrl } from '../lib/utils';

export function ContactSection({ settings }: { settings: StoreSettings }) {
  const { t, i18n } = useTranslation();
  const mapsUrl =
    settings.maps_url || `https://maps.google.com/?q=${encodeURIComponent(settings.address)}`;

  return (
    <section id="contact" className="py-16 sm:py-20 bg-[#101010] border-b border-[#D4AF37]/15">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('contact.visit')}
          </p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('contact.title')}
          </h2>
          <p className="mt-2 text-sm text-[#BDBDBD]">{t('contact.subtitle')}</p>
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
            <div className="luxury-card rounded-2xl p-5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-[#D4AF37]">
                {t('contact.address')}
              </h3>
              <p className="mt-1.5 text-sm text-white leading-relaxed">{settings.address}</p>
            </div>

            <div className="luxury-card rounded-2xl p-5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <Phone className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-[#D4AF37]">
                {t('contact.phone')}
              </h3>
              <a
                href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                className="mt-1.5 block text-sm font-medium text-white hover:text-[#F5D76E] transition-colors"
              >
                {settings.phone}
              </a>
              {settings.email && (
                <a
                  href={`mailto:${settings.email}`}
                  className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#BDBDBD] hover:text-[#F5D76E]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {settings.email}
                </a>
              )}
            </div>

            <div className="luxury-card rounded-2xl p-5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <Clock className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-[#D4AF37]">
                {t('contact.timings')}
              </h3>
              <p className="mt-1.5 text-sm text-white leading-relaxed">{settings.opening_hours}</p>
            </div>

            <div className="luxury-card rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-[#D4AF37]">
                  {t('contact.whatsappDesk')}
                </h3>
                <p className="mt-1.5 text-xs text-[#BDBDBD]">{t('contact.whatsappDesc')}</p>
              </div>
              <a
                href={buildWhatsAppUrl(settings.whatsapp_number, undefined, undefined, i18n.language)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                {t('contact.chatWhatsapp')}
              </a>
            </div>
          </div>

          <div className="lg:col-span-6 luxury-card rounded-2xl overflow-hidden flex flex-col justify-between p-6 sm:p-8 relative">
            <div
              className="absolute inset-0 opacity-15 pointer-events-none"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 70% 30%, rgba(212,175,55,0.45), transparent 60%), linear-gradient(to right, rgba(212,175,55,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(212,175,55,0.12) 1px, transparent 1px)',
                backgroundSize: '100% 100%, 36px 36px, 36px 36px',
              }}
            />

            <div className="relative">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/40 bg-[#0B0B0B] px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-[#F5D76E]">
                <MapPin className="h-3.5 w-3.5" />
                {t('contact.mapsLabel')}
              </span>
              <h3 className="mt-4 font-display text-2xl sm:text-3xl font-bold text-white">
                {settings.store_name}
              </h3>
              <p className="mt-2 text-sm text-[#BDBDBD] max-w-md leading-relaxed">
                {settings.address}
              </p>
            </div>

            <div className="relative mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0B0B0B]/90 border border-[#D4AF37]/25 p-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#D4AF37] font-semibold">
                  {t('contact.parking')}
                </p>
                <p className="text-xs text-[#BDBDBD] mt-0.5">{settings.opening_hours}</p>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37] bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors shrink-0"
              >
                {t('contact.openMaps')}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
