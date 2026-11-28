import React, { useState } from 'react';
import { Award, BellRing, Database, Megaphone, MessageSquare, ShieldCheck, Star, Trash2 } from 'lucide-react';
import type {
  AppLanguage,
  CustomerFeedback,
  LoyaltyAccount,
  Product,
  ProductReview,
  StockAlert,
  WhatsAppNotificationLog,
} from '../../types';
import {
  adjustLoyaltyPoints,
  deleteProductReview,
  moderateProductReview,
  sendWhatsAppBroadcast,
  updateFeedbackStatus,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminLoyaltyAndCareProps {
  loyaltyAccounts: LoyaltyAccount[];
  reviews: ProductReview[];
  feedback: CustomerFeedback[];
  stockAlerts: StockAlert[];
  broadcastNotifications: WhatsAppNotificationLog[];
  products: Product[];
  whatsappConfigured?: boolean;
  onRefresh: () => Promise<void>;
}

export function AdminLoyaltyAndCare({
  loyaltyAccounts,
  reviews,
  feedback,
  stockAlerts,
  broadcastNotifications,
  products,
  whatsappConfigured,
  onRefresh,
}: AdminLoyaltyAndCareProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'loyalty' | 'feedback' | 'reviews' | 'broadcasts'>('loyalty');

  // Loyalty adjust state
  const [adjAccountId, setAdjAccountId] = useState(loyaltyAccounts[0]?.id || '');
  const [adjDelta, setAdjDelta] = useState('50');
  const [adjDesc, setAdjDesc] = useState('Festival bonus points');

  // Feedback reply map
  const [replies, setReplies] = useState<Record<string, string>>({});

  // Broadcast form
  const [bcType, setBcType] = useState<'special_offer' | 'back_in_stock'>('special_offer');
  const [bcProductId, setBcProductId] = useState(products[0]?.id || '');
  const [bcLang, setBcLang] = useState<AppLanguage>('en');
  const [bcMsg, setBcMsg] = useState('POONTHALIR SUPERMART Weekend Mega Savings! Visit our online pickup store today.');
  const [sendingBc, setSendingBc] = useState(false);

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjAccountId) return;
    try {
      await adjustLoyaltyPoints({
        account_id: adjAccountId,
        points_delta: Number(adjDelta),
        description: adjDesc.trim() || 'Admin adjustment',
      });
      showToast('Loyalty points updated', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Adjustment failed', 'error', err instanceof Error ? err.message : 'Error');
    }
  };

  const handleResolveFeedback = async (f: CustomerFeedback, status: CustomerFeedback['status']) => {
    try {
      await updateFeedbackStatus(f.id, { status, admin_reply: replies[f.id] || f.admin_reply || undefined });
      showToast('Feedback updated', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Error', 'error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingBc(true);
    try {
      const res = await sendWhatsAppBroadcast({
        event_type: bcType,
        product_id: bcType === 'back_in_stock' ? bcProductId : undefined,
        language: bcLang,
        message: bcMsg.trim(),
      });
      showToast(
        whatsappConfigured ? 'Broadcast dispatched' : 'Broadcast logged (WhatsApp credentials unset)',
        whatsappConfigured ? 'success' : 'info',
        `${res.sent_count} recipient(s) processed`
      );
      await onRefresh();
    } catch (err) {
      showToast('Broadcast failed', 'error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSendingBc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Loyalty, Customer Care &amp; Broadcasts</h2>
        <p className="text-sm text-[#BDBDBD]">
          Manage member points &amp; tiers, respond to feedback/complaints, moderate reviews, and manage WhatsApp broadcasts.
        </p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {[
          { key: 'loyalty', label: `Loyalty Members (${loyaltyAccounts.length})`, icon: Award },
          { key: 'feedback', label: `Feedback & Complaints (${feedback.length})`, icon: MessageSquare },
          { key: 'reviews', label: `Verified Reviews (${reviews.length})`, icon: Star },
          { key: 'broadcasts', label: `Alerts, Broadcasts & Backups`, icon: Megaphone },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold border ${
                tab === t.key ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]' : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'loyalty' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 luxury-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B0B0B]/70 border-b border-[#D4AF37]/20 uppercase text-[#BDBDBD]">
                <tr>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4">Balance / Lifetime</th>
                  <th className="py-3 px-4">Referral / Bday</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {loyaltyAccounts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <span className="font-bold text-white block">{a.customer_name}</span>
                      <span className="text-[#BDBDBD]">+91 {a.customer_mobile}</span>
                    </td>
                    <td className="py-3 px-4 uppercase font-bold text-[#F5D76E]">{a.tier}</td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-emerald-400">{a.points_balance} pts</span>
                      <span className="block text-[#BDBDBD]">{a.lifetime_points} lifetime</span>
                    </td>
                    <td className="py-3 px-4 text-[#BDBDBD]">
                      <span className="font-mono text-white block">{a.referral_code}</span>
                      <span>{a.birthday_mmdd || 'No bday set'}</span>
                    </td>
                  </tr>
                ))}
                {loyaltyAccounts.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#BDBDBD]">No loyalty members yet. Accounts are created automatically at pickup checkout.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAdjustPoints} className="lg:col-span-4 luxury-card rounded-2xl p-5 space-y-3 h-fit text-xs">
            <h3 className="font-bold text-white text-sm">Adjust Customer Points</h3>
            <select value={adjAccountId} onChange={(e) => setAdjAccountId(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
              <option value="">Select Member</option>
              {loyaltyAccounts.map((a) => <option key={a.id} value={a.id}>{a.customer_name} (+91 {a.customer_mobile})</option>)}
            </select>
            <input type="number" required value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} placeholder="Points (+/-)" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <input type="text" required value={adjDesc} onChange={(e) => setAdjDesc(e.target.value)} placeholder="Reason / Note" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <button type="submit" disabled={!adjAccountId} className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-xs font-bold uppercase text-[#0B0B0B] disabled:opacity-40">
              Apply Points Adjustment
            </button>
          </form>
        </div>
      )}

      {tab === 'feedback' && (
        <div className="space-y-4">
          {feedback.map((f) => (
            <div key={f.id} className="luxury-card rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-white text-sm">{f.customer_name}</span>
                  <span className="ml-2 text-[#BDBDBD]">+91 {f.customer_mobile}</span>
                  {f.order_number && <span className="ml-2 text-[#F5D76E]">Order: {f.order_number}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#D4AF37]/15 px-2.5 py-0.5 uppercase font-bold text-[#F5D76E]">{f.feedback_type}</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 uppercase font-bold text-white">{f.status}</span>
                </div>
              </div>
              <p className="text-white text-sm">{f.message}</p>
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={replies[f.id] ?? f.admin_reply ?? ''}
                  onChange={(e) => setReplies((prev) => ({ ...prev, [f.id]: e.target.value }))}
                  placeholder="Write official store response..."
                  className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white"
                />
                <button type="button" onClick={() => void handleResolveFeedback(f, 'in_review')} className="rounded-xl border border-amber-400/40 px-3 py-2 text-amber-300 font-semibold">
                  Mark In Review
                </button>
                <button type="button" onClick={() => void handleResolveFeedback(f, 'resolved')} className="rounded-xl bg-[#D4AF37] px-4 py-2 text-[#0B0B0B] font-bold">
                  Resolve &amp; Reply
                </button>
              </div>
            </div>
          ))}
          {feedback.length === 0 && <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[#BDBDBD]">No customer feedback or complaints submitted yet.</div>}
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r.id} className="luxury-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-bold text-white">
                  {r.customer_name} • <span className="text-[#F5D76E]">{'★'.repeat(r.rating)}</span>
                  {r.is_verified_purchase && <span className="ml-2 text-emerald-400">(Verified: {r.order_number})</span>}
                </p>
                <p className="text-[#BDBDBD]">{r.review_text}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void moderateProductReview(r.id, !r.is_approved).then(onRefresh)}
                  className={`rounded-lg px-3 py-1.5 font-bold ${r.is_approved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-[#BDBDBD]'}`}
                >
                  {r.is_approved ? 'Approved' : 'Hidden'}
                </button>
                <button type="button" onClick={() => void deleteProductReview(r.id).then(onRefresh)} className="text-red-400 p-1.5" aria-label="Delete review">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {reviews.length === 0 && <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[#BDBDBD]">No product reviews submitted yet.</div>}
        </div>
      )}

      {tab === 'broadcasts' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <form onSubmit={handleSendBroadcast} className="luxury-card rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="flex items-center gap-2 font-bold text-white text-sm">
                <BellRing className="h-4 w-4 text-[#D4AF37]" />
                WhatsApp Stock Alert &amp; Offer Announcement Dispatch
              </h3>
              <p className="text-[#BDBDBD]">
                {whatsappConfigured
                  ? 'WhatsApp Cloud API is configured. Messages will send via Meta Graph API.'
                  : 'WhatsApp API credentials are not configured in server env; dispatches log honestly as failed until tokens are provided.'}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <select value={bcType} onChange={(e) => setBcType(e.target.value as typeof bcType)} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                  <option value="special_offer">Special Offer Announcement</option>
                  <option value="back_in_stock">Back-in-Stock Subscribers</option>
                </select>
                <select value={bcLang} onChange={(e) => setBcLang(e.target.value as AppLanguage)} className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                  <option value="en">English</option>
                  <option value="ta">Tamil (தமிழ்)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                </select>
              </div>
              {bcType === 'back_in_stock' && (
                <select value={bcProductId} onChange={(e) => setBcProductId(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              <textarea rows={3} required value={bcMsg} onChange={(e) => setBcMsg(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
              <button type="submit" disabled={sendingBc} className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase text-[#0B0B0B]">
                {sendingBc ? 'Dispatching...' : 'Send Broadcast'}
              </button>
            </form>

            <div className="luxury-card rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="flex items-center gap-2 font-bold text-white text-sm">
                <Database className="h-4 w-4 text-[#D4AF37]" />
                Database Backups &amp; Recovery Guidance
              </h3>
              <ul className="space-y-2 text-[#BDBDBD] list-disc pl-4 leading-relaxed">
                <li><strong className="text-white">Local SQLite Mode:</strong> Daily snapshot <code className="text-[#F5D76E]">server/poonthalir.db</code> using <code className="text-[#F5D76E]">sqlite3 server/poonthalir.db ".backup backup.db"</code> before major bulk imports.</li>
                <li><strong className="text-white">Supabase Production Mode:</strong> Enable Point-in-Time Recovery (PITR) in Supabase Project Settings &amp; maintain automated daily `pg_dump` backups.</li>
                <li><strong className="text-white">Secrets Hygiene:</strong> Store <code className="text-[#F5D76E]">WHATSAPP_ACCESS_TOKEN</code> and <code className="text-[#F5D76E]">SUPABASE_SERVICE_ROLE_KEY</code> exclusively in server/Edge Function secrets, never in `VITE_*` frontend env vars.</li>
              </ul>
              <p className="flex items-center gap-1.5 text-emerald-400 pt-1">
                <ShieldCheck className="h-4 w-4" />
                Active Stock Alert Subscribers: {stockAlerts.filter((a) => a.status === 'active').length}
              </p>
            </div>
          </div>

          {broadcastNotifications.length > 0 && (
            <div className="luxury-card rounded-2xl p-5 space-y-2 text-xs">
              <h4 className="font-bold text-white">Recent Broadcast / Alert Logs</h4>
              {broadcastNotifications.slice(0, 10).map((n) => (
                <div key={n.id} className="rounded-xl bg-[#0B0B0B] border border-white/10 p-3 flex justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#F5D76E] uppercase">{n.event_type}</span> → {n.recipient_mobile}
                    <p className="text-[#BDBDBD] mt-0.5">{n.error_message || n.message_preview}</p>
                  </div>
                  <span className={`font-bold uppercase ${n.status === 'sent' ? 'text-emerald-400' : 'text-red-300'}`}>{n.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

