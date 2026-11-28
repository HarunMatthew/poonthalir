import { BadgePercent, Leaf, ShieldCheck, Truck } from 'lucide-react';
import type { StoreSettings } from '../types';

const PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Certified Purity',
    description: 'Every grain, cold-pressed oil, and dairy jar undergoes strict batch quality verification.',
  },
  {
    icon: BadgePercent,
    title: 'Transparent Monthly Savings',
    description: 'Real markdowns published every month with clear expiry dates and zero hidden conditions.',
  },
  {
    icon: Leaf,
    title: 'Curated Freshness',
    description: 'Direct partnerships with heritage mills, estates, and trusted household brands.',
  },
  {
    icon: Truck,
    title: 'Instant WhatsApp Concierge',
    description: 'Reserve monthly bundles or ask availability directly with our store counter in one tap.',
  },
];

export function AboutSection({ settings }: { settings: StoreSettings }) {
  return (
    <section id="about" className="py-16 sm:py-20 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
              Our Heritage & Promise
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
              The Gold Standard of <span className="text-[#F5D76E]">Everyday Shopping</span>
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#BDBDBD] leading-relaxed">
              At <strong className="text-white">{settings.store_name}</strong>, we believe monthly
              grocery shopping should feel effortless, dignified, and deeply rewarding. From aged
              reserve grains to farm-fresh dairy and personal care luxuries, every aisle is curated
              for families who refuse to compromise on quality or value.
            </p>
            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#D4AF37]/20 pt-6">
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#F5D76E]">100%</p>
                <p className="text-xs text-[#BDBDBD] mt-0.5">Authentic Brands</p>
              </div>
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#F5D76E]">Up to 45%</p>
                <p className="text-xs text-[#BDBDBD] mt-0.5">Monthly Savings</p>
              </div>
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#F5D76E]">7 Days</p>
                <p className="text-xs text-[#BDBDBD] mt-0.5">Open Weekly</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
            {PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="luxury-card rounded-2xl p-5 sm:p-6">
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
