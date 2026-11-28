import React, { useState } from 'react';
import { Calendar, CheckCircle2, Edit3, ImagePlus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { MonthlyCampaign } from '../../types';
import { formatDateShort, getTodayIso } from '../../lib/utils';
import {
  type CampaignInput,
  createCampaign,
  deleteCampaign,
  updateCampaign,
  uploadMediaImage,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminCampaignsProps {
  campaigns: MonthlyCampaign[];
  onRefresh: () => Promise<void>;
}

interface CampaignFormState {
  title: string;
  subtitle: string;
  badge_text: string;
  banner_url: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

function emptyCampaignForm(): CampaignFormState {
  const today = getTodayIso();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  return {
    title: '',
    subtitle: '',
    badge_text: 'Monthly Mega Edition',
    banner_url: '/images/hero-banner.jpg',
    start_date: today,
    end_date: end.toISOString().slice(0, 10),
    is_active: true,
  };
}

export function AdminCampaigns({ campaigns, onRefresh }: AdminCampaignsProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CampaignFormState>(() => emptyCampaignForm());
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyCampaignForm());
    setModalOpen(true);
  };

  const openEdit = (campaign: MonthlyCampaign) => {
    setEditingId(campaign.id);
    setForm({
      title: campaign.title,
      subtitle: campaign.subtitle || '',
      badge_text: campaign.badge_text,
      banner_url: campaign.banner_url || '/images/hero-banner.jpg',
      start_date: campaign.start_date,
      end_date: campaign.end_date,
      is_active: campaign.is_active,
    });
    setModalOpen(true);
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMediaImage(file, 'campaigns');
      setForm((prev) => ({ ...prev, banner_url: url }));
      showToast('Campaign banner uploaded', 'success');
    } catch (err) {
      showToast('Upload failed', 'error', err instanceof Error ? err.message : 'Unable to upload banner');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.start_date || !form.end_date || form.end_date < form.start_date) {
      showToast('Validation error', 'error', 'Please enter a valid title and date range.');
      return;
    }

    const payload: CampaignInput = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      badge_text: form.badge_text.trim() || 'Monthly Mega Offers',
      banner_url: form.banner_url.trim() || '/images/hero-banner.jpg',
      start_date: form.start_date,
      end_date: form.end_date,
      is_active: form.is_active,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateCampaign(editingId, payload);
        showToast('Campaign updated', 'success', payload.title);
      } else {
        await createCampaign(payload);
        showToast('Campaign created', 'success', payload.title);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : 'Unable to save campaign');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (campaign: MonthlyCampaign) => {
    try {
      await updateCampaign(campaign.id, {
        title: campaign.title,
        subtitle: campaign.subtitle,
        badge_text: campaign.badge_text,
        banner_url: campaign.banner_url,
        start_date: campaign.start_date,
        end_date: campaign.end_date,
        is_active: !campaign.is_active,
      });
      showToast(
        !campaign.is_active ? 'Campaign activated on customer site' : 'Campaign deactivated',
        'success',
        campaign.title
      );
      await onRefresh();
    } catch (err) {
      showToast('Action failed', 'error', err instanceof Error ? err.message : 'Unable to update campaign');
    }
  };

  const handleDelete = async (campaign: MonthlyCampaign) => {
    if (!window.confirm(`Delete campaign "${campaign.title}"?`)) return;
    try {
      await deleteCampaign(campaign.id);
      showToast('Campaign deleted', 'success', campaign.title);
      await onRefresh();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : 'Unable to delete campaign');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Monthly Campaigns</h2>
          <p className="text-sm text-[#BDBDBD]">
            Activating a campaign automatically showcases its title, dates, and banner on the customer hero section.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
        >
          <Plus className="h-4 w-4" />
          New Monthly Campaign
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {campaigns.map((campaign) => (
          <div
            key={campaign.id}
            className={`luxury-card rounded-2xl overflow-hidden flex flex-col ${
              campaign.is_active ? 'border-[#F5D76E] ring-1 ring-[#F5D76E]/40' : ''
            }`}
          >
            <div className="relative h-44 bg-[#0B0B0B]">
              <img
                src={campaign.banner_url || '/images/hero-banner.jpg'}
                alt={campaign.title}
                className="h-full w-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#151515] via-transparent to-black/40" />
              <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#0B0B0B]/85 border border-[#D4AF37]/40 px-3 py-1 text-[11px] font-semibold text-[#F5D76E]">
                <Sparkles className="h-3 w-3" />
                {campaign.badge_text}
              </span>
              {campaign.is_active ? (
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-bold text-[#0B0B0B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  LIVE NOW
                </span>
              ) : (
                <span className="absolute top-3 right-3 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-[#BDBDBD]">
                  Inactive
                </span>
              )}
            </div>

            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">{campaign.title}</h3>
                <p className="mt-1 text-sm text-[#BDBDBD]">{campaign.subtitle || 'No subtitle set'}</p>
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#F5D76E]">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDateShort(campaign.start_date)} – {formatDateShort(campaign.end_date)}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggleActive(campaign)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                    campaign.is_active
                      ? 'border border-amber-400/40 text-amber-300 hover:bg-amber-500/10'
                      : 'bg-[#D4AF37] text-[#0B0B0B] hover:bg-[#F5D76E]'
                  }`}
                >
                  {campaign.is_active ? 'Deactivate' : 'Activate Campaign'}
                </button>

                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(campaign)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]"
                    aria-label="Edit campaign"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(campaign)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-[#0B0B0B] text-red-400 hover:bg-red-500 hover:text-white"
                    aria-label="Delete campaign"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {campaigns.length === 0 && (
        <div className="luxury-card rounded-2xl p-10 text-center text-[#BDBDBD]">
          No monthly campaigns created yet.
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-4">
              <h2 className="font-display text-2xl font-bold text-white">
                {editingId ? 'Edit Monthly Campaign' : 'Create Monthly Campaign'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#BDBDBD] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4 space-y-3">
                <img
                  src={form.banner_url || '/images/hero-banner.jpg'}
                  alt="Banner preview"
                  className="h-32 w-full rounded-xl object-cover border border-[#D4AF37]/25"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-4 py-2 text-xs font-semibold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]">
                    <ImagePlus className="h-4 w-4" />
                    {uploading ? 'Uploading...' : 'Upload Banner Image'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBannerUpload}
                      disabled={uploading}
                      className="sr-only"
                    />
                  </label>
                  <input
                    type="text"
                    value={form.banner_url}
                    onChange={(e) => setForm({ ...form, banner_url: e.target.value })}
                    placeholder="Banner image URL"
                    className="flex-1 rounded-xl bg-[#151515] border border-white/10 px-3 py-2 text-xs text-[#BDBDBD]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Campaign Title *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="December Grand Festive Savings"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Badge Label
                </label>
                <input
                  type="text"
                  value={form.badge_text}
                  onChange={(e) => setForm({ ...form, badge_text: e.target.value })}
                  placeholder="December Mega Edition"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Campaign Subtitle
                </label>
                <textarea
                  rows={2}
                  value={form.subtitle}
                  onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="Up to 45% off across staples, oils, dairy & personal care."
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Activate this campaign immediately on customer website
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
                  {saving ? 'Saving...' : editingId ? 'Save Campaign' : 'Create Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

