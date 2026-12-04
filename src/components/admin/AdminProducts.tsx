import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImagePlus,
  Languages,
  Layers,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { AdminBulkUploadModal } from './AdminBulkUploadModal';
import { QuickAddProductPanel, type QuickAddDraft } from './QuickAddProductPanel';
import type { Category, DealTag, Product, ProductUnit } from '../../types';
import {
  calculateDiscount,
  DEAL_TAG_LABELS,
  formatCurrency,
  formatDateShort,
  getEffectiveProductPricing,
  PRESET_UNITS,
  VARIANT_QUICK_PRESETS,
} from '../../lib/utils';
import {
  createProduct,
  deleteProduct,
  type ProductInput,
  translateProductName,
  updateProduct,
  uploadMediaImage,
  type VariantDraftInput,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminProductsProps {
  products: Product[];
  categories: Category[];
  onRefresh: () => Promise<void>;
}

interface VariantFormRow {
  id?: string;
  variant_name: string;
  weight_value: string;
  weight_unit: string;
  custom_unit: string;
  mrp_price: string;
  offer_price: string;
  cost_price: string;
  stock_quantity: string;
  sku: string;
  barcode: string;
  expiry_date: string;
  image_url: string;
  offer_start_date: string;
  offer_expiry_date: string;
  offer_enabled: boolean;
  is_active: boolean;
}

interface ProductFormState {
  name: string;
  name_ta: string;
  name_hi: string;
  brand: string;
  category_id: string;
  quantity_label: string;
  unit: ProductUnit;
  custom_unit: string;
  stock_quantity: string;
  low_stock_threshold: string;
  sku: string;
  barcode: string;
  cost_price: string;
  expiry_date: string;
  description: string;
  description_ta: string;
  description_hi: string;
  image_url: string;
  original_price: string;
  offer_price: string;
  offer_start_date: string;
  offer_expiry_date: string;
  offer_enabled: boolean;
  deal_tag: DealTag;
  is_published: boolean;
  is_featured: boolean;
  has_variants: boolean;
  variants: VariantFormRow[];
}

function createEmptyVariantRow(preset?: { label: string; weight_value: string; weight_unit: string }): VariantFormRow {
  return {
    variant_name: preset?.label || '',
    weight_value: preset?.weight_value || '',
    weight_unit: preset?.weight_unit || 'KG',
    custom_unit: '',
    mrp_price: '',
    offer_price: '',
    cost_price: '',
    stock_quantity: '20',
    sku: '',
    barcode: '',
    expiry_date: '',
    image_url: '',
    offer_start_date: '',
    offer_expiry_date: '',
    offer_enabled: true,
    is_active: true,
  };
}

function getEmptyForm(categories: Category[]): ProductFormState {
  return {
    name: '',
    name_ta: '',
    name_hi: '',
    brand: '',
    category_id: categories[0]?.id || '',
    quantity_label: '',
    unit: 'KG',
    custom_unit: '',
    stock_quantity: '50',
    low_stock_threshold: '10',
    sku: '',
    barcode: '',
    cost_price: '',
    expiry_date: '',
    description: '',
    description_ta: '',
    description_hi: '',
    image_url: '/images/products/rice.jpg',
    original_price: '',
    offer_price: '',
    offer_start_date: '',
    offer_expiry_date: '',
    offer_enabled: true,
    deal_tag: 'monthly_offer',
    is_published: true,
    is_featured: false,
    has_variants: false,
    variants: [createEmptyVariantRow(VARIANT_QUICK_PRESETS[0])],
  };
}

export function AdminProducts({ products, categories, onRefresh }: AdminProductsProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductFormState>(() => getEmptyForm(categories));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationFeedback, setTranslationFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [manualTranslations, setManualTranslations] = useState<{ ta: boolean; hi: boolean }>({
    ta: false,
    hi: false,
  });
  const [formError, setFormError] = useState<string | null>(null);

  const computedDiscount = useMemo(() => {
    const orig = Number(form.original_price);
    const offer = form.offer_price.trim() === '' ? orig : Number(form.offer_price);
    if (!(orig > 0) || !(offer > 0) || offer >= orig) return 0;
    return calculateDiscount(orig, offer);
  }, [form.original_price, form.offer_price]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const openCreate = () => {
    setEditingId(null);
    setForm(getEmptyForm(categories));
    setManualTranslations({ ta: false, hi: false });
    setTranslationFeedback(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openDetailedFromQuickDraft = (draft: QuickAddDraft) => {
    setEditingId(null);
    setForm({
      ...getEmptyForm(categories),
      name: draft.name,
      brand: draft.brand,
      category_id: draft.category_id,
      quantity_label: draft.quantity_label,
      original_price: draft.original_price,
      offer_price: draft.offer_price,
      stock_quantity: draft.stock_quantity,
      sku: draft.sku,
      barcode: draft.barcode,
      name_ta: draft.name_ta,
      name_hi: draft.name_hi,
      image_url: draft.image_url || '/images/products/rice.jpg',
    });
    setManualTranslations({
      ta: Boolean(draft.name_ta.trim()),
      hi: Boolean(draft.name_hi.trim()),
    });
    setTranslationFeedback(null);
    setFormError(null);
    setQuickAddOpen(false);
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    const upperUnit = (product.unit || 'KG').toUpperCase();
    const isPresetUnit = (PRESET_UNITS as readonly string[]).includes(upperUnit);
    setEditingId(product.id);
    setForm({
      name: product.name,
      name_ta: product.name_ta || '',
      name_hi: product.name_hi || '',
      brand: product.brand,
      category_id: product.category_id || '',
      quantity_label: product.quantity_label,
      unit: isPresetUnit ? upperUnit : 'CUSTOM',
      custom_unit: isPresetUnit ? '' : product.unit,
      stock_quantity: String(product.stock_quantity ?? 50),
      low_stock_threshold: String(product.low_stock_threshold ?? 10),
      sku: product.sku || '',
      barcode: product.barcode || '',
      cost_price: product.cost_price !== null && product.cost_price !== undefined ? String(product.cost_price) : '',
      expiry_date: product.expiry_date || '',
      description: product.description || '',
      description_ta: product.description_ta || '',
      description_hi: product.description_hi || '',
      image_url: product.image_url || '/images/products/rice.jpg',
      original_price: String(product.original_price),
      offer_price:
        product.offer_price > 0 && product.offer_price < product.original_price
          ? String(product.offer_price)
          : '',
      offer_start_date: product.offer_start_date || '',
      offer_expiry_date: product.offer_expiry_date || '',
      offer_enabled: product.offer_enabled !== false,
      deal_tag: product.deal_tag,
      is_published: product.is_published,
      is_featured: product.is_featured,
      has_variants: Boolean(product.has_variants),
      variants:
        product.variants && product.variants.length > 0
          ? product.variants.map((v) => {
              const vUnitUpper = (v.weight_unit || 'KG').toUpperCase();
              const isPreset = (PRESET_UNITS as readonly string[]).includes(vUnitUpper);
              return {
                id: v.id,
                variant_name: v.variant_name,
                weight_value: v.weight_value,
                weight_unit: isPreset ? vUnitUpper : 'CUSTOM',
                custom_unit: isPreset ? '' : v.weight_unit,
                mrp_price: String(v.mrp_price),
                offer_price:
                  v.offer_price > 0 && v.offer_price < v.mrp_price ? String(v.offer_price) : '',
                cost_price: v.cost_price !== null && v.cost_price !== undefined ? String(v.cost_price) : '',
                stock_quantity: String(v.stock_quantity),
                sku: v.sku || '',
                barcode: v.barcode || '',
                expiry_date: v.expiry_date || '',
                image_url: v.image_url || '',
                offer_start_date: v.offer_start_date || '',
                offer_expiry_date: v.offer_expiry_date || '',
                offer_enabled: v.offer_enabled !== false,
                is_active: v.is_active,
              };
            })
          : [createEmptyVariantRow(VARIANT_QUICK_PRESETS[0])],
    });
    setFormError(null);
    setTranslationFeedback(null);
    setManualTranslations({
      ta: Boolean(product.name_ta?.trim()),
      hi: Boolean(product.name_hi?.trim()),
    });
    setModalOpen(true);
  };

  const handleGenerateTranslations = async () => {
    const englishName = form.name.trim();
    if (!englishName) {
      setTranslationFeedback({
        type: 'error',
        message: 'Enter an English product name first before generating translations.',
      });
      return;
    }

    const hasExistingOrManual =
      (manualTranslations.ta && Boolean(form.name_ta.trim())) ||
      (manualTranslations.hi && Boolean(form.name_hi.trim()));
    if (
      hasExistingOrManual &&
      !window.confirm('Existing or manually edited Tamil/Hindi names will be overwritten. Continue?')
    ) {
      return;
    }

    setTranslating(true);
    setTranslationFeedback(null);
    try {
      const res = await translateProductName({
        name: englishName,
        brand: form.brand.trim(),
      });
      setForm((prev) => ({
        ...prev,
        name_ta: res.name_ta,
        name_hi: res.name_hi,
      }));
      setManualTranslations({ ta: false, hi: false });
      setTranslationFeedback({
        type: 'success',
        message: 'Tamil & Hindi names generated. You can edit either field before saving.',
      });
    } catch (err) {
      setTranslationFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to generate translations. You can enter Tamil and Hindi names manually.',
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMediaImage(file, 'products');
      setForm((prev) => ({ ...prev, image_url: url }));
      showToast('Product image uploaded', 'success');
    } catch (err) {
      showToast('Upload failed', 'error', err instanceof Error ? err.message : 'Unable to upload image');
    } finally {
      setUploading(false);
    }
  };

  const addVariantRow = (preset?: { label: string; weight_value: string; weight_unit: string }) => {
    setForm((prev) => ({
      ...prev,
      variants: [...prev.variants, createEmptyVariantRow(preset)],
    }));
  };

  const updateVariantRow = (index: number, patch: Partial<VariantFormRow>) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }));
  };

  const removeVariantRow = (index: number) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.name.trim() || !form.brand.trim()) {
      setFormError('Product name and brand are required.');
      return;
    }
    if (form.offer_start_date && form.offer_expiry_date && form.offer_expiry_date <= form.offer_start_date) {
      setFormError('Offer expiry date must be later than the start date.');
      return;
    }

    const threshold = Math.max(0, Math.floor(Number(form.low_stock_threshold) || 0));
    const resolvedProductUnit =
      form.unit === 'CUSTOM' ? (form.custom_unit.trim() || 'UNIT').toUpperCase() : form.unit;

    let payload: ProductInput;

    if (form.has_variants) {
      if (form.variants.length === 0) {
        setFormError('Add at least one variant when Multiple Variants is enabled.');
        return;
      }

      const draftVariants: VariantDraftInput[] = [];
      for (let i = 0; i < form.variants.length; i++) {
        const v = form.variants[i];
        const mrp = Number(v.mrp_price);
        const hasVarOffer = v.offer_price.trim() !== '';
        const offer = hasVarOffer ? Number(v.offer_price) : mrp;
        const stock = Math.max(0, Math.floor(Number(v.stock_quantity) || 0));
        const unit =
          v.weight_unit === 'CUSTOM' ? (v.custom_unit.trim() || 'UNIT').toUpperCase() : v.weight_unit;
        const wVal = v.weight_value.trim() || v.variant_name.trim();
        const vName = v.variant_name.trim() || `${wVal} ${unit}`.trim();

        if (!vName) {
          setFormError(`Variant #${i + 1}: Please enter a variant name or weight.`);
          return;
        }
        if (!(mrp > 0)) {
          setFormError(`Variant "${vName}": MRP must be greater than zero.`);
          return;
        }
        if (hasVarOffer && (!(offer > 0) || offer >= mrp)) {
          setFormError(`Variant "${vName}": Offer price must be greater than zero and lower than MRP.`);
          return;
        }
        if (v.offer_start_date && v.offer_expiry_date && v.offer_expiry_date <= v.offer_start_date) {
          setFormError(`Variant "${vName}": Expiry date must be later than start date.`);
          return;
        }

        draftVariants.push({
          id: v.id,
          variant_name: vName,
          weight_value: wVal,
          weight_unit: unit,
          mrp_price: mrp,
          offer_price: offer,
          cost_price: v.cost_price ? Number(v.cost_price) : null,
          stock_quantity: stock,
          sku: v.sku.trim() || null,
          barcode: v.barcode.trim() || null,
          expiry_date: v.expiry_date || null,
          image_url: v.image_url.trim() || null,
          offer_start_date: hasVarOffer ? (v.offer_start_date || null) : null,
          offer_expiry_date: hasVarOffer ? (v.offer_expiry_date || null) : null,
          offer_enabled: hasVarOffer ? v.offer_enabled : false,
          is_active: v.is_active,
          display_order: i + 1,
        });
      }

      if (!draftVariants.some((v) => v.is_active)) {
        setFormError('At least one product variant must be active.');
        return;
      }

      const activeVars = draftVariants.filter((v) => v.is_active);
      const minOfferVar = activeVars.reduce((best, curr) =>
        curr.offer_price < best.offer_price ? curr : best
      );
      const totalStock = activeVars.reduce((sum, v) => sum + v.stock_quantity, 0);

      payload = {
        name: form.name.trim(),
        name_ta: form.name_ta.trim() || null,
        name_hi: form.name_hi.trim() || null,
        brand: form.brand.trim(),
        category_id: form.category_id || null,
        quantity_label: activeVars.map((v) => v.variant_name).join(' / '),
        unit: activeVars[0].weight_unit,
        stock_quantity: totalStock,
        low_stock_threshold: threshold,
        sku: form.sku.trim() || null,
        barcode: form.barcode.trim() || null,
        cost_price: form.cost_price ? Number(form.cost_price) : null,
        expiry_date: form.expiry_date || null,
        description: form.description.trim() || null,
        description_ta: form.description_ta.trim() || null,
        description_hi: form.description_hi.trim() || null,
        image_url: form.image_url.trim() || '/images/products/rice.jpg',
        original_price: minOfferVar.mrp_price,
        offer_price: minOfferVar.offer_price,
        offer_start_date: form.offer_start_date,
        offer_expiry_date: form.offer_expiry_date,
        offer_enabled: form.offer_enabled,
        deal_tag: form.deal_tag,
        is_published: form.is_published,
        is_featured: form.is_featured,
        has_variants: true,
        variants: draftVariants,
      };
    } else {
      const orig = Number(form.original_price);
      const hasOfferPrice = form.offer_price.trim() !== '';
      const offer = hasOfferPrice ? Number(form.offer_price) : orig;
      const stock = Math.max(0, Math.floor(Number(form.stock_quantity) || 0));

      if (!form.quantity_label.trim()) {
        setFormError('Pack size / weight is required for a single product.');
        return;
      }
      if (!(orig > 0)) {
        setFormError('MRP must be greater than zero.');
        return;
      }
      if (hasOfferPrice && (!(offer > 0) || offer >= orig)) {
        setFormError('Offer price must be greater than zero and lower than MRP.');
        return;
      }

      payload = {
        name: form.name.trim(),
        name_ta: form.name_ta.trim() || null,
        name_hi: form.name_hi.trim() || null,
        brand: form.brand.trim(),
        category_id: form.category_id || null,
        quantity_label: form.quantity_label.trim(),
        unit: resolvedProductUnit,
        stock_quantity: stock,
        low_stock_threshold: threshold,
        sku: form.sku.trim() || null,
        barcode: form.barcode.trim() || null,
        cost_price: form.cost_price ? Number(form.cost_price) : null,
        expiry_date: form.expiry_date || null,
        description: form.description.trim() || null,
        description_ta: form.description_ta.trim() || null,
        description_hi: form.description_hi.trim() || null,
        image_url: form.image_url.trim() || '/images/products/rice.jpg',
        original_price: orig,
        offer_price: offer,
        offer_start_date: hasOfferPrice ? form.offer_start_date : '',
        offer_expiry_date: hasOfferPrice ? form.offer_expiry_date : '',
        offer_enabled: hasOfferPrice ? form.offer_enabled : false,
        deal_tag: form.deal_tag,
        is_published: form.is_published,
        is_featured: form.is_featured,
        has_variants: false,
        variants: [],
      };
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateProduct(editingId, payload);
        showToast('Product updated', 'success', payload.name);
      } else {
        await createProduct(payload);
        showToast('Product added', 'success', payload.name);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save product';
      setFormError(msg);
      showToast('Save failed', 'error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (product: Product) => {
    try {
      await updateProduct(product.id, {
        name: product.name,
        name_ta: product.name_ta,
        name_hi: product.name_hi,
        brand: product.brand,
        category_id: product.category_id,
        quantity_label: product.quantity_label,
        unit: product.unit,
        stock_quantity: product.stock_quantity,
        low_stock_threshold: product.low_stock_threshold,
        description: product.description,
        description_ta: product.description_ta,
        description_hi: product.description_hi,
        image_url: product.image_url,
        original_price: product.original_price,
        offer_price: product.offer_price,
        offer_start_date: product.offer_start_date,
        offer_expiry_date: product.offer_expiry_date,
        offer_enabled: product.offer_enabled !== false,
        deal_tag: product.deal_tag,
        is_published: !product.is_published,
        is_featured: product.is_featured,
        has_variants: product.has_variants,
        variants: (product.variants || []).map((v, i) => ({
          id: v.id,
          variant_name: v.variant_name,
          weight_value: v.weight_value,
          weight_unit: v.weight_unit,
          mrp_price: v.mrp_price,
          offer_price: v.offer_price,
          stock_quantity: v.stock_quantity,
          sku: v.sku,
          barcode: v.barcode,
          image_url: v.image_url,
          offer_start_date: v.offer_start_date,
          offer_expiry_date: v.offer_expiry_date,
          offer_enabled: v.offer_enabled !== false,
          is_active: v.is_active,
          display_order: v.display_order || i + 1,
        })),
      });
      showToast(
        !product.is_published ? 'Product published' : 'Product unpublished',
        'success',
        product.name
      );
      await onRefresh();
    } catch (err) {
      showToast('Action failed', 'error', err instanceof Error ? err.message : 'Unable to update status');
    }
  };

  const handleDelete = async (product: Product) => {
    if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
    try {
      await deleteProduct(product.id);
      showToast('Product deleted', 'success', product.name);
      await onRefresh();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : 'Unable to delete product');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4AF37]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by name, brand, or category..."
            className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/25 pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#BDBDBD]/60 focus:outline-none focus:border-[#F5D76E]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setQuickAddOpen((prev) => !prev)}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
              quickAddOpen
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'border-[#D4AF37]/45 bg-[#151515] text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]'
            }`}
          >
            <Zap className="h-4 w-4" />
            Quick Add
          </button>
          <button
            type="button"
            onClick={() => setBulkModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Bulk Upload Products
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add New Product
          </button>
        </div>
      </div>

      {quickAddOpen && (
        <QuickAddProductPanel
          categories={categories}
          onCreated={onRefresh}
          onClose={() => setQuickAddOpen(false)}
          onOpenDetailed={openDetailedFromQuickDraft}
        />
      )}

      {/* Mobile Product Cards */}
      <div className="md:hidden space-y-3">
        {filteredProducts.map((p) => {
          const pricing = getEffectiveProductPricing(p);
          const offerStatus = p.offer_status || pricing.offerStatus;
          const variants = p.variants || [];
          const activeVars = variants.filter((v) => v.is_active);
          const totalStock = p.has_variants
            ? activeVars.reduce((s, v) => s + v.stock_quantity, 0)
            : p.stock_quantity;
          const lowStock = p.has_variants
            ? activeVars.some((v) => v.stock_quantity <= p.low_stock_threshold)
            : totalStock <= p.low_stock_threshold;

          return (
            <div key={p.id} className="luxury-card rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <img
                  src={p.image_url || '/images/products/rice.jpg'}
                  alt={p.name}
                  className="h-14 w-14 rounded-xl object-cover border border-[#D4AF37]/25 bg-[#0B0B0B] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-white text-sm leading-snug">{p.name}</p>
                  <p className="text-xs text-[#BDBDBD] truncate">
                    {p.brand} • {p.category_name || 'Uncategorized'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${totalStock <= 0 ? 'bg-red-500/15 text-red-300' : lowStock ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                      {totalStock} left
                    </span>
                    {!p.is_published && (
                      <span className="inline-flex rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#BDBDBD]">Unpublished</span>
                    )}
                    {offerStatus === 'active' && (
                      <span className="inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">Active Offer</span>
                    )}
                    {offerStatus === 'upcoming' && (
                      <span className="inline-flex rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">Upcoming</span>
                    )}
                    {offerStatus === 'expired' && (
                      <span className="inline-flex rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">Expired</span>
                    )}
                    {offerStatus === 'disabled' && (
                      <span className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">Disabled</span>
                    )}
                    {offerStatus === 'none' && (
                      <span className="inline-flex rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#BDBDBD]">No offer</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0B0B] border border-white/10 p-2.5 text-xs">
                {p.has_variants && variants.length > 0 ? (
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F5D76E]">
                      <Layers className="h-3 w-3" /> {variants.length} Variants
                    </span>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#BDBDBD]">
                      {variants.map((v) => (
                        <span key={v.id}>
                          {v.variant_name}: <strong className="text-[#F5D76E]">{formatCurrency(getEffectiveProductPricing(p, v).sellingPrice)}</strong> ({v.stock_quantity})
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      <strong className="text-[#F5D76E]">{formatCurrency(pricing.sellingPrice)}</strong>
                      {pricing.isOfferActive && pricing.mrp > pricing.sellingPrice && (
                        <>
                          {' '}
                          <span className="line-through text-[#BDBDBD]">{formatCurrency(pricing.mrp)}</span>
                        </>
                      )}
                    </span>
                    {pricing.isOfferActive && pricing.discountPercentage > 0 && (
                      <span className="text-emerald-400 font-semibold">{pricing.discountPercentage}% OFF</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTogglePublish(p)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/25 bg-[#0B0B0B] text-xs font-semibold text-[#BDBDBD]"
                >
                  {p.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {p.is_published ? 'Hide' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] text-xs font-bold text-[#0B0B0B]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(p)}
                  aria-label="Delete product"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/25 bg-[#0B0B0B] text-red-400 shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
        {filteredProducts.length === 0 && (
          <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[#BDBDBD]">No products match your search.</div>
        )}
      </div>

      <div className="hidden md:block luxury-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0B0B0B]/70 border-b border-[#D4AF37]/20 text-xs uppercase tracking-wider text-[#BDBDBD]">
              <tr>
                <th className="py-3.5 px-4">Product</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Variants / Pricing</th>
                <th className="py-3.5 px-4">Stock</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredProducts.map((p) => {
                const pricing = getEffectiveProductPricing(p);
                const offerStatus = p.offer_status || pricing.offerStatus;
                const variants = p.variants || [];
                const activeVars = variants.filter((v) => v.is_active);
                const totalStock = p.has_variants
                  ? activeVars.reduce((s, v) => s + v.stock_quantity, 0)
                  : p.stock_quantity;
                const lowStock = p.has_variants
                  ? activeVars.some((v) => v.stock_quantity <= p.low_stock_threshold)
                  : totalStock <= p.low_stock_threshold;

                return (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={p.image_url || '/images/products/rice.jpg'}
                          alt={p.name}
                          className="h-12 w-12 rounded-xl object-cover border border-[#D4AF37]/25 bg-[#0B0B0B]"
                        />
                        <div>
                          <p className="font-semibold text-white">{p.name}</p>
                          <p className="text-xs text-[#BDBDBD]">
                            {p.brand} • {p.quantity_label}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[#BDBDBD]">
                      {p.category_name || 'Uncategorized'}
                      <span className="block text-[11px] text-[#D4AF37]">
                        {DEAL_TAG_LABELS[p.deal_tag]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {p.has_variants && variants.length > 0 ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 text-[10px] font-bold text-[#F5D76E]">
                            <Layers className="h-3 w-3" />
                            {variants.length} Variants
                          </span>
                          <div className="text-xs text-[#BDBDBD] space-y-0.5">
                            {variants.slice(0, 3).map((v) => (
                              <div key={v.id}>
                                {v.variant_name}:{' '}
                                <span className="text-[#F5D76E] font-semibold">
                                  {formatCurrency(getEffectiveProductPricing(p, v).sellingPrice)}
                                </span>{' '}
                                ({v.stock_quantity} qty)
                              </div>
                            ))}
                            {variants.length > 3 && (
                              <div className="text-[11px] text-[#D4AF37]">
                                +{variants.length - 3} more
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className="font-bold text-[#F5D76E]">{formatCurrency(pricing.sellingPrice)}</span>
                          {pricing.isOfferActive && pricing.mrp > pricing.sellingPrice && (
                            <span className="ml-2 text-xs text-[#BDBDBD] line-through">
                              {formatCurrency(pricing.mrp)}
                            </span>
                          )}
                          {pricing.isOfferActive && pricing.discountPercentage > 0 ? (
                            <span className="block text-[11px] font-semibold text-emerald-400">
                              {pricing.discountPercentage}% OFF{p.offer_expiry_date ? ` • till ${formatDateShort(p.offer_expiry_date)}` : ''}
                            </span>
                          ) : (
                            <span className="block text-[11px] text-[#BDBDBD]/70">
                              MRP: {formatCurrency(pricing.mrp)}
                            </span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          totalStock <= 0
                            ? 'bg-red-500/15 text-red-300'
                            : lowStock
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {totalStock} left
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        {!p.is_published && (
                          <span className="inline-flex rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#BDBDBD]">
                            Unpublished
                          </span>
                        )}
                        {offerStatus === 'active' && (
                          <span className="inline-flex rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                            Active
                          </span>
                        )}
                        {offerStatus === 'upcoming' && (
                          <span className="inline-flex rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                            Upcoming
                          </span>
                        )}
                        {offerStatus === 'expired' && (
                          <span className="inline-flex rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-red-300">
                            Expired
                          </span>
                        )}
                        {offerStatus === 'disabled' && (
                          <span className="inline-flex rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                            Disabled
                          </span>
                        )}
                        {offerStatus === 'none' && (
                          <span className="inline-flex rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#BDBDBD]">
                            No offer
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(p)}
                          title={p.is_published ? 'Unpublish product' : 'Publish product'}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/25 bg-[#0B0B0B] text-[#BDBDBD] hover:text-[#F5D76E]"
                        >
                          {p.is_published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit product"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/25 bg-[#0B0B0B] text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
                          title="Delete product"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/25 bg-[#0B0B0B] text-red-400 hover:bg-red-500 hover:text-white"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#BDBDBD]">
                    No products match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-4">
              <h2 className="font-display text-2xl font-bold text-white">
                {editingId ? 'Edit Product & Variants' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#BDBDBD] hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-xl bg-red-500/10 border border-red-500/40 px-4 py-3 text-xs text-red-300">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* Image Upload */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4">
                <img
                  src={form.image_url || '/images/products/rice.jpg'}
                  alt="Preview"
                  className="h-20 w-20 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
                />
                <div className="flex-1 w-full space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-4 py-2 text-xs font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors">
                    <ImagePlus className="h-4 w-4" />
                    {uploading ? 'Uploading Image...' : 'Upload / Replace Main Image'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="Or paste image URL"
                    className="w-full rounded-lg bg-[#151515] border border-white/10 px-3 py-1.5 text-xs text-[#BDBDBD]"
                  />
                </div>
              </div>

              {/* Basic Product Info */}
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Sakthi Chilli Powder"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Brand *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="Sakthi Masala"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Category
                  </label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* ============================================================
                  PRODUCT VARIANTS & PRICING SECTION
                 ============================================================ */}
              <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/35 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#F5D76E]">
                      Product Variants &amp; Pricing
                    </h3>
                    <p className="text-xs text-[#BDBDBD] mt-0.5">
                      Choose Single Product or enable Multiple Variants (e.g. 1 KG, 500 G, 250 G).
                    </p>
                  </div>

                  <div className="inline-flex rounded-xl bg-[#151515] border border-[#D4AF37]/30 p-1">
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, has_variants: false }))}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        !form.has_variants
                          ? 'bg-[#D4AF37] text-[#0B0B0B]'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      Single Product
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          has_variants: true,
                          variants:
                            f.variants.length > 0
                              ? f.variants
                              : [createEmptyVariantRow(VARIANT_QUICK_PRESETS[0])],
                        }))
                      }
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        form.has_variants
                          ? 'bg-[#D4AF37] text-[#0B0B0B]'
                          : 'text-[#BDBDBD] hover:text-white'
                      }`}
                    >
                      Product with Multiple Variants
                    </button>
                  </div>
                </div>

                {!form.has_variants ? (
                  <div className="space-y-4">
                    <div className="grid sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          Pack Size / Weight *
                        </label>
                        <input
                          type="text"
                          required
                          value={form.quantity_label}
                          onChange={(e) => setForm({ ...form, quantity_label: e.target.value })}
                          placeholder="5 KG / 500 ML"
                          className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          Unit *
                        </label>
                        <select
                          value={form.unit}
                          onChange={(e) => setForm({ ...form, unit: e.target.value })}
                          className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                        >
                          {PRESET_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                          <option value="CUSTOM">Custom Unit...</option>
                        </select>
                        {form.unit === 'CUSTOM' && (
                          <input
                            type="text"
                            value={form.custom_unit}
                            onChange={(e) => setForm({ ...form, custom_unit: e.target.value })}
                            placeholder="e.g. TIN / BUNCH"
                            className="mt-2 w-full rounded-lg bg-[#151515] border border-[#D4AF37]/30 px-3 py-1.5 text-xs text-white"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          Available Stock *
                        </label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={form.stock_quantity}
                          onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                          className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          MRP (₹) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          required
                          value={form.original_price}
                          onChange={(e) => setForm({ ...form, original_price: e.target.value })}
                          className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          Offer Price (₹) (Optional)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          placeholder="Leave empty for no offer"
                          value={form.offer_price}
                          onChange={(e) => setForm({ ...form, offer_price: e.target.value })}
                          className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                          Auto Discount
                        </label>
                        <div className="rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3.5 py-2 text-sm font-bold text-[#F5D76E]">
                          {computedDiscount}% OFF
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Quick Preset Unit Chips + Add Variant */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#BDBDBD] mr-1">
                          Quick Add:
                        </span>
                        {VARIANT_QUICK_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => addVariantRow(preset)}
                            className="rounded-lg border border-[#D4AF37]/30 bg-[#151515] px-2.5 py-1 text-[11px] font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
                          >
                            + {preset.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => addVariantRow()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0B0B] hover:bg-[#F5D76E]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Variant
                      </button>
                    </div>

                    {/* Dynamic Variant Rows */}
                    <div className="space-y-3">
                      {form.variants.map((v, idx) => {
                        const vDisc = calculateDiscount(Number(v.mrp_price), Number(v.offer_price));
                        return (
                          <div
                            key={v.id || `new-${idx}`}
                            className="rounded-xl bg-[#151515] border border-[#D4AF37]/25 p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
                                Variant #{idx + 1} {v.variant_name ? `— ${v.variant_name}` : ''}
                              </span>
                              <div className="flex items-center gap-3">
                                <label className="inline-flex items-center gap-1.5 text-xs text-white cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={v.is_active}
                                    onChange={(e) =>
                                      updateVariantRow(idx, { is_active: e.target.checked })
                                    }
                                    className="h-3.5 w-3.5 accent-[#D4AF37]"
                                  />
                                  Active
                                </label>
                                {form.variants.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeVariantRow(idx)}
                                    className="text-red-400 hover:text-red-300"
                                    aria-label={`Remove variant ${idx + 1}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Variant Name *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={v.variant_name}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { variant_name: e.target.value })
                                  }
                                  placeholder="e.g. 500 G"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Weight / Size
                                </label>
                                <input
                                  type="text"
                                  value={v.weight_value}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const unit =
                                      v.weight_unit === 'CUSTOM'
                                        ? v.custom_unit
                                        : v.weight_unit;
                                    updateVariantRow(idx, {
                                      weight_value: val,
                                      variant_name: val && unit ? `${val} ${unit}` : v.variant_name,
                                    });
                                  }}
                                  placeholder="500"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Unit *
                                </label>
                                <select
                                  value={v.weight_unit}
                                  onChange={(e) => {
                                    const unit = e.target.value;
                                    updateVariantRow(idx, {
                                      weight_unit: unit,
                                      variant_name:
                                        unit !== 'CUSTOM' && v.weight_value
                                          ? `${v.weight_value} ${unit}`
                                          : v.variant_name,
                                    });
                                  }}
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                >
                                  {PRESET_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                  <option value="CUSTOM">Custom...</option>
                                </select>
                                {v.weight_unit === 'CUSTOM' && (
                                  <input
                                    type="text"
                                    value={v.custom_unit}
                                    onChange={(e) =>
                                      updateVariantRow(idx, { custom_unit: e.target.value })
                                    }
                                    placeholder="Custom unit"
                                    className="mt-1.5 w-full rounded-lg bg-[#0B0B0B] border border-[#D4AF37]/30 px-2.5 py-1.5 text-xs text-white"
                                  />
                                )}
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Stock *
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  required
                                  value={v.stock_quantity}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { stock_quantity: e.target.value })
                                  }
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  MRP (₹) *
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="1"
                                  required
                                  value={v.mrp_price}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { mrp_price: e.target.value })
                                  }
                                  placeholder="400"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Offer Price (₹) (Optional)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  value={v.offer_price}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { offer_price: e.target.value })
                                  }
                                  placeholder="Optional"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                                  Discount
                                </label>
                                <div className="rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs font-bold text-[#F5D76E]">
                                  {vDisc}% OFF
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  SKU (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={v.sku}
                                  onChange={(e) => updateVariantRow(idx, { sku: e.target.value })}
                                  placeholder="SAK-500G"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Barcode (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={v.barcode}
                                  onChange={(e) => updateVariantRow(idx, { barcode: e.target.value })}
                                  placeholder="890123..."
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-2 text-xs text-white"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Variant Image URL (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={v.image_url}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { image_url: e.target.value })
                                  }
                                  placeholder="Uses main product image if empty"
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Variant Offer Start (Optional)
                                </label>
                                <input
                                  type="date"
                                  value={v.offer_start_date}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { offer_start_date: e.target.value })
                                  }
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Variant Offer Expiry (Optional)
                                </label>
                                <input
                                  type="date"
                                  value={v.offer_expiry_date}
                                  onChange={(e) =>
                                    updateVariantRow(idx, { offer_expiry_date: e.target.value })
                                  }
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-1.5 text-xs text-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Variant Cost Price (₹ Admin Only)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={v.cost_price}
                                  onChange={(e) => updateVariantRow(idx, { cost_price: e.target.value })}
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                                  Variant Product Expiry Date
                                </label>
                                <input
                                  type="date"
                                  value={v.expiry_date}
                                  onChange={(e) => updateVariantRow(idx, { expiry_date: e.target.value })}
                                  className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-3 py-1.5 text-xs text-white"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Dates, Tag, Offer Controls */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.offer_enabled}
                      onChange={(e) => setForm({ ...form, offer_enabled: e.target.checked })}
                      className="rounded border-[#D4AF37]/40 bg-[#0B0B0B] text-[#D4AF37]"
                    />
                    Enable Offer Pricing
                  </label>
                  {(form.offer_price.trim() !== '' || form.offer_start_date || form.offer_expiry_date) && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          offer_price: '',
                          offer_start_date: '',
                          offer_expiry_date: '',
                          offer_enabled: false,
                        })
                      }
                      className="rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/20"
                    >
                      Remove Offer
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                      Offer Start Date
                    </label>
                    <input
                      type="date"
                      value={form.offer_start_date}
                      onChange={(e) => setForm({ ...form, offer_start_date: e.target.value })}
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                      Offer Expiry Date
                    </label>
                    <input
                      type="date"
                      value={form.offer_expiry_date}
                      onChange={(e) => setForm({ ...form, offer_expiry_date: e.target.value })}
                      className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                    />
                  </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Offer Section Tag
                  </label>
                  <select
                    value={form.deal_tag}
                    onChange={(e) => setForm({ ...form, deal_tag: e.target.value as DealTag })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  >
                    {Object.entries(DEAL_TAG_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Low Stock Alert
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.low_stock_threshold}
                    onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                </div>
                </div>
              </div>

              {/* Inventory Cost, SKU, Barcode & Product Expiry */}
              <div className="grid sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Cost Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.cost_price}
                    onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                    placeholder="Admin only"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Product SKU
                  </label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="PTL-101"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Barcode
                  </label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="890..."
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Product Expiry Date
                  </label>
                  <input
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Description (English)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                />
              </div>

              {/* Tamil & Hindi Translations */}
              <div className="rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F5D76E]">
                    Product Translations (Tamil &amp; Hindi — Brand stays unchanged)
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleGenerateTranslations()}
                    disabled={translating || !form.name.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-3 py-1.5 text-xs font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] disabled:opacity-50 transition-colors"
                  >
                    {translating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <Languages className="h-3.5 w-3.5" />
                        Generate Tamil &amp; Hindi Names
                      </>
                    )}
                  </button>
                </div>
                {translationFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      translationFeedback.type === 'success'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    {translationFeedback.message}
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                      Tamil Product Name (தமிழ்)
                    </label>
                    <input
                      type="text"
                      value={form.name_ta}
                      onChange={(e) => {
                        setForm({ ...form, name_ta: e.target.value });
                        setManualTranslations((prev) => ({ ...prev, ta: true }));
                      }}
                      placeholder="Falls back to English if blank"
                      className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#D4AF37] mb-1">
                      Hindi Product Name (हिन्दी)
                    </label>
                    <input
                      type="text"
                      value={form.name_hi}
                      onChange={(e) => {
                        setForm({ ...form, name_hi: e.target.value });
                        setManualTranslations((prev) => ({ ...prev, hi: true }));
                      }}
                      placeholder="Falls back to English if blank"
                      className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                      Tamil Description (தமிழ்)
                    </label>
                    <textarea
                      rows={2}
                      value={form.description_ta}
                      onChange={(e) => setForm({ ...form, description_ta: e.target.value })}
                      className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#BDBDBD] mb-1">
                      Hindi Description (हिन्दी)
                    </label>
                    <textarea
                      rows={2}
                      value={form.description_hi}
                      onChange={(e) => setForm({ ...form, description_hi: e.target.value })}
                      className="w-full rounded-lg bg-[#151515] border border-white/15 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  Publish on customer website
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  Featured on Homepage
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-white/15 px-5 py-2.5 text-xs font-semibold text-[#BDBDBD] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-xl bg-[#D4AF37] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {bulkModalOpen && (
        <AdminBulkUploadModal
          existingProducts={products}
          onClose={() => setBulkModalOpen(false)}
          onSuccess={onRefresh}
        />
      )}
    </div>
  );
}
