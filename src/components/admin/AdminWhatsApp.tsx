import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  KeyRound,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  createWhatsAppSender,
  getWhatsAppAdminOverview,
  previewWhatsAppTemplate,
  retryWhatsAppNotificationById,
  testWhatsAppConnection,
  updateWhatsAppSender,
  updateWhatsAppSettings,
  updateWhatsAppTemplate,
} from '../../lib/dataService';
import type {
  AdminUser,
  AppLanguage,
  WhatsAppAdminOverview,
  WhatsAppNotificationSettings,
  WhatsAppSenderProfile,
  WhatsAppTemplateRecord,
} from '../../types';

interface AdminWhatsAppProps {
  currentAdmin: AdminUser;
}

const SETTING_EVENTS: { key: keyof WhatsAppNotificationSettings; label: string }[] = [
  { key: 'order_created_enabled', label: 'Order Placed' },
  { key: 'payment_confirmation_enabled', label: 'Cashfree Payment Success' },
  { key: 'payment_failed_enabled', label: 'Cashfree Payment Failed' },
  { key: 'order_processing_enabled', label: 'Order Accepted / Preparing' },
  { key: 'ready_for_pickup_enabled', label: 'Ready for Pickup' },
  { key: 'out_for_delivery_enabled', label: 'Out for Delivery' },
  { key: 'order_completed_enabled', label: 'Order Completed / Collected' },
  { key: 'cancelled_enabled', label: 'Order Cancelled' },
  { key: 'refund_enabled', label: 'Refund Issued' },
];

const TEMPLATE_EVENTS: { event: string; label: string }[] = [
  { event: 'order_created', label: 'Order Placed' },
  { event: 'payment_confirmation', label: 'Cashfree Payment Success' },
  { event: 'payment_failed', label: 'Cashfree Payment Failed' },
  { event: 'accepted', label: 'Order Accepted' },
  { event: 'preparing', label: 'Order Preparing' },
  { event: 'ready_for_pickup', label: 'Ready for Pickup' },
  { event: 'out_for_delivery', label: 'Out for Delivery' },
  { event: 'order_completed', label: 'Order Completed' },
  { event: 'cancelled', label: 'Order Cancelled' },
  { event: 'refund', label: 'Refund Issued' },
  { event: 'pickup_reminder', label: 'Pickup Reminder' },
];

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  processing: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  sent: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  delivered: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  read: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  failed: 'bg-red-500/15 text-red-300 border-red-500/30',
};

const CONNECTION_BADGE: Record<string, string> = {
  connected: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  not_configured: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  token_expired: 'bg-red-500/15 text-red-300 border-red-500/30',
  sender_unavailable: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  error: 'bg-red-500/15 text-red-300 border-red-500/30',
};

function formatAuditDetails(details: unknown): string {
  if (!details) return '';
  if (typeof details === 'string') return details;
  try {
    return JSON.stringify(details);
  } catch {
    return String(details);
  }
}

