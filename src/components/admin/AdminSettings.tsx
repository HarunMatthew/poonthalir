import React, { useState } from 'react';
import { Award, CreditCard, ImagePlus, MessageCircle, Save, ShieldCheck } from 'lucide-react';
import type { StoreSettings } from '../../types';
import { saveStoreSettings, uploadMediaImage } from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';
import { BrandMark } from '../BrandMark';

interface AdminSettingsProps {
  settings: StoreSettings;
  whatsappConfigured?: boolean;
  payuConfigured?: boolean;
  payuMode?: 'test' | 'production';
  onRefresh: () => Promise<void>;
}

export function AdminSettings({ settings, whatsappConfigured, payuConfigured, payuMode = 'test', onRefresh }: AdminSettingsProps) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    store_name: settings.store_name,
    legal_name: settings.legal_name || '',
    gstin: settings.gstin || '',
    tagline: settings.tagline,
    logo_url: settings.logo_url || '',
    phone: settings.phone,
    whatsapp_number: settings.whatsapp_number,
    email: settings.email || '',
    address: settings.address,
    maps_url: settings.maps_url || '',
    opening_hours: settings.opening_hours,
    instagram_url: settings.instagram_url || '',
    facebook_url: settings.facebook_url || '',
    advance_booking_days: String(settings.advance_booking_days || 7),
    minimum_order_value: String(settings.minimum_order_value || 0),
    pickup_instructions: settings.pickup_instructions || '',
    whatsapp_notifications_enabled: settings.whatsapp_notifications_enabled ?? true,
    whatsapp_template_en: settings.whatsapp_template_en || 'poonthalir_order_update_en',
    whatsapp_template_ta: settings.whatsapp_template_ta || 'poonthalir_order_update_ta',
    whatsapp_template_hi: settings.whatsapp_template_hi || 'poonthalir_order_update_hi',
    loyalty_enabled: settings.loyalty_enabled ?? true,
    loyalty_points_per_100: String(settings.loyalty_points_per_100 ?? 5),
    loyalty_point_value_inr: String(settings.loyalty_point_value_inr ?? 1),
    loyalty_max_redeem_percent: String(settings.loyalty_max_redeem_percent ?? 25),
    loyalty_min_redeem_points: String(settings.loyalty_min_redeem_points ?? 20),
    referral_bonus_points: String(settings.referral_bonus_points ?? 50),
    birthday_coupon_discount: String(settings.birthday_coupon_discount ?? 10),
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMediaImage(file, 'branding');
      setForm((prev) => ({ ...prev, logo_url: url }));
      showToast('Logo uploaded', 'success');
    } catch (err) {
      showToast('Upload failed', 'error', err instanceof Error ? err.message : 'Unable to upload logo');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.store_name.trim() || !form.phone.trim() || !form.whatsapp_number.trim() || !form.address.trim()) {
      showToast('Validation error', 'error', 'Store name, phone, WhatsApp number, and address are required.');
      return;
    }

    setSaving(true);
    try {
      await saveStoreSettings({
        store_name: form.store_name.trim(),
        legal_name: form.legal_name.trim() || null,
        gstin: form.gstin.trim().toUpperCase() || null,
        tagline: form.tagline.trim(),
        logo_url: form.logo_url.trim() || null,
        phone: form.phone.trim(),
        whatsapp_number: form.whatsapp_number.replace(/[^0-9]/g, ''),
        email: form.email.trim() || null,
        address: form.address.trim(),
        maps_url: form.maps_url.trim() || null,
        opening_hours: form.opening_hours.trim(),
        instagram_url: form.instagram_url.trim() || null,
        facebook_url: form.facebook_url.trim() || null,
        advance_booking_days: Math.min(30, Math.max(1, Number(form.advance_booking_days) || 7)),
        minimum_order_value: Math.max(0, Number(form.minimum_order_value) || 0),
        pickup_instructions: form.pickup_instructions.trim(),
        timezone: 'Asia/Kolkata',
        whatsapp_notifications_enabled: form.whatsapp_notifications_enabled,
        whatsapp_template_en: form.whatsapp_template_en.trim() || 'poonthalir_order_update_en',
        whatsapp_template_ta: form.whatsapp_template_ta.trim() || 'poonthalir_order_update_ta',
        whatsapp_template_hi: form.whatsapp_template_hi.trim() || 'poonthalir_order_update_hi',
        loyalty_enabled: form.loyalty_enabled,
        loyalty_points_per_100: Math.max(0, Number(form.loyalty_points_per_100) || 0),
        loyalty_point_value_inr: Math.max(0, Number(form.loyalty_point_value_inr) || 1),
        loyalty_max_redeem_percent: Math.min(100, Math.max(0, Number(form.loyalty_max_redeem_percent) || 25)),
        loyalty_min_redeem_points: Math.max(0, Number(form.loyalty_min_redeem_points) || 0),
        referral_bonus_points: Math.max(0, Number(form.referral_bonus_points) || 0),
        birthday_coupon_discount: Math.min(100, Math.max(0, Number(form.birthday_coupon_discount) || 0)),
      });
      showToast('Store settings saved', 'success', 'All storefront, WhatsApp, and loyalty rules updated.');
      await onRefresh();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : 'Unable to update settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Website, Loyalty &amp; WhatsApp Settings</h2>
        <p className="text-sm text-[#BDBDBD]">Configure store branding, minimum order value, loyalty rules, and WhatsApp templates.</p>
      </div>

      <form onSubmit={handleSubmit} className="luxury-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4">
          <BrandMark logoUrl={form.logo_url || null} storeName={form.store_name} />
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-4 py-2 text-xs font-semibold text-[#F5D76E]">
              <ImagePlus className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload Logo'}
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="sr-only" />
            </label>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Supermarket Name *</label>
            <input type="text" required value={form.store_name} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Tagline</label>
            <input type="text" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Phone *</label>
            <input type="text" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">WhatsApp *</label>
            <input type="text" required value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Advance Days</label>
            <input type="number" min="1" max="30" value={form.advance_booking_days} onChange={(e) => setForm({ ...form, advance_booking_days: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Min Order (₹)</label>
            <input type="number" min="0" value={form.minimum_order_value} onChange={(e) => setForm({ ...form, minimum_order_value: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">Store Address *</label>
          <textarea rows={2} required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white" />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
              Registered Legal Business Name (GST / PAN)
            </label>
            <input
              type="text"
              value={form.legal_name}
              onChange={(e) => setForm({ ...form, legal_name: e.target.value })}
              placeholder="Exact legal/proprietor name on GST/PAN"
              className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
              GSTIN (Optional)
            </label>
            <input
              type="text"
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              placeholder="15-character GSTIN if applicable"
              className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white uppercase"
            />
          </div>
        </div>

        {/* Loyalty Earning & Redemption Rules */}
        <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-4 space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#F5D76E]">
            <Award className="h-4 w-4 text-[#D4AF37]" /> Loyalty Rewards Configuration
          </h3>
          <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
            <input type="checkbox" checked={form.loyalty_enabled} onChange={(e) => setForm({ ...form, loyalty_enabled: e.target.checked })} className="h-4 w-4 accent-[#D4AF37]" />
            Enable Customer Loyalty Points, Tiers &amp; Referrals
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[#D4AF37] mb-1">Points per ₹100</label>
              <input type="number" min="0" value={form.loyalty_points_per_100} onChange={(e) => setForm({ ...form, loyalty_points_per_100: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">₹ Value per Point</label>
              <input type="number" min="0" step="0.1" value={form.loyalty_point_value_inr} onChange={(e) => setForm({ ...form, loyalty_point_value_inr: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">Max Redeem % of Order</label>
              <input type="number" min="0" max="100" value={form.loyalty_max_redeem_percent} onChange={(e) => setForm({ ...form, loyalty_max_redeem_percent: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">Min Points to Redeem</label>
              <input type="number" min="0" value={form.loyalty_min_redeem_points} onChange={(e) => setForm({ ...form, loyalty_min_redeem_points: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">Referral Bonus Pts</label>
              <input type="number" min="0" value={form.referral_bonus_points} onChange={(e) => setForm({ ...form, referral_bonus_points: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">Birthday Discount %</label>
              <input type="number" min="0" max="100" value={form.birthday_coupon_discount} onChange={(e) => setForm({ ...form, birthday_coupon_discount: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-white" />
            </div>
          </div>
        </div>

        {/* WhatsApp Cloud API Templates */}
        <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#F5D76E]">
              <MessageCircle className="h-4 w-4 text-[#D4AF37]" /> WhatsApp Cloud API Notifications
            </h3>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${whatsappConfigured ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
              {whatsappConfigured ? 'Server Credentials Active' : 'Server Env Vars Not Set'}
            </span>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
            <input type="checkbox" checked={form.whatsapp_notifications_enabled} onChange={(e) => setForm({ ...form, whatsapp_notifications_enabled: e.target.checked })} className="h-4 w-4 accent-[#D4AF37]" />
            Enable automated WhatsApp notifications on order creation &amp; status updates
          </label>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">English Template</label>
              <input type="text" value={form.whatsapp_template_en} onChange={(e) => setForm({ ...form, whatsapp_template_en: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">Tamil Template</label>
              <input type="text" value={form.whatsapp_template_ta} onChange={(e) => setForm({ ...form, whatsapp_template_ta: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">Hindi Template</label>
              <input type="text" value={form.whatsapp_template_hi} onChange={(e) => setForm({ ...form, whatsapp_template_hi: e.target.value })} className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white" />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#D4AF37]/20 flex justify-end">
          <button type="submit" disabled={saving || uploading} className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]">
            <Save className="h-4 w-4" />
            {saving ? 'Saving Settings...' : 'Save Website Settings'}
          </button>
        </div>
      </form>

      {/* PayU Online Payment Gateway Status (Read-Only) */}
      <div className="luxury-card rounded-2xl p-6 space-y-3 border border-[#D4AF37]/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <CreditCard className="h-5 w-5 text-[#D4AF37]" /> PayU Hosted Checkout Gateway
            </h3>
            <p className="text-xs text-[#BDBDBD] mt-0.5">
              PayU Hosted Checkout uses server-side environment configuration (<code className="text-[#F5D76E]">PAYU_ENV</code> and backend merchant credentials).
              Pay at Store remains available alongside PayU Online.
            </p>
            <p className="text-[11px] text-[#999] mt-1">
              Cashfree has been retired for new customer payments; historical Cashfree records remain preserved read-only in Payments &amp; Orders.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
              payuConfigured
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {payuConfigured
              ? `Configured (${payuMode === 'production' ? 'Production' : 'Test Mode'})`
              : 'Not Configured'}
          </span>
        </div>
      </div>
    </div>
  );
}
