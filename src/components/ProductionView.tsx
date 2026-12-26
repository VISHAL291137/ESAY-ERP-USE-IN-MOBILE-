import React, { useMemo, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { ERPDataState, WorkOrder } from '../types/erp';
import { createWorkOrder, completeWorkOrder } from '../lib/erpService';
import { formatNumber, makeDocNo } from '../lib/formatters';
import {
  SectionHeader,
  EmptyState,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  statusTextClass,
  formatLabel,
} from './ui';

export function ProductionView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const finishedItems = useMemo(
    () => data.items.filter((i) => i.category === 'finished' || i.category === 'trading'),
    [data.items]
  );
  const rawItems = useMemo(
    () => data.items.filter((i) => i.category === 'raw' || i.category === 'consumable'),
    [data.items]
  );

  const [form, setForm] = useState({
    finishedItemId: '',
    finishedItemName: '',
    rawItemId: '',
    rawItemName: '',
    qtyPerUnit: '1',
    plannedQty: '10',
    notes: '',
  });

  const openModal = () => {
    const fg = finishedItems[0] || data.items[0];
    const rm = rawItems[0] || data.items[0];
    setForm({
      finishedItemId: fg?.id || '',
      finishedItemName: fg?.name || '',
      rawItemId: rm?.id || '',
      rawItemName: rm?.name || '',
      qtyPerUnit: '1',
      plannedQty: '25',
      notes: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.finishedItemName.trim() || !form.rawItemName.trim()) return;
    setBusy(true);
    setFeedback('');
    try {
      const woNo = makeDocNo('WO');
      await createWorkOrder({
        woNo,
        finishedItemId: form.finishedItemId,
        finishedItemName: form.finishedItemName,
        rawItemId: form.rawItemId,
        rawItemName: form.rawItemName,
        qtyPerUnit: Number(form.qtyPerUnit) || 1,
        plannedQty: Number(form.plannedQty) || 1,
        producedQty: 0,
        status: 'in_progress',
        notes: form.notes,
      });
      await onRefresh();
      setModalOpen(false);
      setFeedback(`Work Order ${woNo} created.`);
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async (wo: WorkOrder) => {
    setBusy(true);
    setFeedback('');
    try {
      const rawItem = data.items.find((i) => i.id === wo.rawItemId);
      const finishedItem = data.items.find((i) => i.id === wo.finishedItemId);
      await completeWorkOrder(wo, rawItem, finishedItem);
      await onRefresh();
      setFeedback(
        `Completed ${wo.woNo}. Consumed ${formatNumber(wo.plannedQty * wo.qtyPerUnit)} ${rawItem?.unit || 'units'} of ${wo.rawItemName} and added ${formatNumber(wo.plannedQty)} ${wo.finishedItemName} to Store.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Production &amp; BOM"
        subtitle="Bill of Materials, work orders, automatic raw material consumption, and finished goods output"
        action={
          <button type="button" onClick={openModal} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
            <Plus className="w-4 h-4" />
            <span>New Work Order</span>
          </button>
        }
      />

      {feedback && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {data.workOrders.length === 0 ? (
        <EmptyState
          title="No production work orders yet"
          description="Link a finished good to its raw material BOM. Completing a work order automatically updates both stock balances."
          actionLabel="Create First Work Order"
          onAction={openModal}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Work Order</th>
                  <th className="text-left font-medium px-4 py-3">Finished Product</th>
                  <th className="text-left font-medium px-4 py-3">Raw Material (BOM)</th>
                  <th className="text-right font-medium px-4 py-3">Planned / Consumed</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.workOrders.map((wo) => (
                  <tr key={wo.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {wo.woNo}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{wo.finishedItemName}</div>
                      <div className="text-xs text-slate-500">{wo.notes || 'Standard batch'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {wo.rawItemName}{' '}
                      <span className="text-xs font-mono text-slate-500">({wo.qtyPerUnit}/unit)</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div>{formatNumber(wo.plannedQty)} units FG</div>
                      <div className="text-xs text-slate-500">
                        Needs {formatNumber(wo.plannedQty * wo.qtyPerUnit)} RM
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={statusTextClass(wo.status)}>{formatLabel(wo.status)}</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {wo.status !== 'completed' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleComplete(wo)}
                          className="text-xs font-medium text-teal-700 hover:text-teal-900 disabled:opacity-50"
                        >
                          Complete &amp; Update Stock
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Stock synced</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Create Production Work Order" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Finished Good" required>
              <select
                value={form.finishedItemId}
                onChange={(e) => {
                  const item = data.items.find((i) => i.id === e.target.value);
                  setForm((f) => ({ ...f, finishedItemId: e.target.value, finishedItemName: item?.name || f.finishedItemName }));
                }}
                className={inputCls}
              >
                <option value="">Select item...</option>
                {data.items.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} ({i.category})</option>
                ))}
              </select>
            </Field>
            <Field label="Raw Material Consumed" required>
              <select
                value={form.rawItemId}
                onChange={(e) => {
                  const item = data.items.find((i) => i.id === e.target.value);
                  setForm((f) => ({ ...f, rawItemId: e.target.value, rawItemName: item?.name || f.rawItemName }));
                }}
                className={inputCls}
              >
                <option value="">Select raw material...</option>
                {data.items.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} (Stock: {i.stockQty} {i.unit})</option>
                ))}
              </select>
            </Field>
            <Field label="Raw Material Qty per 1 FG Unit" required>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={form.qtyPerUnit}
                onChange={(e) => setForm((f) => ({ ...f, qtyPerUnit: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Planned Production Qty" required>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={form.plannedQty}
                onChange={(e) => setForm((f) => ({ ...f, plannedQty: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <Field label="Shop Floor / Shift Notes">
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className={inputCls}
              placeholder="e.g. CNC Bay 2 — Shift A"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Creating...' : 'Create Work Order'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
