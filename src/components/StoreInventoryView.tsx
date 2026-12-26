import React, { useMemo, useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { ERPDataState, Item } from '../types/erp';
import { createItem, updateItemStock, logAudit } from '../lib/erpService';
import { formatINR, formatNumber, GST_RATES, downloadCSV } from '../lib/formatters';
import {
  SectionHeader,
  EmptyState,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  formatLabel,
} from './ui';

export function StoreInventoryView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [category, setCategory] = useState<'all' | Item['category'] | 'low'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [adjustItem, setAdjustItem] = useState<Item | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustType, setAdjustType] = useState<'issue' | 'return'>('issue');
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'raw' as Item['category'],
    hsnCode: '',
    gstRate: '18',
    unit: 'Kg',
    stockQty: '0',
    minStock: '10',
    unitCost: '0',
    sellingPrice: '0',
    batchNo: '',
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.sku.trim() || !form.name.trim()) return;
    setBusy(true);
    try {
      await createItem({
        sku: form.sku.toUpperCase(),
        name: form.name,
        category: form.category,
        hsnCode: form.hsnCode,
        gstRate: Number(form.gstRate) || 18,
        unit: form.unit,
        stockQty: Number(form.stockQty) || 0,
        minStock: Number(form.minStock) || 0,
        unitCost: Number(form.unitCost) || 0,
        sellingPrice: Number(form.sellingPrice) || 0,
        batchNo: form.batchNo,
      });
      await onRefresh();
      setModalOpen(false);
      setForm({
        sku: '', name: '', category: 'raw', hsnCode: '', gstRate: '18',
        unit: 'Kg', stockQty: '0', minStock: '10', unitCost: '0', sellingPrice: '0', batchNo: '',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const delta = Number(adjustDelta) || 0;
    if (delta <= 0) return;
    setBusy(true);
    try {
      const nextQty =
        adjustType === 'issue'
          ? Math.max(0, adjustItem.stockQty - delta)
          : adjustItem.stockQty + delta;
      await updateItemStock(adjustItem.id, nextQty);
      await logAudit(
        'Store',
        adjustType === 'issue' ? 'Material Issue' : 'Material Return',
        adjustItem.sku,
        `${adjustType === 'issue' ? 'Issued' : 'Returned'} ${delta} ${adjustItem.unit} (New balance: ${nextQty})`
      );
      await onRefresh();
      setAdjustItem(null);
      setAdjustDelta('');
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((i) => {
      if (category === 'low' && i.stockQty > i.minStock) return false;
      if (category !== 'all' && category !== 'low' && i.category !== category) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.hsnCode.toLowerCase().includes(q) ||
        i.batchNo.toLowerCase().includes(q)
      );
    });
  }, [data.items, category, search]);

  const exportCSV = () => {
    downloadCSV(
      'bharatflow-inventory.csv',
      ['SKU', 'Item Name', 'Category', 'HSN', 'GST %', 'Batch', 'Stock Qty', 'Unit', 'Min Stock', 'Unit Cost', 'Selling Price'],
      filtered.map((i) => [
        i.sku, i.name, i.category, i.hsnCode, i.gstRate, i.batchNo, i.stockQty, i.unit, i.minStock, i.unitCost, i.sellingPrice,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Store &amp; Inventory"
        subtitle="Batch tracking, HSN &amp; GST rates, material issue/return, and minimum stock alerts"
        action={
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportCSV} className={`inline-flex items-center gap-1.5 ${btnSecondaryCls}`}>
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
              <Plus className="w-4 h-4" />
              <span>Add Item</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'raw', 'finished', 'trading', 'consumable', 'low'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setCategory(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'low' ? 'Low Stock Alert' : formatLabel(tab)}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search SKU, item, HSN, batch..."
          className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md w-full lg:w-64 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No items found"
          description="Add raw materials, finished goods, or trading SKUs with HSN codes and minimum reorder levels."
          actionLabel="Add First Item"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">SKU / Item</th>
                  <th className="text-left font-medium px-4 py-3">Category</th>
                  <th className="text-left font-medium px-4 py-3">HSN / GST / Batch</th>
                  <th className="text-right font-medium px-4 py-3">On Hand</th>
                  <th className="text-right font-medium px-4 py-3">Cost / Sale</th>
                  <th className="text-right font-medium px-4 py-3">Store Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const isLow = item.stockQty <= item.minStock;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs font-mono text-slate-500">{item.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{formatLabel(item.category)}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {item.hsnCode || '—'} · {item.gstRate}% · {item.batchNo || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className={isLow ? 'text-red-700 font-semibold' : 'text-slate-900 font-medium'}>
                          {formatNumber(item.stockQty)} {item.unit}
                        </div>
                        <div className="text-xs text-slate-500">
                          Min {formatNumber(item.minStock)} {isLow ? '· Reorder' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-slate-900">{formatINR(item.unitCost)}</div>
                        <div className="text-slate-500">Sale {formatINR(item.sellingPrice)}</div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustItem(item);
                            setAdjustType('issue');
                            setAdjustDelta('');
                          }}
                          className="text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          Issue / Return
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Add Inventory Item" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="SKU / Code" required>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                className={`${inputCls} font-mono`}
                placeholder="RM-MS-102"
              />
            </Field>
            <Field label="Item Name" required>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Category">
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as Item['category'] }))}
                className={inputCls}
              >
                <option value="raw">Raw Material</option>
                <option value="finished">Finished Goods</option>
                <option value="trading">Trading Item</option>
                <option value="consumable">Consumable</option>
              </select>
            </Field>
            <Field label="Unit of Measure">
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                className={inputCls}
                placeholder="Kg / Nos / Mtr / Box"
              />
            </Field>
            <Field label="HSN Code">
              <input
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm((f) => ({ ...f, hsnCode: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="GST Rate (%)">
              <select
                value={form.gstRate}
                onChange={(e) => setForm((f) => ({ ...f, gstRate: e.target.value }))}
                className={`${inputCls} font-mono`}
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </Field>
            <Field label="Opening Stock">
              <input
                type="number"
                min="0"
                step="any"
                value={form.stockQty}
                onChange={(e) => setForm((f) => ({ ...f, stockQty: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Minimum Stock Alert">
              <input
                type="number"
                min="0"
                step="any"
                value={form.minStock}
                onChange={(e) => setForm((f) => ({ ...f, minStock: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Purchase / Unit Cost (INR)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.unitCost}
                onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Selling Price (INR)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.sellingPrice}
                onChange={(e) => setForm((f) => ({ ...f, sellingPrice: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Batch / Barcode No">
              <input
                type="text"
                value={form.batchNo}
                onChange={(e) => setForm((f) => ({ ...f, batchNo: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjustItem)}
        title={`Material Issue / Return — ${adjustItem?.name || ''}`}
        onClose={() => setAdjustItem(null)}
      >
        {adjustItem && (
          <form onSubmit={handleAdjustStock} className="space-y-4">
            <p className="text-xs text-slate-600">
              Current stock on hand:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {formatNumber(adjustItem.stockQty)} {adjustItem.unit}
              </span>
            </p>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setAdjustType('issue')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${adjustType === 'issue' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Material Issue (-)
              </button>
              <button
                type="button"
                onClick={() => setAdjustType('return')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${adjustType === 'return' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                Material Return (+)
              </button>
            </div>
            <Field label={`Quantity (${adjustItem.unit})`} required>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjustItem(null)} className={btnSecondaryCls}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={btnPrimaryCls}>
                {busy ? 'Updating...' : 'Update Stock'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