export const AdminWhatsApp: React.FC<AdminWhatsAppProps> = ({ currentAdmin }) => {
  const isSuperAdmin = currentAdmin.role === 'super_admin';
  const [overview, setOverview] = useState<WhatsAppAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEvent, setFilterEvent] = useState('all');
  const [filterLang, setFilterLang] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [draftSettings, setDraftSettings] = useState<WhatsAppNotificationSettings | null>(null);

  const [showAddSender, setShowAddSender] = useState(false);
  const [newSender, setNewSender] = useState({
    display_name: '',
    phone_number: '',
    phone_number_id: '',
    waba_id: '',
    api_version: 'v21.0',
    token_env_key: 'WHATSAPP_ACCESS_TOKEN',
  });

  const [selectedEvent, setSelectedEvent] = useState('order_created');
  const [selectedLang, setSelectedLang] = useState<AppLanguage>('en');
  const [draftTemplate, setDraftTemplate] = useState<{
    id: string;
    meta_template_name: string;
    body_template: string;
    meta_status: 'approved' | 'pending' | 'rejected';
    is_enabled: boolean;
  } | null>(null);
  const [previewText, setPreviewText] = useState<string>('');

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getWhatsAppAdminOverview({
        status: filterStatus,
        event_type: filterEvent,
        language: filterLang,
        search: searchQuery.trim() || undefined,
      });
      setOverview(data);
      if (data.settings) setDraftSettings(data.settings);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load WhatsApp management overview.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterEvent, filterLang, searchQuery]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeTemplate = useMemo<WhatsAppTemplateRecord | null>(() => {
    if (!overview) return null;
    return (
      overview.templates.find(
        (t) => t.event_type === selectedEvent && t.language === selectedLang
      ) || null
    );
  }, [overview, selectedEvent, selectedLang]);

  useEffect(() => {
    if (activeTemplate) {
      setDraftTemplate({
        id: activeTemplate.id,
        meta_template_name: activeTemplate.meta_template_name || '',
        body_template: activeTemplate.body_template || '',
        meta_status: activeTemplate.meta_status || 'pending',
        is_enabled: Boolean(activeTemplate.is_enabled),
      });
      setPreviewText('');
    } else {
      setDraftTemplate(null);
      setPreviewText('');
    }
  }, [activeTemplate]);

  const handleTestConnection = async (senderId?: string) => {
    setSubmitting(true);
    try {
      const res = await testWhatsAppConnection(senderId);
      if (res.ok) {
        showToast(
          'success',
          `Connected to Meta Cloud API${res.verified_name ? ` (${res.verified_name})` : ''}.`
        );
      } else {
        showToast('error', res.error || `Connection status: ${res.connection_status}`);
      }
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSubmitting(true);
    try {
      await createWhatsAppSender(newSender);
      setNewSender({
        display_name: '',
        phone_number: '',
        phone_number_id: '',
        waba_id: '',
        api_version: 'v21.0',
        token_env_key: 'WHATSAPP_ACCESS_TOKEN',
      });
      setShowAddSender(false);
      showToast('success', 'WhatsApp sender profile added. Run Verify & Test before activating.');
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create sender profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSenderAction = async (
    sender: WhatsAppSenderProfile,
    patch: Parameters<typeof updateWhatsAppSender>[1],
    msg: string
  ) => {
    if (!isSuperAdmin) return;
    setSubmitting(true);
    try {
      await updateWhatsAppSender(sender.id, patch);
      showToast('success', msg);
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update sender.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!isSuperAdmin || !draftSettings) return;
    setSubmitting(true);
    try {
      const saved = await updateWhatsAppSettings(draftSettings);
      setDraftSettings(saved);
      showToast('success', 'WhatsApp notification settings updated.');
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!draftTemplate) return;
    setSubmitting(true);
    try {
      await updateWhatsAppTemplate(draftTemplate.id, {
        meta_template_name: draftTemplate.meta_template_name,
        body_template: draftTemplate.body_template,
        meta_status: draftTemplate.meta_status,
        is_enabled: draftTemplate.is_enabled,
      });
      showToast('success', 'WhatsApp template saved.');
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewTemplate = async () => {
    if (!draftTemplate) return;
    try {
      const preview = await previewWhatsAppTemplate({
        body_template: draftTemplate.body_template,
      });
      setPreviewText(preview);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to render template preview.');
    }
  };

  const handleRetryNotification = async (id: string) => {
    setSubmitting(true);
    try {
      await retryWhatsAppNotificationById(id);
      showToast('success', 'Notification queued and processed.');
      await loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="luxury-card rounded-2xl p-8 text-center text-neutral-400">
        Loading WhatsApp Business management...
      </div>
    );
  }

  const activeSender = overview?.active_sender || null;
  const connStatus = activeSender?.connection_status || 'not_configured';

  return (
    <div className="space-y-6 text-neutral-100">
      {toast && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/15 border-red-500/30 text-red-200'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#F5D76E]" />
            WhatsApp Business Notifications
          </h2>
          <p className="text-sm text-neutral-300 mt-0.5">
            Manage Meta Cloud API sender numbers, per-event triggers, multilingual templates (EN/TA/HI), and delivery logs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D4AF37]/30 bg-[#151515] text-neutral-200 text-sm font-medium hover:bg-[#1E1E1E]"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0B0B] text-sm font-bold hover:bg-[#F5D76E] disabled:opacity-60"
          >
            <Wifi className="w-4 h-4" />
            Test Connection
          </button>
        </div>
      </div>

      {/* Section A: Connection Status & Environment Security */}
      <div className="luxury-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${connStatus === 'connected' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
              {connStatus === 'connected' ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold text-white">Meta Cloud API Connection</h3>
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${CONNECTION_BADGE[connStatus] || CONNECTION_BADGE.not_configured}`}>
                  {connStatus.replace(/_/g, ' ').toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                {activeSender
                  ? `Active sender: ${activeSender.display_name} (${activeSender.phone_number})`
                  : 'No active verified WhatsApp sender configured yet.'}
              </p>
            </div>
          </div>
          {activeSender?.last_verified_at && (
            <div className="text-xs text-neutral-400">
              Last verified: {new Date(activeSender.last_verified_at).toLocaleString()}
            </div>
          )}
        </div>

        {activeSender?.last_error && (
          <div className="text-xs bg-red-500/10 border border-red-500/30 text-red-300 rounded-xl px-3 py-2">
            Latest API error: {activeSender.last_error}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-white/10 text-xs">
          {[
            { label: 'Access Token', ok: overview?.env_status.has_access_token },
            { label: 'Phone Number ID', ok: overview?.env_status.has_phone_number_id },
            { label: 'WABA ID', ok: overview?.env_status.has_waba_id },
            { label: 'Webhook Verify Token', ok: overview?.env_status.has_webhook_verify_token },
            { label: 'App Secret (HMAC)', ok: overview?.env_status.has_app_secret },
          ].map((item) => (
            <div key={item.label} className="bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-neutral-400 truncate">{item.label}</span>
              <span className={`font-semibold ${item.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                {item.ok ? 'Set' : 'Unset'}
              </span>
            </div>
          ))}
          <div className="bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-neutral-400">API</span>
            <span className="font-semibold text-neutral-200">{overview?.env_status.api_version || 'v21.0'}</span>
          </div>
        </div>
        <p className="text-xs text-neutral-400 flex items-center gap-1.5 flex-wrap">
          <KeyRound className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
          Secrets remain strictly on the server in environment variables. Webhook endpoint:
          <code className="bg-[#0B0B0B] border border-white/10 px-1.5 py-0.5 rounded text-neutral-200">
            {overview?.env_status.webhook_path || '/api/whatsapp/webhook'}
          </code>
        </p>
      </div>

      {/* Section B: Sender Number Management */}
      <div className="luxury-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-semibold text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#F5D76E]" />
              WhatsApp Sender Numbers
            </h3>
            <p className="text-xs text-neutral-400">
              Only Meta-verified and enabled numbers can be activated as the store sender.
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowAddSender((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F5D76E] text-xs font-semibold hover:bg-[#D4AF37]/25 self-start"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Sender Number
            </button>
          )}
        </div>

        {!isSuperAdmin && (
          <div className="text-xs bg-[#0B0B0B] border border-white/10 text-neutral-300 rounded-xl px-3 py-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
            Read-only view: only Super Admins can add, enable, disable, or switch WhatsApp sender profiles.
          </div>
        )}

        {showAddSender && isSuperAdmin && (
          <form onSubmit={handleCreateSender} className="bg-[#0B0B0B] border border-[#D4AF37]/25 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Display Name *</label>
              <input
                required
                value={newSender.display_name}
                onChange={(e) => setNewSender({ ...newSender, display_name: e.target.value })}
                placeholder="Poonthalir Store Support"
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-white placeholder-neutral-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">WhatsApp Number (+91) *</label>
              <input
                required
                value={newSender.phone_number}
                onChange={(e) => setNewSender({ ...newSender, phone_number: e.target.value })}
                placeholder="+919876543210"
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-white placeholder-neutral-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Meta Phone Number ID *</label>
              <input
                required
                value={newSender.phone_number_id}
                onChange={(e) => setNewSender({ ...newSender, phone_number_id: e.target.value })}
                placeholder="109283746501928"
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-white placeholder-neutral-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">WABA ID (Optional)</label>
              <input
                value={newSender.waba_id}
                onChange={(e) => setNewSender({ ...newSender, waba_id: e.target.value })}
                placeholder="WhatsApp Business Account ID"
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-white placeholder-neutral-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Server Token Env Key</label>
              <input
                value={newSender.token_env_key}
                onChange={(e) => setNewSender({ ...newSender, token_env_key: e.target.value.toUpperCase() })}
                placeholder="WHATSAPP_ACCESS_TOKEN"
                className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-white placeholder-neutral-500 text-sm font-mono"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0B0B0B] text-sm font-bold hover:bg-[#F5D76E]"
              >
                Save Sender
              </button>
              <button
                type="button"
                onClick={() => setShowAddSender(false)}
                className="px-3 py-2 rounded-lg border border-white/15 bg-[#151515] text-neutral-300 text-sm hover:bg-[#1E1E1E]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {(overview?.senders || []).length === 0 ? (
            <div className="text-sm text-neutral-400 py-4 text-center border border-dashed border-white/15 rounded-xl">
              No WhatsApp sender profiles configured yet.
            </div>
          ) : (
            overview?.senders.map((sender) => (
              <div
                key={sender.id}
                className={`border rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
                  sender.is_active ? 'border-[#D4AF37]/50 bg-[#D4AF37]/5' : 'border-white/10 bg-[#0B0B0B]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-white">{sender.display_name}</span>
                    <span className="text-xs font-mono bg-white/10 px-2 py-0.5 rounded text-neutral-200">
                      {sender.phone_number}
                    </span>
                    {sender.is_active && (
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-[#0B0B0B]">
                        ACTIVE SENDER
                      </span>
                    )}
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${
                      sender.verification_status === 'verified'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : sender.verification_status === 'invalid'
                          ? 'bg-red-500/15 text-red-300 border-red-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}>
                      {sender.verification_status}
                    </span>
                    {!sender.is_enabled && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-neutral-400">Disabled</span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-400 flex flex-wrap gap-x-4 gap-y-1">
                    <span>Phone ID: <code className="text-neutral-200">{sender.phone_number_id}</code></span>
                    <span>Token Env: <code className="text-neutral-200">{sender.token_env_key}</code> ({sender.token_configured ? 'available' : 'missing'})</span>
                    <span>Status: {sender.connection_status}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleTestConnection(sender.id)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#151515] text-neutral-200 text-xs font-medium hover:bg-[#1E1E1E]"
                  >
                    Verify & Test
                  </button>
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        disabled={submitting || sender.is_active || !sender.is_enabled || sender.verification_status !== 'verified'}
                        onClick={() =>
                          void handleSenderAction(sender, { is_active: true, is_default: true }, `${sender.display_name} set as active sender.`)
                        }
                        title={
                          sender.verification_status !== 'verified'
                            ? 'Run Verify & Test first before activating'
                            : !sender.is_enabled
                              ? 'Enable sender first'
                              : 'Set as active sender'
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B0B0B] text-xs font-bold hover:bg-[#F5D76E] disabled:opacity-40"
                      >
                        Set Active
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void handleSenderAction(
                            sender,
                            { is_enabled: !sender.is_enabled, ...(sender.is_enabled ? { is_active: false } : {}) },
                            `${sender.display_name} ${sender.is_enabled ? 'disabled' : 'enabled'}.`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#151515] text-neutral-200 text-xs font-medium hover:bg-[#1E1E1E]"
                      >
                        {sender.is_enabled ? 'Disable' : 'Enable'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Section C: Notification Event Settings */}
      {draftSettings && (
        <div className="luxury-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-semibold text-white">Notification Settings</h3>
              <p className="text-xs text-neutral-400">
                Control global WhatsApp notifications, default fallback language, and individual event triggers.
              </p>
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => void handleSaveSettings()}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0B0B] text-sm font-bold hover:bg-[#F5D76E] disabled:opacity-60 self-start"
              >
                <Save className="w-4 h-4" />
                Save Settings
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#0B0B0B] border border-white/10 rounded-xl p-3.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="text-sm font-semibold text-white">Global WhatsApp Notifications</span>
                <p className="text-xs text-neutral-400">Master switch for all automated customer messages.</p>
              </div>
              <input
                type="checkbox"
                disabled={!isSuperAdmin}
                checked={Boolean(draftSettings.is_enabled)}
                onChange={(e) => setDraftSettings({ ...draftSettings, is_enabled: e.target.checked })}
                className="w-4 h-4 accent-[#D4AF37]"
              />
            </label>
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-sm font-semibold text-white">Default Fallback Language</span>
                <p className="text-xs text-neutral-400">Used when order language is unspecified.</p>
              </div>
              <select
                disabled={!isSuperAdmin}
                value={draftSettings.default_language || 'en'}
                onChange={(e) => setDraftSettings({ ...draftSettings, default_language: e.target.value as AppLanguage })}
                className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#151515] text-white text-sm"
              >
                <option value="en">English (en)</option>
                <option value="ta">தமிழ் (ta)</option>
                <option value="hi">हिन्दी (hi)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {SETTING_EVENTS.map((ev) => (
              <label
                key={ev.key}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-white/10 bg-[#0B0B0B] hover:border-[#D4AF37]/30 cursor-pointer"
              >
                <span className="text-sm text-neutral-200">{ev.label}</span>
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={Boolean(draftSettings[ev.key])}
                  onChange={(e) => setDraftSettings({ ...draftSettings, [ev.key]: e.target.checked })}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Section D: Multilingual Templates & Preview */}
      <div className="luxury-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">Multilingual Message Templates</h3>
            <p className="text-xs text-neutral-400">
              Variables supported: <code className="text-[#F5D76E]">{'{{customer_name}}'}</code>, <code className="text-[#F5D76E]">{'{{order_number}}'}</code>, <code className="text-[#F5D76E]">{'{{order_total}}'}</code>, <code className="text-[#F5D76E]">{'{{payment_status}}'}</code>, <code className="text-[#F5D76E]">{'{{pickup_slot}}'}</code>, <code className="text-[#F5D76E]">{'{{items_summary}}'}</code>, <code className="text-[#F5D76E]">{'{{refund_amount}}'}</code>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] text-white text-sm"
            >
              {TEMPLATE_EVENTS.map((ev) => (
                <option key={ev.event} value={ev.event}>
                  {ev.label}
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-xl border border-white/15 overflow-hidden">
              {(['en', 'ta', 'hi'] as AppLanguage[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setSelectedLang(lang)}
                  className={`px-3 py-1.5 text-xs font-bold ${
                    selectedLang === lang ? 'bg-[#D4AF37] text-[#0B0B0B]' : 'bg-[#0B0B0B] text-neutral-300 hover:bg-[#1A1A1A]'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {draftTemplate ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Meta Template Name</label>
                  <input
                    value={draftTemplate.meta_template_name}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, meta_template_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0B0B0B] text-white text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">Meta Approval Mode</label>
                  <select
                    value={draftTemplate.meta_status}
                    onChange={(e) =>
                      setDraftTemplate({
                        ...draftTemplate,
                        meta_status: e.target.value as 'approved' | 'pending' | 'rejected',
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0B0B0B] text-white text-sm"
                  >
                    <option value="pending">Pending / Text Fallback</option>
                    <option value="approved">Approved Meta Template</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1">Message Body</label>
                <textarea
                  rows={5}
                  value={draftTemplate.body_template}
                  onChange={(e) => setDraftTemplate({ ...draftTemplate, body_template: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-white/15 bg-[#0B0B0B] text-white text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handlePreviewTemplate()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-[#0B0B0B] text-neutral-200 text-sm font-medium hover:bg-[#1A1A1A]"
                >
                  <Eye className="w-4 h-4" />
                  Preview Message
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSaveTemplate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0B0B] text-sm font-bold hover:bg-[#F5D76E] disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  Save Template
                </button>
              </div>
            </div>

            <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5" />
                Rendered Customer Preview ({selectedLang.toUpperCase()})
              </div>
              <pre className="whitespace-pre-wrap text-sm text-neutral-100 font-sans bg-[#0B0B0B] border border-emerald-500/20 rounded-lg p-3 min-h-[140px]">
                {previewText || 'Click "Preview Message" to render this template with sample order values.'}
              </pre>
            </div>
          </div>
        ) : (
          <div className="text-sm text-neutral-400 py-4">No template found for this event/language combination.</div>
        )}
      </div>

      {/* Section E: Notification Delivery History & Audit Log */}
      <div className="luxury-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">Notification Delivery History</h3>
            <p className="text-xs text-neutral-400">Track queued, sent, delivered, read, and failed WhatsApp notifications.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search mobile or order #"
              className="px-3 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] text-white placeholder-neutral-500 text-sm"
            />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] text-white text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="read">Read</option>
              <option value="failed">Failed</option>
            </select>
            <select
              value={filterEvent}
              onChange={(e) => setFilterEvent(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] text-white text-sm"
            >
              <option value="all">All Events</option>
              {TEMPLATE_EVENTS.map((ev) => (
                <option key={ev.event} value={ev.event}>
                  {ev.label}
                </option>
              ))}
            </select>
            <select
              value={filterLang}
              onChange={(e) => setFilterLang(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] text-white text-sm"
            >
              <option value="all">All Languages</option>
              <option value="en">EN</option>
              <option value="ta">TA</option>
              <option value="hi">HI</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 text-left text-xs text-neutral-400">
                <th className="py-2 pr-3">Order / Recipient</th>
                <th className="py-2 pr-3">Event & Lang</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Message / Error</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {(overview?.notifications || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-400">
                    No WhatsApp notification logs match your current filters.
                  </td>
                </tr>
              ) : (
                overview?.notifications.map((n) => (
                  <tr key={n.id} className="align-top">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-white">{n.order_number || 'Broadcast / Alert'}</div>
                      <div className="text-xs text-neutral-400 font-mono">+{n.recipient_mobile}</div>
                      {n.sender_phone && (
                        <div className="text-[11px] text-neutral-500">From: {n.sender_phone}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="text-xs font-semibold text-neutral-200">{n.event_type}</div>
                      <div className="text-xs text-neutral-400 uppercase">{n.language}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${STATUS_BADGE[n.status] || STATUS_BADGE.pending}`}>
                        {n.status}
                      </span>
                      {n.provider_message_id && (
                        <div className="text-[11px] text-neutral-400 font-mono mt-1 truncate max-w-[140px]" title={n.provider_message_id}>
                          {n.provider_message_id}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 max-w-xs">
                      <div className="text-xs text-neutral-300 line-clamp-2">{n.message_preview}</div>
                      {n.error_message && (
                        <div className="text-xs text-red-400 mt-1">
                          {n.error_code ? `[${n.error_code}] ` : ''}{n.error_message}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-neutral-300">
                      {n.attempts} / {n.max_attempts || 4}
                    </td>
                    <td className="py-2.5 text-right">
                      {['failed', 'pending'].includes(n.status) && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleRetryNotification(n.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-[#0B0B0B] text-xs font-medium text-neutral-200 hover:bg-[#1A1A1A]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {(overview?.audit_logs || []).length > 0 && (
          <div className="pt-4 border-t border-white/10 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Recent Admin Audit Log</h4>
            <div className="space-y-1 max-h-48 overflow-y-auto text-xs">
              {overview?.audit_logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#0B0B0B] border border-white/5 px-3 py-1.5 rounded-lg">
                  <div>
                    <span className="font-semibold text-[#F5D76E]">{log.action}</span>
                    <span className="text-neutral-400"> by {log.admin_email || 'admin'}</span>
                    {log.details && (
                      <span className="text-neutral-400"> — {formatAuditDetails(log.details)}</span>
                    )}
                  </div>
                  <span className="text-neutral-500">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
