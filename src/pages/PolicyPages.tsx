import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, FileText, Mail, MapPin, MessageCircle, Phone, RefreshCw, ShieldCheck } from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import { buildWhatsAppUrl } from '../lib/utils';

export const ContactUsPage: React.FC = () => {
  const { settings } = useStorefront();

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14 space-y-6">
        <div className="luxury-card rounded-2xl p-6 sm:p-8 border border-[#D4AF37]/30 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
              <Phone className="h-3.5 w-3.5" />
              Customer Support
            </span>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-white">Contact Us</h1>
            <p className="mt-2 text-sm text-[#BDBDBD]">
              Reach out to {settings.store_name} for order inquiries, pickup assistance, product availability, or payment support.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Store Pickup Address</p>
              <p className="flex items-start gap-2 text-white leading-relaxed">
                <MapPin className="h-4 w-4 text-[#D4AF37] shrink-0 mt-1" />
                <span>
                  <strong className="block text-[#F5D76E]">{settings.store_name}</strong>
                  {settings.address}
                </span>
              </p>
            </div>

            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Direct Contact</p>
              <p className="flex items-center gap-2 text-white">
                <Phone className="h-4 w-4 text-[#D4AF37] shrink-0" />
                <a href={`tel:${settings.phone}`} className="hover:text-[#F5D76E]">
                  {settings.phone}
                </a>
              </p>
              <p className="flex items-center gap-2 text-white">
                <Mail className="h-4 w-4 text-[#D4AF37] shrink-0" />
                <a href={`mailto:${settings.email}`} className="hover:text-[#F5D76E] break-all">
                  {settings.email}
                </a>
              </p>
              <p className="flex items-center gap-2 text-[#BDBDBD] text-xs">
                <Clock className="h-4 w-4 text-[#D4AF37] shrink-0" />
                <span>{settings.opening_hours}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={buildWhatsAppUrl(settings.whatsapp_number)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
            >
              <MessageCircle className="h-4 w-4" />
              Chat on WhatsApp
            </a>
            <Link
              to="/track-order"
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/35 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37]/10"
            >
              Track Your Order
            </Link>
          </div>
        </div>
      </div>
    </CustomerLayout>
  );
};

export const TermsPage: React.FC = () => {
  const { settings } = useStorefront();

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        <div className="luxury-card rounded-2xl p-6 sm:p-8 border border-[#D4AF37]/30 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
              <FileText className="h-3.5 w-3.5" />
              Legal
            </span>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-white">Terms &amp; Conditions</h1>
            <p className="mt-2 text-xs text-[#BDBDBD]">
              Operated by {settings.store_name} · {settings.address}
            </p>
          </div>

          <div className="space-y-4 text-sm text-[#D4D4D4] leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">1. General &amp; Eligibility</h2>
              <p>
                By accessing and placing orders on {settings.store_name}, you agree to these Terms &amp; Conditions. Orders may be placed by customers located in India with a valid 10-digit Indian mobile number for order confirmation and store pickup verification.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">2. Products, Availability &amp; INR Pricing</h2>
              <p>
                All product prices listed on this website are in Indian Rupees (INR / ₹) and are inclusive of applicable retail taxes unless stated otherwise. Monthly offer prices and promotional discounts are subject to stock availability and offer validity dates.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">3. Payments</h2>
              <p>
                We offer two payment methods at checkout: <strong>Pay at Store</strong> (payable at our express pickup counter during collection) and <strong>Pay Online</strong> processed securely through Cashfree Payment Gateway (supporting UPI, Google Pay, PhonePe, Paytm, Credit/Debit Cards, and Net Banking). Orders paid online are confirmed only after server-side payment verification.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">4. Store Pickup &amp; Order Collection</h2>
              <p>
                Customers must select an available pickup date and time slot at checkout and present their Order ID and registered mobile number at the store pickup counter ({settings.address}).
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">5. Cancellations, Refunds &amp; Governing Law</h2>
              <p>
                Order cancellations and refunds are governed by our{' '}
                <Link to="/refund-policy" className="text-[#F5D76E] underline">
                  Refunds &amp; Cancellations Policy
                </Link>
                . These terms are governed by the laws of India. For assistance, contact{' '}
                <a href={`mailto:${settings.email}`} className="text-[#F5D76E] underline">
                  {settings.email}
                </a>{' '}
                or call {settings.phone}.
              </p>
            </section>
          </div>
        </div>
      </div>
    </CustomerLayout>
  );
};

