import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Languages,
  Loader2,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import type { Category } from '../../types';
import { calculateDiscount } from '../../lib/utils';
import {
  createProduct,
  type ProductInput,
  translateProductName,
  uploadMediaImage,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

export interface QuickAddDraft {
  name: string;
  brand: string;
  category_id: string;
  quantity_label: string;
  original_price: string;
  offer_price: string;
  stock_quantity: string;
  sku: string;
  barcode: string;
  name_ta: string;
  name_hi: string;
  image_url: string;
}

interface QuickAddProductPanelProps {
  categories: Category[];
  onCreated: () => Promise<void>;
  onClose: () => void;
  onOpenDetailed: (draft: QuickAddDraft) => void;
}

function getInitialDraft(categories: Category[]): QuickAddDraft {
  return {
    name: '',
    brand: '',
    category_id: categories[0]?.id || '',
    quantity_label: '1 PACKET',
    original_price: '',
    offer_price: '',
    stock_quantity: '50',
    sku: '',
    barcode: '',
    name_ta: '',
    name_hi: '',
    image_url: '',
  };
}

export function QuickAddProductPanel({
  categories,
  onCreated,
  onClose,
  onOpenDetailed,
}: QuickAddProductPanelProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<QuickAddDraft>(() => getInitialDraft(categories));
  const [localPreview, setLocalPreview] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translationMsg, setTranslationMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [manualTrans, setManualTrans] = useState<{ ta: boolean; hi: boolean }>({ ta: false, hi: false });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const discountPreview = useMemo(() => {
    const mrp = Number(draft.original_price);
    const offer = draft.offer_price.trim() === '' ? mrp : Number(draft.offer_price);
    if (!(mrp > 0) || !(offer > 0) || offer >= mrp) return 0;
    return calculateDiscount(mrp, offer);
  }, [draft.original_price, draft.offer_price]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setFormError(null);

    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image size must be 5MB or smaller.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setLocalPreview(objectUrl);
    setUploading(true);
    try {
      const uploadedUrl = await uploadMediaImage(file, 'products');
      setDraft((prev) => ({ ...prev, image_url: uploadedUrl }));
      showToast('Image uploaded', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed';
      setUploadError(msg);
      setLocalPreview('');
      setDraft((prev) => ({ ...prev, image_url: '' }));
      showToast('Upload failed', 'error', msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTranslate = async () => {
    const englishName = draft.name.trim();
    if (!englishName) {
      setTranslationMsg({ type: 'error', text: 'Enter an English product name first.' });
      return;
    }
    const willOverwrite =
      (manualTrans.ta && Boolean(draft.name_ta.trim())) ||
      (manualTrans.hi && Boolean(draft.name_hi.trim()));
    if (
      willOverwrite &&
      !window.confirm('Manually edited Tamil/Hindi names will be overwritten. Continue?')
    ) {
      return;
    }

    setTranslating(true);
    setTranslationMsg(null);
    try {
      const res = await translateProductName({
        name: englishName,
        brand: draft.brand.trim(),
      });
      setDraft((prev) => ({ ...prev, name_ta: res.name_ta, name_hi: res.name_hi }));
      setManualTrans({ ta: false, hi: false });
      setTranslationMsg({ type: 'success', text: 'Tamil & Hindi names generated.' });
    } catch (err) {
      setTranslationMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Translation unavailable. Enter names manually.',
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setFormError(null);
    setSavedNotice(null);

    const name = draft.name.trim();
    const brand = draft.brand.trim();
    const qtyLabel = draft.quantity_label.trim() || '1 PACKET';
    const mrp = Number(draft.original_price);
    const hasOffer = draft.offer_price.trim() !== '';
    const offer = hasOffer ? Number(draft.offer_price) : mrp;
    const stock = Math.max(0, Math.floor(Number(draft.stock_quantity || 0)));

    if (!name || !brand) {
      setFormError('Product name and brand are required.');
      return;
    }
    if (!draft.category_id) {
      setFormError('Please select a category.');
      return;
    }
    if (!(mrp > 0)) {
      setFormError('MRP must be greater than zero.');
      return;
    }
    if (hasOffer && (!(offer > 0) || offer >= mrp)) {
      setFormError('Offer price must be greater than zero and lower than MRP.');
      return;
    }
    if (draft.image_url.startsWith('data:')) {
      setFormError('Wait for image upload to finish; base64 images cannot be saved.');
      return;
    }

    const payload: ProductInput = {
      name,
      name_ta: draft.name_ta.trim() || null,
      name_hi: draft.name_hi.trim() || null,
      brand,
      category_id: draft.category_id,
      quantity_label: qtyLabel,
      unit: 'PACKET',
      stock_quantity: stock,
      low_stock_threshold: 10,
      sku: draft.sku.trim() || null,
      barcode: draft.barcode.trim() || null,
      description: null,
      description_ta: null,
      description_hi: null,
      image_url: draft.image_url || '/images/products/rice.jpg',
      original_price: mrp,
      offer_price: offer,
      offer_start_date: '',
      offer_expiry_date: '',
      offer_enabled: hasOffer,
      deal_tag: 'monthly_offer',
      is_published: true,
      is_featured: false,
      has_variants: false,
      variants: [],
    };

    setSaving(true);
    try {
      await createProduct(payload);
      await onCreated();
      showToast('Product added', 'success', name);
      setSavedNotice(`"${name}" added to catalogue.`);
      setDraft(getInitialDraft(categories));
      setLocalPreview('');
      setUploadError(null);
      setTranslationMsg(null);
      setManualTrans({ ta: false, hi: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create product.';
      setFormError(msg);
      showToast('Save failed', 'error', msg);
    } finally {
      setSaving(false);
    }
  };

  const previewSrc = draft.image_url || localPreview || '/images/products/rice.jpg';

  return (
    <section className="luxury-card rounded-2xl p-4 sm:p-5 border border-[#D4AF37]/40 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/20 pb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#F5D76E]">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">Quick Add Product</h3>
            <p className="text-[11px] text-[#BDBDBD]">Fast entry for individual supermarket items</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenDetailed(draft)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/35 bg-[#0B0B0B] px-3 py-1.5 text-[11px] font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Detailed Editor (Variants &amp; Dates)
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Add"
            className="rounded-lg p-1.5 text-[#BDBDBD] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}
      {formError && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {formError}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Image Upload + Core Info */}
        <div className="grid lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-3 flex sm:flex-row lg:flex-col items-center gap-3 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-3">
            <img
              src={previewSrc}
              alt="Product preview"
              className="h-20 w-20 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
            />
            <div className="flex-1 w-full space-y-1.5 text-center sm:text-left lg:text-center">
              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-3 py-2 text-xs font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors">
                {uploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-3.5 w-3.5" />
                    Choose Image
                  </>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
              {uploadError && <p className="text-[11px] text-red-300">{uploadError}</p>}
              {!uploadError && draft.image_url && (
                <p className="text-[10px] text-emerald-400">Image ready</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Product Name (English) *
              </label>
              <input
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g., Britannia Good Day Cashew Cookies 200g"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Brand *
              </label>
              <input
                type="text"
                required
                value={draft.brand}
                onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
                placeholder="e.g., Britannia"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Category *
              </label>
              <select
                required
                value={draft.category_id}
                onChange={(e) => setDraft({ ...draft, category_id: e.target.value })}
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                MRP (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={draft.original_price}
                onChange={(e) => setDraft({ ...draft, original_price: e.target.value })}
                placeholder="100"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Offer Price (₹) {discountPreview > 0 ? `(${discountPreview}% OFF)` : '(Optional)'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={draft.offer_price}
                onChange={(e) => setDraft({ ...draft, offer_price: e.target.value })}
                placeholder="Leave empty for MRP"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Stock Qty *
              </label>
              <input
                type="number"
                min="0"
                required
                value={draft.stock_quantity}
                onChange={(e) => setDraft({ ...draft, stock_quantity: e.target.value })}
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                Pack Size / Weight
              </label>
              <input
                type="text"
                value={draft.quantity_label}
                onChange={(e) => setDraft({ ...draft, quantity_label: e.target.value })}
                placeholder="1 KG / 500 ML / 1 PACKET"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                SKU / Barcode (Optional)
              </label>
              <input
                type="text"
                value={draft.sku || draft.barcode}
                onChange={(e) => setDraft({ ...draft, sku: e.target.value, barcode: e.target.value })}
                placeholder="Optional SKU or Barcode"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
        </div>

        {/* Optional Tamil & Hindi Names + Auto-Generate */}
        <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/20 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#F5D76E]">
              Optional Tamil &amp; Hindi Names
            </span>
            <button
              type="button"
              onClick={() => void handleTranslate()}
              disabled={translating || !draft.name.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#151515] px-2.5 py-1 text-[11px] font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] disabled:opacity-50 transition-colors"
            >
              {translating ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Languages className="h-3 w-3" />
                  Generate Tamil &amp; Hindi Names
                </>
              )}
            </button>
          </div>
          {translationMsg && (
            <p
              className={`text-[11px] ${
                translationMsg.type === 'success' ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {translationMsg.text}
            </p>
          )}
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={draft.name_ta}
              onChange={(e) => {
                setDraft({ ...draft, name_ta: e.target.value });
                setManualTrans((prev) => ({ ...prev, ta: true }));
              }}
              placeholder="Tamil Product Name (தமிழ்) — optional"
              className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={draft.name_hi}
              onChange={(e) => {
                setDraft({ ...draft, name_hi: e.target.value });
                setManualTrans((prev) => ({ ...prev, hi: true }));
              }}
              placeholder="Hindi Product Name (हिन्दी) — optional"
              className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-1.5 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-[#BDBDBD] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-60 transition-colors"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving Product...
              </>
            ) : (
              'Save Quick Product'
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
