import React, { useState } from 'react';
import { Edit3, Plus, Power, Tag, Trash2, X } from 'lucide-react';
import type { Category, Product, Promotion, PromotionType } from '../../types';
import { createPromotion, deletePromotion, type PromotionInput, updatePromotion } from '../../lib/dataService';
import { formatDateShort, getIstDateIso } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';

interface AdminPromotionsProps {
  promotions: Promotion[];
  categories: Category[];
  products: Product[];
  onRefresh: () => Promise<void>;
}

const PROMO_TYPE_LABELS: Record<PromotionType, string> = {
  coupon_percent: 'Coupon % Discount',
  coupon_fixed: 'Coupon Flat ₹ Discount',
  bogo: 'Buy 1 Get 1 (BOGO)',
  buy_2_get_1: 'Buy 2 Get 1 Free',
  combo_bundle: 'Combo Bundle Discount',
  min_cart_discount: 'Minimum Cart Value Discount',
  category_offer: 'Category-Specific Offer (%)',
  brand_offer: 'Brand-Specific Offer (%)',
  festival_campaign: 'Festival / Weekend Campaign (%)',
  first_order: 'First-Order Coupon (%)',
  customer_specific: 'Customer-Specific Coupon (%)',
};

function emptyForm(): {
  code: string;
  title: string;
  title_ta: string;
  title_hi: string;
  promo_type: PromotionType;
  discount_value: string;
  max_discount: string;
  min_cart_value: string;
  category_id: string;
  brand_name: string;
  target_product_ids: string[];
  target_mobile: string;
  buy_qty: string;
  get_qty: string;
  start_date: string;
  end_date: string;
  usage_limit: string;
  per_customer_limit: string;
  auto_apply: boolean;
  is_active: boolean;
} {
  const today = getIstDateIso(0);
  const nextMonth = getIstDateIso(30);
  return {
    code: '',
    title: '',
    title_ta: '',
    title_hi: '',
    promo_type: 'coupon_percent',
    discount_value: '10',
    max_discount: '200',
    min_cart_value: '0',
    category_id: '',
    brand_name: '',
    target_product_ids: [],
    target_mobile: '',
    buy_qty: '1',
    get_qty: '1',
    start_date: today,
    end_date: nextMonth,
    usage_limit: '',
    per_customer_limit: '',
    auto_apply: false,
    is_active: true,
  };
}