export const RefundPolicyPage: React.FC = () => {
  const { settings } = useStorefront();

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        <div className="luxury-card rounded-2xl p-6 sm:p-8 border border-[#D4AF37]/30 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
              <RefreshCw className="h-3.5 w-3.5" />
              Policy
            </span>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-white">Refunds &amp; Cancellations</h1>
            <p className="mt-2 text-xs text-[#BDBDBD]">
              Clear cancellation and refund policy for {settings.store_name} orders.
            </p>
          </div>

          <div className="space-y-4 text-sm text-[#D4D4D4] leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">1. Order Cancellation Policy</h2>
              <p>
                You can request an order cancellation from the{' '}
                <Link to="/track-order" className="text-[#F5D76E] underline">
                  Track Order
                </Link>{' '}
                page or by contacting our store counter before your order is collected. Pay at Store orders cancelled before pickup incur zero charges.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">2. Returns &amp; Quality Issues at Pickup</h2>
              <p>
                Please inspect groceries and packaged items at the store pickup counter at the time of collection. If any item is damaged, defective, expired, or missing from your packed order, our store staff will provide an immediate replacement or approve a refund.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">3. Refund Processing Timeline</h2>
              <p>
                For prepaid online orders paid through Cashfree (UPI, Cards, Net Banking), approved refunds for cancelled or unavailable items are initiated back to your original payment method and typically reflect within <strong>5 to 7 business days</strong>, depending on your bank or UPI provider.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">4. Failed or Duplicate Online Payments</h2>
              <p>
                If an amount is debited from your bank/UPI account during a failed or timed-out payment attempt, the gateway or issuing bank automatically reverses the amount within <strong>5 to 7 business days</strong>. You may also contact us with your Order ID for verification.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">5. Refund Support Contact</h2>
              <p>
                Email{' '}
                <a href={`mailto:${settings.email}`} className="text-[#F5D76E] underline">
                  {settings.email}
                </a>{' '}
                or call {settings.phone} ({settings.opening_hours}) with your Order Number.
              </p>
            </section>
          </div>
        </div>
      </div>
    </CustomerLayout>
  );
};

export const PrivacyPolicyPage: React.FC = () => {
  const { settings } = useStorefront();

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        <div className="luxury-card rounded-2xl p-6 sm:p-8 border border-[#D4AF37]/30 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy
            </span>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-white">Privacy Policy</h1>
            <p className="mt-2 text-xs text-[#BDBDBD]">
              How {settings.store_name} collects and protects customer information.
            </p>
          </div>

          <div className="space-y-4 text-sm text-[#D4D4D4] leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">1. Information We Collect</h2>
              <p>
                We collect your name, mobile number, optional email address, and order/pickup details solely to process your supermarket orders, verify store pickup, manage loyalty points, and send WhatsApp order updates when you opt in.
              </p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">2. Payment Security</h2>
              <p>
                Online payments are processed securely by Cashfree Payment Gateway. {settings.store_name} does not store card numbers, CVV, or UPI PINs on its servers.
              </p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-bold text-[#F5D76E]">3. Contact</h2>
              <p>
                For privacy inquiries, contact{' '}
                <a href={`mailto:${settings.email}`} className="text-[#F5D76E] underline">
                  {settings.email}
                </a>{' '}
                or visit {settings.address}.
              </p>
            </section>
          </div>
        </div>
      </div>
    </CustomerLayout>
  );
};
