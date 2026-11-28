import React, { useState } from 'react';
import { Edit3, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import type { Category } from '../../types';
import {
  type CategoryInput,
  createCategory,
  deleteCategory,
  updateCategory,
  uploadMediaImage,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminCategoriesProps {
  categories: Category[];
  onRefresh: () => Promise<void>;
}

const ICON_OPTIONS = [
  'ShoppingBasket',
  'Wheat',
  'Flame',
  'Coffee',
  'Sparkles',
  'Home',
  'Milk',
];

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function AdminCategories({ categories, onRefresh }: AdminCategoriesProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTa, setDescriptionTa] = useState('');
  const [descriptionHi, setDescriptionHi] = useState('');
  const [imageUrl, setImageUrl] = useState('/images/products/rice.jpg');
  const [iconName, setIconName] = useState('ShoppingBasket');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setNameTa('');
    setNameHi('');
    setSlug('');
    setDescription('');
    setDescriptionTa('');
    setDescriptionHi('');
    setImageUrl('/images/products/rice.jpg');
    setIconName('ShoppingBasket');
    setDisplayOrder(String(categories.length + 1));
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditingId(cat.id);
    setName(cat.name);
    setNameTa(cat.name_ta || '');
    setNameHi(cat.name_hi || '');
    setSlug(cat.slug);
    setDescription(cat.description || '');
    setDescriptionTa(cat.description_ta || '');
    setDescriptionHi(cat.description_hi || '');
    setImageUrl(cat.image_url || '/images/products/rice.jpg');
    setIconName(cat.icon_name || 'ShoppingBasket');
    setDisplayOrder(String(cat.display_order || 0));
    setIsActive(cat.is_active);
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMediaImage(file, 'products');
      setImageUrl(url);
      showToast('Category image uploaded', 'success');
    } catch (err) {
      showToast('Upload failed', 'error', err instanceof Error ? err.message : 'Unable to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Validation error', 'error', 'Category name is required.');
      return;
    }

    const payload: CategoryInput = {
      name: name.trim(),
      name_ta: nameTa.trim() || null,
      name_hi: nameHi.trim() || null,
      slug: slugify(slug || name),
      description: description.trim() || null,
      description_ta: descriptionTa.trim() || null,
      description_hi: descriptionHi.trim() || null,
      image_url: imageUrl.trim() || '/images/products/rice.jpg',
      icon_name: iconName,
      display_order: Number(displayOrder) || 0,
      is_active: isActive,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateCategory(editingId, payload);
        showToast('Category updated', 'success', payload.name);
      } else {
        await createCategory(payload);
        showToast('Category created', 'success', payload.name);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : 'Unable to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    if (!window.confirm(`Delete category "${cat.name}"? Products in this category will become uncategorized.`)) return;
    try {
      await deleteCategory(cat.id);
      showToast('Category deleted', 'success', cat.name);
      await onRefresh();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : 'Unable to delete category');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Category Management</h2>
          <p className="text-sm text-[#BDBDBD]">
            Organize supermarket aisles with English, Tamil, and Hindi names.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
        >
          <Plus className="h-4 w-4" />
          Add Category
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => (
          <div key={cat.id} className="luxury-card rounded-2xl overflow-hidden flex flex-col">
            <div className="relative h-32 bg-[#0B0B0B]">
              <img
                src={cat.image_url || '/images/products/rice.jpg'}
                alt={cat.name}
                className="h-full w-full object-cover opacity-75"
              />
              <span
                className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  cat.is_active
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                    : 'bg-white/10 text-[#BDBDBD]'
                }`}
              >
                {cat.is_active ? 'Active' : 'Hidden'}
              </span>
            </div>
            <div className="p-4 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-white">{cat.name}</h3>
                  <span className="text-[11px] text-[#D4AF37]">#{cat.display_order}</span>
                </div>
                {(cat.name_ta || cat.name_hi) && (
                  <p className="mt-0.5 text-[11px] text-[#F5D76E]/80 truncate">
                    {[cat.name_ta, cat.name_hi].filter(Boolean).join(' • ')}
                  </p>
                )}
                <p className="mt-1 text-xs text-[#BDBDBD] line-clamp-2">
                  {cat.description || 'No description'}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-[11px] text-[#BDBDBD]">{cat.slug}</span>
                <div className="inline-flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]"
                    aria-label="Edit category"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(cat)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 bg-[#0B0B0B] text-red-400 hover:bg-red-500 hover:text-white"
                    aria-label="Delete category"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-4">
              <h2 className="font-display text-2xl font-bold text-white">
                {editingId ? 'Edit Category' : 'Add Category'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#BDBDBD] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="flex items-center gap-4">
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="h-16 w-16 rounded-xl object-cover border border-[#D4AF37]/30"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#0B0B0B] px-4 py-2 text-xs font-semibold text-[#F5D76E]">
                  <ImagePlus className="h-4 w-4" />
                  {uploading ? 'Uploading...' : 'Upload Cover Image'}
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Category Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!editingId) setSlug(slugify(e.target.value));
                    }}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Slug
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Tamil Name (தமிழ்)
                  </label>
                  <input
                    type="text"
                    value={nameTa}
                    onChange={(e) => setNameTa(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Hindi Name (हिन्दी)
                  </label>
                  <input
                    type="text"
                    value={nameHi}
                    onChange={(e) => setNameHi(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Icon
                  </label>
                  <select
                    value={iconName}
                    onChange={(e) => setIconName(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  >
                    {ICON_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Description (English)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Description (Tamil)
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionTa}
                    onChange={(e) => setDescriptionTa(e.target.value)}
                    placeholder="வகை விளக்கம்"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Description (Hindi)
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionHi}
                    onChange={(e) => setDescriptionHi(e.target.value)}
                    placeholder="श्रेणी विवरण"
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Show category on customer website
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-white/15 px-5 py-2.5 text-xs font-semibold text-[#BDBDBD]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-xl bg-[#D4AF37] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
