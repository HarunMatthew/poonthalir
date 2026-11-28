import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CalendarClock,
  Download,
  History,
  Layers,
  Plus,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import type { Product, ProductActivityLog, PurchaseEntry, StockMovement, Supplier } from '../../types';
import {
  adjustProductStock,
  bulkImportProductsCsv,
  bulkUpdateProducts,
  createPurchaseEntry,
  createSupplier,
  deleteSupplier,
} from '../../lib/dataService';
import { daysUntilDate, formatCurrency, formatDateShort, parseCsvObjects, toCsvString } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';

interface AdminInventoryProps {
  products: Product[];
  suppliers: Supplier[];
  purchaseEntries: PurchaseEntry[];
  stockMovements: StockMovement[];
  productActivityLogs: ProductActivityLog[];
  onRefresh: () => Promise<void>;
}

export function AdminInventory({
  products,
  suppliers,
  purchaseEntries,
  stockMovements,
  productActivityLogs,
  onRefresh,
}: AdminInventoryProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'overview' | 'purchases' | 'suppliers' | 'bulk' | 'history'>('overview');

  // Purchase entry state
  const [purSupplierId, setPurSupplierId] = useState(suppliers[0]?.id || '');
  const [purProductId, setPurProductId] = useState(products[0]?.id || '');
  const [purVariantId, setPurVariantId] = useState('');
  const [purQty, setPurQty] = useState('25');
  const [purCost, setPurCost] = useState('');
  const [purInvoice, setPurInvoice] = useState('');
  const [purExpiry, setPurExpiry] = useState('');
  const [savingPur, setSavingPur] = useState(false);

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');

  // Bulk price & stock editor state
  const [bulkEdits, setBulkEdits] = useState<Record<string, { offer_price: string; stock_quantity: string }>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  const selectedPurProd = useMemo(() => products.find((p) => p.id === purProductId), [products, purProductId]);

  const inventoryRows = useMemo(() => {
    return products.flatMap((p) => {
      if (p.has_variants && p.variants?.length) {
        return p.variants.map((v) => ({
          key: `v:${v.id}`,
          productId: p.id,
          variantId: v.id,
          name: p.name,
          label: v.variant_name,
          sku: v.sku || p.sku || '—',
          barcode: v.barcode || p.barcode || '—',
          costPrice: v.cost_price ?? p.cost_price ?? null,
          offerPrice: v.offer_price,
          mrpPrice: v.mrp_price,
          stock: v.stock_quantity,
          lowThreshold: v.low_stock_threshold ?? p.low_stock_threshold,
          expiryDate: v.expiry_date || p.expiry_date || null,
        }));
      }
      return [
        {
          key: `p:${p.id}`,
          productId: p.id,
          variantId: null as string | null,
          name: p.name,
          label: p.quantity_label,
          sku: p.sku || '—',
          barcode: p.barcode || '—',
          costPrice: p.cost_price ?? null,
          offerPrice: p.offer_price,
          mrpPrice: p.original_price,
          stock: p.stock_quantity,
          lowThreshold: p.low_stock_threshold,
          expiryDate: p.expiry_date || null,
        },
      ];
    });
  }, [products]);

  const expiringSoon = useMemo(
    () =>
      inventoryRows.filter((r) => {
        const d = daysUntilDate(r.expiryDate);
        return d !== null && d <= 30;
      }),
    [inventoryRows]
  );

  const handleQuickAdjust = async (productId: string, variantId: string | null, delta: number) => {
    try {
      await adjustProductStock({
        product_id: productId,
        variant_id: variantId,
        quantity_delta: delta,
        reason: delta > 0 ? 'Quick stock increment' : 'Quick stock decrement',
      });
      showToast('Stock adjusted', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Adjustment failed', 'error', err instanceof Error ? err.message : 'Error');
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPur(true);
    try {
      await createPurchaseEntry({
        supplier_id: purSupplierId || null,
        product_id: purProductId,
        variant_id: purVariantId || null,
        quantity: Number(purQty),
        unit_cost: Number(purCost),
        invoice_no: purInvoice.trim() || undefined,
        expiry_date: purExpiry || undefined,
      });
      showToast('Purchase recorded & stock increased', 'success');
      setPurInvoice('');
      await onRefresh();
    } catch (err) {
      showToast('Purchase failed', 'error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSavingPur(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    try {
      await createSupplier({
        name: supName.trim(),
        contact_person: supContact.trim() || null,
        phone: supPhone.trim() || null,
        email: null,
        address: supAddress.trim() || null,
        notes: null,
      });
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupAddress('');
      showToast('Supplier added', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Error', 'error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleExportProductsCsv = () => {
    const headers = ['sku', 'name', 'brand', 'category_slug', 'quantity_label', 'original_price', 'offer_price', 'cost_price', 'stock_quantity', 'barcode', 'expiry_date'];
    const rows = products.map((p) => [
      p.sku || '',
      p.name,
      p.brand,
      p.category_slug || '',
      p.quantity_label,
      p.original_price,
      p.offer_price,
      p.cost_price ?? '',
      p.stock_quantity,
      p.barcode || '',
      p.expiry_date || '',
    ]);
    const csv = toCsvString(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'poonthalir-products-inventory.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsvObjects(text);
      if (parsed.length === 0) {
        showToast('Empty CSV', 'error', 'No data rows found in CSV.');
        return;
      }
      const res = await bulkImportProductsCsv(parsed);
      showToast('CSV Import Complete', 'success', `Created: ${res.created}, Updated: ${res.updated}`);
      await onRefresh();
    } catch (err) {
      showToast('CSV import error', 'error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleSaveBulkUpdates = async () => {
    const updates = Object.entries(bulkEdits).map(([key, val]) => {
      const isVar = key.startsWith('v:');
      const id = key.slice(2);
      return {
        ...(isVar ? { variant_id: id } : { product_id: id }),
        ...(val.offer_price !== '' ? { offer_price: Number(val.offer_price) } : {}),
        ...(val.stock_quantity !== '' ? { stock_quantity: Number(val.stock_quantity) } : {}),
      };
    });
    if (!updates.length) return;
    setSavingBulk(true);
    try {
      await bulkUpdateProducts(updates);
      setBulkEdits({});
      showToast('Bulk price & stock updated', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Bulk update failed', 'error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSavingBulk(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Inventory, Suppliers &amp; Expiry</h2>
          <p className="text-sm text-[#BDBDBD]">
            Track variant SKU/barcodes, purchase entries, cost prices, profit margins, expiry dates, and stock movements.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {[
          { key: 'overview', label: `Stock & Margins (${inventoryRows.length})`, icon: Layers },
          { key: 'purchases', label: `Purchases (${purchaseEntries.length})`, icon: ArrowDownUp },
          { key: 'suppliers', label: `Suppliers (${suppliers.length})`, icon: Truck },
          { key: 'bulk', label: 'Bulk Price/Stock & CSV', icon: Upload },
          { key: 'history', label: `Movements & Logs (${stockMovements.length})`, icon: History },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key as typeof subTab)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold border ${
                subTab === t.key ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]' : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-5">
          {expiringSoon.length > 0 && (
            <div className="luxury-card rounded-2xl p-4 border-amber-400/40 space-y-2">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <CalendarClock className="h-4 w-4" />
                Near-Expiry / Expired Products ({expiringSoon.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {expiringSoon.map((r) => {
                  const d = daysUntilDate(r.expiryDate) ?? 0;
                  return (
                    <span key={r.key} className="rounded-lg bg-[#0B0B0B] border border-amber-400/30 px-3 py-1.5 text-xs text-white">
                      {r.name} ({r.label}) — <strong className={d <= 0 ? 'text-red-400' : 'text-amber-300'}>{d <= 0 ? 'EXPIRED' : `${d}d left`}</strong>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mobile Inventory Cards */}
          <div className="md:hidden space-y-2.5">
            {inventoryRows.map((r) => {
              const margin =
                r.costPrice !== null && r.costPrice >= 0
                  ? Number((r.offerPrice - r.costPrice).toFixed(2))
                  : null;
              const low = r.stock <= r.lowThreshold;
              return (
                <div key={r.key} className="luxury-card rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-white block truncate">{r.name}</span>
                      <span className="text-[#F5D76E]">{r.label}</span>
                    </div>
                    <span className={`font-bold text-sm shrink-0 ${r.stock === 0 ? 'text-red-400' : low ? 'text-amber-300' : 'text-emerald-400'}`}>
                      {r.stock === 0 && <AlertTriangle className="inline h-3.5 w-3.5 mr-1" />}
                      {r.stock} in stock
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[#BDBDBD]">
                    <span>Sell: <strong className="text-[#F5D76E]">{formatCurrency(r.offerPrice)}</strong></span>
                    <span>{margin !== null ? `Margin: ${formatCurrency(margin)}` : 'Cost unset'}</span>
                    <span>{r.expiryDate ? `Exp: ${formatDateShort(r.expiryDate)}` : r.sku}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button type="button" onClick={() => void handleQuickAdjust(r.productId, r.variantId, -1)} className="flex-1 rounded-xl bg-[#0B0B0B] border border-white/15 py-2 text-white font-semibold">-1 Stock</button>
                    <button type="button" onClick={() => void handleQuickAdjust(r.productId, r.variantId, 10)} className="flex-1 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 py-2 text-[#F5D76E] font-bold">+10 Stock</button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block luxury-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B0B0B]/70 border-b border-[#D4AF37]/20 uppercase tracking-wider text-[#BDBDBD]">
                <tr>
                  <th className="py-3 px-4">Product &amp; Variant</th>
                  <th className="py-3 px-4">SKU / Barcode</th>
                  <th className="py-3 px-4">Cost / Sell / Margin</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4">Stock &amp; Quick Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {inventoryRows.map((r) => {
                  const margin =
                    r.costPrice !== null && r.costPrice >= 0
                      ? Number((r.offerPrice - r.costPrice).toFixed(2))
                      : null;
                  const low = r.stock <= r.lowThreshold;
                  return (
                    <tr key={r.key} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <span className="font-semibold text-white block">{r.name}</span>
                        <span className="text-[#F5D76E]">{r.label}</span>
                      </td>
                      <td className="py-3 px-4 text-[#BDBDBD]">
                        <span className="block">{r.sku}</span>
                        <span className="text-[11px]">{r.barcode}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="block text-white">
                          Cost: {r.costPrice !== null ? formatCurrency(r.costPrice) : 'Unset'} • Sell: <strong className="text-[#F5D76E]">{formatCurrency(r.offerPrice)}</strong>
                        </span>
                        <span className={margin !== null && margin > 0 ? 'text-emerald-400' : 'text-[#BDBDBD]'}>
                          {margin !== null ? `Margin: ${formatCurrency(margin)} / unit` : 'Add cost price for profit'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#BDBDBD]">
                        {r.expiryDate ? formatDateShort(r.expiryDate) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className={`font-bold ${r.stock === 0 ? 'text-red-400' : low ? 'text-amber-300' : 'text-emerald-400'}`}>
                            {r.stock === 0 && <AlertTriangle className="inline h-3 w-3 mr-1" />}
                            {r.stock}
                          </span>
                          <button type="button" onClick={() => void handleQuickAdjust(r.productId, r.variantId, -1)} className="rounded bg-[#0B0B0B] border border-white/15 px-2 py-0.5 text-white hover:border-[#D4AF37]">-1</button>
                          <button type="button" onClick={() => void handleQuickAdjust(r.productId, r.variantId, 10)} className="rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-2 py-0.5 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]">+10</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'purchases' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleRecordPurchase} className="lg:col-span-5 luxury-card rounded-2xl p-5 space-y-3 h-fit text-xs">
            <h3 className="font-bold text-white text-sm">Record New Stock Purchase</h3>
            <div>
              <label className="block text-[#D4AF37] mb-1">Supplier</label>
              <select value={purSupplierId} onChange={(e) => setPurSupplierId(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                <option value="">Direct Purchase</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[#D4AF37] mb-1">Product *</label>
              <select value={purProductId} onChange={(e) => { setPurProductId(e.target.value); setPurVariantId(''); }} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {selectedPurProd?.has_variants && selectedPurProd.variants && (
              <div>
                <label className="block text-[#D4AF37] mb-1">Variant *</label>
                <select required value={purVariantId} onChange={(e) => setPurVariantId(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white">
                  <option value="">Select Variant</option>
                  {selectedPurProd.variants.map((v) => <option key={v.id} value={v.id}>{v.variant_name}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#D4AF37] mb-1">Quantity Added *</label>
                <input type="number" min="1" required value={purQty} onChange={(e) => setPurQty(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-[#D4AF37] mb-1">Unit Cost Price (₹) *</label>
                <input type="number" min="0" step="0.01" required value={purCost} onChange={(e) => setPurCost(e.target.value)} className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input type="text" value={purInvoice} onChange={(e) => setPurInvoice(e.target.value)} placeholder="Invoice # (INV-001)" className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
              <input type="date" value={purExpiry} onChange={(e) => setPurExpiry(e.target.value)} aria-label="Batch expiry date" className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            </div>
            <button type="submit" disabled={savingPur} className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-xs font-bold uppercase text-[#0B0B0B]">
              {savingPur ? 'Recording...' : 'Record Purchase & Update Stock'}
            </button>
          </form>

          <div className="lg:col-span-7 luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-white text-sm">Recent Purchase Entries</h3>
            <div className="divide-y divide-white/10 text-xs">
              {purchaseEntries.map((pe) => (
                <div key={pe.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{pe.product_name} {pe.variant_name ? `(${pe.variant_name})` : ''}</p>
                    <p className="text-[#BDBDBD]">{pe.supplier_name || 'Direct'} • Invoice: {pe.invoice_no || '—'} • {pe.created_at}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-emerald-400">+{pe.quantity} @ {formatCurrency(pe.unit_cost)}</p>
                    <p className="text-[#F5D76E]">{formatCurrency(pe.total_cost)}</p>
                  </div>
                </div>
              ))}
              {purchaseEntries.length === 0 && <p className="text-xs text-[#BDBDBD]">No purchase entries recorded yet.</p>}
            </div>
          </div>
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateSupplier} className="lg:col-span-4 luxury-card rounded-2xl p-5 space-y-3 h-fit text-xs">
            <h3 className="font-bold text-white text-sm">Add Supplier</h3>
            <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier Business Name *" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder="Contact Person" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="Phone Number" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <input type="text" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} placeholder="City / Address" className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-white" />
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] py-2.5 text-xs font-bold uppercase text-[#0B0B0B]">
              <Plus className="h-3.5 w-3.5" /> Save Supplier
            </button>
          </form>

          <div className="lg:col-span-8 grid sm:grid-cols-2 gap-4 h-fit">
            {suppliers.map((s) => (
              <div key={s.id} className="luxury-card rounded-2xl p-4 flex justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-white text-sm">{s.name}</p>
                  {s.contact_person && <p className="text-[#F5D76E]">{s.contact_person}</p>}
                  {s.phone && <p className="text-[#BDBDBD]">{s.phone}</p>}
                  {s.address && <p className="text-[#BDBDBD]">{s.address}</p>}
                </div>
                <button type="button" onClick={() => void deleteSupplier(s.id).then(onRefresh)} className="text-red-400 h-fit" aria-label="Delete supplier">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'bulk' && (
        <div className="space-y-5">
          <div className="luxury-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-bold text-white text-sm">CSV Bulk Export &amp; Import</h3>
              <p className="text-xs text-[#BDBDBD]">Export current inventory CSV, edit offline, and re-import via SKU or product name.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleExportProductsCsv} className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 px-4 py-2 text-xs font-bold text-[#F5D76E]">
                <Download className="h-4 w-4" /> Export Products CSV
              </button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0B0B]">
                <Upload className="h-4 w-4" /> Import CSV
                <input type="file" accept=".csv" onChange={handleCsvFileImport} className="sr-only" />
              </label>
            </div>
          </div>

          <div className="luxury-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-sm">Bulk Price &amp; Stock Editor</h3>
              <button
                type="button"
                disabled={savingBulk || Object.keys(bulkEdits).length === 0}
                onClick={() => void handleSaveBulkUpdates()}
                className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0B0B] disabled:opacity-40"
              >
                {savingBulk ? 'Saving...' : `Apply ${Object.keys(bulkEdits).length} Changes`}
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-white/10 text-xs">
              {inventoryRows.map((r) => {
                const edit = bulkEdits[r.key];
                return (
                  <div key={r.key} className="py-2 grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-6 truncate">
                      <span className="font-semibold text-white">{r.name}</span>{' '}
                      <span className="text-[#F5D76E]">({r.label})</span>
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        step="0.01"
                        placeholder={`₹${r.offerPrice}`}
                        value={edit?.offer_price ?? ''}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [r.key]: { offer_price: e.target.value, stock_quantity: prev[r.key]?.stock_quantity ?? '' },
                          }))
                        }
                        className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-2.5 py-1 text-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        placeholder={`Stock: ${r.stock}`}
                        value={edit?.stock_quantity ?? ''}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [r.key]: { offer_price: prev[r.key]?.offer_price ?? '', stock_quantity: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg bg-[#0B0B0B] border border-white/15 px-2.5 py-1 text-white"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-white text-sm">Stock Movement History</h3>
            <div className="max-h-96 overflow-y-auto divide-y divide-white/10 text-xs">
              {stockMovements.map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{m.product_name} {m.variant_name ? `(${m.variant_name})` : ''}</p>
                    <p className="text-[#BDBDBD]">{m.movement_type} • {m.reason}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-bold ${m.quantity_delta >= 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
                      {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </p>
                    <p className="text-[#BDBDBD]">After: {m.stock_after}</p>
                  </div>
                </div>
              ))}
              {stockMovements.length === 0 && <p className="text-xs text-[#BDBDBD]">No stock movements logged yet.</p>}
            </div>
          </div>

          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-white text-sm">Product Activity Audit Log</h3>
            <div className="max-h-96 overflow-y-auto divide-y divide-white/10 text-xs">
              {productActivityLogs.map((l) => (
                <div key={l.id} className="py-2 space-y-0.5">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#F5D76E]">{l.product_name || 'Product'}</span>
                    <span className="uppercase text-[10px] text-[#BDBDBD]">{l.action}</span>
                  </div>
                  <p className="text-white">{l.summary}</p>
                  <p className="text-[10px] text-[#BDBDBD]">{l.admin_email} • {l.created_at}</p>
                </div>
              ))}
              {productActivityLogs.length === 0 && <p className="text-xs text-[#BDBDBD]">No product audit logs yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