export function AdminPromotions({ promotions, categories, products, onRefresh }: AdminPromotionsProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (p: Promotion) => {
    setEditingId(p.id);
    setForm({
      code: p.code || '',
      title: p.title,
      title_ta: p.title_ta || '',
      title_hi: p.title_hi || '',
      promo_type: p.promo_type,
      discount_value: String(p.discount_value),
      max_discount: p.max_discount ? String(p.max_discount) : '',
      min_cart_value: String(p.min_cart_value || 0),
      category_id: p.category_id || '',
      brand_name: p.brand_name || '',
      target_product_ids: p.target_product_ids || [],
      target_mobile: p.target_mobile || '',
      buy_qty: String(p.buy_qty || 1),
      get_qty: String(p.get_qty || 1),
      start_date: p.start_date,
      end_date: p.end_date,
      usage_limit: p.usage_limit ? String(p.usage_limit) : '',
      per_customer_limit: p.per_customer_limit ? String(p.per_customer_limit) : '',
      auto_apply: p.auto_apply,
      is_active: p.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.start_date || !form.end_date || form.end_date < form.start_date) {
      showToast('Validation error', 'error', 'Valid title and date range are required.');
      return;
    }
    const payload: PromotionInput = {
      code: form.code.trim().toUpperCase() || null,
      title: form.title.trim(),
      title_ta: form.title_ta.trim() || null,
      title_hi: form.title_hi.trim() || null,
      promo_type: form.promo_type,
      discount_value: Math.max(0, Number(form.discount_value) || 0),
      max_discount: form.max_discount ? Math.max(0, Number(form.max_discount)) : null,
      min_cart_value: Math.max(0, Number(form.min_cart_value) || 0),
      category_id: form.category_id || null,
      brand_name: form.brand_name.trim() || null,
      target_product_ids: form.target_product_ids,
      target_mobile: form.target_mobile.replace(/[^0-9]/g, '') || null,
      buy_qty: form.promo_type === 'buy_2_get_1' ? Math.max(2, Number(form.buy_qty) || 2) : Math.max(1, Number(form.buy_qty) || 1),
      get_qty: Math.max(1, Number(form.get_qty) || 1),
      start_date: form.start_date,
      end_date: form.end_date,
      usage_limit: form.usage_limit ? Math.max(1, Number(form.usage_limit)) : null,
      per_customer_limit: form.per_customer_limit ? Math.max(1, Number(form.per_customer_limit)) : null,
      auto_apply: form.auto_apply,
      is_active: form.is_active,
    };
    setSaving(true);
    try {
      if (editingId) {
        await updatePromotion(editingId, payload);
        showToast('Promotion updated', 'success');
      } else {
        await createPromotion(payload);
        showToast('Promotion created', 'success');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: Promotion) => {
    try {
      await updatePromotion(p.id, { ...p, is_active: !p.is_active });
      showToast(p.is_active ? 'Promotion deactivated' : 'Promotion activated', 'info');
      await onRefresh();
    } catch (err) {
      showToast('Error', 'error', err instanceof Error ? err.message : 'Unable to toggle');
    }
  };

  const handleDelete = async (p: Promotion) => {
    if (!window.confirm(`Delete promotion "${p.title}"?`)) return;
    try {
      await deletePromotion(p.id);
      showToast('Promotion deleted', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : 'Error');
    }
  };

  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Smart Promotions &amp; Coupons</h2>
          <p className="text-sm text-[#BDBDBD]">
            Configure coupons, BOGO, Buy 2 Get 1, combo bundles, festival, category, brand, and customer-specific rules.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
        >
          <Plus className="h-4 w-4" />
          New Promotion
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {promotions.map((p) => (
          <div key={p.id} className="luxury-card rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#F5D76E]">
                  <Tag className="h-3 w-3" />
                  {PROMO_TYPE_LABELS[p.promo_type]}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${p.is_active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-[#BDBDBD]'}`}>
                  {p.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h3 className="font-bold text-white">{p.title}</h3>
              <div className="flex flex-wrap gap-2 text-xs text-[#BDBDBD]">
                {p.code && <span className="font-mono font-bold text-[#F5D76E] bg-[#0B0B0B] px-2 py-0.5 rounded border border-[#D4AF37]/30">{p.code}</span>}
                {p.auto_apply && <span className="text-emerald-400 font-semibold">Auto-Applied</span>}
                <span>Valid: {formatDateShort(p.start_date)} – {formatDateShort(p.end_date)}</span>
              </div>
              <p className="text-xs text-[#BDBDBD]">
                Used: <strong className="text-white">{p.usage_count}</strong>
                {p.usage_limit ? ` / ${p.usage_limit}` : ' (unlimited)'}
                {p.min_cart_value > 0 ? ` • Min Cart ₹${p.min_cart_value}` : ''}
                {p.max_discount ? ` • Max Cap ₹${p.max_discount}` : ''}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => void handleToggleActive(p)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/30 px-3 py-1.5 text-xs text-[#F5D76E]"
              >
                <Power className="h-3.5 w-3.5" />
                {p.is_active ? 'Deactivate' : 'Activate'}
              </button>
              <button type="button" onClick={() => openEdit(p)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E]" aria-label="Edit promo">
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => void handleDelete(p)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 bg-[#0B0B0B] text-red-400" aria-label="Delete promo">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => setModalOpen(false)}>
          <div className="w-full max-w-2xl rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-4">
              <h3 className="font-display text-2xl font-bold text-white">{editingId ? 'Edit Promotion' : 'Create Promotion'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#BDBDBD]"><X className="h-5 w-5" /></button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Promotion Type *</label>
                  <select value={form.promo_type} onChange={(e) => setForm({ ...form, promo_type: e.target.value as PromotionType })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white">
                    {Object.entries(PROMO_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Coupon Code (leave blank if auto-only)</label>
                  <input type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="WELCOME10" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white uppercase" />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#D4AF37] mb-1">Title (English) *</label>
                <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Title (Tamil தமிழ்)</label>
                  <input type="text" value={form.title_ta} onChange={(e) => setForm({ ...form, title_ta: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Title (Hindi हिन्दी)</label>
                  <input type="text" value={form.title_hi} onChange={(e) => setForm({ ...form, title_hi: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Discount Value (% or ₹)</label>
                  <input type="number" min="0" step="0.01" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Max Discount Cap (₹)</label>
                  <input type="number" min="0" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} placeholder="No limit" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Min Cart Value (₹)</label>
                  <input type="number" min="0" value={form.min_cart_value} onChange={(e) => setForm({ ...form, min_cart_value: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
              </div>

              {form.promo_type === 'category_offer' && (
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Target Category</label>
                  <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white">
                    <option value="">Select Category</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}

              {form.promo_type === 'brand_offer' && (
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Target Brand</label>
                  <select value={form.brand_name} onChange={(e) => setForm({ ...form, brand_name: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white">
                    <option value="">Select Brand</option>
                    {brands.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              )}

              {form.promo_type === 'customer_specific' && (
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Customer 10-Digit Mobile</label>
                  <input type="tel" maxLength={10} value={form.target_mobile} onChange={(e) => setForm({ ...form, target_mobile: e.target.value })} placeholder="9876543210" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
              )}

              {['bogo', 'buy_2_get_1', 'combo_bundle'].includes(form.promo_type) && (
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Eligible / Bundle Products (select multiple)</label>
                  <div className="max-h-36 overflow-y-auto rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-2.5 grid sm:grid-cols-2 gap-1.5">
                    {products.map((prod) => {
                      const checked = form.target_product_ids.includes(prod.id);
                      return (
                        <label key={prod.id} className="flex items-center gap-2 text-xs text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setForm((prev) => ({
                                ...prev,
                                target_product_ids: e.target.checked
                                  ? [...prev.target_product_ids, prod.id]
                                  : prev.target_product_ids.filter((x) => x !== prod.id),
                              }));
                            }}
                            className="accent-[#D4AF37]"
                          />
                          <span className="truncate">{prod.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Start Date *</label>
                  <input type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Expiry Date *</label>
                  <input type="date" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Total Usage Limit</label>
                  <input type="number" min="1" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value })} placeholder="Unlimited" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block font-semibold text-[#D4AF37] mb-1">Per Customer Limit</label>
                  <input type="number" min="1" value={form.per_customer_limit} onChange={(e) => setForm({ ...form, per_customer_limit: e.target.value })} placeholder="Unlimited" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white" />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input type="checkbox" checked={form.auto_apply} onChange={(e) => setForm({ ...form, auto_apply: e.target.checked })} className="h-4 w-4 accent-[#D4AF37]" />
                  Auto-Apply Automatically (no code needed)
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-4 w-4 accent-[#D4AF37]" />
                  Active
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#D4AF37]/20">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#BDBDBD]">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold uppercase text-[#0B0B0B]">
                  {saving ? 'Saving...' : 'Save Promotion'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

